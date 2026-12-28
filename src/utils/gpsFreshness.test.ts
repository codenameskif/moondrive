import { describe, expect, it } from 'vitest';
import { hasValidGpsCoordinates, updateGpsFreshness } from './gpsFreshness';

describe('GPS fix freshness', () => {
  it('expires motion and position independently using original fix age', () => {
    const fix = { available: true, latitude: 0, longitude: 45, fixAgeMs: 5000 };
    const first = updateGpsFreshness(null, fix, 100_000);
    expect(first).toEqual({ motionUntil: 110_000, positionUntil: 125_000 });
    expect(updateGpsFreshness(first, {...fix, fixAgeMs: 12000}, 107_000)).toEqual(first);
  });
  it('does not renew a fix with a status-only event, or revive a disabled fix', () => {
    const first = updateGpsFreshness(null, {latitude: 45, longitude: 5}, 1000);
    expect(updateGpsFreshness(first, {available:true}, 15000)).toBe(first);
    expect(updateGpsFreshness(first, {available:false}, 15000)).toBeNull();
    expect(updateGpsFreshness(null, {available:true}, 25000)).toBeNull();
  });
  it('rejects invalid/partial coordinates while allowing the equator and prime meridian', () => {
    expect(hasValidGpsCoordinates({latitude: 0, longitude: 0})).toBe(true);
    expect(hasValidGpsCoordinates({latitude: 91, longitude: 12})).toBe(false);
    expect(hasValidGpsCoordinates({latitude: 45, longitude: 181})).toBe(false);
    expect(hasValidGpsCoordinates({latitude: NaN, longitude: 1})).toBe(false);
    expect(hasValidGpsCoordinates({latitude: 45})).toBe(false);
  });
});
