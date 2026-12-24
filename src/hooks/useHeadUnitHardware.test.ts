import { describe, expect, it } from 'vitest';
import type { GpsReading } from '../types/launcher';
import { normalizeGpsSpeedKmh, normalizeNativeGpsPatch } from './useHeadUnitHardware';

const BASE_GPS: GpsReading = {
  available: true,
  latitude: 55.75124,
  longitude: 37.61842,
  headingDeg: 180,
  altitudeM: 140,
  speedKmh: 20,
  accuracyM: 6,
  satellites: 11,
  error: null,
};

describe('normalizeNativeGpsPatch', () => {
  it('clears stale speedKmh and headingDeg when a new fix explicitly sends null', () => {
    const next = normalizeNativeGpsPatch(BASE_GPS, {
      available: true,
      latitude: 55.75125,
      longitude: 37.61843,
      speedKmh: null,
      headingDeg: null,
    });
    expect(next.speedKmh).toBeNull();
    expect(next.headingDeg).toBeNull();
    expect(next.latitude).toBe(55.75125);
  });

  it('clears stale speedKmh and headingDeg when a new fix omits motion fields', () => {
    const next = normalizeNativeGpsPatch(BASE_GPS, {
      available: true,
      latitude: 55.7513,
      longitude: 37.6185,
      accuracyM: 12,
    });
    expect(next.speedKmh).toBeNull();
    expect(next.headingDeg).toBeNull();
    expect(next.accuracyM).toBe(12);
  });

  it('preserves speedKmh on satellite-only updates without coordinates', () => {
    const next = normalizeNativeGpsPatch(BASE_GPS, { satellites: 14 });
    expect(next.speedKmh).toBe(20);
    expect(next.headingDeg).toBe(180);
    expect(next.satellites).toBe(14);
  });

  it('clears motion fields when GPS becomes unavailable', () => {
    const next = normalizeNativeGpsPatch(BASE_GPS, { available: false, error: 'Поиск спутников GPS...' });
    expect(next.available).toBe(false);
    expect(next.speedKmh).toBeNull();
    expect(next.headingDeg).toBeNull();
  });

  it('filters stationary GPS drift below 2 km/h to 0', () => {
    expect(normalizeGpsSpeedKmh(0)).toBe(0);
    expect(normalizeGpsSpeedKmh(1.6)).toBe(0);
    expect(normalizeGpsSpeedKmh(1.99)).toBe(0);
    expect(normalizeGpsSpeedKmh(2.0)).toBe(2);
    expect(normalizeGpsSpeedKmh(58.4)).toBe(58);
    expect(normalizeGpsSpeedKmh(-3)).toBeNull();
    expect(normalizeGpsSpeedKmh(Number.NaN)).toBeNull();
    expect(normalizeGpsSpeedKmh(null)).toBeNull();
  });
});
