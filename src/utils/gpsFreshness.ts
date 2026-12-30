/** Match the Android motion fix limit. Position can outlive motion briefly. */
export const GPS_MOTION_MAX_AGE_MS = 15_000;
export const GPS_POSITION_MAX_AGE_MS = 30_000;

export interface GpsFreshness {
  motionUntil: number;
  positionUntil: number;
}

export function hasValidGpsCoordinates(patch: {latitude?: number | null; longitude?: number | null}): boolean {
  return typeof patch.latitude === 'number' && Number.isFinite(patch.latitude) &&
    Math.abs(patch.latitude) <= 90 &&
    typeof patch.longitude === 'number' && Number.isFinite(patch.longitude) &&
    Math.abs(patch.longitude) <= 180;
}

/** A satellite/status-only update cannot revive an expired location. */
export function updateGpsFreshness(
  previous: GpsFreshness | null,
  patch: {available?: boolean; latitude?: number | null; longitude?: number | null; fixAgeMs?: number},
  now: number,
): GpsFreshness | null {
  if (patch.available === false) return null;
  if (!hasValidGpsCoordinates(patch)) return previous;
  const age = patch.fixAgeMs === undefined ? 0 :
    Number.isFinite(patch.fixAgeMs) && patch.fixAgeMs >= 0 ? patch.fixAgeMs : GPS_POSITION_MAX_AGE_MS + 1;
  return {
    motionUntil: now - age + GPS_MOTION_MAX_AGE_MS,
    positionUntil: now - age + GPS_POSITION_MAX_AGE_MS,
  };
}
