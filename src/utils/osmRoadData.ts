import type { OsmHazardAlert, OsmHazardKind, OsmRoadMatch } from '../types/launcher';
import { fetchWithResilience } from './httpClient';
import { isIndexedDbAvailable } from './idbStore';
import { deleteMapCache, getMapCache, hasNativeSqliteBridge, putMapCache } from './localDb';

export const OSM_TILE_STEP_DEG = 0.02;
export const OSM_TILE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const OSM_MAX_CACHED_TILES = 28;
const OSM_MAX_CACHE_BYTES = 1_600_000;
const OSM_DB_MAX_CACHED_TILES = 120;
const OSM_DB_MAX_CACHE_BYTES = 8_000_000;
const OSM_TILE_KEY_PREFIX = 'moondrive_osm_tile_v2:';
const OSM_INDEX_STORAGE_KEY = 'moondrive_osm_index_v2';
const OSM_DB_INDEX_KEY = 'osm:road-index:v2';
const OSM_DB_TILE_PREFIX = 'osm:tile:v2:';
const OSM_DB_INDEX_KIND = 'osm_index';
const OSM_DB_TILE_KIND = 'osm_tile';
const LEGACY_OSM_TILE_KEY_PREFIX = 'moondrive_osm_tile_v1:';
const LEGACY_OSM_INDEX_STORAGE_KEY = 'moondrive_osm_index_v1';

export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
] as const;

export interface OsmRoadSegment {
  name: string | null;
  maxspeed: number | null;
  maxspeedBackward?: number | null;
  highway: string;
  tunnel: boolean;
  oneway: boolean;
  /** Flat [lat0, lon0, lat1, lon1, ...] rounded to 5 decimals */
  pts: number[];
}

export interface OsmHazardPoint {
  id: string;
  kind: OsmHazardKind;
  lat: number;
  lon: number;
  maxspeed: number | null;
  name: string | null;
  directionDeg?: number;
  isRedLight?: boolean;
}

export interface OsmRoadTile {
  key: string;
  fetchedAt: number;
  ways: OsmRoadSegment[];
  hazards: OsmHazardPoint[];
}

export interface OsmTileIndexEntry {
  key: string;
  fetchedAt: number;
  lastUsedAt?: number;
  bytes: number;
}

export interface OsmCacheStats {
  tileCount: number;
  approxKb: number;
}

interface OverpassElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: Array<{ lat?: number; lon?: number }>;
}

const memoryTileCache = new Map<string, OsmRoadTile>();
let memoryTileIndex: OsmTileIndexEntry[] = [];
let legacyOsmMigrated = false;
const inFlightFetches = new Map<string, Promise<OsmRoadTile | null>>();
const failedTileCooldown = new Map<string, number>();

function shouldUseLocalDb(): boolean {
  return hasNativeSqliteBridge() || isIndexedDbAvailable();
}

const HIGHWAY_PRIORITY: Record<string, number> = {
  motorway: 6,
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  unclassified: 1,
  residential: 1,
  living_street: 0,
  service: -1,
};

function roundCoord5(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return null;
}

export function notifyOsmCacheUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('moondrive:osm-cache-updated'));
    }
  } catch {
    // Ignore
  }
}

export function getOsmTileKey(lat: number, lon: number): string {
  const latIdx = Math.floor(lat / OSM_TILE_STEP_DEG);
  const lonIdx = Math.floor(lon / OSM_TILE_STEP_DEG);
  const south = (latIdx * OSM_TILE_STEP_DEG).toFixed(2);
  const west = (lonIdx * OSM_TILE_STEP_DEG).toFixed(2);
  return `${south}:${west}`;
}

export function parseOsmTileBounds(key: string): {
  south: number;
  west: number;
  north: number;
  east: number;
} | null {
  const parts = key.split(':');
  if (parts.length !== 2) return null;
  const south = Number(parts[0]);
  const west = Number(parts[1]);
  if (!Number.isFinite(south) || !Number.isFinite(west)) return null;
  return {
    south,
    west,
    north: Number((south + OSM_TILE_STEP_DEG).toFixed(4)),
    east: Number((west + OSM_TILE_STEP_DEG).toFixed(4)),
  };
}

/**
 * Returns the current tile key plus an optional ahead/adjacent tile key
 * when the vehicle is close to a tile boundary.
 */
export function getRelevantTileKeys(
  lat: number,
  lon: number,
  headingDeg: number | null = null,
): string[] {
  const primary = getOsmTileKey(lat, lon);
  const bounds = parseOsmTileBounds(primary);
  if (!bounds) return [primary];

  const keys = [primary];
  const margin = 0.0045; // ~500m border lookahead
  const lookaheadLat =
    headingDeg !== null && Number.isFinite(headingDeg)
      ? lat + Math.cos((headingDeg * Math.PI) / 180) * 0.006
      : lat;
  const lookaheadLon =
    headingDeg !== null && Number.isFinite(headingDeg)
      ? lon + Math.sin((headingDeg * Math.PI) / 180) * 0.006
      : lon;

  const aheadKey = getOsmTileKey(lookaheadLat, lookaheadLon);
  if (aheadKey !== primary) {
    keys.push(aheadKey);
  }

  if (lat - bounds.south < margin) {
    const k = getOsmTileKey(lat - margin * 2, lon);
    if (!keys.includes(k)) keys.push(k);
  } else if (bounds.north - lat < margin) {
    const k = getOsmTileKey(lat + margin * 2, lon);
    if (!keys.includes(k)) keys.push(k);
  }

  if (lon - bounds.west < margin) {
    const k = getOsmTileKey(lat, lon - margin * 2);
    if (!keys.includes(k)) keys.push(k);
  } else if (bounds.east - lon < margin) {
    const k = getOsmTileKey(lat, lon + margin * 2);
    if (!keys.includes(k)) keys.push(k);
  }

  return keys.slice(0, 3);
}

const ZONE_MAXSPEED_MAP: Record<string, number> = {
  'ru:urban': 60,
  'kz:urban': 60,
  'by:urban': 60,
  'ua:urban': 50,
  'de:urban': 50,
  'eu:urban': 50,
  'ru:rural': 90,
  'kz:rural': 90,
  'by:rural': 90,
  'ua:rural': 90,
  'de:rural': 100,
  'ru:motorway': 110,
  'kz:motorway': 110,
  'ru:living_street': 20,
  'ru:living_zone': 20,
  'kz:living_street': 20,
  'de:living_street': 10,
};

function parseMaxspeedString(raw: string, highway?: string): number | null {
  const first = raw.split(/[;|]/)[0]?.trim();
  if (!first) {
    if (highway === 'living_street') return 20;
    return null;
  }

  const lower = first.toLowerCase();
  if (lower === 'none' || lower === 'signals' || lower === 'variable') {
    return null;
  }
  if (ZONE_MAXSPEED_MAP[lower] !== undefined) {
    return ZONE_MAXSPEED_MAP[lower];
  }

  const mphMatch = lower.match(/^(\d+(?:\.\d+)?)\s*mph$/);
  if (mphMatch) {
    const mph = Number(mphMatch[1]);
    if (Number.isFinite(mph) && mph > 0 && mph <= 130) {
      return Math.round((mph * 1.60934) / 5) * 5;
    }
  }

  const numMatch = lower.match(/^(\d+(?:\.\d+)?)(?:\s*km\/h|\s*kmh)?$/);
  if (numMatch) {
    const val = Math.round(Number(numMatch[1]));
    if (Number.isFinite(val) && val >= 5 && val <= 200) {
      return val;
    }
  }

  return null;
}

export function parseMaxspeedTag(tags?: Record<string, string>): number | null {
  if (!tags) return null;
  const raw =
    tags.maxspeed ||
    tags['maxspeed:forward'] ||
    tags['maxspeed:backward'] ||
    tags['source:maxspeed'] ||
    tags['zone:maxspeed'] ||
    '';
  return parseMaxspeedString(raw, tags.highway);
}

export function buildOverpassQuery(key: string): string | null {
  const b = parseOsmTileBounds(key);
  if (!b) return null;
  const bbox = `${b.south},${b.west},${b.north},${b.east}`;
  return [
    '[out:json][timeout:12];',
    '(',
    `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"](${bbox});`,
    `way["highway"="service"]["name"](${bbox});`,
    `way["highway"="service"]["maxspeed"](${bbox});`,
    `way["highway"="service"]["tunnel"](${bbox});`,
    `node["highway"="speed_camera"](${bbox});`,
    `node["enforcement"="maxspeed"](${bbox});`,
    `node["railway"="level_crossing"](${bbox});`,
    `node["highway"="stop"](${bbox});`,
    `node["highway"="traffic_signals"](${bbox});`,
    `node["highway"="crossing"](${bbox});`,
    ');',
    'out tags geom;',
  ].join('');
}

export function parseOverpassResponseToTile(
  key: string,
  payload: { elements?: OverpassElement[] },
  fetchedAt: number = Date.now(),
): OsmRoadTile {
  const elements = Array.isArray(payload?.elements) ? payload.elements : [];
  const ways: OsmRoadSegment[] = [];
  const hazards: OsmHazardPoint[] = [];
  const seenHazardKeys = new Set<string>();

  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;

    if (
      el.type === 'node' &&
      typeof el.lat === 'number' &&
      typeof el.lon === 'number' &&
      Number.isFinite(el.lat) &&
      Number.isFinite(el.lon)
    ) {
      const isCamera = tags.highway === 'speed_camera' || tags.enforcement === 'maxspeed';
      const isCrossing = tags.railway === 'level_crossing';
      const isStop = tags.highway === 'stop';
      const isSignal = tags.highway === 'traffic_signals';
      const isPedCrossing = tags.highway === 'crossing';
      if (!isCamera && !isCrossing && !isStop && !isSignal && !isPedCrossing) continue;

      const kind: OsmHazardKind = isCamera
        ? 'camera'
        : isCrossing
          ? 'crossing'
          : isStop
            ? 'stop'
            : isSignal
              ? 'traffic_signal'
              : 'crossing_ped';
      const id = `${kind}:${el.id ?? `${roundCoord5(el.lat)},${roundCoord5(el.lon)}`}`;
      if (seenHazardKeys.has(id)) continue;
      seenHazardKeys.add(id);

      hazards.push({
        id,
        kind,
        lat: roundCoord5(el.lat),
        lon: roundCoord5(el.lon),
        maxspeed: parseMaxspeedTag(tags),
        name: tags.name?.trim() || null,
      });
      continue;
    }

    if (el.type === 'way' && tags.highway && Array.isArray(el.geometry) && el.geometry.length >= 2) {
      const pts: number[] = [];
      for (const pt of el.geometry) {
        if (
          typeof pt.lat === 'number' &&
          typeof pt.lon === 'number' &&
          Number.isFinite(pt.lat) &&
          Number.isFinite(pt.lon)
        ) {
          pts.push(roundCoord5(pt.lat), roundCoord5(pt.lon));
        }
      }
      if (pts.length < 4) continue;

      const tunnel = Boolean(
        tags.tunnel && tags.tunnel !== 'no' && tags.tunnel !== 'false',
      );
      const isReverseOneway = tags.oneway === '-1';
      if (isReverseOneway) {
        const reversed: number[] = [];
        for (let i = pts.length - 2; i >= 0; i -= 2) {
          reversed.push(pts[i], pts[i + 1]);
        }
        pts.splice(0, pts.length, ...reversed);
      }

      const oneway =
        isReverseOneway ||
        tags.oneway === 'yes' ||
        tags.oneway === '1' ||
        tags.junction === 'roundabout' ||
        tags.highway === 'motorway';
      const name = tags.name?.trim() || tags.ref?.trim() || null;

      const baseMaxspeed = parseMaxspeedTag(tags);
      const fwdParsed = tags['maxspeed:forward']
        ? parseMaxspeedString(tags['maxspeed:forward'], tags.highway)
        : null;
      const bwdParsed = tags['maxspeed:backward']
        ? parseMaxspeedString(tags['maxspeed:backward'], tags.highway)
        : null;

      const maxspeed = isReverseOneway
        ? (bwdParsed ?? baseMaxspeed)
        : (fwdParsed ?? baseMaxspeed);
      const maxspeedBackward =
        !oneway && bwdParsed !== null && bwdParsed !== maxspeed ? bwdParsed : undefined;

      ways.push({
        name,
        maxspeed,
        ...(maxspeedBackward !== undefined ? { maxspeedBackward } : {}),
        highway: tags.highway,
        tunnel,
        oneway,
        pts,
      });

      if (tunnel) {
        const entryId = `tunnel-start:${el.id ?? `${pts[0]},${pts[1]}`}`;
        if (!seenHazardKeys.has(entryId)) {
          seenHazardKeys.add(entryId);
          hazards.push({
            id: entryId,
            kind: 'tunnel',
            lat: pts[0],
            lon: pts[1],
            maxspeed,
            name,
          });
        }
        const lastIdx = pts.length - 2;
        if (lastIdx >= 2) {
          const exitId = `tunnel-end:${el.id ?? `${pts[lastIdx]},${pts[lastIdx + 1]}`}`;
          if (!seenHazardKeys.has(exitId)) {
            seenHazardKeys.add(exitId);
            hazards.push({
              id: exitId,
              kind: 'tunnel',
              lat: pts[lastIdx],
              lon: pts[lastIdx + 1],
              maxspeed,
              name,
            });
          }
        }
      }
    }
  }

  return {
    key,
    fetchedAt,
    ways,
    hazards,
  };
}

function readTileIndex(): OsmTileIndexEntry[] {
  if (memoryTileIndex.length > 0) {
    return memoryTileIndex;
  }
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OSM_INDEX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is OsmTileIndexEntry =>
        Boolean(item && typeof item.key === 'string' && typeof item.fetchedAt === 'number'),
    );
    memoryTileIndex = valid;
    return valid;
  } catch {
    return [];
  }
}

function writeTileIndex(entries: OsmTileIndexEntry[]): void {
  memoryTileIndex = entries;
  if (shouldUseLocalDb()) {
    void putMapCache(OSM_DB_INDEX_KEY, OSM_DB_INDEX_KIND, entries, OSM_TILE_TTL_MS);
    return;
  }
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(OSM_INDEX_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore
  }
}

function removeLegacyOsmStorageKeys(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && (k.startsWith(OSM_TILE_KEY_PREFIX) || k.startsWith(LEGACY_OSM_TILE_KEY_PREFIX))) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      storage.removeItem(k);
    }
    storage.removeItem(OSM_INDEX_STORAGE_KEY);
    storage.removeItem(LEGACY_OSM_INDEX_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function getCachedOsmTile(key: string, now: number = Date.now()): OsmRoadTile | null {
  const mem = memoryTileCache.get(key);
  if (mem) {
    if (now - mem.fetchedAt <= OSM_TILE_TTL_MS) return mem;
    memoryTileCache.delete(key);
  }

  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${OSM_TILE_KEY_PREFIX}${key}`);
    if (!raw) return null;
    const tile = JSON.parse(raw) as OsmRoadTile;
    if (!tile || tile.key !== key || !Array.isArray(tile.ways) || !Array.isArray(tile.hazards)) {
      return null;
    }
    if (now - tile.fetchedAt > OSM_TILE_TTL_MS) {
      storage.removeItem(`${OSM_TILE_KEY_PREFIX}${key}`);
      return null;
    }
    memoryTileCache.set(key, tile);
    return tile;
  } catch {
    return null;
  }
}

export function saveOsmTileToCache(tile: OsmRoadTile): void {
  memoryTileCache.set(tile.key, tile);
  const nowTs = Date.now();
  const useDb = shouldUseLocalDb();
  const maxTiles = useDb ? OSM_DB_MAX_CACHED_TILES : OSM_MAX_CACHED_TILES;
  const maxBytes = useDb ? OSM_DB_MAX_CACHE_BYTES : OSM_MAX_CACHE_BYTES;

  if (useDb) {
    try {
      const serialized = JSON.stringify(tile);
      const entryBytes = serialized.length * 2;
      const index = readTileIndex().filter((item) => item.key !== tile.key);
      index.push({ key: tile.key, fetchedAt: tile.fetchedAt, lastUsedAt: nowTs, bytes: entryBytes });
      index.sort((a, b) => (a.lastUsedAt ?? a.fetchedAt) - (b.lastUsedAt ?? b.fetchedAt));

      let totalBytes = index.reduce((sum, item) => sum + (item.bytes || 0), 0);
      while ((index.length > maxTiles || totalBytes > maxBytes) && index.length > 1) {
        const oldest = index.shift();
        if (!oldest) break;
        totalBytes -= oldest.bytes || 0;
        memoryTileCache.delete(oldest.key);
        void deleteMapCache(`${OSM_DB_TILE_PREFIX}${oldest.key}`);
      }

      void putMapCache(`${OSM_DB_TILE_PREFIX}${tile.key}`, OSM_DB_TILE_KIND, tile, OSM_TILE_TTL_MS);
      writeTileIndex(index);
      if (legacyOsmMigrated) {
        removeLegacyOsmStorageKeys();
      }
      notifyOsmCacheUpdated();
    } catch {
      // Memory cache still holds the tile for current session
    }
    return;
  }

  const storage = getStorage();
  if (!storage) return;

  try {
    const serialized = JSON.stringify(tile);
    const entryBytes = serialized.length * 2;
    const index = readTileIndex().filter((item) => item.key !== tile.key);
    index.push({ key: tile.key, fetchedAt: tile.fetchedAt, lastUsedAt: nowTs, bytes: entryBytes });
    index.sort((a, b) => (a.lastUsedAt ?? a.fetchedAt) - (b.lastUsedAt ?? b.fetchedAt));

    let totalBytes = index.reduce((sum, item) => sum + (item.bytes || 0), 0);
    while ((index.length > maxTiles || totalBytes > maxBytes) && index.length > 1) {
      const oldest = index.shift();
      if (!oldest) break;
      totalBytes -= oldest.bytes || 0;
      memoryTileCache.delete(oldest.key);
      storage.removeItem(`${OSM_TILE_KEY_PREFIX}${oldest.key}`);
    }

    storage.setItem(`${OSM_TILE_KEY_PREFIX}${tile.key}`, serialized);
    writeTileIndex(index);
    notifyOsmCacheUpdated();
  } catch {
    // If localStorage quota is tight, prune half of cached tiles and retry once
    try {
      const index = readTileIndex().sort(
        (a, b) => (a.lastUsedAt ?? a.fetchedAt) - (b.lastUsedAt ?? b.fetchedAt),
      );
      const dropCount = Math.max(1, Math.ceil(index.length / 2));
      for (let i = 0; i < dropCount; i++) {
        const dropped = index.shift();
        if (dropped) {
          memoryTileCache.delete(dropped.key);
          storage.removeItem(`${OSM_TILE_KEY_PREFIX}${dropped.key}`);
        }
      }
      const serialized = JSON.stringify(tile);
      storage.setItem(`${OSM_TILE_KEY_PREFIX}${tile.key}`, serialized);
      index.push({
        key: tile.key,
        fetchedAt: tile.fetchedAt,
        lastUsedAt: nowTs,
        bytes: serialized.length * 2,
      });
      writeTileIndex(index);
      notifyOsmCacheUpdated();
    } catch {
      // Memory cache still holds the tile for current session
    }
  }
}

/**
 * Hydrates OSM road tiles from native Android SQLite / IndexedDB into memory and
 * performs a one-time migration of any legacy localStorage tiles.
 */
export async function hydrateOsmRoadCacheFromLocalDb(now: number = Date.now()): Promise<number> {
  if (!shouldUseLocalDb()) return 0;

  let loadedCount = 0;
  try {
    const dbIndex = await getMapCache<OsmTileIndexEntry[]>(OSM_DB_INDEX_KEY);
    if (Array.isArray(dbIndex) && dbIndex.length > 0) {
      const validIndex: OsmTileIndexEntry[] = [];
      for (const entry of dbIndex) {
        if (!entry || typeof entry.key !== 'string' || typeof entry.fetchedAt !== 'number') {
          continue;
        }
        if (now - entry.fetchedAt > OSM_TILE_TTL_MS) {
          void deleteMapCache(`${OSM_DB_TILE_PREFIX}${entry.key}`);
          continue;
        }
        const tile = await getMapCache<OsmRoadTile>(`${OSM_DB_TILE_PREFIX}${entry.key}`);
        if (
          tile &&
          tile.key === entry.key &&
          Array.isArray(tile.ways) &&
          Array.isArray(tile.hazards) &&
          now - tile.fetchedAt <= OSM_TILE_TTL_MS
        ) {
          memoryTileCache.set(tile.key, tile);
          validIndex.push(entry);
          loadedCount += 1;
        } else {
          void deleteMapCache(`${OSM_DB_TILE_PREFIX}${entry.key}`);
        }
      }
      memoryTileIndex = validIndex;
      if (validIndex.length !== dbIndex.length) {
        await putMapCache(OSM_DB_INDEX_KEY, OSM_DB_INDEX_KIND, validIndex, OSM_TILE_TTL_MS);
      }
      removeLegacyOsmStorageKeys();
      legacyOsmMigrated = true;
      if (loadedCount > 0) notifyOsmCacheUpdated();
      return loadedCount;
    }

    // One-time migration from legacy localStorage keys
    const storage = getStorage();
    if (!storage) {
      legacyOsmMigrated = true;
      return 0;
    }
    const legacyIndexRaw = storage.getItem(OSM_INDEX_STORAGE_KEY);
    if (!legacyIndexRaw) {
      legacyOsmMigrated = true;
      return 0;
    }
    const parsedLegacy = JSON.parse(legacyIndexRaw);
    if (!Array.isArray(parsedLegacy)) {
      removeLegacyOsmStorageKeys();
      legacyOsmMigrated = true;
      return 0;
    }

    const migratedIndex: OsmTileIndexEntry[] = [];
    for (const entry of parsedLegacy) {
      if (!entry || typeof entry.key !== 'string' || typeof entry.fetchedAt !== 'number') continue;
      if (now - entry.fetchedAt > OSM_TILE_TTL_MS) continue;
      const rawTile = storage.getItem(`${OSM_TILE_KEY_PREFIX}${entry.key}`);
      if (!rawTile) continue;
      try {
        const tile = JSON.parse(rawTile) as OsmRoadTile;
        if (!tile || tile.key !== entry.key || !Array.isArray(tile.ways) || !Array.isArray(tile.hazards)) {
          continue;
        }
        memoryTileCache.set(tile.key, tile);
        await putMapCache(`${OSM_DB_TILE_PREFIX}${tile.key}`, OSM_DB_TILE_KIND, tile, OSM_TILE_TTL_MS);
        migratedIndex.push({
          key: tile.key,
          fetchedAt: tile.fetchedAt,
          lastUsedAt: typeof entry.lastUsedAt === 'number' ? entry.lastUsedAt : tile.fetchedAt,
          bytes: typeof entry.bytes === 'number' ? entry.bytes : rawTile.length * 2,
        });
        loadedCount += 1;
      } catch {
        // Skip corrupt tile
      }
    }

    memoryTileIndex = migratedIndex;
    if (migratedIndex.length > 0) {
      await putMapCache(OSM_DB_INDEX_KEY, OSM_DB_INDEX_KIND, migratedIndex, OSM_TILE_TTL_MS);
    }
    removeLegacyOsmStorageKeys();
    legacyOsmMigrated = true;
    if (loadedCount > 0) notifyOsmCacheUpdated();
  } catch {
    // Keep memory cache usable even if migration fails
  }
  return loadedCount;
}

export function getOsmCacheStats(): OsmCacheStats {
  const index = readTileIndex();
  if (index.length > 0) {
    const totalBytes = index.reduce((sum, item) => sum + (item.bytes || 0), 0);
    return {
      tileCount: index.length,
      approxKb: Math.max(1, Math.round(totalBytes / 1024)),
    };
  }
  return {
    tileCount: memoryTileCache.size,
    approxKb: memoryTileCache.size > 0 ? Math.max(1, memoryTileCache.size * 12) : 0,
  };
}

export function clearOsmTileCache(): void {
  const previousIndex = [...memoryTileIndex];
  memoryTileCache.clear();
  memoryTileIndex = [];
  failedTileCooldown.clear();

  if (shouldUseLocalDb()) {
    for (const item of previousIndex) {
      void deleteMapCache(`${OSM_DB_TILE_PREFIX}${item.key}`);
    }
    void deleteMapCache(OSM_DB_INDEX_KEY);
  }

  removeLegacyOsmStorageKeys();
  notifyOsmCacheUpdated();
}

export async function fetchAndCacheOsmTile(key: string): Promise<OsmRoadTile | null> {
  const cached = getCachedOsmTile(key);
  if (cached) return cached;

  const existing = inFlightFetches.get(key);
  if (existing) return existing;

  const failedAt = failedTileCooldown.get(key);
  if (failedAt && Date.now() - failedAt < 45_000) {
    return null;
  }

  const query = buildOverpassQuery(key);
  if (!query) return null;

  const promise = (async (): Promise<OsmRoadTile | null> => {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const response = await fetchWithResilience(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          },
          body: `data=${encodeURIComponent(query)}`,
          timeoutMs: 9000,
          retries: 1,
          retryDelayMs: 400,
        });
        if (!response.ok) {
          continue;
        }
        const json = (await response.json()) as { elements?: OverpassElement[] };
        const tile = parseOverpassResponseToTile(key, json);
        saveOsmTileToCache(tile);
        failedTileCooldown.delete(key);
        return tile;
      } catch {
        // Try next mirror
      }
    }
    failedTileCooldown.set(key, Date.now());
    return null;
  })().finally(() => {
    inFlightFetches.delete(key);
  });

  inFlightFetches.set(key, promise);
  return promise;
}

function normalizeAngleDiff(a: number, b: number): number {
  let diff = Math.abs(a - b) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff;
}

function computeBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function pointToSegmentDistanceMeters(
  lat: number,
  lon: number,
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): { distM: number; bearingDeg: number } {
  const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const kx = 111_320 * cosLat;
  const ky = 111_132;

  const ax = (lon1 - lon) * kx;
  const ay = (lat1 - lat) * ky;
  const bx = (lon2 - lon) * kx;
  const by = (lat2 - lat) * ky;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let projX = ax;
  let projY = ay;
  if (lenSq > 0.001) {
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    projX = ax + t * dx;
    projY = ay + t * dy;
  }

  const distM = Math.hypot(projX, projY);
  const bearingDeg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  return { distM, bearingDeg };
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const r = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function matchRoadAndHazards(
  lat: number,
  lon: number,
  headingDeg: number | null,
  speedKmh: number | null,
  tiles: OsmRoadTile[],
  forceHeadingReliable: boolean = false,
): OsmRoadMatch {
  if (tiles.length === 0) {
    return {
      streetName: null,
      speedLimitKmh: null,
      highwayClass: null,
      inTunnel: false,
      upcomingHazard: null,
      tileCached: false,
    };
  }

  const hasReliableHeading =
    headingDeg !== null &&
    Number.isFinite(headingDeg) &&
    (forceHeadingReliable || speedKmh === null || speedKmh >= 6);

  let bestWay: OsmRoadSegment | null = null;
  let bestWayReverse = false;
  let bestWayDistM = Infinity;
  let bestWayDiffFwd = 0;
  let bestScore = Infinity;

  for (const tile of tiles) {
    for (const way of tile.ways) {
      const pts = way.pts;
      let bestSegScore = Infinity;
      let bestSegDist = Infinity;
      let bestSegDiffFwd = 0;
      let bestSegReverse = false;

      for (let i = 0; i <= pts.length - 4; i += 2) {
        const res = pointToSegmentDistanceMeters(
          lat,
          lon,
          pts[i],
          pts[i + 1],
          pts[i + 2],
          pts[i + 3],
        );
        if (res.distM > 45) continue;

        let segHeadingPenalty = 0;
        let segReverse = false;
        let diffFwd = 0;
        if (hasReliableHeading && headingDeg !== null) {
          diffFwd = normalizeAngleDiff(headingDeg, res.bearingDeg);
          const diffRev = way.oneway
            ? diffFwd
            : normalizeAngleDiff(headingDeg, (res.bearingDeg + 180) % 360);
          segReverse = !way.oneway && diffRev < diffFwd;
          const minAngle = Math.min(diffFwd, diffRev);

          if (way.oneway && diffFwd > 110) {
            segHeadingPenalty = 80;
          } else if (minAngle > 60) {
            segHeadingPenalty = 45;
          } else if (minAngle > 28) {
            segHeadingPenalty = 12;
          }
        }

        const segScore = res.distM + segHeadingPenalty;
        if (segScore < bestSegScore) {
          bestSegScore = segScore;
          bestSegDist = res.distM;
          bestSegDiffFwd = diffFwd;
          bestSegReverse = segReverse;
        }
      }

      if (!Number.isFinite(bestSegScore)) continue;

      const priorityBonus = (HIGHWAY_PRIORITY[way.highway] ?? 0) * 1.4;
      const metadataBonus = (way.name ? 2.5 : 0) + (way.maxspeed ? 2.0 : 0);
      const score = bestSegScore - priorityBonus - metadataBonus;

      if (score < bestScore) {
        bestScore = score;
        bestWay = way;
        bestWayDistM = bestSegDist;
        bestWayDiffFwd = bestSegDiffFwd;
        bestWayReverse = bestSegReverse;
      }
    }
  }

  const inTunnel = Boolean(bestWay?.tunnel);
  const wrongWay = Boolean(
    hasReliableHeading &&
      bestWay?.oneway &&
      (forceHeadingReliable || speedKmh === null || speedKmh >= 8) &&
      bestWayDistM <= 20 &&
      bestWayDiffFwd > 135,
  );
  const resolvedSpeedLimit = bestWay
    ? bestWayReverse && bestWay.maxspeedBackward != null
      ? bestWay.maxspeedBackward
      : bestWay.maxspeed
    : null;

  let upcomingHazard: OsmHazardAlert | null = null;
  let bestHazardDist = Infinity;
  const seenHazards = new Set<string>();

  for (const tile of tiles) {
    for (const hz of tile.hazards) {
      if (seenHazards.has(hz.id)) continue;
      seenHazards.add(hz.id);

      if (hz.kind !== 'camera' && hz.kind !== 'crossing' && hz.kind !== 'tunnel') continue;
      if (hz.kind === 'tunnel' && inTunnel) continue;
      const maxRangeM = hz.kind === 'tunnel' ? 320 : 520;
      const distM = haversineDistanceMeters(lat, lon, hz.lat, hz.lon);
      if (distM > maxRangeM) continue;

      if (hasReliableHeading && headingDeg !== null) {
        const bearing = computeBearingDeg(lat, lon, hz.lat, hz.lon);
        const angleOff = normalizeAngleDiff(headingDeg, bearing);
        if (angleOff > 48) continue;
        const lateralM = distM * Math.sin((angleOff * Math.PI) / 180);
        if (lateralM > 40 && distM > 45) continue;
      } else if (distM > 220) {
        // Without movement/heading, only show nearby hazards
        continue;
      }

      if (distM < bestHazardDist) {
        bestHazardDist = distM;
        upcomingHazard = {
          id: hz.id,
          kind: hz.kind,
          distanceM: Math.max(10, Math.round(distM / 10) * 10),
          maxspeed: hz.maxspeed,
          name: hz.name,
        };
      }
    }
  }

  return {
    streetName: bestWay?.name ?? null,
    speedLimitKmh: resolvedSpeedLimit,
    highwayClass: bestWay?.highway ?? null,
    inTunnel,
    upcomingHazard,
    wrongWay,
    tileCached: true,
  };
}

/**
 * Matches only the posted speed limit at a route sample coordinate and bearing
 * against pre-loaded OSM tiles (used by RouteLimitsAhead scanning).
 */
export function matchSpeedLimitAtPoint(
  lat: number,
  lon: number,
  bearingDeg: number,
  tiles: OsmRoadTile[],
): number | null {
  if (tiles.length === 0) return null;
  let bestLimit: number | null = null;
  let bestScore = Infinity;

  for (const tile of tiles) {
    for (const way of tile.ways) {
      if (way.maxspeed === null && way.maxspeedBackward == null) continue;
      const pts = way.pts;
      let bestSegScore = Infinity;
      let bestReverse = false;

      for (let i = 0; i <= pts.length - 4; i += 2) {
        const res = pointToSegmentDistanceMeters(
          lat,
          lon,
          pts[i],
          pts[i + 1],
          pts[i + 2],
          pts[i + 3],
        );
        if (res.distM > 28) continue;

        const diffFwd = normalizeAngleDiff(bearingDeg, res.bearingDeg);
        const diffRev = way.oneway
          ? diffFwd
          : normalizeAngleDiff(bearingDeg, (res.bearingDeg + 180) % 360);
        const reverse = !way.oneway && diffRev < diffFwd;
        const minAngle = Math.min(diffFwd, diffRev);

        if (minAngle > 55) continue;
        const headingPenalty = way.oneway && diffFwd > 55 ? 60 : minAngle * 0.6;
        const score = res.distM + headingPenalty;
        if (score < bestSegScore) {
          bestSegScore = score;
          bestReverse = reverse;
        }
      }

      if (!Number.isFinite(bestSegScore)) continue;
      const priorityBonus = (HIGHWAY_PRIORITY[way.highway] ?? 0) * 1.1;
      const totalScore = bestSegScore - priorityBonus;
      if (totalScore < bestScore) {
        bestScore = totalScore;
        bestLimit =
          bestReverse && way.maxspeedBackward != null
            ? way.maxspeedBackward
            : way.maxspeed;
      }
    }
  }

  return bestLimit;
}
