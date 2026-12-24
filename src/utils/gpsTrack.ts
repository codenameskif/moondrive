import { t } from './i18n';
import { isIndexedDbAvailable } from './idbStore';
import { deleteMapCache, getMapCache, hasNativeSqliteBridge, putMapCache } from './localDb';

export interface GpsTrackPoint {
  lat: number;
  lng: number;
  speedKmh: number;
  timestamp: number;
}

export interface AppendGpsTrackOptions {
  /** Skip tiny GPS jitter smaller than this distance (meters). */
  minDistanceMeters?: number;
  /** Reset track when position jumps farther than this distance (meters). */
  maxJumpMeters?: number;
  /** Maximum number of points retained in memory. */
  maxPoints?: number;
}

export interface GeoJsonLineStringFeature {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
}

const DEFAULT_MIN_DISTANCE_M = 6;
const DEFAULT_MAX_JUMP_M = 2500;
const DEFAULT_MAX_POINTS = 600;
const MAX_GRADIENT_STOPS = 64;
const GPS_TRACK_STORAGE_KEY = 'moondrive:gps-track:v1';
const GPS_TRACK_DB_KEY = 'gps:track:v1';
const GPS_TRACK_DB_KIND = 'gps_track';
const GPS_TRACK_MAX_AGE_MS = 6 * 60 * 60 * 1000;

let cachedGpsTrack: GpsTrackPoint[] | null = null;

function shouldUseLocalDb(): boolean {
  return hasNativeSqliteBridge() || isIndexedDbAvailable();
}

function validateTrackPoints(raw: unknown): GpsTrackPoint[] {
  if (!Array.isArray(raw)) return [];
  const valid: GpsTrackPoint[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item.lat === 'number' &&
      typeof item.lng === 'number' &&
      typeof item.speedKmh === 'number' &&
      typeof item.timestamp === 'number' &&
      Number.isFinite(item.lat) &&
      Number.isFinite(item.lng) &&
      Number.isFinite(item.speedKmh) &&
      Number.isFinite(item.timestamp) &&
      item.lat >= -90 &&
      item.lat <= 90 &&
      item.lng >= -180 &&
      item.lng <= 180
    ) {
      valid.push({
        lat: item.lat,
        lng: item.lng,
        speedKmh: Math.max(0, item.speedKmh),
        timestamp: item.timestamp,
      });
    }
  }
  return valid;
}

function removeLegacyGpsTrack(): void {
  try {
    localStorage.removeItem(GPS_TRACK_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface SpeedColorStop {
  speedKmh: number;
  color: Rgb;
}

const DARK_SPEED_STOPS: SpeedColorStop[] = [
  { speedKmh: 0, color: { r: 56, g: 189, b: 248 } },   // #38bdf8 sky-400
  { speedKmh: 30, color: { r: 52, g: 211, b: 153 } },  // #34d399 emerald-400
  { speedKmh: 60, color: { r: 163, g: 230, b: 53 } },  // #a3e635 lime-400
  { speedKmh: 90, color: { r: 245, g: 158, b: 11 } },  // #f59e0b amber-500
  { speedKmh: 120, color: { r: 239, g: 68, b: 68 } },  // #ef4444 red-500
];

const LIGHT_SPEED_STOPS: SpeedColorStop[] = [
  { speedKmh: 0, color: { r: 2, g: 132, b: 199 } },    // #0284c7 sky-600
  { speedKmh: 30, color: { r: 5, g: 150, b: 105 } },   // #059669 emerald-600
  { speedKmh: 60, color: { r: 101, g: 163, b: 13 } },  // #65a30d lime-600
  { speedKmh: 90, color: { r: 217, g: 119, b: 6 } },   // #d97706 amber-600
  { speedKmh: 120, color: { r: 220, g: 38, b: 38 } },  // #dc2626 red-600
];

function toHexByte(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, '0');
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) *
      Math.cos(lat2 * toRad) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function normalizeBearingDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

export function headingToCardinal(headingDeg: number): string {
  const norm = normalizeBearingDeg(headingDeg);
  const idx = Math.round(norm / 45) % 8;
  switch (idx) {
    case 0:
      return t('С', { ctx: 'compass' });
    case 1:
      return t('СВ', { ctx: 'compass' });
    case 2:
      return t('В', { ctx: 'compass' });
    case 3:
      return t('ЮВ', { ctx: 'compass' });
    case 4:
      return t('Ю', { ctx: 'compass' });
    case 5:
      return t('ЮЗ', { ctx: 'compass' });
    case 6:
      return t('З', { ctx: 'compass' });
    default:
      return t('СЗ', { ctx: 'compass' });
  }
}

export function speedToTrackColor(speedKmh: number, isDark: boolean): string {
  const stops = isDark ? DARK_SPEED_STOPS : LIGHT_SPEED_STOPS;
  const speed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  if (speed <= stops[0].speedKmh) {
    const c = stops[0].color;
    return `#${toHexByte(c.r)}${toHexByte(c.g)}${toHexByte(c.b)}`;
  }
  const last = stops[stops.length - 1];
  if (speed >= last.speedKmh) {
    return `#${toHexByte(last.color.r)}${toHexByte(last.color.g)}${toHexByte(last.color.b)}`;
  }
  for (let i = 1; i < stops.length; i += 1) {
    const prev = stops[i - 1];
    const curr = stops[i];
    if (speed <= curr.speedKmh) {
      const ratio = (speed - prev.speedKmh) / (curr.speedKmh - prev.speedKmh);
      const r = prev.color.r + (curr.color.r - prev.color.r) * ratio;
      const g = prev.color.g + (curr.color.g - prev.color.g) * ratio;
      const b = prev.color.b + (curr.color.b - prev.color.b) * ratio;
      return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
    }
  }
  return `#${toHexByte(last.color.r)}${toHexByte(last.color.g)}${toHexByte(last.color.b)}`;
}

export function appendGpsTrackPoint(
  track: GpsTrackPoint[],
  next: GpsTrackPoint,
  options: AppendGpsTrackOptions = {},
): GpsTrackPoint[] {
  if (
    !Number.isFinite(next.lat) ||
    !Number.isFinite(next.lng) ||
    next.lat < -90 ||
    next.lat > 90 ||
    next.lng < -180 ||
    next.lng > 180
  ) {
    return track;
  }

  const sanitized: GpsTrackPoint = {
    lat: next.lat,
    lng: next.lng,
    speedKmh: Number.isFinite(next.speedKmh) ? Math.max(0, next.speedKmh) : 0,
    timestamp: Number.isFinite(next.timestamp) ? next.timestamp : Date.now(),
  };

  if (track.length === 0) {
    return [sanitized];
  }

  const minDistanceM = options.minDistanceMeters ?? DEFAULT_MIN_DISTANCE_M;
  const maxJumpM = options.maxJumpMeters ?? DEFAULT_MAX_JUMP_M;
  const maxPoints = Math.max(2, options.maxPoints ?? DEFAULT_MAX_POINTS);

  const prev = track[track.length - 1];
  const dist = haversineMeters(prev.lat, prev.lng, sanitized.lat, sanitized.lng);

  if (dist > maxJumpM) {
    return [sanitized];
  }
  if (dist < minDistanceM) {
    return track;
  }

  const updated = [...track, sanitized];
  if (updated.length > maxPoints) {
    return updated.slice(updated.length - maxPoints);
  }
  return updated;
}

function filterDistinctTrackPoints(track: GpsTrackPoint[]): {
  points: GpsTrackPoint[];
  cumulative: number[];
  total: number;
} {
  if (track.length === 0) {
    return { points: [], cumulative: [], total: 0 };
  }
  const points: GpsTrackPoint[] = [track[0]];
  const cumulative: number[] = [0];
  let total = 0;

  for (let i = 1; i < track.length; i += 1) {
    const prev = points[points.length - 1];
    const curr = track[i];
    const d = haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    if (d <= 0.01) continue;
    total += d;
    points.push(curr);
    cumulative.push(total);
  }

  return { points, cumulative, total };
}

export function buildGpsTrackGeoJson(track: GpsTrackPoint[]): GeoJsonLineStringFeature {
  const { points } = filterDistinctTrackPoints(track);
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates:
        points.length >= 2 ? points.map((p) => [p.lng, p.lat] as [number, number]) : [],
    },
  };
}

/**
 * Builds a MapLibre `line-gradient` expression with strictly ascending
 * `line-progress` stops reflecting the speed at each vertex of the GPS track.
 */
export function buildGpsTrackLineGradient(
  track: GpsTrackPoint[],
  isDark: boolean,
): (string | number | string[])[] {
  const { points, cumulative, total } = filterDistinctTrackPoints(track);

  if (points.length < 2 || total <= 0) {
    const fallback = speedToTrackColor(points[0]?.speedKmh ?? 0, isDark);
    return ['interpolate', ['linear'], ['line-progress'], 0, fallback, 1, fallback];
  }

  const indices: number[] = [];
  if (points.length <= MAX_GRADIENT_STOPS) {
    for (let i = 0; i < points.length; i += 1) indices.push(i);
  } else {
    const step = (points.length - 1) / (MAX_GRADIENT_STOPS - 1);
    let lastIdx = -1;
    for (let i = 0; i < MAX_GRADIENT_STOPS; i += 1) {
      const idx = i === MAX_GRADIENT_STOPS - 1 ? points.length - 1 : Math.round(i * step);
      if (idx > lastIdx) {
        indices.push(idx);
        lastIdx = idx;
      }
    }
  }

  const expr: (string | number | string[])[] = ['interpolate', ['linear'], ['line-progress']];
  let prevProgress = -1;

  for (let k = 0; k < indices.length; k += 1) {
    const idx = indices[k];
    let progress = k === 0 ? 0 : k === indices.length - 1 ? 1 : cumulative[idx] / total;
    if (progress <= prevProgress) {
      if (k === indices.length - 1) {
        // Ensure final stop stays 1 and strictly greater than the previous stop
        if (expr.length >= 5) {
          expr.splice(expr.length - 2, 2);
        }
        progress = 1;
      } else {
        continue;
      }
    }
    if (progress >= 1 && k < indices.length - 1) {
      continue;
    }
    expr.push(Number(progress.toFixed(6)), speedToTrackColor(points[idx].speedKmh, isDark));
    prevProgress = progress;
  }

  // Guarantee at least 2 stops (0 and 1)
  if (expr.length < 7) {
    const startColor = speedToTrackColor(points[0].speedKmh, isDark);
    const endColor = speedToTrackColor(points[points.length - 1].speedKmh, isDark);
    return ['interpolate', ['linear'], ['line-progress'], 0, startColor, 1, endColor];
  }

  return expr;
}

export function setCachedGpsTrack(track: GpsTrackPoint[]): void {
  cachedGpsTrack = track;
}

export function saveGpsTrack(track: GpsTrackPoint[]): void {
  const capped =
    track.length > DEFAULT_MAX_POINTS ? track.slice(track.length - DEFAULT_MAX_POINTS) : track;
  cachedGpsTrack = capped;

  if (shouldUseLocalDb()) {
    removeLegacyGpsTrack();
    if (capped.length === 0) {
      void deleteMapCache(GPS_TRACK_DB_KEY);
    } else {
      void putMapCache(GPS_TRACK_DB_KEY, GPS_TRACK_DB_KIND, capped, GPS_TRACK_MAX_AGE_MS);
    }
    return;
  }

  try {
    if (capped.length === 0) {
      localStorage.removeItem(GPS_TRACK_STORAGE_KEY);
      return;
    }
    localStorage.setItem(GPS_TRACK_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function loadGpsTrack(nowMs: number = Date.now()): GpsTrackPoint[] {
  if (cachedGpsTrack !== null) {
    const last = cachedGpsTrack[cachedGpsTrack.length - 1];
    if (!last || nowMs - last.timestamp <= GPS_TRACK_MAX_AGE_MS) {
      return cachedGpsTrack;
    }
    cachedGpsTrack = [];
    removeLegacyGpsTrack();
    if (shouldUseLocalDb()) {
      void deleteMapCache(GPS_TRACK_DB_KEY);
    }
    return [];
  }

  try {
    const raw = localStorage.getItem(GPS_TRACK_STORAGE_KEY);
    if (!raw) return [];
    const valid = validateTrackPoints(JSON.parse(raw));
    if (valid.length === 0) return [];
    const last = valid[valid.length - 1];
    if (nowMs - last.timestamp > GPS_TRACK_MAX_AGE_MS) {
      removeLegacyGpsTrack();
      cachedGpsTrack = [];
      return [];
    }

    const capped =
      valid.length > DEFAULT_MAX_POINTS ? valid.slice(valid.length - DEFAULT_MAX_POINTS) : valid;
    cachedGpsTrack = capped;
    return capped;
  } catch {
    return [];
  }
}

/**
 * Hydrates the GPS track from native SQLite / IndexedDB and migrates any legacy localStorage copy.
 */
export async function hydrateGpsTrackFromLocalDb(
  nowMs: number = Date.now(),
): Promise<GpsTrackPoint[]> {
  try {
    const fromDb = await getMapCache<unknown>(GPS_TRACK_DB_KEY);
    const validDb = validateTrackPoints(fromDb);
    if (validDb.length > 0) {
      const last = validDb[validDb.length - 1];
      if (nowMs - last.timestamp <= GPS_TRACK_MAX_AGE_MS) {
        const capped =
          validDb.length > DEFAULT_MAX_POINTS
            ? validDb.slice(validDb.length - DEFAULT_MAX_POINTS)
            : validDb;
        cachedGpsTrack = capped;
        removeLegacyGpsTrack();
        return capped;
      }
      await deleteMapCache(GPS_TRACK_DB_KEY);
      removeLegacyGpsTrack();
      cachedGpsTrack = [];
      return [];
    }

    // One-time migration from legacy localStorage key
    const legacyRaw = (() => {
      try {
        return localStorage.getItem(GPS_TRACK_STORAGE_KEY);
      } catch {
        return null;
      }
    })();
    if (!legacyRaw) return cachedGpsTrack ?? [];

    const legacyValid = validateTrackPoints(JSON.parse(legacyRaw));
    removeLegacyGpsTrack();
    if (legacyValid.length === 0) return cachedGpsTrack ?? [];

    const last = legacyValid[legacyValid.length - 1];
    if (nowMs - last.timestamp > GPS_TRACK_MAX_AGE_MS) {
      cachedGpsTrack = [];
      return [];
    }

    const capped =
      legacyValid.length > DEFAULT_MAX_POINTS
        ? legacyValid.slice(legacyValid.length - DEFAULT_MAX_POINTS)
        : legacyValid;
    cachedGpsTrack = capped;
    await putMapCache(GPS_TRACK_DB_KEY, GPS_TRACK_DB_KIND, capped, GPS_TRACK_MAX_AGE_MS);
    return capped;
  } catch {
    return cachedGpsTrack ?? [];
  }
}

export function clearGpsTrack(): void {
  cachedGpsTrack = [];
  removeLegacyGpsTrack();
  if (shouldUseLocalDb()) {
    void deleteMapCache(GPS_TRACK_DB_KEY);
  }
}

