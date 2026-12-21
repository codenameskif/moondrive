import { describe, expect, it } from 'vitest';
import { EMPTY_TELEMETRY } from '../data/defaults';
import {
  applyTelemetryPatchWithTrip,
  createInitialTripTracker,
  extractBridgeTelemetrySamples,
  mergeObdMinMax,
  mergeObdSampleBuffers,
} from './useObdState';

describe('useObdState helpers', () => {
  it('accumulates trip distance, fuel from MAF, and average speed across ticks', () => {
    const tracker = createInitialTripTracker();
    tracker.lastMafGs = 10; // ~0.000913 L/s

    const t0 = 1_000_000;
    const afterFirst = applyTelemetryPatchWithTrip(
      EMPTY_TELEMETRY,
      { speedKmh: 72 },
      tracker,
      t0,
    );
    expect(afterFirst.tripKm).toBe(0);
    expect(afterFirst.avgSpeedKmh).toBe(72);

    // 10 seconds later at 72 km/h => 0.2 km traveled
    const afterSecond = applyTelemetryPatchWithTrip(
      afterFirst,
      { speedKmh: 72 },
      tracker,
      t0 + 10_000,
    );
    expect(afterSecond.tripKm).toBeCloseTo(0.2, 2);
    expect(afterSecond.tripFuelLiters).toBeGreaterThan(0);
    expect(afterSecond.avgSpeedKmh).toBe(72);

    // 30 seconds later at 108 km/h => avg = (72 + 72 + 108) / 3 = 84
    const afterThird = applyTelemetryPatchWithTrip(
      afterSecond,
      { speedKmh: 108 },
      tracker,
      t0 + 40_000,
    );
    expect(afterThird.avgSpeedKmh).toBe(84);
  });

  it('extracts only finite numeric bridge telemetry samples', () => {
    const samples = extractBridgeTelemetrySamples({
      coolantTempC: 90,
      voltage12v: Number.NaN,
      rpm: 2400,
      fuelLevelPct: null,
    });
    expect(samples).toEqual({ tmp: 90, rpm: 2400 });
  });

  it('caps sample history buffer to 60 entries and appends drift samples', () => {
    const initialHistory = { tmp: Array.from({ length: 60 }, (_, i) => i) };
    const merged = mergeObdSampleBuffers({
      samples: { tmp: 95, rpm: 1500 },
      prevValues: {},
      prevHistory: initialHistory,
      prevDriftHistory: {},
      minDriftIntervalMs: 1000,
      nowMs: 5000,
    });

    expect(merged.nextValues).toEqual({ tmp: 95, rpm: 1500 });
    expect(merged.nextHistory.tmp).toHaveLength(60);
    expect(merged.nextHistory.tmp[59]).toBe(95);
    expect(merged.nextDriftHistory.tmp).toHaveLength(1);
    expect(merged.nextDriftHistory.rpm).toBeUndefined();
  });

  it('tracks min and max per channel while ignoring non-finite values', () => {
    const next = mergeObdMinMax(
      { tmp: { min: 70, max: 90 } },
      { tmp: 96, volt: 14.1, bad: Number.POSITIVE_INFINITY },
    );
    expect(next).toEqual({
      tmp: { min: 70, max: 96 },
      volt: { min: 14.1, max: 14.1 },
    });
  });
});
