import { haversineDistanceMeters } from './osmRoadData';
import { t } from './i18n';

export const PARKING_STORAGE_KEY = 'moondrive_parking_v1';
export const PARKING_CHANGED_EVENT = 'moondrive:parking-changed';

export const PARKING_DURATION_PRESETS_MIN = [15, 30, 60, 120, 180] as const;

export interface ParkingSpot {
  parkedAt: number;
  automatic?: boolean;
  note: string;
  paidMinutes: number | null;
  lat: number | null;
  lng: number | null;
  streetLabel: string | null;
}

export interface ParkingTimerStatus {
  elapsedMs: number;
  remainingMs: number | null;
  totalMs: number | null;
  progressPct: number | null;
  isWarning: boolean;
  isExpired: boolean;
}

const MAX_NOTE_LENGTH = 120;
const WARNING_THRESHOLD_MS = 10 * 60 * 1000;

export function sanitizeParkingSpot(raw: unknown): ParkingSpot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const parkedAt =
    typeof obj.parkedAt === 'number' && Number.isFinite(obj.parkedAt) && obj.parkedAt > 0
      ? obj.parkedAt
      : null;
  if (parkedAt === null) return null;

  const note = typeof obj.note === 'string' ? obj.note.slice(0, MAX_NOTE_LENGTH) : '';
  const paidMinutes =
    typeof obj.paidMinutes === 'number' &&
    Number.isFinite(obj.paidMinutes) &&
    obj.paidMinutes >= 5 &&
    obj.paidMinutes <= 24 * 60
      ? Math.round(obj.paidMinutes)
      : null;
  const lat =
    typeof obj.lat === 'number' && Number.isFinite(obj.lat) && Math.abs(obj.lat) <= 90
      ? obj.lat
      : null;
  const lng =
    typeof obj.lng === 'number' && Number.isFinite(obj.lng) && Math.abs(obj.lng) <= 180
      ? obj.lng
      : null;
  const streetLabel =
    typeof obj.streetLabel === 'string' && obj.streetLabel.trim().length > 0
      ? obj.streetLabel.trim().slice(0, 80)
      : null;

  return {
    parkedAt,
    ...(obj.automatic===true?{automatic:true}:{}),
    note,
    paidMinutes,
    lat: lat !== null && lng !== null ? lat : null,
    lng: lat !== null && lng !== null ? lng : null,
    streetLabel,
  };
}

export function loadParkingSpot(): ParkingSpot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PARKING_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeParkingSpot(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveParkingSpot(spot: ParkingSpot): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PARKING_STORAGE_KEY, JSON.stringify(spot));
    window.dispatchEvent(new Event(PARKING_CHANGED_EVENT));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearParkingSpot(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(PARKING_STORAGE_KEY);
    window.dispatchEvent(new Event(PARKING_CHANGED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function getParkingExpiryKey(spot: ParkingSpot | null): string | null {
  if (!spot || spot.paidMinutes === null) return null;
  return `${spot.parkedAt}:${spot.paidMinutes}`;
}

export function computeParkingTimerStatus(spot: ParkingSpot, nowMs: number): ParkingTimerStatus {
  const elapsedMs = Math.max(0, nowMs - spot.parkedAt);
  if (spot.paidMinutes === null) {
    return {
      elapsedMs,
      remainingMs: null,
      totalMs: null,
      progressPct: null,
      isWarning: false,
      isExpired: false,
    };
  }
  const totalMs = spot.paidMinutes * 60 * 1000;
  const remainingMs = totalMs - elapsedMs;
  const isExpired = remainingMs <= 0;
  const isWarning = !isExpired && remainingMs <= WARNING_THRESHOLD_MS;
  const progressPct = Math.max(0, Math.min(100, (elapsedMs / totalMs) * 100));
  return {
    elapsedMs,
    remainingMs,
    totalMs,
    progressPct,
    isWarning,
    isExpired,
  };
}

export function formatParkingDuration(ms: number): string {
  const absSec = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const hours = Math.floor(absSec / 3600);
  const minutes = Math.floor((absSec % 3600) / 60);
  const seconds = absSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatParkingDistanceToSpot(
  spot: ParkingSpot,
  currentLat: number | null,
  currentLng: number | null,
): string | null {
  if (
    spot.lat === null ||
    spot.lng === null ||
    currentLat === null ||
    currentLng === null ||
    !Number.isFinite(currentLat) ||
    !Number.isFinite(currentLng)
  ) {
    return null;
  }
  const meters = haversineDistanceMeters(currentLat, currentLng, spot.lat, spot.lng);
  if (!Number.isFinite(meters)) return null;
  if (meters < 1000) {
    return t('{} м', Math.round(meters));
  }
  return t('{} км', (meters / 1000).toFixed(1));
}

export function formatParkingPresetLabel(minutes: number): string {
  if (minutes < 60) {
    return t('{} мин', minutes);
  }
  const hours = minutes / 60;
  if (Number.isInteger(hours)) {
    return t('{} ч', hours);
  }
  return t('{} мин', minutes);
}
