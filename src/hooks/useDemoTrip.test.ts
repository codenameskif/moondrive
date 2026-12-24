// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanBusStatus, GpsReading } from '../types/launcher';
import { clearActiveRouteDestination, saveActiveRouteDestination } from '../utils/mapNavigation';
import {
  advanceDemoRouteProgress,
  computeLoopDemoGps,
  useDemoTrip,
} from './useDemoTrip';

const INACTIVE_GPS: GpsReading = {
  available: false,
  latitude: null,
  longitude: null,
  headingDeg: null,
  altitudeM: null,
  speedKmh: null,
  accuracyM: null,
  satellites: 0,
  error: null,
};

const DISCONNECTED_CAN: CanBusStatus = {
  connected: false,
  protocol: 'Auto',
  adapterName: 'Disconnected',
  source: 'disconnected',
  baudRate: null,
  dtcCount: null,
  dtcCodes: [],
  lastFrameAt: null,
  error: null,
};

describe('useDemoTrip helpers and hook', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearActiveRouteDestination();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearActiveRouteDestination();
  });

  it('advances route distance using explicit or fallback speed and wraps cleanly', () => {
    expect(advanceDemoRouteProgress(0, 0, 50, 1)).toBe(0);
    // 36 km/h = 10 m/s
    expect(advanceDemoRouteProgress(100, 1000, 36, 2)).toBeCloseTo(120, 4);
    // Wraps modulo totalMeters when reaching end of route
    expect(advanceDemoRouteProgress(990, 1000, 36, 2)).toBeCloseTo(10, 4);
    // Uses fallback speed (~46 km/h = 12.7778 m/s) when telemetry speed is null
    expect(advanceDemoRouteProgress(0, 1000, null, 1)).toBeCloseTo(46 / 3.6, 4);
  });

  it('computes continuous loop GPS readings with valid coordinates and changing heading', () => {
    const start = computeLoopDemoGps(0, 51.1605, 71.4704, 52);
    const quarter = computeLoopDemoGps(45, 51.1605, 71.4704, null);

    expect(start.available).toBe(true);
    expect(start.speedKmh).toBe(52);
    expect(start.headingDeg).toBeGreaterThanOrEqual(0);
    expect(start.headingDeg).toBeLessThan(360);

    expect(quarter.available).toBe(true);
    expect(quarter.speedKmh).toBe(46);
    expect(quarter.headingDeg).not.toBe(start.headingDeg);
    expect(quarter.latitude).not.toBe(start.latitude);
  });

  it('starts demo OBD + simulated GPS along persisted route and stops cleanly', async () => {
    saveActiveRouteDestination(
      { name: 'Тест', lat: 51.17, lng: 71.49 },
      0,
      {
        coords: [
          [51.16, 71.47],
          [51.165, 71.48],
          [51.17, 71.49],
        ],
        distanceMeters: 1700,
        durationMillis: 180_000,
      },
    );

    const startDemoObd = vi.fn().mockResolvedValue(undefined);
    const disconnectCan = vi.fn().mockResolvedValue(undefined);

    const { result, rerender } = renderHook(
      ({ canStatus, telemetrySpeedKmh }) =>
        useDemoTrip({
          canStatus,
          telemetrySpeedKmh,
          language: 'ru',
          realGps: INACTIVE_GPS,
          startDemoObd,
          disconnectCan,
        }),
      {
        initialProps: {
          canStatus: DISCONNECTED_CAN,
          telemetrySpeedKmh: 54,
        },
      },
    );

    expect(result.current.demoTripActive).toBe(false);
    expect(result.current.demoGps).toBeNull();

    await act(async () => {
      await result.current.startDemoTrip();
    });

    expect(startDemoObd).toHaveBeenCalledTimes(1);
    expect(result.current.demoTripActive).toBe(true);
    expect(result.current.demoGps?.available).toBe(true);
    expect(result.current.demoGps?.latitude).toBeGreaterThanOrEqual(51.16);

    const demoCan: CanBusStatus = {
      ...DISCONNECTED_CAN,
      connected: true,
      source: 'demo-emu',
      adapterName: 'Demo',
    };
    rerender({ canStatus: demoCan, telemetrySpeedKmh: 60 });

    await act(async () => {
      await result.current.stopDemoTrip();
    });

    expect(disconnectCan).toHaveBeenCalledTimes(1);
    expect(result.current.demoTripActive).toBe(false);
    expect(result.current.demoGps).toBeNull();
  });
});
