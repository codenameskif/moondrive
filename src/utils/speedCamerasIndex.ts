import { createKvStore } from './idbStore';
import {
  haversineDistanceMeters,
  notifyOsmCacheUpdated,
  type OsmHazardPoint,
} from './osmRoadData';

const HCAM_MAGIC = 0x4843414d; // "HCAM"
const HCAM_VERSION = 1;
const HCAM_HEADER_BYTES = 9;
const HCAM_RECORD_BYTES = 11; // int32 deltaLat + int32 lon + int16 dir + uint8 what
const CACHE_KEY = 'speed_cameras_world_v1';
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface SpeedCamerasIndex {
  count: number;
  /** Sorted ascending latitudes in 1/100000 degree. */
  latE5: Int32Array;
  /** Longitudes in 1/100000 degree. */
  lonE5: Int32Array;
  /** Camera facing direction in degrees (0..359), or -1 if unknown. */
  dir: Int16Array;
  /** 1 = red-light enforcement camera, 0 = speed camera. */
  what: Uint8Array;
  redLightCount: number;
  directedCount: number;
}

export interface SpeedCamerasStats {
  loaded: boolean;
  count: number;
  redLightCount: number;
  directedCount: number;
  version: number;
  updatedAt: number | null;
}

interface StoredCameraPayload {
  savedAt: number;
  bytes: ArrayBuffer;
  sourceUrl?: string;
}

const camStore = createKvStore({ dbName: 'moondrive_speed_cams_v1', storeName: 'bin' });

let activeIndex: SpeedCamerasIndex | null = null;
let indexVersion = 0;
let indexUpdatedAt: number | null = null;
let inFlightLoad: Promise<boolean> | null = null;

function isGzipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/**
 * Resolves the bundled same-origin URL for `cameras-world.bin.gz` safely
 * across root web hosting, subpaths, and Android WebView assets.
 */
export function getDefaultSpeedCamerasUrl(): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}data/cameras-world.bin.gz`;
}

/**
 * Parses an unpacked Horizon `HCAM` v1 binary buffer into compact typed arrays:
 * - `[0..3]` ASCII `"HCAM"`
 * - `[4]` version byte (`1`)
 * - `[5..8]` big-endian int32 count `N`
 * - `N` big-endian int32 delta-encoded latitudes (1e-5 deg)
 * - `N` big-endian int32 longitudes (1e-5 deg)
 * - `N` big-endian int16 directions (-1 unknown, 0..359 deg)
 * - `N` uint8 flags (`1` = red-light camera)
 */
export function parseSpeedCamerasBinary(raw: Uint8Array): SpeedCamerasIndex {
  if (raw.byteLength < HCAM_HEADER_BYTES) {
    throw new Error('Speed camera binary is too short');
  }
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const magic = view.getUint32(0, false);
  const version = view.getUint8(4);
  if (magic !== HCAM_MAGIC || version !== HCAM_VERSION) {
    throw new Error('Invalid speed camera binary header');
  }

  const count = view.getInt32(5, false);
  if (count < 0 || raw.byteLength !== HCAM_HEADER_BYTES + count * HCAM_RECORD_BYTES) {
    throw new Error('Speed camera binary length mismatch');
  }

  const latE5 = new Int32Array(count);
  const lonE5 = new Int32Array(count);
  const dir = new Int16Array(count);
  const what = new Uint8Array(count);

  let offset = HCAM_HEADER_BYTES;
  let runningLat = 0;
  for (let i = 0; i < count; i += 1) {
    runningLat += view.getInt32(offset, false);
    latE5[i] = runningLat;
    offset += 4;
  }
  for (let i = 0; i < count; i += 1) {
    lonE5[i] = view.getInt32(offset, false);
    offset += 4;
  }
  let directedCount = 0;
  for (let i = 0; i < count; i += 1) {
    const d = view.getInt16(offset, false);
    dir[i] = d;
    if (d >= 0) directedCount += 1;
    offset += 2;
  }
  let redLightCount = 0;
  for (let i = 0; i < count; i += 1) {
    const w = view.getUint8(offset);
    what[i] = w;
    if (w === 1) redLightCount += 1;
    offset += 1;
  }

  return {
    count,
    latE5,
    lonE5,
    dir,
    what,
    redLightCount,
    directedCount,
  };
}

/**
 * Encodes a list of camera entries into `HCAM` v1 binary format (sorted south-to-north).
 */
export function encodeSpeedCamerasBinary(
  entries: Array<{ lat: number; lon: number; directionDeg?: number; isRedLight?: boolean }>,
): Uint8Array {
  const sorted = entries
    .map((e) => ({
      latE5: Math.round(e.lat * 1e5),
      lonE5: Math.round(e.lon * 1e5),
      dir:
        typeof e.directionDeg === 'number' && Number.isFinite(e.directionDeg)
          ? ((Math.round(e.directionDeg) % 360) + 360) % 360
          : -1,
      what: e.isRedLight ? 1 : 0,
    }))
    .sort((a, b) => a.latE5 - b.latE5 || a.lonE5 - b.lonE5);

  const count = sorted.length;
  const out = new Uint8Array(HCAM_HEADER_BYTES + count * HCAM_RECORD_BYTES);
  const view = new DataView(out.buffer);
  view.setUint32(0, HCAM_MAGIC, false);
  view.setUint8(4, HCAM_VERSION);
  view.setInt32(5, count, false);

  let offset = HCAM_HEADER_BYTES;
  let prevLat = 0;
  for (let i = 0; i < count; i += 1) {
    view.setInt32(offset, sorted[i].latE5 - prevLat, false);
    prevLat = sorted[i].latE5;
    offset += 4;
  }
  for (let i = 0; i < count; i += 1) {
    view.setInt32(offset, sorted[i].lonE5, false);
    offset += 4;
  }
  for (let i = 0; i < count; i += 1) {
    view.setInt16(offset, sorted[i].dir, false);
    offset += 2;
  }
  for (let i = 0; i < count; i += 1) {
    view.setUint8(offset, sorted[i].what);
    offset += 1;
  }
  return out;
}

/**
 * Decompresses gzip bytes via the native Web Streams `DecompressionStream`.
 * If the server already transparently inflated `.gz` (first 4 bytes are `HCAM`),
 * returns the bytes unchanged.
 */
export async function decompressSpeedCamerasPayload(input: Uint8Array): Promise<Uint8Array> {
  if (!isGzipBytes(input)) {
    return input;
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this runtime');
  }
  const stream = new Blob([input as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/** For unit tests and explicit preloading. */
export function setSpeedCamerasIndex(index: SpeedCamerasIndex | null, updatedAt: number | null = Date.now()): void {
  activeIndex = index;
  indexUpdatedAt = index ? updatedAt : null;
  indexVersion += 1;
  notifyOsmCacheUpdated();
}

export function isSpeedCamerasLoaded(): boolean {
  return activeIndex !== null && activeIndex.count > 0;
}

export function getSpeedCamerasVersion(): number {
  return indexVersion;
}

export function getSpeedCamerasStats(): SpeedCamerasStats {
  if (!activeIndex) {
    return {
      loaded: false,
      count: 0,
      redLightCount: 0,
      directedCount: 0,
      version: indexVersion,
      updatedAt: indexUpdatedAt,
    };
  }
  return {
    loaded: true,
    count: activeIndex.count,
    redLightCount: activeIndex.redLightCount,
    directedCount: activeIndex.directedCount,
    version: indexVersion,
    updatedAt: indexUpdatedAt,
  };
}

/**
 * Queries all cameras inside a geographic bounding box in O(log N + K) time.
 * Uses binary search over sorted delta-decoded `latE5`.
 */
export function querySpeedCamerasInBox(
  south: number,
  west: number,
  north: number,
  east: number,
  limit = 600,
): OsmHazardPoint[] {
  const idx = activeIndex;
  if (!idx || idx.count === 0) return [];
  return queryIndexInBox(idx, south, west, north, east, limit);
}

export function queryIndexInBox(
  idx: SpeedCamerasIndex,
  south: number,
  west: number,
  north: number,
  east: number,
  limit = 600,
): OsmHazardPoint[] {
  const fromLat = Math.floor(south * 1e5);
  const toLat = Math.ceil(north * 1e5);
  const fromLon = Math.floor(west * 1e5);
  const toLon = Math.ceil(east * 1e5);

  const lats = idx.latE5;
  const lons = idx.lonE5;
  const dirs = idx.dir;
  const whats = idx.what;

  let lo = 0;
  let hi = idx.count;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lats[mid] < fromLat) lo = mid + 1;
    else hi = mid;
  }

  const out: OsmHazardPoint[] = [];
  for (let i = lo; i < idx.count && lats[i] <= toLat; i += 1) {
    const lon = lons[i];
    if (lon < fromLon || lon > toLon) continue;
    const lat = lats[i] / 1e5;
    const lng = lon / 1e5;
    const isRedLight = whats[i] === 1;
    const direction = dirs[i];
    out.push({
      id: `hcam:${lats[i]}:${lon}`,
      kind: 'camera',
      lat,
      lon: lng,
      maxspeed: null,
      name: isRedLight ? 'Камера красного света' : null,
      ...(direction >= 0 ? { directionDeg: direction } : {}),
      ...(isRedLight ? { isRedLight: true } : {}),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Queries all cameras within `radiusM` metres of `(lat, lon)`.
 */
export function querySpeedCamerasNear(
  lat: number,
  lon: number,
  radiusM: number,
  limit = 300,
): OsmHazardPoint[] {
  if (!activeIndex || activeIndex.count === 0 || !Number.isFinite(radiusM) || radiusM <= 0) {
    return [];
  }
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLat = radiusM / 111_320;
  const dLon = dLat / cosLat;
  const candidates = queryIndexInBox(
    activeIndex,
    lat - dLat,
    lon - dLon,
    lat + dLat,
    lon + dLon,
    limit * 2,
  );
  const out: OsmHazardPoint[] = [];
  for (const cam of candidates) {
    if (haversineDistanceMeters(lat, lon, cam.lat, cam.lon) <= radiusM) {
      out.push(cam);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/**
 * Deduplicates cameras from the local binary index against Overpass-cached cameras
 * so identical cameras never double up; keeps richer Overpass records (`maxspeed`/`name`).
 */
export function mergeUniqueCameras(
  existingHazards: OsmHazardPoint[],
  indexCameras: OsmHazardPoint[],
  dedupMeters = 22,
): OsmHazardPoint[] {
  if (indexCameras.length === 0) return existingHazards;
  const existingCams = existingHazards.filter((h) => h.kind === 'camera').sort((a,b)=>a.lat-b.lat);
  if (existingCams.length === 0) return [...indexCameras, ...existingHazards];

  const latTol = dedupMeters / 111_320;
  const extra: OsmHazardPoint[] = [];

  for (const cam of indexCameras) {
    const cosLat = Math.max(0.2, Math.cos((cam.lat * Math.PI) / 180));
    const lonTol = latTol / cosLat;
    let duplicate = false;
    // Binary search by latitude, then examine only the small local strip.
    let lo=0,hi=existingCams.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(existingCams[mid].lat<cam.lat-latTol)lo=mid+1;else hi=mid;}
    for (let i = lo; i < existingCams.length && existingCams[i].lat<=cam.lat+latTol; i += 1) {
      const ex = existingCams[i];
      if (Math.abs(ex.lat - cam.lat) <= latTol && Math.abs(ex.lon - cam.lon) <= lonTol) {
        if (haversineDistanceMeters(ex.lat, ex.lon, cam.lat, cam.lon) <= dedupMeters) {
          // Enrich the Overpass record with binary index red-light/direction metadata if missing
          if (cam.isRedLight && !ex.isRedLight) ex.isRedLight = true;
          if (cam.directionDeg !== undefined && ex.directionDeg === undefined) {
            ex.directionDeg = cam.directionDeg;
          }
          duplicate = true;
          break;
        }
      }
    }
    if (!duplicate) {
      extra.push(cam);
    }
  }

  return extra.length > 0 ? [...existingHazards, ...extra] : existingHazards;
}

/**
 * Loads the compressed `HCAM` v1 speed camera database:
 * 1) Reads from IndexedDB if cached and fresh (< 14 days).
 * 2) Otherwise fetches the bundled same-origin `data/cameras-world.bin.gz` (zero CORS).
 * 3) Optionally fetches from an explicit remote URL if configured via `urlOverride` or `VITE_SPEED_CAMS_URL`.
 * Leaves any already loaded index intact if refresh fails.
 */
export async function loadSpeedCamerasIndex(options?: {
  forceRefresh?: boolean;
  url?: string;
}): Promise<boolean> {
  if (activeIndex && !options?.forceRefresh) return true;
  if (inFlightLoad) return inFlightLoad;

  const task = (async (): Promise<boolean> => {
    const envUrl =
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.VITE_SPEED_CAMS_URL === 'string' &&
      import.meta.env.VITE_SPEED_CAMS_URL.trim()
        ? import.meta.env.VITE_SPEED_CAMS_URL.trim()
        : undefined;
    const targetUrl = options?.url ?? envUrl ?? getDefaultSpeedCamerasUrl();

    // 1) Try IndexedDB cache first
    if (!options?.forceRefresh) {
      try {
        const cached = await camStore.get<StoredCameraPayload>(CACHE_KEY);
        if (cached && cached.bytes && Date.now() - cached.savedAt < CACHE_TTL_MS) {
          const raw = await decompressSpeedCamerasPayload(new Uint8Array(cached.bytes));
          const parsed = parseSpeedCamerasBinary(raw);
          if (parsed.count > 0) {
            activeIndex = parsed;
            indexUpdatedAt = cached.savedAt;
            indexVersion += 1;
            notifyOsmCacheUpdated();
            return true;
          }
        }
      } catch {
        // Fall through to fresh fetch
      }
    }

    // 2) Fetch bundled same-origin binary (or configured URL)
    try {
      const init: RequestInit = { cache: options?.forceRefresh ? 'reload' : 'default' };
      let res = await fetch(targetUrl, init).catch(() => null);
      // Сборка Android распаковывает .gz-ассеты и убирает расширение: в APK лежит cameras-world.bin
      if (!res?.ok && targetUrl.endsWith('.gz')) {
        res = await fetch(targetUrl.slice(0, -'.gz'.length), init);
      }
      if (!res?.ok) return activeIndex !== null;
      const buf = await res.arrayBuffer();
      const rawBytes = new Uint8Array(buf);
      const unpacked = await decompressSpeedCamerasPayload(rawBytes);
      const parsed = parseSpeedCamerasBinary(unpacked);
      if (parsed.count === 0) return false;

      const savedAt = Date.now();
      activeIndex = parsed;
      indexUpdatedAt = savedAt;
      indexVersion += 1;
      notifyOsmCacheUpdated();

      // Persist raw downloaded payload (compressed if gzipped) for offline reuse
      void camStore.set<StoredCameraPayload>(CACHE_KEY, {
        savedAt,
        bytes: buf,
        sourceUrl: targetUrl,
      });
      return true;
    } catch {
      return activeIndex !== null;
    } finally {
      inFlightLoad = null;
    }
  })();

  inFlightLoad = task;
  return task;
}
