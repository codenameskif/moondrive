import type { GpsReading } from '../types/launcher';
import { haversineDistanceMeters } from '../utils/osmRoadData';

export function validCoordinate(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
export function usableFix(gps: GpsReading): boolean {
  return gps.available && validCoordinate(gps.latitude, gps.longitude) &&
    (gps.fixAgeMs === undefined || (Number.isFinite(gps.fixAgeMs) && gps.fixAgeMs >= 0 && gps.fixAgeMs < 15_000)) &&
    (gps.accuracyM === null || (gps.accuracyM >= 0 && gps.accuracyM <= 65));
}
export interface PositionFilter {
  accepted: GpsReading | null;
  acceptedAt: number;
  pending: GpsReading | null;
  pendingAt: number;
}
export const EMPTY_POSITION: PositionFilter = { accepted: null, acceptedAt: 0, pending: null, pendingAt: 0 };
export function filterPosition(state: PositionFilter, gps: GpsReading, now: number): { state: PositionFilter; fix: GpsReading } {
  const unavailable = { ...gps, available: false };
  if (!usableFix(gps)) return { state, fix: unavailable };
  const prev = state.accepted;
  const lastAt = state.acceptedAt;
  if (prev && now - lastAt < 30_000) {
    const d = haversineDistanceMeters(prev.latitude!, prev.longitude!, gps.latitude!, gps.longitude!);
    const elapsed = Math.max(1, (now - lastAt) / 1000);
    // Reject a teleport, but recover when a second independent fix confirms the new position.
    const maxDistance = Math.max(110, elapsed * 75 + (gps.accuracyM ?? 15) + (prev.accuracyM ?? 15));
    if (d > maxDistance) {
      const pending = state.pending;
      const independent = !pending || gps.latitude!==pending.latitude || gps.longitude!==pending.longitude || gps.fixAgeMs===undefined || pending.fixAgeMs===undefined || gps.fixAgeMs<=pending.fixAgeMs;
      const confirmed = pending && independent && now - state.pendingAt >= 500 && now - state.pendingAt < 15_000 &&
        haversineDistanceMeters(pending.latitude!, pending.longitude!, gps.latitude!, gps.longitude!) < 100;
      if (!confirmed) return { state: !independent ? state : { ...state, pending: gps, pendingAt: now }, fix: unavailable };
    }
    // Do not move the map around a stationary vehicle because of GPS noise.
    if ((gps.speedKmh ?? Infinity) < 2 && (prev.speedKmh ?? Infinity) < 2 &&
        d <= Math.min(15, Math.max(3, gps.accuracyM ?? 5))) {
      const fix = { ...gps, latitude: prev.latitude, longitude: prev.longitude };
      return { state: { accepted: fix, acceptedAt: now, pending: null, pendingAt: 0 }, fix };
    }
  }
  return { state: { accepted: gps, acceptedAt: now, pending: null, pendingAt: 0 }, fix: gps };
}
