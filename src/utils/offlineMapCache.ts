import { addProtocol, type RequestParameters } from 'maplibre-gl';
import { FileSource, PMTiles, Protocol } from 'pmtiles';
import { getRouteCorridorTileKeys, buildRouteCumulativeDistances } from './mapNavigation';
import { fetchAndCacheOsmTile, getCachedOsmTile } from './osmRoadData';

export const OFFLINE_PACKS_STORAGE_KEY = 'moondrive:offline-packs:v1';
export const LIVE_TILE_CACHE_NAME = 'moondrive-map-live-v1';
export const PACK_CACHE_PREFIX = 'moondrive-map-pack-';
export const MDCACHE_PROTOCOL = 'mdcache';
export const OFFLINE_PACKS_EVENT = 'moondrive:offline-packs-updated';

export const OPENFREEMAP_TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
export const OPENFREEMAP_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

const OFFLINE_GLYPH_RANGES = ['0-255', '256-511', '1024-1279'];
const MAX_PACK_TILES = 650;
const DOWNLOAD_CONCURRENCY = 4;
const TILE_TIMEOUT_MS = 10_000;

export type OfflinePackKind = 'area' | 'route' | 'pmtiles';
export type PmtilesSchemaKind = 'openmaptiles' | 'protomaps' | 'raster' | 'unknown';

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export interface OfflineRegionPack {
  id: string;
  name: string;
  kind: OfflinePackKind;
  bbox: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  downloadedCount: number;
  bytes: number;
  createdAt: number;
  pmtilesUrl?: string;
  pmtilesSchema?: PmtilesSchemaKind;
}

export interface ActivePmtilesArchive {
  key: string;
  url: string;
  name: string;
  bounds?: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
  minZoom: number;
  maxZoom: number;
  schema: PmtilesSchemaKind;
  isLocalFile: boolean;
}

export interface OfflineDownloadProgress {
  done: number;
  total: number;
  bytes: number;
  phase: 'metadata' | 'tiles' | 'hazards' | 'done';
}

export interface DownloadRegionOptions {
  name: string;
  kind: 'area' | 'route';
  bbox: [number, number, number, number];
  routeCoords?: [number, number][];
  bufferKm?: number;
  minZoom: number;
  maxZoom: number;
  includeHazards?: boolean;
}

export function wrapMdCacheUrl(url: string): string {
  if (!url || url.startsWith(`${MDCACHE_PROTOCOL}://`) || url.startsWith('pmtiles://')) {
    return url;
  }
  return `${MDCACHE_PROTOCOL}://${url}`;
}

export function unwrapMdCacheUrl(url: string): string {
  const prefix = `${MDCACHE_PROTOCOL}://`;
  return url.startsWith(prefix) ? url.slice(prefix.length) : url;
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function latLngToTileXY(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const x = Math.max(0, Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)));
  const y = Math.max(
    0,
    Math.min(
      n - 1,
      Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n),
    ),
  );
  return { x, y };
}

export function bboxAroundPoint(
  lat: number,
  lon: number,
  radiusKm: number,
): [number, number, number, number] {
  const dLat = radiusKm / 111.32;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLon = radiusKm / (111.32 * cosLat);
  return [
    Math.max(-180, lon - dLon),
    Math.max(-85, lat - dLat),
    Math.min(180, lon + dLon),
    Math.min(85, lat + dLat),
  ];
}

export function bboxAroundRoute(
  coords: [number, number][],
  padKm: number,
): [number, number, number, number] {
  if (coords.length === 0) return [0, 0, 0, 0];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const [lat, lon] of coords) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  const midLat = (minLat + maxLat) / 2;
  const dLat = padKm / 111.32;
  const cosLat = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  const dLon = padKm / (111.32 * cosLat);
  return [
    Math.max(-180, minLon - dLon),
    Math.max(-85, minLat - dLat),
    Math.min(180, maxLon + dLon),
    Math.min(85, maxLat + dLat),
  ];
}

export function enumerateBboxTiles(
  bbox: [number, number, number, number],
  minZoom: number,
  maxZoom: number,
  maxTiles: number = MAX_PACK_TILES,
): { tiles: TileCoord[]; truncated: boolean } {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const zMin = Math.max(0, Math.min(14, Math.floor(minZoom)));
  const zMax = Math.max(zMin, Math.min(14, Math.floor(maxZoom)));
  const tiles: TileCoord[] = [];

  for (let z = zMin; z <= zMax; z++) {
    const nw = latLngToTileXY(maxLat, minLon, z);
    const se = latLngToTileXY(minLat, maxLon, z);
    for (let x = nw.x; x <= se.x; x++) {
      for (let y = nw.y; y <= se.y; y++) {
        tiles.push({ z, x, y });
        if (tiles.length >= maxTiles) {
          return { tiles, truncated: true };
        }
      }
    }
  }
  return { tiles, truncated: false };
}

export function enumerateRouteCorridorTiles(
  coords: [number, number][],
  bufferKm: number,
  minZoom: number,
  maxZoom: number,
  maxTiles: number = MAX_PACK_TILES,
): { tiles: TileCoord[]; truncated: boolean } {
  if (coords.length === 0) return { tiles: [], truncated: false };
  const zMin = Math.max(0, Math.min(14, Math.floor(minZoom)));
  const zMax = Math.max(zMin, Math.min(14, Math.floor(maxZoom)));
  const seen = new Set<string>();
  const tiles: TileCoord[] = [];

  // Downsample long routes slightly for fast tile enumeration while keeping full coverage
  const sampleStep = Math.max(1, Math.floor(coords.length / 260));
  const samples: [number, number][] = [];
  for (let i = 0; i < coords.length; i += sampleStep) {
    samples.push(coords[i]);
  }
  const last = coords[coords.length - 1];
  if (samples[samples.length - 1] !== last) samples.push(last);

  for (let z = zMin; z <= zMax; z++) {
    for (const [lat, lon] of samples) {
      const box = bboxAroundPoint(lat, lon, bufferKm);
      const nw = latLngToTileXY(box[3], box[0], z);
      const se = latLngToTileXY(box[1], box[2], z);
      for (let x = nw.x; x <= se.x; x++) {
        for (let y = nw.y; y <= se.y; y++) {
          const key = `${z}/${x}/${y}`;
          if (seen.has(key)) continue;
          seen.add(key);
          tiles.push({ z, x, y });
          if (tiles.length >= maxTiles) {
            return { tiles, truncated: true };
          }
        }
      }
    }
  }

  return { tiles, truncated: false };
}

export function estimatePackSizeBytes(tileCount: number): number {
  const vectorAvgBytes = 42 * 1024;
  return Math.round(tileCount * vectorAvgBytes);
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 КБ';
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} КБ`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} МБ`;
  return `${(mb / 1024).toFixed(2)} ГБ`;
}

export function buildTileUrlFromTemplate(template: string, coord: TileCoord): string {
  return template
    .replace('{z}', String(coord.z))
    .replace('{x}', String(coord.x))
    .replace('{y}', String(coord.y));
}

function emitPacksUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_PACKS_EVENT));
  }
}

export function loadOfflinePacks(): OfflineRegionPack[] {
  try {
    const raw = localStorage.getItem(OFFLINE_PACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is OfflineRegionPack =>
        Boolean(p) &&
        typeof p === 'object' &&
        typeof (p as OfflineRegionPack).id === 'string' &&
        typeof (p as OfflineRegionPack).name === 'string' &&
        Array.isArray((p as OfflineRegionPack).bbox) &&
        (p as OfflineRegionPack).bbox.length === 4,
    );
  } catch {
    return [];
  }
}

export function saveOfflinePacks(packs: OfflineRegionPack[]): void {
  try {
    localStorage.setItem(OFFLINE_PACKS_STORAGE_KEY, JSON.stringify(packs));
  } catch {
    // Ignore quota / privacy mode errors
  }
  emitPacksUpdated();
}

export async function deleteOfflinePack(packId: string): Promise<OfflineRegionPack[]> {
  const next = loadOfflinePacks().filter((p) => p.id !== packId);
  saveOfflinePacks(next);
  try {
    if (typeof caches !== 'undefined') {
      await caches.delete(`${PACK_CACHE_PREFIX}${packId}`);
    }
  } catch {
    // Ignore Cache API errors
  }
  return next;
}

export async function clearAllOfflineTileCache(): Promise<void> {
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name === LIVE_TILE_CACHE_NAME || name.startsWith(PACK_CACHE_PREFIX))
          .map((name) => caches.delete(name)),
      );
    }
  } catch {
    // Ignore Cache API errors
  }
  const remotePmtilesOnly = loadOfflinePacks().filter((p) => p.kind === 'pmtiles');
  saveOfflinePacks(remotePmtilesOnly);
}

export async function getOfflineStorageEstimate(): Promise<{
  usageBytes: number;
  quotaBytes: number;
} | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
    const est = await navigator.storage.estimate();
    if (typeof est.usage !== 'number') return null;
    return {
      usageBytes: est.usage,
      quotaBytes: typeof est.quota === 'number' ? est.quota : 0,
    };
  } catch {
    return null;
  }
}

function isTileJsonUrl(url: string): boolean {
  return (
    url === OPENFREEMAP_TILEJSON_URL ||
    url.startsWith(`${OPENFREEMAP_TILEJSON_URL}?`) ||
    /\/tilejson(\.json)?(\?|$)/i.test(url)
  );
}

function rewriteTileJsonTiles(raw: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...raw };
  if (Array.isArray(raw.tiles)) {
    next.tiles = raw.tiles.map((t) => (typeof t === 'string' ? wrapMdCacheUrl(t) : t));
  }
  return next;
}

function safeCachePutResponse(
  cacheName: string,
  url: string,
  body: ArrayBuffer | string,
  sourceHeaders: Headers,
): void {
  if (typeof caches === 'undefined') return;
  const headers = new Headers();
  const contentType = sourceHeaders.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const response = new Response(body, { status: 200, headers });
  void caches
    .open(cacheName)
    .then((cache) => cache.put(url, response))
    .catch(() => {
      // Ignore AbortError / QuotaExceededError on opportunistic live caching
    });
}

let protocolsRegistered = false;
let pmtilesProtocolInstance: Protocol | null = null;

/**
 * Idempotently registers `mdcache://` (Cache API offline-first interceptor)
 * and `pmtiles://` (local/remote PMTiles archive protocol) with MapLibre GL.
 */
export function ensureOfflineMapProtocols(): { pmtilesProtocol: Protocol } {
  if (!pmtilesProtocolInstance) {
    pmtilesProtocolInstance = new Protocol({ metadata: true });
  }
  if (protocolsRegistered) {
    return { pmtilesProtocol: pmtilesProtocolInstance };
  }
  protocolsRegistered = true;

  addProtocol('pmtiles', async (params: RequestParameters, abortController: AbortController) => {
    const res = await pmtilesProtocolInstance!.tilev4(params, abortController);
    return {
      data: res.data as ArrayBuffer | object,
      cacheControl: res.cacheControl,
      expires: res.expires,
    };
  });

  addProtocol(
    MDCACHE_PROTOCOL,
    async (params: RequestParameters, abortController: AbortController) => {
      const realUrl = unwrapMdCacheUrl(params.url);
      const wantJson = params.type === 'json' || isTileJsonUrl(realUrl);
      const offline = isBrowserOffline();
      let cachedResponse: Response | undefined;

      if (typeof caches !== 'undefined') {
        try {
          cachedResponse = await caches.match(realUrl);
        } catch {
          cachedResponse = undefined;
        }
      }

      // Cache-first for instant highway loading & full offline availability
      if (cachedResponse && (offline || !wantJson)) {
        if (wantJson) {
          const json = (await cachedResponse.clone().json()) as Record<string, unknown>;
          return { data: rewriteTileJsonTiles(json) };
        }
        return { data: await cachedResponse.arrayBuffer() };
      }

      try {
        const res = await fetch(realUrl, { signal: abortController.signal });
        if (!res.ok) {
          if (cachedResponse) {
            if (wantJson) {
              const json = (await cachedResponse.clone().json()) as Record<string, unknown>;
              return { data: rewriteTileJsonTiles(json) };
            }
            return { data: await cachedResponse.arrayBuffer() };
          }
          throw new Error(`HTTP ${res.status}`);
        }

        if (wantJson) {
          const text = await res.text();
          if (res.status === 200) {
            safeCachePutResponse(LIVE_TILE_CACHE_NAME, realUrl, text, res.headers);
          }
          const json = JSON.parse(text) as Record<string, unknown>;
          return { data: rewriteTileJsonTiles(json) };
        }
        const buf = await res.arrayBuffer();
        if (res.status === 200) {
          // Copy buffer before returning so MapLibre worker transfer cannot detach cached bytes
          safeCachePutResponse(LIVE_TILE_CACHE_NAME, realUrl, buf.slice(0), res.headers);
        }
        return { data: buf };
      } catch (err) {
        if (cachedResponse) {
          if (wantJson) {
            const json = (await cachedResponse.clone().json()) as Record<string, unknown>;
            return { data: rewriteTileJsonTiles(json) };
          }
          return { data: await cachedResponse.arrayBuffer() };
        }
        throw err;
      }
    },
  );

  return { pmtilesProtocol: pmtilesProtocolInstance };
}

function detectPmtilesSchema(metadata: unknown): PmtilesSchemaKind {
  if (!metadata || typeof metadata !== 'object') return 'unknown';
  const layers = (metadata as { vector_layers?: Array<{ id?: string }> }).vector_layers;
  if (!Array.isArray(layers)) return 'unknown';
  const ids = new Set(layers.map((l) => l.id).filter(Boolean));
  if (ids.has('transportation') || ids.has('transportation_name')) return 'openmaptiles';
  if (ids.has('roads') || ids.has('places') || ids.has('earth')) return 'protomaps';
  return 'unknown';
}

export async function registerLocalPmtilesFile(file: File): Promise<ActivePmtilesArchive> {
  const { pmtilesProtocol } = ensureOfflineMapProtocols();
  const key = `local:${file.name}:${file.size}`;
  const pm = new PMTiles(new FileSource(file));
  const header = await pm.getHeader();
  let schema: PmtilesSchemaKind = header.tileType === 1 ? 'unknown' : 'raster';
  if (header.tileType === 1) {
    try {
      const meta = await pm.getMetadata();
      schema = detectPmtilesSchema(meta);
    } catch {
      schema = 'unknown';
    }
  }
  pmtilesProtocol.add(pm);
  return {
    key,
    url: pm.source.getKey(),
    name: file.name.replace(/\.pmtiles$/i, ''),
    bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat],
    minZoom: header.minZoom,
    maxZoom: header.maxZoom,
    schema,
    isLocalFile: true,
  };
}

export async function registerRemotePmtilesUrl(
  rawUrl: string,
  customName?: string,
): Promise<{ archive: ActivePmtilesArchive; pack: OfflineRegionPack }> {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    throw new Error('URL must start with https:// or http://');
  }
  const { pmtilesProtocol } = ensureOfflineMapProtocols();
  const pm = new PMTiles(trimmed);
  const header = await pm.getHeader();
  let schema: PmtilesSchemaKind = header.tileType === 1 ? 'unknown' : 'raster';
  if (header.tileType === 1) {
    try {
      const meta = await pm.getMetadata();
      schema = detectPmtilesSchema(meta);
    } catch {
      schema = 'unknown';
    }
  }
  pmtilesProtocol.add(pm);
  const derivedName =
    customName?.trim() ||
    trimmed.split('/').pop()?.replace(/\.pmtiles(\?.*)?$/i, '') ||
    'PMTiles';
  const archive: ActivePmtilesArchive = {
    key: `remote:${trimmed}`,
    url: trimmed,
    name: derivedName,
    bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat],
    minZoom: header.minZoom,
    maxZoom: header.maxZoom,
    schema,
    isLocalFile: false,
  };

  const pack: OfflineRegionPack = {
    id: `pm-${Date.now()}`,
    name: derivedName,
    kind: 'pmtiles',
    bbox: [header.minLon, header.minLat, header.maxLon, header.maxLat],
    minZoom: header.minZoom,
    maxZoom: header.maxZoom,
    tileCount: 0,
    downloadedCount: 0,
    bytes: 0,
    createdAt: Date.now(),
    pmtilesUrl: trimmed,
    pmtilesSchema: schema,
  };
  const existing = loadOfflinePacks().filter((p) => p.pmtilesUrl !== trimmed);
  saveOfflinePacks([pack, ...existing]);

  return { archive, pack };
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function fetchAndCacheTileJsonTemplate(
  cacheName: string = LIVE_TILE_CACHE_NAME,
  signal?: AbortSignal,
): Promise<{ tileUrlTemplate: string; minzoom: number; maxzoom: number } | null> {
  try {
    const res = await fetchWithTimeout(OPENFREEMAP_TILEJSON_URL, TILE_TIMEOUT_MS, signal);
    if (res.ok) {
      const json = (await res.clone().json()) as {
        tiles?: string[];
        minzoom?: number;
        maxzoom?: number;
      };
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(cacheName);
          await cache.put(OPENFREEMAP_TILEJSON_URL, res.clone());
        } catch {
          // Ignore quota errors
        }
      }
      const firstTile = json.tiles?.[0];
      if (typeof firstTile === 'string' && firstTile.includes('{z}')) {
        return {
          tileUrlTemplate: firstTile,
          minzoom: typeof json.minzoom === 'number' ? json.minzoom : 0,
          maxzoom: typeof json.maxzoom === 'number' ? json.maxzoom : 14,
        };
      }
    }
  } catch {
    // Fall back to cached TileJSON
  }

  if (typeof caches !== 'undefined') {
    try {
      const cached = await caches.match(OPENFREEMAP_TILEJSON_URL);
      if (cached) {
        const json = (await cached.json()) as {
          tiles?: string[];
          minzoom?: number;
          maxzoom?: number;
        };
        const firstTile = json.tiles?.[0];
        if (typeof firstTile === 'string' && firstTile.includes('{z}')) {
          return {
            tileUrlTemplate: firstTile,
            minzoom: typeof json.minzoom === 'number' ? json.minzoom : 0,
            maxzoom: typeof json.maxzoom === 'number' ? json.maxzoom : 14,
          };
        }
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

export async function downloadOfflineRegionPack(
  opts: DownloadRegionOptions,
  onProgress: (p: OfflineDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<OfflineRegionPack> {
  if (typeof caches === 'undefined') {
    throw new Error('Cache API is unavailable in this browser context');
  }

  const packId = `${opts.kind}-${Date.now()}`;
  const cacheName = `${PACK_CACHE_PREFIX}${packId}`;
  const cache = await caches.open(cacheName);

  onProgress({ done: 0, total: 1, bytes: 0, phase: 'metadata' });

  const tileInfo = await fetchAndCacheTileJsonTemplate(cacheName, signal);
  if (!tileInfo) {
    await caches.delete(cacheName);
    throw new Error('Failed to fetch OpenFreeMap TileJSON');
  }

  // Cache Cyrillic + Latin Noto Sans Regular glyphs so road labels work offline
  for (const range of OFFLINE_GLYPH_RANGES) {
    if (signal?.aborted) {
      await caches.delete(cacheName);
      throw new DOMException('Aborted', 'AbortError');
    }
    const glyphUrl = OPENFREEMAP_GLYPHS_URL.replace('{fontstack}', 'Noto Sans Regular').replace(
      '{range}',
      range,
    );
    try {
      const gRes = await fetchWithTimeout(glyphUrl, TILE_TIMEOUT_MS, signal);
      if (gRes.ok) {
        await cache.put(glyphUrl, gRes);
      }
    } catch {
      // Non-fatal
    }
  }

  const { tiles } =
    opts.kind === 'route' && opts.routeCoords && opts.routeCoords.length >= 2
      ? enumerateRouteCorridorTiles(
          opts.routeCoords,
          opts.bufferKm ?? 5,
          opts.minZoom,
          Math.min(opts.maxZoom, tileInfo.maxzoom),
          MAX_PACK_TILES,
        )
      : enumerateBboxTiles(
          opts.bbox,
          opts.minZoom,
          Math.min(opts.maxZoom, tileInfo.maxzoom),
          MAX_PACK_TILES,
        );

  const urls: string[] = tiles.map((tCoord) =>
    buildTileUrlFromTemplate(tileInfo.tileUrlTemplate, tCoord),
  );

  let done = 0;
  let downloadedCount = 0;
  let totalBytes = 0;
  let cursor = 0;

  onProgress({ done: 0, total: urls.length, bytes: 0, phase: 'tiles' });

  const worker = async () => {
    while (cursor < urls.length) {
      if (signal?.aborted) return;
      const idx = cursor++;
      const url = urls[idx];
      try {
        const res = await fetchWithTimeout(url, TILE_TIMEOUT_MS, signal);
        if (res.ok) {
          const buf = await res.clone().arrayBuffer();
          totalBytes += buf.byteLength;
          await cache.put(url, res);
          downloadedCount += 1;
        }
      } catch {
        // Individual missing/timed-out tile should not abort the whole region
      } finally {
        done += 1;
        if (done === urls.length || done % 4 === 0) {
          onProgress({ done, total: urls.length, bytes: totalBytes, phase: 'tiles' });
        }
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, Math.max(1, urls.length)) }, () => worker()),
  );

  if (signal?.aborted) {
    await caches.delete(cacheName);
    throw new DOMException('Aborted', 'AbortError');
  }

  // Also cache OSM road & hazard tiles along the route corridor for offline speed limits & signs
  if (opts.includeHazards !== false && opts.routeCoords && opts.routeCoords.length >= 2) {
    onProgress({ done, total: urls.length, bytes: totalBytes, phase: 'hazards' });
    const cum = buildRouteCumulativeDistances(opts.routeCoords);
    const totalLen = cum[cum.length - 1] ?? 0;
    const osmKeys = getRouteCorridorTileKeys(opts.routeCoords, cum, 0, Math.min(totalLen, 12_000));
    const missingOsm = osmKeys.filter((k) => !getCachedOsmTile(k)).slice(0, 8);
    await Promise.all(missingOsm.map((k) => fetchAndCacheOsmTile(k)));
  }

  const pack: OfflineRegionPack = {
    id: packId,
    name: opts.name.trim() || 'Регион',
    kind: opts.kind,
    bbox: opts.bbox,
    minZoom: opts.minZoom,
    maxZoom: Math.min(opts.maxZoom, tileInfo.maxzoom),
    tileCount: tiles.length,
    downloadedCount,
    bytes: totalBytes,
    createdAt: Date.now(),
  };

  const existing = loadOfflinePacks();
  saveOfflinePacks([pack, ...existing]);
  onProgress({ done: urls.length, total: urls.length, bytes: totalBytes, phase: 'done' });
  return pack;
}
