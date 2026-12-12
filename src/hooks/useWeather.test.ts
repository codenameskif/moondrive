import { describe, expect, it } from 'vitest';
import {
  GPS_WEATHER_REFETCH_DISTANCE_KM,
  MIN_GPS_REFETCH_INTERVAL_MS,
  haversineDistanceKm,
  shouldTriggerAutoGpsWeatherFetch,
} from './useWeather';

describe('useWeather GPS throttling', () => {
  it('computes haversine distance accurately', () => {
    expect(haversineDistanceKm(43.23895, 76.88971, 43.23895, 76.88971)).toBeCloseTo(0, 6);
    const oneDegLatKm = haversineDistanceKm(43, 76, 44, 76);
    expect(oneDegLatKm).toBeGreaterThan(110);
    expect(oneDegLatKm).toBeLessThan(112);
  });

  it('ignores all GPS updates when city is selected manually', () => {
    for (let i = 0; i < 40; i++) {
      expect(
        shouldTriggerAutoGpsWeatherFetch({
          online: true,
          hasSavedLocation: true,
          gpsAvailable: true,
          latitude: 43.23895 + i * 0.05,
          longitude: 76.88971 + i * 0.05,
          lastFetchedSource: 'saved',
          lastFetchedCoords: { latitude: 55.7558, longitude: 37.6173 },
          lastAttemptAtMs: 0,
          nowMs: 1_000_000 + i * 60_000,
        }),
      ).toBe(false);
    }
  });

  it('triggers only once on first GPS lock and ignores 39 subsequent parked jitter updates', () => {
    const baseLat = 43.23895;
    const baseLon = 76.88971;

    let lastSource: 'none' | 'ip' | 'gps' | 'saved' = 'ip';
    let lastCoords: { latitude: number; longitude: number } | null = {
      latitude: 43.2,
      longitude: 76.9,
    };
    let lastAttemptAtMs: number | null = 1_000;
    let fetchCount = 0;

    for (let i = 0; i < 40; i++) {
      // Simulate typical GPS stationary drift up to ±250m
      const lat = Number((baseLat + Math.sin(i * 0.7) * 0.002).toFixed(5));
      const lon = Number((baseLon + Math.cos(i * 0.9) * 0.002).toFixed(5));
      const nowMs = 60_000 + i * 2_000;

      if (
        shouldTriggerAutoGpsWeatherFetch({
          online: true,
          hasSavedLocation: false,
          gpsAvailable: true,
          latitude: lat,
          longitude: lon,
          lastFetchedSource: lastSource,
          lastFetchedCoords: lastCoords,
          lastAttemptAtMs,
          nowMs,
        })
      ) {
        fetchCount += 1;
        lastSource = 'gps';
        lastCoords = { latitude: lat, longitude: lon };
        lastAttemptAtMs = nowMs;
      }
    }

    expect(fetchCount).toBe(1);
  });

  it('refetches only after moving >= 5 km AND waiting at least 3 minutes', () => {
    const startLat = 43.23895;
    const startLon = 76.88971;
    const t0 = 100_000;

    // 2 km away -> below 5 km threshold even after 10 minutes
    expect(
      shouldTriggerAutoGpsWeatherFetch({
        online: true,
        hasSavedLocation: false,
        gpsAvailable: true,
        latitude: startLat + 0.018,
        longitude: startLon,
        lastFetchedSource: 'gps',
        lastFetchedCoords: { latitude: startLat, longitude: startLon },
        lastAttemptAtMs: t0,
        nowMs: t0 + 10 * 60 * 1000,
      }),
    ).toBe(false);

    // 7 km away, but only 1 minute elapsed -> blocked by cooldown
    expect(
      shouldTriggerAutoGpsWeatherFetch({
        online: true,
        hasSavedLocation: false,
        gpsAvailable: true,
        latitude: startLat + 0.065,
        longitude: startLon,
        lastFetchedSource: 'gps',
        lastFetchedCoords: { latitude: startLat, longitude: startLon },
        lastAttemptAtMs: t0,
        nowMs: t0 + 60_000,
      }),
    ).toBe(false);

    // 7 km away and >= 3 minutes elapsed -> allowed
    const dist = haversineDistanceKm(startLat, startLon, startLat + 0.065, startLon);
    expect(dist).toBeGreaterThanOrEqual(GPS_WEATHER_REFETCH_DISTANCE_KM);
    expect(
      shouldTriggerAutoGpsWeatherFetch({
        online: true,
        hasSavedLocation: false,
        gpsAvailable: true,
        latitude: startLat + 0.065,
        longitude: startLon,
        lastFetchedSource: 'gps',
        lastFetchedCoords: { latitude: startLat, longitude: startLon },
        lastAttemptAtMs: t0,
        nowMs: t0 + MIN_GPS_REFETCH_INTERVAL_MS,
      }),
    ).toBe(true);
  });

  it('does not refetch when offline or when GPS temporarily drops and returns at same spot', () => {
    expect(
      shouldTriggerAutoGpsWeatherFetch({
        online: false,
        hasSavedLocation: false,
        gpsAvailable: true,
        latitude: 43.23895,
        longitude: 76.88971,
        lastFetchedSource: 'ip',
        lastFetchedCoords: null,
        lastAttemptAtMs: null,
      }),
    ).toBe(false);

    // GPS came back at exact same spot
    expect(
      shouldTriggerAutoGpsWeatherFetch({
        online: true,
        hasSavedLocation: false,
        gpsAvailable: true,
        latitude: 43.2391,
        longitude: 76.8898,
        lastFetchedSource: 'gps',
        lastFetchedCoords: { latitude: 43.23895, longitude: 76.88971 },
        lastAttemptAtMs: 1_000,
        nowMs: 1_000_000,
      }),
    ).toBe(false);
  });
});
