import { hasLiveCacheStoragePressure, liveCacheEntryLimit } from './resourceBudget';
import { allowLiveCache, liveCacheHeaders, liveCacheFresh, validTileJson, usableCachedResponse } from './roadReadyCache';
import { deleteRoutingGraph } from '../navigation/graphStorage';
import { addProtocol, type RequestParameters } from 'maplibre-gl';
import { FileSource, PMTiles, Protocol } from 'pmtiles';
import { getRouteCorridorTileKeys, buildRouteCumulativeDistances, interpolatePointOnRoute } from './mapNavigation';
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

export type OfflinePackKind = 'area' | 'route' | 'pmtiles' | 'graph';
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
  truncated?: boolean;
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

  // Sample by distance, not by vertex count; even sparse long segments must be covered.
  const samples: [number, number][] = [coords[0]];
  const stepM = Math.max(500, bufferKm * 700);
  const cum = buildRouteCumulativeDistances(coords);
  let nextM = stepM;
  for (let i=1; i<coords.length && samples.length<30_000; i++) {
    const a=coords[i-1], b=coords[i], length=cum[i]-cum[i-1];
    if(length<=0)continue;
    while(nextM<cum[i] && samples.length<30_000){
      const f=(nextM-cum[i-1])/length;
      const delta=((b[1]-a[1]+540)%360)-180;
      samples.push([a[0]+(b[0]-a[0])*f, ((a[1]+delta*f+540)%360)-180]);
      nextM+=stepM;
    }
  }
  samples.push(coords[coords.length-1]);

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
  if (packId === 'routing-graph') await deleteRoutingGraph();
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
  const remotePmtilesOnly = loadOfflinePacks().filter((p) => p.kind === 'pmtiles' || p.kind === 'graph');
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

let liveWrites = 0;
let pruningLive = false;
export async function pruneLiveMapCache(maxEntries = liveCacheEntryLimit()): Promise<number> {
  if (typeof caches === 'undefined' || pruningLive) return 0;
  pruningLive = true;
  try {
    if (!(await caches.keys()).includes(LIVE_TILE_CACHE_NAME)) return 0;
    const cache = await caches.open(LIVE_TILE_CACHE_NAME);
    // Cache.keys preserves insertion order; metadata and fonts are kept.
    const tiles = (await cache.keys()).filter(request => !isTileJsonUrl(request.url) && !request.url.includes('/fonts/'));
    let removed = 0;
    for (const request of tiles.slice(0, Math.max(0, tiles.length-Math.min(maxEntries,liveCacheEntryLimit())))) {
      if (await cache.delete(request)) removed++;
    }
    return removed;
  } catch { return 0; }
  finally { pruningLive = false; }
}
function safeCachePutResponse(
  cacheName: string,
  url: string,
  body: ArrayBuffer | string,
  sourceHeaders: Headers,
): void {
  if (typeof caches === 'undefined' || (hasLiveCacheStoragePressure()&&cacheName===LIVE_TILE_CACHE_NAME)) return;
  const size=typeof body==='string'?body.length*2:body.byteLength;
  if(!allowLiveCache(sourceHeaders,size))return;
  const headers=liveCacheHeaders(sourceHeaders);
  const response = new Response(body, { status: 200, headers });
  void caches
    .open(cacheName)
    .then((cache) => cache.put(url, response))
    .then(() => { if (cacheName === LIVE_TILE_CACHE_NAME && ++liveWrites % 48 === 0) void pruneLiveMapCache(); })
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
      const signal=abortController.signal;
      // Never use unrelated application caches. Explicit packs survive live-cache trimming.
      let cachedData: ArrayBuffer | Record<string,unknown> | undefined;
      let fresh=false;
      if (typeof caches !== 'undefined') {
        try {
          const names=await caches.keys();
          for(const name of [LIVE_TILE_CACHE_NAME,...names.filter(n=>n.startsWith(PACK_CACHE_PREFIX))]){
            if(!names.includes(name))continue;
            const cache=await caches.open(name), response=await cache.match(realUrl);
            if(!response)continue;
            try{
              if(!usableCachedResponse(response))throw new Error('Invalid cached response');
              let value: ArrayBuffer | Record<string,unknown>;
              if(wantJson){
                const json:unknown=await response.json();
                if(!validTileJson(json))throw new Error('Invalid cached TileJSON');
                value=rewriteTileJsonTiles(json);
              }else{
                const buf=await response.arrayBuffer();
                if(!buf.byteLength||buf.byteLength>4*1024*1024)throw new Error('Invalid cached tile');
                value=buf;
              }
              const validFresh=name!==LIVE_TILE_CACHE_NAME||liveCacheFresh(response.headers);
              if(cachedData===undefined||validFresh){cachedData=value;fresh=validFresh;}
              if(fresh)break;
            }catch{if(name===LIVE_TILE_CACHE_NAME)await cache.delete(realUrl).catch(()=>false);}
          }
        }catch{/* Cache API may be unavailable on older WebViews. */}
      }
      if(signal.aborted)throw new DOMException('Aborted','AbortError');
      if(cachedData!==undefined&&(offline||fresh))return {data:cachedData};
      if(offline)throw new Error('Map resource not cached');
      try {
        const res = await fetchWithTimeout(realUrl, TILE_TIMEOUT_MS, signal);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if(signal.aborted)throw new DOMException('Aborted','AbortError');
        if (wantJson) {
          const text=await res.text();
          const json:unknown=JSON.parse(text);
          if(!validTileJson(json))throw new Error('Invalid TileJSON');
          if (res.status===200&&!signal.aborted) safeCachePutResponse(LIVE_TILE_CACHE_NAME,realUrl,text,res.headers);
          return {data:rewriteTileJsonTiles(json)};
        }
        const buf=await res.arrayBuffer();
        if(signal.aborted)throw new DOMException('Aborted','AbortError');
        // A successful zero-length vector tile can represent an empty area. Do not persist it.
        if (res.status===200&&allowLiveCache(res.headers,buf.byteLength)&&!hasLiveCacheStoragePressure()) {
          safeCachePutResponse(LIVE_TILE_CACHE_NAME,realUrl,buf.slice(0),res.headers);
        }
        return {data:buf};
      } catch (err) {
        if(signal.aborted)throw err;
        if(cachedData!==undefined)return {data:cachedData};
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
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  try {
    const result=await fetch(url, { signal: controller.signal });
    if(!result.ok)return result;
    // Include body consumption in the cancellation/timeout budget.
    const buffer=await result.arrayBuffer();
    if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
    const headers=new Headers(result.headers);
    headers.delete('content-encoding');headers.delete('content-length');
    return new Response(result.status===204||result.status===205?null:buffer,{status:result.status,headers});
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function fetchAndCacheTileJsonTemplate(
  cacheName: string = LIVE_TILE_CACHE_NAME,
  signal?: AbortSignal,
): Promise<{ tileUrlTemplate: string; minzoom: number; maxzoom: number } | null> {
  if(signal?.aborted)return null;
  const parse=async(response:Response)=>{
    if(!response.ok)return null;
    const json:unknown=await response.json();
    if(!validTileJson(json))return null;
    const minzoom=typeof json.minzoom==='number'&&Number.isFinite(json.minzoom)?Math.max(0,Math.min(14,json.minzoom)):0;
    const maxzoom=typeof json.maxzoom==='number'&&Number.isFinite(json.maxzoom)?Math.max(minzoom,Math.min(14,json.maxzoom)):14;
    return {tileUrlTemplate:(json.tiles as string[])[0],minzoom,maxzoom};
  };
  let fallback:Awaited<ReturnType<typeof parse>>=null;
  if(typeof caches!=='undefined'){
    try{
      const names=await caches.keys();
      for(const name of [cacheName,LIVE_TILE_CACHE_NAME,...names.filter(k=>k.startsWith(PACK_CACHE_PREFIX))]){
        if(!names.includes(name))continue;
        const cache=await caches.open(name), response=await cache.match(OPENFREEMAP_TILEJSON_URL);
        if(!response||!usableCachedResponse(response))continue;
        try{
          const info=await parse(response);
          if(!info){if(name===LIVE_TILE_CACHE_NAME)await cache.delete(OPENFREEMAP_TILEJSON_URL);continue;}
          fallback??=info;
          if(!signal?.aborted&&(isBrowserOffline()||name!==LIVE_TILE_CACHE_NAME||liveCacheFresh(response.headers)))return info;
        }catch{if(name===LIVE_TILE_CACHE_NAME)await cache.delete(OPENFREEMAP_TILEJSON_URL).catch(()=>false);}
      }
    }catch{/* unavailable storage */}
  }
  if(signal?.aborted)return null;
  if(isBrowserOffline())return fallback;
  try {
    const res = await fetchWithTimeout(OPENFREEMAP_TILEJSON_URL, TILE_TIMEOUT_MS, signal);
    if (res.ok) {
      const text=await res.text();
      const info=await parse(new Response(text,{headers:res.headers}));
      if(info&&!signal?.aborted){
        if(typeof caches!=='undefined'&&allowLiveCache(res.headers,text.length*2)&&!(cacheName===LIVE_TILE_CACHE_NAME&&hasLiveCacheStoragePressure())){
          try{const cache=await caches.open(cacheName);await cache.put(OPENFREEMAP_TILEJSON_URL,new Response(text,{headers:liveCacheHeaders(res.headers)}));}catch{/* storage unavailable */}
        }
        return info;
      }
    }
  }catch{/* use validated cached TileJSON */}
  return signal?.aborted?null:fallback;
}

// FNV-1a over the exact URL list: repeat download of the same pack resumes instead of duplicating storage.
function packKey(kind:string, urls:string[]):string {
  let hash=2166136261;
  for(const url of urls)for(let i=0;i<url.length;i++)hash=Math.imul(hash^url.charCodeAt(i),16777619);
  return `${kind}-v2-${(hash>>>0).toString(16)}-${urls.length}`;
}
export async function downloadOfflineRegionPack(
  opts: DownloadRegionOptions,
  onProgress: (p: OfflineDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<OfflineRegionPack> {
  if(typeof caches==='undefined')throw new Error('Cache API unavailable');
  onProgress({done:0,total:1,bytes:0,phase:'metadata'});
  const tileInfo=await fetchAndCacheTileJsonTemplate(LIVE_TILE_CACHE_NAME,signal);
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(!tileInfo)throw new Error('Failed to fetch OpenFreeMap TileJSON');
  const maxZoom=Math.min(opts.maxZoom,tileInfo.maxzoom);
  const {tiles,truncated}=opts.kind==='route'&&opts.routeCoords&&opts.routeCoords.length>=2
    ?enumerateRouteCorridorTiles(opts.routeCoords,opts.bufferKm??5,opts.minZoom,maxZoom,MAX_PACK_TILES)
    :enumerateBboxTiles(opts.bbox,opts.minZoom,maxZoom,MAX_PACK_TILES);
  const urls=tiles.map(tile=>buildTileUrlFromTemplate(tileInfo.tileUrlTemplate,tile));
  if(!urls.length)throw new Error('Empty tile selection');
  const packId=packKey(opts.kind,urls);
  const cache=await caches.open(PACK_CACHE_PREFIX+packId);
  const previous=loadOfflinePacks().find(p=>p.id===packId);
  let done=0,downloadedCount=0,totalBytes=0,cursor=0;
  const available=new Set((await cache.keys()).map(r=>r.url));
  const remaining=urls.filter(url=>!available.has(url)).length;
  const storage=await getOfflineStorageEstimate();
  if(storage?.quotaBytes && remaining && storage.quotaBytes-storage.usageBytes<estimatePackSizeBytes(remaining)){
    throw new Error('Not enough storage for estimated offline tiles');
  }
  const pack=():OfflineRegionPack=>({id:packId,name:opts.name.trim()||'Регион',kind:opts.kind,bbox:opts.bbox,minZoom:opts.minZoom,maxZoom,tileCount:tiles.length,downloadedCount,bytes:totalBytes,createdAt:previous?.createdAt??Date.now(),truncated});
  const checkpoint=()=>saveOfflinePacks([pack(),...loadOfflinePacks().filter(p=>p.id!==packId)]);
  // Keep metadata and glyphs with the pack, not only the volatile live cache.
  const json=await caches.match(OPENFREEMAP_TILEJSON_URL);
  if(json&&usableCachedResponse(json))try{if(validTileJson(await json.clone().json()))await cache.put(OPENFREEMAP_TILEJSON_URL,json);}catch{/* corrupted metadata */}
  for(const range of OFFLINE_GLYPH_RANGES){
    if(signal?.aborted)break;
    const url=OPENFREEMAP_GLYPHS_URL.replace('{fontstack}','Noto Sans Regular').replace('{range}',range);
    try{if(!await cache.match(url)){const res=await fetchWithTimeout(url,TILE_TIMEOUT_MS,signal);if(res.ok){const body=await res.arrayBuffer();if(allowLiveCache(res.headers,body.byteLength))await cache.put(url,new Response(body,{headers:liveCacheHeaders(res.headers)}));}}}catch{/* non-fatal */}
  }
  onProgress({done:0,total:urls.length,bytes:0,phase:'tiles'});
  const worker=async()=>{
    while(cursor<urls.length&&!signal?.aborted){
      const url=urls[cursor++];
      try{
        const saved=await cache.match(url);
        if(saved?.ok){
          const buf=await saved.arrayBuffer();
          if(buf.byteLength){totalBytes+=buf.byteLength;downloadedCount++;continue;}
          await cache.delete(url);
        }
        const res=await fetchWithTimeout(url,TILE_TIMEOUT_MS,signal);
        if(res.ok){const buf=await res.arrayBuffer();if(allowLiveCache(res.headers,buf.byteLength)){await cache.put(url,new Response(buf,{headers:liveCacheHeaders(res.headers)}));totalBytes+=buf.byteLength;downloadedCount++;}}
      }catch{/* failed tiles remain pending and can be resumed */}
      finally{done++;if(done===urls.length||done%4===0)onProgress({done,total:urls.length,bytes:totalBytes,phase:'tiles'});if(done%24===0)checkpoint();}
    }
  };
  await Promise.all(Array.from({length:Math.min(DOWNLOAD_CONCURRENCY,urls.length)},()=>worker()));
  // On cancellation, count cached tiles not yet visited so the manifest remains accurate.
  if(signal?.aborted){
    for(let i=cursor;i<urls.length;i++){try{const saved=await cache.match(urls[i]);if(saved?.ok){const size=(await saved.arrayBuffer()).byteLength;if(size){totalBytes+=size;downloadedCount++;}}}catch{/* cache read failed */}}
  }
  checkpoint();
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(opts.includeHazards!==false&&opts.routeCoords&&opts.routeCoords.length>=2){
    onProgress({done,total:urls.length,bytes:totalBytes,phase:'hazards'});
    const cum=buildRouteCumulativeDistances(opts.routeCoords), length=cum[cum.length-1]??0;
    const osmKeys=getRouteCorridorTileKeys(opts.routeCoords,cum,0,Math.min(length,12_000));
    await Promise.all(osmKeys.filter(k=>!getCachedOsmTile(k)).slice(0,8).map(k=>fetchAndCacheOsmTile(k)));
  }
  onProgress({done:urls.length,total:urls.length,bytes:totalBytes,phase:'done'});
  return pack();
}

/** Budgeted upcoming-route warmup, not a region download. Only the live cache
 * is written, existing manually downloaded packs are left alone. */
export function upcomingRouteTiles(coords:[number,number][], cum:number[], progressM:number, maxZoom:number):TileCoord[] {
  if (coords.length<2 || cum.length!==coords.length || !Number.isFinite(progressM)) return [];
  const z=Math.min(14, Math.max(0, Math.floor(maxZoom)));
  const end=Math.min(cum[cum.length-1],Math.max(0,progressM)+15_000);
  const tiles=new Map<string,TileCoord>();
  for (let d=Math.max(0,progressM);d<=end && tiles.size<12;d+=800) {
    const [lat,lon]=interpolatePointOnRoute(coords,cum,d);
    const tile={z,...latLngToTileXY(lat,lon,z)};
    tiles.set(`${tile.z}/${tile.x}/${tile.y}`,tile);
  }
  return [...tiles.values()];
}
export async function prefetchRouteAhead(coords:[number,number][], cum:number[], progressM:number, signal:AbortSignal):Promise<number> {
  if (signal.aborted || typeof caches==='undefined' || isBrowserOffline() || hasLiveCacheStoragePressure()) return 0;
  const connection=(navigator as Navigator & {connection?:{saveData?:boolean;type?:string}}).connection;
  if (connection?.saveData || connection?.type==='cellular') return 0;
  try {
    const quota=await getOfflineStorageEstimate();
    if (quota?.quotaBytes && quota.quotaBytes-quota.usageBytes<64*1024*1024) return 0;
    const info=await fetchAndCacheTileJsonTemplate(LIVE_TILE_CACHE_NAME,signal);
    if (!info || signal.aborted) return 0;
    const tileUrls=upcomingRouteTiles(coords,cum,progressM,info.maxzoom).map(tile=>buildTileUrlFromTemplate(info.tileUrlTemplate,tile));
    const cache=await caches.open(LIVE_TILE_CACHE_NAME);
    let saved=0, bytes=0;
    for (const url of tileUrls) {
      if (signal.aborted || isBrowserOffline() || hasLiveCacheStoragePressure() || bytes>=3*1024*1024) break;
      if (!url.startsWith('https://tiles.openfreemap.org/')) continue;
      const cached=await cache.match(url);if(cached&&usableCachedResponse(cached)&&liveCacheFresh(cached.headers))continue;
      const response=await fetchWithTimeout(url,5000,signal);
      if (!response.ok || signal.aborted) break; // don't hammer a failed or rate-limited endpoint
      const body=await response.arrayBuffer();
      if (signal.aborted || !body.byteLength || bytes+body.byteLength>3*1024*1024) break;
      if(!allowLiveCache(response.headers,body.byteLength))continue;
      await cache.put(url,new Response(body,{headers:liveCacheHeaders(response.headers)}));
      bytes+=body.byteLength; saved++;
      await new Promise<void>(resolve=>setTimeout(resolve,500));
    }
    await pruneLiveMapCache();
    return saved;
  } catch { return 0; }
}
