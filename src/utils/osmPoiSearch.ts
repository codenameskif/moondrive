import type { OsmNearbyPoi, OsmPoiKind } from '../types/launcher';
import { fetchWithResilience } from './httpClient';
import { t } from './i18n';
import { haversineDistanceMeters, OVERPASS_ENDPOINTS } from './osmRoadData';

const POI_CELL_STEP_DEG = 0.04;
const POI_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const POI_CACHE_PREFIX = 'moondrive_osm_poi_v1:';
const POI_COOLDOWN_MS = 45_000;
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
function rememberBounded<K,V>(cache:Map<K,V>,key:K,value:V,max=32){cache.delete(key);cache.set(key,value);while(cache.size>max)cache.delete(cache.keys().next().value!);}
function pruneStoredCells(storage:Storage,prefix:string,max:number){
  const valid:Array<{key:string;at:number}>=[];
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);if(!key?.startsWith(prefix))continue;
    try{const v=JSON.parse(storage.getItem(key)??'null');valid.push({key,at:Number.isFinite(v?.fetchedAt)?v.fetchedAt:0});}catch{valid.push({key,at:0});}
  }
  valid.sort((a,b)=>b.at-a.at).slice(max).forEach(row=>storage.removeItem(row.key));
}
function validPoiPoint(item:{lat:number;lon:number}):boolean{return Number.isFinite(item.lat)&&Math.abs(item.lat)<=90&&Number.isFinite(item.lon)&&Math.abs(item.lon)<=180;}

export interface OsmRawPoi {
  id: string;
  kind: OsmPoiKind;
  name: string;
  brand: string | null;
  lat: number;
  lon: number;
  openingHours: string | null;
  is24h: boolean;
}

interface OsmPoiCacheCell {
  key: string;
  fetchedAt: number;
  centerLat: number;
  centerLon: number;
  items: OsmRawPoi[];
}

interface OverpassPoiElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

const memoryPoiCache = new Map<string, OsmPoiCacheCell>();
const inFlightPoiFetches = new Map<string, Promise<OsmPoiCacheCell | null>>();
const failedPoiCooldown = new Map<string, number>();

export function getOsmPoiCellKey(lat: number, lon: number): string {
  const latIdx = Math.floor(lat / POI_CELL_STEP_DEG);
  const lonIdx = Math.floor(lon / POI_CELL_STEP_DEG);
  return `${(latIdx * POI_CELL_STEP_DEG).toFixed(2)}:${(lonIdx * POI_CELL_STEP_DEG).toFixed(2)}`;
}

export function buildOverpassPoiQuery(lat: number, lon: number, radiusM: number = 12000): string {
  const latStr = lat.toFixed(5);
  const lonStr = lon.toFixed(5);
  return [
    '[out:json][timeout:12];',
    '(',
    `nwr["amenity"="fuel"](around:${radiusM},${latStr},${lonStr});`,
    `nwr["shop"~"^(car_repair|tyres)$"](around:${radiusM},${latStr},${lonStr});`,
    `nwr["amenity"="car_repair"](around:${radiusM},${latStr},${lonStr});`,
    `nwr["highway"~"^(rest_area|services)$"](around:${radiusM},${latStr},${lonStr});`,
    ');',
    'out center tags;',
  ].join('');
}

function resolvePoiName(kind: OsmPoiKind, tags: Record<string, string>): { name: string; brand: string | null } {
  const rawName = tags.name?.trim() || null;
  const brand = tags.brand?.trim() || tags.operator?.trim() || null;

  if (kind === 'fuel') {
    if (rawName && brand && !rawName.toLowerCase().includes(brand.toLowerCase())) {
      return { name: `${brand} · ${rawName}`, brand };
    }
    return { name: rawName || brand || t('АЗС'), brand };
  }

  if (kind === 'repair') {
    const fallback = tags.shop === 'tyres' ? t('Шиномонтаж') : t('Автосервис');
    return { name: rawName || brand || fallback, brand };
  }

  const restFallback = tags.highway === 'services' ? t('Зона сервиса') : t('Зона отдыха');
  return { name: rawName || brand || restFallback, brand };
}

export function parseOverpassPoiElements(elements: OverpassPoiElement[] | undefined): OsmRawPoi[] {
  if (!Array.isArray(elements)) return [];
  const rawList: OsmRawPoi[] = [];

  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;
    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lon = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      continue;
    }

    let kind: OsmPoiKind | null = null;
    if (tags.amenity === 'fuel') {
      kind = 'fuel';
    } else if (tags.amenity === 'car_repair' || tags.shop === 'car_repair' || tags.shop === 'tyres') {
      kind = 'repair';
    } else if (tags.highway === 'rest_area' || tags.highway === 'services') {
      kind = 'rest';
    }
    if (!kind) continue;

    const { name, brand } = resolvePoiName(kind, tags);
    const openingHours = tags.opening_hours?.trim() || null;
    const is24h = Boolean(openingHours && /24\/7|24 hours/i.test(openingHours));
    const roundedLat = Math.round(lat * 1e5) / 1e5;
    const roundedLon = Math.round(lon * 1e5) / 1e5;
    const id = `${kind}:${el.type ?? 'n'}:${el.id ?? `${roundedLat},${roundedLon}`}`;

    // Deduplicate nearby node+way duplicates of the same station
    const duplicate = rawList.some(
      (existing) =>
        existing.kind === kind &&
        haversineDistanceMeters(existing.lat, existing.lon, roundedLat, roundedLon) < 75,
    );
    if (duplicate) continue;

    rawList.push({
      id,
      kind,
      name,
      brand,
      lat: roundedLat,
      lon: roundedLon,
      openingHours,
      is24h,
    });
  }

  return rawList;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore
  }
  return null;
}

export function getCachedOsmPoiCell(
  lat: number,
  lon: number,
  nowMs: number = Date.now(),
): OsmPoiCacheCell | null {
  const key = getOsmPoiCellKey(lat, lon);
  const mem = memoryPoiCache.get(key);
  if (mem) {
    if (nowMs >= mem.fetchedAt && nowMs - mem.fetchedAt <= POI_CACHE_TTL_MS) return mem;
    memoryPoiCache.delete(key);
  }

  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${POI_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OsmPoiCacheCell;
    if (!parsed || parsed.key !== key || !Array.isArray(parsed.items)) return null;
    if (!Number.isFinite(parsed.fetchedAt)||nowMs<parsed.fetchedAt||nowMs - parsed.fetchedAt > POI_CACHE_TTL_MS) {
      storage.removeItem(`${POI_CACHE_PREFIX}${key}`);
      return null;
    }
    parsed.items=parsed.items.filter(item=>item&&validPoiPoint(item)&&typeof item.name==='string'&&typeof item.id==='string').slice(0,500);
    rememberBounded(memoryPoiCache,key,parsed);
    return parsed;
  } catch {
    return null;
  }
}

function saveOsmPoiCell(cell: OsmPoiCacheCell): void {
  rememberBounded(memoryPoiCache,cell.key,cell);
  const storage = getStorage();
  if (!storage) return;
  try {
    // Keep at most 8 POI cells in localStorage
    const poiKeys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(POI_CACHE_PREFIX)) {
        poiKeys.push(k);
      }
    }
    if (poiKeys.length >= 8) {
      for (const oldKey of poiKeys.slice(0, poiKeys.length - 7)) {
        if (oldKey !== `${POI_CACHE_PREFIX}${cell.key}`) {
          storage.removeItem(oldKey);
        }
      }
    }
    storage.setItem(`${POI_CACHE_PREFIX}${cell.key}`, JSON.stringify(cell));
  } catch {
    // Memory cache keeps data for current session
  }
}

export async function fetchNearbyOsmPois(
  lat: number,
  lon: number,
  forceRefresh: boolean = false,
): Promise<OsmPoiCacheCell | null> {
  const key = getOsmPoiCellKey(lat, lon);
  if (!forceRefresh || offline()) {
    const cached = getCachedOsmPoiCell(lat, lon);
    if (cached) return cached;
  }

  if(offline())return null;
  const existing = inFlightPoiFetches.get(key);
  if (existing) return existing;

  const failedAt = failedPoiCooldown.get(key);
  if (!forceRefresh && failedAt && Date.now() - failedAt < POI_COOLDOWN_MS) {
    return null;
  }

  const query = buildOverpassPoiQuery(lat, lon, 12000);
  const promise = (async (): Promise<OsmPoiCacheCell | null> => {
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
        if (!response.ok) continue;
        const json = (await response.json()) as { elements?: OverpassPoiElement[] };
        const items = parseOverpassPoiElements(json.elements).filter(validPoiPoint).slice(0,500);
        const cell: OsmPoiCacheCell = {
          key,
          fetchedAt: Date.now(),
          centerLat: lat,
          centerLon: lon,
          items,
        };
        saveOsmPoiCell(cell);
        failedPoiCooldown.delete(key);
        return cell;
      } catch {
        // Try next mirror
      }
    }
    rememberBounded(failedPoiCooldown,key,Date.now(),64);
    return null;
  })().finally(() => {
    inFlightPoiFetches.delete(key);
  });

  inFlightPoiFetches.set(key, promise);
  return promise;
}

export function rankNearbyPois(
  items: OsmRawPoi[],
  lat: number,
  lon: number,
  kind: OsmPoiKind,
  limit: number = 3,
): OsmNearbyPoi[] {
  return items
    .filter((item) => item.kind === kind)
    .map((item) => ({
      id: item.id,
      kind: item.kind,
      name: item.name,
      brand: item.brand,
      lat: item.lat,
      lon: item.lon,
      distanceM: Math.round(haversineDistanceMeters(lat, lon, item.lat, item.lon)),
      openingHours: item.openingHours,
      is24h: item.is24h,
    }))
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, limit);
}

export function formatPoiDistance(distanceM: number): string {
  if (!Number.isFinite(distanceM) || distanceM < 0) return '—';
  if (distanceM < 1000) {
    return t('{} м', Math.max(50, Math.round(distanceM / 50) * 50));
  }
  const km = distanceM / 1000;
  return t('{} км', km >= 10 ? Math.round(km) : km.toFixed(1));
}

export type MapQuickPoiKind =
  | 'fuel'
  | 'repair'
  | 'parking'
  | 'car_wash'
  | 'tyres'
  | 'pharmacy'
  | 'hospital';

export interface QuickMapPoiResult {
  id: string;
  kind: MapQuickPoiKind;
  name: string;
  lat: number;
  lon: number;
  distanceM: number;
  is24h: boolean;
}

const QUICK_POI_CACHE_PREFIX = 'moondrive_osm_qpoi_v1:';
const quickPoiMemoryCache = new Map<string, { fetchedAt: number; items: QuickMapPoiResult[] }>();
const quickPoiInFlight = new Map<string, Promise<QuickMapPoiResult[]>>();

export function buildQuickPoiOverpassQuery(
  lat: number,
  lon: number,
  kind: Exclude<MapQuickPoiKind, 'fuel' | 'repair'>,
  radiusM: number = 8000,
): string {
  const latStr = lat.toFixed(5);
  const lonStr = lon.toFixed(5);
  const selector =
    kind === 'parking'
      ? `nwr["amenity"="parking"]["access"!="private"](around:${radiusM},${latStr},${lonStr});`
      : kind === 'car_wash'
        ? `nwr["amenity"="car_wash"](around:${radiusM},${latStr},${lonStr});`
        : kind === 'pharmacy'
          ? `nwr["amenity"="pharmacy"](around:${radiusM},${latStr},${lonStr});`
          : kind === 'hospital'
            ? `nwr["amenity"~"^(hospital|clinic)$"](around:${radiusM},${latStr},${lonStr});`
            : `nwr["shop"="tyres"](around:${radiusM},${latStr},${lonStr});`;
  return `[out:json][timeout:12];(${selector});out center tags;`;
}

export function parseQuickPoiElements(
  elements: OverpassPoiElement[] | undefined,
  kind: Exclude<MapQuickPoiKind, 'fuel' | 'repair'>,
  originLat: number,
  originLon: number,
  limit: number = 12,
): QuickMapPoiResult[] {
  if (!Array.isArray(elements)) return [];
  const results: QuickMapPoiResult[] = [];

  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;
    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lon = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      continue;
    }

    if (kind === 'parking') {
      if (tags.amenity !== 'parking') continue;
      if (tags.access === 'private' || tags.access === 'no') continue;
    } else if (kind === 'car_wash') {
      if (tags.amenity !== 'car_wash') continue;
    } else if (kind === 'pharmacy') {
      if (tags.amenity !== 'pharmacy') continue;
    } else if (kind === 'hospital') {
      if (tags.amenity !== 'hospital' && tags.amenity !== 'clinic') continue;
    } else if (kind === 'tyres') {
      if (tags.shop !== 'tyres') continue;
    }

    const roundedLat = Math.round(lat * 1e5) / 1e5;
    const roundedLon = Math.round(lon * 1e5) / 1e5;
    if (
      results.some(
        (existing) => haversineDistanceMeters(existing.lat, existing.lon, roundedLat, roundedLon) < 50,
      )
    ) {
      continue;
    }

    const rawName = tags.name?.trim() || null;
    const brand = tags.brand?.trim() || tags.operator?.trim() || null;
    const fallback =
      kind === 'parking'
        ? tags.parking === 'underground'
          ? t('Подземная парковка')
          : t('Парковка')
        : kind === 'car_wash'
          ? t('Автомойка')
          : kind === 'pharmacy'
            ? t('Аптека')
            : kind === 'hospital'
              ? t('Больница')
              : t('Шиномонтаж');
    const name = rawName || brand || fallback;
    const openingHours = tags.opening_hours?.trim() || null;
    const is24h = Boolean(openingHours && /24\/7|24 hours/i.test(openingHours));
    const distanceM = Math.round(haversineDistanceMeters(originLat, originLon, roundedLat, roundedLon));

    results.push({
      id: `${kind}:${el.type ?? 'n'}:${el.id ?? `${roundedLat},${roundedLon}`}`,
      kind,
      name,
      lat: roundedLat,
      lon: roundedLon,
      distanceM,
      is24h,
    });
  }

  return results.sort((a, b) => a.distanceM - b.distanceM).slice(0, limit);
}

export async function fetchQuickMapPois(
  lat: number,
  lon: number,
  kind: Exclude<MapQuickPoiKind, 'fuel' | 'repair'>,
  radiusM: number = 8000,
): Promise<QuickMapPoiResult[]> {
  const cellKey = `${kind}:${getOsmPoiCellKey(lat, lon)}`;
  const nowMs = Date.now();
  const mem = quickPoiMemoryCache.get(cellKey);
  if (mem && nowMs >= mem.fetchedAt && nowMs - mem.fetchedAt <= POI_CACHE_TTL_MS) {
    return mem.items
      .map((item) => ({
        ...item,
        distanceM: Math.round(haversineDistanceMeters(lat, lon, item.lat, item.lon)),
      }))
      .sort((a, b) => a.distanceM - b.distanceM);
  }

  const storage = getStorage();
  if (storage) {
    try {
      const raw = storage.getItem(`${QUICK_POI_CACHE_PREFIX}${cellKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { fetchedAt: number; items: QuickMapPoiResult[] };
        if (parsed && Array.isArray(parsed.items) && Number.isFinite(parsed.fetchedAt) && nowMs >= parsed.fetchedAt && nowMs - parsed.fetchedAt <= POI_CACHE_TTL_MS) {
          parsed.items=parsed.items.filter(item=>item&&validPoiPoint(item)&&typeof item.name==='string'&&typeof item.id==='string').slice(0,40);
          rememberBounded(quickPoiMemoryCache,cellKey,parsed);
          return parsed.items
            .map((item) => ({
              ...item,
              distanceM: Math.round(haversineDistanceMeters(lat, lon, item.lat, item.lon)),
            }))
            .sort((a, b) => a.distanceM - b.distanceM);
        }
      }
    } catch {
      // Ignore cache read errors
    }
  }

  if(offline())return [];
  const existing = quickPoiInFlight.get(cellKey);
  if (existing) return existing;

  const query = buildQuickPoiOverpassQuery(lat, lon, kind, radiusM);
  const promise = (async (): Promise<QuickMapPoiResult[]> => {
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
        if (!response.ok) continue;
        const json = (await response.json()) as { elements?: OverpassPoiElement[] };
        const items = parseQuickPoiElements(json.elements, kind, lat, lon, 12);
        const payload = { fetchedAt: Date.now(), items };
        rememberBounded(quickPoiMemoryCache,cellKey,payload);
        if (storage) {
          try {
            storage.setItem(`${QUICK_POI_CACHE_PREFIX}${cellKey}`, JSON.stringify(payload));
            pruneStoredCells(storage,QUICK_POI_CACHE_PREFIX,32);
          } catch {
            // Memory cache remains active
          }
        }
        return items;
      } catch {
        // Try next Overpass mirror
      }
    }
    return [];
  })().finally(() => {
    quickPoiInFlight.delete(cellKey);
  });

  quickPoiInFlight.set(cellKey, promise);
  return promise;
}

