import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import type { CanBusStatus, CarTelemetry } from '../types/launcher';
import { setLanguage } from '../utils/i18n';
import { collectDetectedProblems } from './driverBriefing';
import {
  createInitialEcoState,
  createInitialFatigueState,
  evaluateFatigueStatus,
  FATIGUE_APP_GAP_RESET_MS,
  FATIGUE_REST_CONFIRM_MS,
  resetFatigueTracker,
  resolveEffectiveFatigueLimitMinutes,
  snoozeFatigueTracker,
  summarizeEcoScore,
  updateEcoTracker,
  updateFatigueTracker,
} from './longTripAssistant';
import {
  getOsmPoiCellKey,
  parseOverpassPoiElements,
  rankNearbyPois,
} from './osmPoiSearch';

const BASE_CAN: CanBusStatus = {
  connected: false,
  source: 'demo-emu',
  adapterName: null,
  protocol: null,
  baudRate: null,
  dtcCount: 0,
  dtcCodes: [],
  lastFrameAt: null,
  error: null,
};

const BASE_TELEMETRY: CarTelemetry = {
  gear: 'P',
  speedKmh: null,
  rpm: null,
  avgSpeedKmh: null,
  tripKm: null,
  odometerKm: 50000,
  driveMinutes: null,
  fuelLevelPct: null,
  tripFuelLiters: null,
  batterySoc: null,
  voltage12v: null,
  coolantTempC: null,
  outsideTempC: null,
  cabinTempC: null,
  doorsLocked: null,
  trunkOpen: null,
  headlightsOn: null,
  seatHeatLeft: null,
  seatHeatRight: null,
  recirculation: null,
  defrostFront: null,
  tiresBar: {
    fl: { bar: null, tempC: null },
    fr: { bar: null, tempC: null },
    rl: { bar: null, tempC: null },
    rr: { bar: null, tempC: null },
  },
};

describe('longTripAssistant Eco-score', () => {
  it('tracks GPS-only mode and stays smooth during gentle driving', () => {
    let state = createInitialEcoState();
    let t = 1_000_000;
    state = updateEcoTracker(state, {
      nowMs: t,
      speedKmh: 20,
      rpm: null,
      hasObd: false,
      speedLimitKmh: 60,
    });
    for (let i = 0; i < 6; i++) {
      t += 2000;
      state = updateEcoTracker(state, {
        nowMs: t,
        speedKmh: 20 + i * 4,
        rpm: null,
        hasObd: false,
        speedLimitKmh: 60,
      });
    }
    const summary = summarizeEcoScore(state);
    expect(summary.mode).toBe('gps');
    expect(summary.score).toBe(100);
    expect(summary.style).toBe('smooth');
    expect(summary.accelSmoothPct).toBe(100);
    expect(summary.brakeSmoothPct).toBe(100);
    expect(summary.scoreHistory.length).toBeGreaterThanOrEqual(2);
    expect(summary.harshAccelCount).toBe(0);
    expect(summary.harshBrakeCount).toBe(0);
  });

  it('penalizes harsh acceleration, harsh braking, high RPM, and overspeeding', () => {
    let state = createInitialEcoState();
    let t = 2_000_000;

    // Baseline sample
    state = updateEcoTracker(state, {
      nowMs: t,
      speedKmh: 10,
      rpm: 1500,
      hasObd: true,
      speedLimitKmh: 60,
      rpmWarn: 5200,
      speedToleranceKmh: 10,
    });

    // Harsh accel: +36 km/h (+10 m/s) over 2s -> 5 m/s^2 >= 2.6
    t += 2000;
    state = updateEcoTracker(state, {
      nowMs: t,
      speedKmh: 46,
      rpm: 4200,
      hasObd: true,
      speedLimitKmh: 60,
      rpmWarn: 5200,
      speedToleranceKmh: 10,
    });

    // Harsh brake after cooldown: -40 km/h (-11.1 m/s) over 2s -> -5.5 m/s^2 <= -3.0
    t += 4500;
    state = updateEcoTracker(state, {
      nowMs: t,
      speedKmh: 82,
      rpm: 2200,
      hasObd: true,
      speedLimitKmh: 60,
      rpmWarn: 5200,
      speedToleranceKmh: 10,
    });
    t += 2000;
    state = updateEcoTracker(state, {
      nowMs: t,
      speedKmh: 42,
      rpm: 1800,
      hasObd: true,
      speedLimitKmh: 60,
      rpmWarn: 5200,
      speedToleranceKmh: 10,
    });

    const summary = summarizeEcoScore(state);
    expect(summary.mode).toBe('obd');
    expect(summary.harshAccelCount).toBeGreaterThanOrEqual(1);
    expect(summary.harshBrakeCount).toBeGreaterThanOrEqual(1);
    expect(summary.highRpmCount).toBeGreaterThanOrEqual(1);
    expect(summary.overspeedCount).toBeGreaterThanOrEqual(1);
    expect(summary.accelSmoothPct).toBeLessThan(100);
    expect(summary.brakeSmoothPct).toBeLessThan(100);
    expect(summary.peakAccelMs2).toBeGreaterThanOrEqual(2.6);
    expect(summary.peakBrakeMs2).toBeLessThanOrEqual(-3.0);
    expect(summary.currentAccelMs2).toBeLessThan(-3.0);
    expect(summary.score).toBeLessThan(85);
  });

  it('re-localizes ecoSummary tip across ru, kk, and en for the same ecoState', async () => {
    const state = {
      ...createInitialEcoState(),
      sampleCount: 12,
      overspeedCount: 1,
      score: 69,
    };

    try {
      await setLanguage('kk');
      const kkTip = summarizeEcoScore(state).tip;
      expect(kkTip).toContain('жылдамдық');

      await setLanguage('ru');
      const ruTip = summarizeEcoScore(state).tip;
      expect(ruTip).toContain('Равномерная скорость');

      await setLanguage('en');
      const enTip = summarizeEcoScore(state).tip;
      expect(enTip).toContain('Steady speed');
    } finally {
      await setLanguage('ru');
    }
  });
});

describe('longTripAssistant fatigue timer', () => {
  it('keeps counting across short traffic stops, pauses longer stops, and resets after 15m rest', () => {
    let state = createInitialFatigueState();
    let t = 10_000_000;

    state = updateFatigueTracker(state, { nowMs: t, speedKmh: 70 });
    // Drive 20 minutes (20 ticks x 60s)
    for (let i = 0; i < 20; i++) {
      t += 60_000;
      state = updateFatigueTracker(state, { nowMs: t, speedKmh: 70 });
    }
    expect(Math.round(state.drivingMs / 60_000)).toBe(20);

    // 40-second traffic light stop: still counted into continuous driving
    t += 40_000;
    state = updateFatigueTracker(state, { nowMs: t, speedKmh: 0 });
    expect(Math.round(state.drivingMs / 1000)).toBe(20 * 60 + 40);

    // Pause for 4 minutes stationary (< 15m): pauses without resetting
    for (let i = 0; i < 4; i++) {
      t += 60_000;
      state = updateFatigueTracker(state, { nowMs: t, speedKmh: 0 });
    }
    expect(state.drivingMs).toBeGreaterThan(20 * 60_000);

    // Reach 15m stationary -> automatic reset
    t += FATIGUE_REST_CONFIRM_MS;
    state = updateFatigueTracker(state, { nowMs: t, speedKmh: 0 });
    expect(state.drivingMs).toBe(0);
    expect(state.stationarySinceMs).toBeNull();
  });

  it('resets automatically after 20-minute app gap and supports snooze / manual reset', () => {
    let state = createInitialFatigueState();
    const base = 20_000_000;
    state = updateFatigueTracker(state, { nowMs: base, speedKmh: 80 });
    state = {
      ...state,
      drivingMs: 95 * 60_000,
      lastTickAtMs: base,
    };

    const statusDue = evaluateFatigueStatus(
      state,
      { ...DEFAULT_SETTINGS.safetySettings, fatigueIntervalMinutes: 90 },
      false,
      new Date(2026, 5, 1, 14, 0, 0).getTime(),
    );
    expect(statusDue.due).toBe(true);

    // Snooze 15m clears due
    const snoozed = snoozeFatigueTracker(state, base);
    const statusSnoozed = evaluateFatigueStatus(
      snoozed,
      { ...DEFAULT_SETTINGS.safetySettings, fatigueIntervalMinutes: 90 },
      false,
      base + 60_000,
    );
    expect(statusSnoozed.due).toBe(false);

    // 20-minute gap resets driving timer
    const afterGap = updateFatigueTracker(state, {
      nowMs: base + FATIGUE_APP_GAP_RESET_MS + 1000,
      speedKmh: 0,
    });
    expect(afterGap.drivingMs).toBe(0);

    const manualReset = resetFatigueTracker(base);
    expect(manualReset.drivingMs).toBe(0);
  });

  it('shortens fatigue interval automatically in night mode when enabled', () => {
    expect(resolveEffectiveFatigueLimitMinutes(90, true, true)).toBe(75);
    expect(resolveEffectiveFatigueLimitMinutes(120, true, true)).toBe(90);
    expect(resolveEffectiveFatigueLimitMinutes(180, true, true)).toBe(120);
    expect(resolveEffectiveFatigueLimitMinutes(120, true, false)).toBe(120);
    expect(resolveEffectiveFatigueLimitMinutes(120, false, true)).toBe(120);
  });
});

describe('osmPoiSearch & warnings integration', () => {
  it('parses fuel, repair, and rest POIs, deduplicates node/way duplicates, and ranks by distance', () => {
    expect(getOsmPoiCellKey(43.2389, 76.8897)).toBe('43.20:76.88');

    const raw = parseOverpassPoiElements([
      {
        type: 'node',
        id: 1,
        lat: 43.24,
        lon: 76.89,
        tags: { amenity: 'fuel', name: 'Helios', opening_hours: '24/7' },
      },
      {
        type: 'way',
        id: 2,
        center: { lat: 43.2401, lon: 76.8901 },
        tags: { amenity: 'fuel', name: 'Helios' },
      },
      {
        type: 'node',
        id: 3,
        lat: 43.26,
        lon: 76.91,
        tags: { amenity: 'fuel', brand: 'Royal Petrol' },
      },
      {
        type: 'node',
        id: 4,
        lat: 43.245,
        lon: 76.895,
        tags: { shop: 'car_repair', name: 'Fit Service' },
      },
      {
        type: 'node',
        id: 5,
        lat: 43.255,
        lon: 76.905,
        tags: { highway: 'rest_area', name: 'Трасса Отдых' },
      },
    ]);

    expect(raw.filter((item) => item.kind === 'fuel')).toHaveLength(2);
    expect(raw.find((item) => item.name === 'Helios')?.is24h).toBe(true);

    const rankedFuel = rankNearbyPois(raw, 43.2389, 76.8897, 'fuel', 3);
    expect(rankedFuel[0].name).toBe('Helios');
    expect(rankedFuel[0].distanceM).toBeLessThan(rankedFuel[1].distanceM);
    expect(rankNearbyPois(raw, 43.2389, 76.8897, 'repair', 3)[0].name).toBe('Fit Service');
    expect(rankNearbyPois(raw, 43.2389, 76.8897, 'rest', 3)[0].name).toBe('Трасса Отдых');
  });

  it('emits fatigue and POI problem metadata in collectDetectedProblems', () => {
    const problems = collectDetectedProblems({
      now: new Date(2026, 5, 1, 14, 0, 0),
      telemetry: {
        ...BASE_TELEMETRY,
        fuelLevelPct: 9,
        tiresBar: {
          fl: { bar: 2.2, tempC: 25 },
          fr: { bar: 2.2, tempC: 25 },
          rl: { bar: 2.2, tempC: 25 },
          rr: { bar: 1.7, tempC: 25 },
        },
      },
      canStatus: {
        ...BASE_CAN,
        connected: true,
        dtcCount: 1,
        dtcCodes: ['P0300'],
      },
      safetySettings: DEFAULT_SETTINGS.safetySettings,
      fatigueStatus: {
        enabled: true,
        drivingMinutes: 125,
        limitMinutes: 120,
        remainingMinutes: 0,
        isNightMode: false,
        restingMinutes: 0,
        isResting: false,
        due: true,
        snoozedUntilMs: null,
      },
      weather: null,
    });

    expect(problems.find((p) => p.id === 'live-fuel')?.poiKind).toBe('fuel');
    expect(problems.find((p) => p.id === 'tpms-low')?.poiKind).toBe('repair');
    expect(problems.find((p) => p.id === 'ecu-dtc')?.poiKind).toBe('repair');
    const fatigue = problems.find((p) => p.id === 'driver-fatigue');
    expect(fatigue?.actionTarget).toBe('checklist');
    expect(fatigue?.poiKind).toBe('rest');
  });
});
