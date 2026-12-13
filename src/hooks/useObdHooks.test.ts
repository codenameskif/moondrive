import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_OBD_THRESHOLDS, EMPTY_TELEMETRY } from '../data/defaults';
import type { ObdDriftSample, ObdLogEntry } from '../types/launcher';
import {
  collectDriftAlertEvents,
  collectDtcAlertEvent,
  collectThresholdAlertEvents,
  DRIFT_ALERT_COOLDOWN_MS,
  THRESHOLD_ALERT_COOLDOWN_MS,
  type ObdAlertCooldownMap,
} from './useObdAlerts';
import {
  applyTelemetryPatchWithTrip,
  createInitialTripTracker,
  extractBridgeTelemetrySamples,
  mergeObdMinMax,
  mergeObdSampleBuffers,
} from './useObdState';
import {
  applyDemoCanCommand,
  classifyObdPollingTier,
  closeObdOnVisibilityPause,
  computeAdaptiveObdPollPlan,
  formatBleErrorMessage,
  isBluetoothBlockedByPolicy,
  isObdVehicleStationary,
  mapNativeObdPidsToTelemetry,
} from './useObdTransport';

describe('useObdAlerts pure evaluators', () => {
  it('returns no events when alerts are disabled or thresholds missing', () => {
    const lastAlertAt: ObdAlertCooldownMap = {};
    expect(
      collectThresholdAlertEvents({
        samples: { tmp: 115, volt: 10.5 },
        thresholds: DEFAULT_OBD_THRESHOLDS,
        obdAlertsEnabled: false,
        lastAlertAt,
        nowMs: 10_000,
      }),
    ).toEqual([]);

    expect(
      collectThresholdAlertEvents({
        samples: { tmp: 115 },
        thresholds: undefined,
        obdAlertsEnabled: true,
        lastAlertAt,
        nowMs: 10_000,
      }),
    ).toEqual([]);
  });

  it('enforces cooldown and allows immediate warn -> crit escalation on threshold alerts', () => {
    const lastAlertAt: ObdAlertCooldownMap = {};

    // First warn alert at t=10s
    const warnEvents = collectThresholdAlertEvents({
      samples: { tmp: 101 },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      lastAlertAt,
      nowMs: 10_000,
    });
    expect(warnEvents).toHaveLength(1);
    expect(warnEvents[0]).toMatchObject({
      severity: 'warn',
      metricKey: 'coolant',
    });

    // Repeated warn within 45s cooldown -> suppressed
    const suppressedWarn = collectThresholdAlertEvents({
      samples: { tmp: 102 },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      lastAlertAt,
      nowMs: 25_000,
    });
    expect(suppressedWarn).toHaveLength(0);

    // Escalates to crit even inside 45s cooldown
    const escalatedCrit = collectThresholdAlertEvents({
      samples: { tmp: 108 },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      lastAlertAt,
      nowMs: 30_000,
    });
    expect(escalatedCrit).toHaveLength(1);
    expect(escalatedCrit[0]).toMatchObject({
      severity: 'crit',
      metricKey: 'coolant',
    });

    // Repeated crit within 45s of escalation -> suppressed
    const suppressedCrit = collectThresholdAlertEvents({
      samples: { tmp: 110 },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      lastAlertAt,
      nowMs: 30_000 + THRESHOLD_ALERT_COOLDOWN_MS,
    });
    expect(suppressedCrit).toHaveLength(0);

    // Past cooldown -> emits again
    const afterCooldown = collectThresholdAlertEvents({
      samples: { tmp: 110 },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      lastAlertAt,
      nowMs: 30_000 + THRESHOLD_ALERT_COOLDOWN_MS + 1,
    });
    expect(afterCooldown).toHaveLength(1);
  });

  it('fires low oil pressure alert only when rpm > 1200 and oilp < 1.15', () => {
    const lastAlertAt: ObdAlertCooldownMap = {};

    // At idle (850 rpm), 0.9 bar should not alert
    expect(
      collectThresholdAlertEvents({
        samples: { rpm: 850, oilp: 0.9 },
        thresholds: DEFAULT_OBD_THRESHOLDS,
        obdAlertsEnabled: true,
        lastAlertAt,
        nowMs: 1_000,
      }),
    ).toEqual([]);

    // Under load (2400 rpm), 0.9 bar triggers crit oilp alert
    const oilEvents = collectThresholdAlertEvents({
      samples: { rpm: 2400, oilp: 0.9 },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      lastAlertAt,
      nowMs: 2_000,
    });
    expect(oilEvents).toHaveLength(1);
    expect(oilEvents[0]).toMatchObject({
      severity: 'crit',
      metricKey: 'oilp',
    });
  });

  it('evaluates drift alerts with 90s cooldown and warn -> crit escalation', () => {
    const lastAlertAt: ObdAlertCooldownMap = {};
    const nowMs = 200_000;

    // Steady downward alternator sag >= 5 samples, curVolt 13.1 (> 12.9 -> warn)
    const voltSamplesWarn: ObdDriftSample[] = [14.2, 13.95, 13.7, 13.45, 13.25, 13.1].map(
      (v, i) => ({ t: nowMs - (5 - i) * 20_000, v }),
    );

    const firstDrift = collectDriftAlertEvents({
      values: { volt: 13.1, rpm: 1900 },
      history: { volt: voltSamplesWarn.map((p) => p.v) },
      driftHistory: { volt: voltSamplesWarn },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      tempUnit: 'c',
      lastAlertAt,
      nowMs,
    });
    expect(firstDrift.length).toBeGreaterThanOrEqual(1);
    const voltWarn = firstDrift.find((e) => e.metricKey === 'voltage');
    expect(voltWarn?.kind).toBe('drift');
    expect(voltWarn?.severity).toBe('warn');

    // Suppressed inside 90s cooldown at same warn severity
    const insideCooldown = collectDriftAlertEvents({
      values: { volt: 13.05, rpm: 1900 },
      history: { volt: voltSamplesWarn.map((p) => p.v) },
      driftHistory: { volt: voltSamplesWarn },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      tempUnit: 'c',
      lastAlertAt,
      nowMs: nowMs + 30_000,
    });
    expect(insideCooldown.find((e) => e.metricKey === 'voltage')).toBeUndefined();

    // Escalates immediately from warn -> crit when voltage drops to 12.85V (<= 12.9V)
    const voltSamplesCrit: ObdDriftSample[] = [14.2, 13.95, 13.7, 13.45, 13.1, 12.85].map(
      (v, i) => ({ t: nowMs - (5 - i) * 20_000, v }),
    );
    const escalated = collectDriftAlertEvents({
      values: { volt: 12.85, rpm: 1900 },
      history: { volt: voltSamplesCrit.map((p) => p.v) },
      driftHistory: { volt: voltSamplesCrit },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      tempUnit: 'c',
      lastAlertAt,
      nowMs: nowMs + 40_000,
    });
    const voltCrit = escalated.find((e) => e.metricKey === 'voltage');
    expect(voltCrit?.severity).toBe('crit');

    // After cooldown expires -> emits again
    const afterCooldown = collectDriftAlertEvents({
      values: { volt: 12.85, rpm: 1900 },
      history: { volt: voltSamplesCrit.map((p) => p.v) },
      driftHistory: { volt: voltSamplesCrit },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      obdAlertsEnabled: true,
      tempUnit: 'c',
      lastAlertAt,
      nowMs: nowMs + 40_000 + DRIFT_ALERT_COOLDOWN_MS + 1,
    });
    expect(afterCooldown.find((e) => e.metricKey === 'voltage')).toBeDefined();
  });

  it('creates DTC alert events with cooldown when codes exist and alerts enabled', () => {
    const lastAlertAt: ObdAlertCooldownMap = {};

    expect(
      collectDtcAlertEvent({
        codes: [],
        obdAlertsEnabled: true,
        lastAlertAt,
        nowMs: 1_000,
      }),
    ).toBeNull();

    const first = collectDtcAlertEvent({
      codes: ['P0300', 'P0171'],
      obdAlertsEnabled: true,
      lastAlertAt,
      nowMs: 5_000,
    });
    expect(first).not.toBeNull();
    expect(first?.metricKey).toBe('dtc');
    expect(first?.detail).toContain('P0300');
    expect(first?.detail).toContain('P0171');

    // Suppressed within 45s
    expect(
      collectDtcAlertEvent({
        codes: ['P0300'],
        obdAlertsEnabled: true,
        lastAlertAt,
        nowMs: 20_000,
      }),
    ).toBeNull();

    // Allowed after 45s
    expect(
      collectDtcAlertEvent({
        codes: ['P0300'],
        obdAlertsEnabled: true,
        lastAlertAt,
        nowMs: 5_000 + THRESHOLD_ALERT_COOLDOWN_MS + 1,
      }),
    ).not.toBeNull();
  });
});

describe('useObdState pure telemetry & buffer reducers', () => {
  it('computes trip distance, MAF fuel liters, avg speed, and drive minutes across speed updates', () => {
    const tracker = createInitialTripTracker();
    tracker.lastMafGs = 10.9515; // ~1 mL/s -> 0.01 L over 10s

    let state = applyTelemetryPatchWithTrip(
      EMPTY_TELEMETRY,
      { speedKmh: 72 },
      tracker,
      100_000,
    );
    expect(state.tripKm).toBe(0);
    expect(state.avgSpeedKmh).toBe(72);
    expect(state.driveMinutes).toBe(0);

    // 10 seconds later at 72 km/h = 0.20 km
    state = applyTelemetryPatchWithTrip(state, { speedKmh: 72 }, tracker, 110_000);
    expect(state.tripKm).toBeCloseTo(0.2, 2);
    expect(state.tripFuelLiters).toBeCloseTo(0.01, 4);
    expect(state.avgSpeedKmh).toBe(72);

    // Gap > 30s is clamped to max 30s; 108 km/h for 30s = 0.90 km
    state = applyTelemetryPatchWithTrip(state, { speedKmh: 108 }, tracker, 230_000);
    expect(state.tripKm).toBeCloseTo(1.1, 2);
    expect(state.avgSpeedKmh).toBe(Math.round((72 + 72 + 108) / 3));
    expect(state.driveMinutes).toBe(2);
  });

  it('merges tiresBar per wheel without wiping unpatched corners', () => {
    const tracker = createInitialTripTracker();
    const initial = {
      ...EMPTY_TELEMETRY,
      tiresBar: {
        fl: { bar: 2.3, tempC: 24 },
        fr: { bar: 2.3, tempC: 24 },
        rl: { bar: 2.2, tempC: 23 },
        rr: { bar: 2.2, tempC: 23 },
      },
    };
    const next = applyTelemetryPatchWithTrip(
      initial,
      { tiresBar: { fl: { bar: 1.9, tempC: 26 } } as typeof EMPTY_TELEMETRY.tiresBar },
      tracker,
      50_000,
    );
    expect(next.tiresBar.fl).toEqual({ bar: 1.9, tempC: 26 });
    expect(next.tiresBar.fr).toEqual({ bar: 2.3, tempC: 24 });
    expect(next.tiresBar.rr).toEqual({ bar: 2.2, tempC: 23 });
  });

  it('extracts finite OBD bridge scalars and maintains bounded history + minMax', () => {
    const extracted = extractBridgeTelemetrySamples({
      coolantTempC: 88,
      voltage12v: 14.1,
      rpm: Number.NaN,
      fuelLevelPct: 64,
    });
    expect(extracted).toEqual({ tmp: 88, volt: 14.1, fuel: 64 });

    // Seed 60 values for rpm
    const prevHistory: Record<string, number[]> = {
      rpm: Array.from({ length: 60 }, (_, idx) => 800 + idx),
    };
    const merged = mergeObdSampleBuffers({
      samples: { rpm: 2500, volt: 14.2, spd: 60 },
      prevValues: { rpm: 859 },
      prevHistory,
      prevDriftHistory: {},
      minDriftIntervalMs: 5000,
      nowMs: 100_000,
    });

    expect(merged.nextValues).toEqual({ rpm: 2500, volt: 14.2, spd: 60 });
    expect(merged.nextHistory.rpm).toHaveLength(60);
    expect(merged.nextHistory.rpm[59]).toBe(2500);
    // Only DRIFT_CHANNEL_KEYS populate driftHistory
    expect(merged.nextDriftHistory.volt).toHaveLength(1);
    expect(merged.nextDriftHistory.spd).toBeUndefined();

    // Subsequent volt sample within minDriftIntervalMs is throttled in driftHistory
    const mergedThrottled = mergeObdSampleBuffers({
      samples: { volt: 13.9 },
      prevValues: merged.nextValues,
      prevHistory: merged.nextHistory,
      prevDriftHistory: merged.nextDriftHistory,
      minDriftIntervalMs: 5000,
      nowMs: 102_000,
    });
    expect(mergedThrottled.nextHistory.volt).toEqual([14.2, 13.9]);
    expect(mergedThrottled.nextDriftHistory.volt).toHaveLength(1);

    const mm1 = mergeObdMinMax({}, { volt: 14.2, rpm: 2500 });
    const mm2 = mergeObdMinMax(mm1, { volt: 12.1, rpm: 3200 });
    expect(mm2).toEqual({
      volt: { min: 12.1, max: 14.2 },
      rpm: { min: 2500, max: 3200 },
    });
  });
});

describe('useObdTransport helpers', () => {
  it('formats Web Bluetooth policy, cancellation, security, and network errors cleanly', () => {
    expect(isBluetoothBlockedByPolicy()).toBe(false);

    const policyErr = new Error('Access to the feature "bluetooth" is disallowed by permissions policy.');
    expect(formatBleErrorMessage(policyErr, 'fallback')).toContain('iframe');

    const cancelErr = Object.assign(new Error('User cancelled the requestDevice() chooser.'), {
      name: 'NotFoundError',
    });
    expect(formatBleErrorMessage(cancelErr, 'fallback')).toContain('отменён');

    const secErr = Object.assign(new Error('Must be handling a user gesture'), {
      name: 'SecurityError',
    });
    expect(formatBleErrorMessage(secErr, 'fallback')).toContain('HTTPS');

    const netErr = Object.assign(new Error('GATT Server is disconnected'), {
      name: 'NetworkError',
    });
    expect(formatBleErrorMessage(netErr, 'fallback')).toContain('прервано');

    expect(formatBleErrorMessage(new Error('Адаптер не отвечает'), 'fallback')).toBe(
      'Адаптер не отвечает',
    );
    expect(formatBleErrorMessage(new Error('Unknown cryptic error'), 'Не удалось')).toBe(
      'Не удалось',
    );
  });

  it('maps native OBD PIDs into rounded telemetry and TPMS pressure patches', () => {
    const patch = mapNativeObdPidsToTelemetry(
      {
        spd: 64.5,
        rpm: 2149.6,
        tmp: 89.4,
        volt: 14.2,
        out: 18.7,
        odo: 124560.2,
        fuel: 53.8,
        tpms_fl: 2.3,
        tpms_fr: 2.3,
        tpms_rl: 2.2,
        tpms_rr: 2.2,
      },
      { gear: 'D' },
    );

    expect(patch).toMatchObject({
      gear: 'D',
      speedKmh: 64.5,
      rpm: 2150,
      coolantTempC: 89,
      voltage12v: 14.2,
      outsideTempC: 19,
      odometerKm: 124560,
      fuelLevelPct: 54,
      tiresBar: {
        fl: { bar: 2.3 },
        fr: { bar: 2.3 },
        rl: { bar: 2.2 },
        rr: { bar: 2.2 },
      },
    });
  });

  it('handles interactive demo CAN commands cleanly and ignores unknown ones', () => {
    const mergeTelemetry = vi.fn();
    const appendLog = vi.fn<
      (kind: ObdLogEntry['kind'], msg: string, src?: ObdLogEntry['src']) => void
    >();

    expect(applyDemoCanCommand('set_doors_lock', { locked: true }, mergeTelemetry, appendLog)).toBe(
      true,
    );
    expect(mergeTelemetry).toHaveBeenLastCalledWith({ doorsLocked: true });

    expect(applyDemoCanCommand('set_trunk', { open: true }, mergeTelemetry, appendLog)).toBe(true);
    expect(mergeTelemetry).toHaveBeenLastCalledWith({ trunkOpen: true });

    expect(applyDemoCanCommand('set_headlights', { on: false }, mergeTelemetry, appendLog)).toBe(
      true,
    );
    expect(mergeTelemetry).toHaveBeenLastCalledWith({ headlightsOn: false });

    expect(applyDemoCanCommand('calibrate_tpms', undefined, mergeTelemetry, appendLog)).toBe(true);
    expect(mergeTelemetry).toHaveBeenLastCalledWith({
      tiresBar: {
        fl: { bar: 2.2, tempC: 30 },
        fr: { bar: 2.2, tempC: 30 },
        rl: { bar: 2.2, tempC: 30 },
        rr: { bar: 2.2, tempC: 30 },
      },
    });
    expect(appendLog).toHaveBeenCalledWith('mark', expect.stringContaining('TPMS'), 'app');

    expect(applyDemoCanCommand('reboot', undefined, mergeTelemetry, appendLog)).toBe(false);
  });

  it('uses fast OBD polling when driving/revving and backs off to 5-9s when stationary/parked', () => {
    const activeBle = computeAdaptiveObdPollPlan({
      speedKmh: 55,
      rpm: 2100,
      throttlePct: 24,
      transport: 'ble',
      cycle: 0,
    });
    expect(activeBle.tier).toBe('active');
    expect(activeBle.nextDelayMs).toBe(500);
    expect(activeBle.blePidKey).toBe('spd');

    // Stationary but revving (>1350 rpm or sharp delta) -> immediately active
    expect(
      classifyObdPollingTier({
        speedKmh: 0,
        rpm: 1500,
        throttlePct: 12,
        transport: 'serial',
      }),
    ).toBe('active');
    expect(
      classifyObdPollingTier({
        speedKmh: 0,
        rpm: 1080,
        prevRpm: 760,
        transport: 'ble',
      }),
    ).toBe('active');

    // Idling at traffic light (<20s) -> 5s on BLE, 4s on Serial, fewer fast PIDs
    const idleBle = computeAdaptiveObdPollPlan({
      speedKmh: 0,
      rpm: 750,
      throttlePct: 3,
      stationaryDurationMs: 6_000,
      transport: 'ble',
      cycle: 1,
    });
    expect(idleBle.tier).toBe('idle');
    expect(idleBle.nextDelayMs).toBe(5_000);
    expect(idleBle.fastPidKeys).not.toContain('load');
    expect(idleBle.fastPidKeys).not.toContain('oilp');

    // Long stop >= 20s or engine off -> parked 9s BLE / 7.5s Serial
    const parkedBle = computeAdaptiveObdPollPlan({
      speedKmh: 0,
      rpm: 720,
      throttlePct: 2,
      stationaryDurationMs: 25_000,
      transport: 'ble',
      cycle: 2,
    });
    expect(parkedBle.tier).toBe('parked');
    expect(parkedBle.nextDelayMs).toBe(9_000);
    expect(parkedBle.blePidKey).toBe('volt');

    const parkedSerial = computeAdaptiveObdPollPlan({
      speedKmh: 0,
      rpm: 0,
      coolantTempC: 100,
      transport: 'serial',
      cycle: 1,
    });
    expect(parkedSerial.tier).toBe('parked');
    expect(parkedSerial.nextDelayMs).toBe(7_500);
    // Hot coolant stays monitored even in parked state
    expect(parkedSerial.fastPidKeys).toContain('tmp');
    expect(isObdVehicleStationary(0, 750, 4)).toBe(true);
    expect(isObdVehicleStationary(12, 1100, 10)).toBe(false);
  });

  it('closes active OBD/TPMS transports on visibility hidden or pagehide pause', async () => {
    const disconnectCan = vi.fn().mockResolvedValue(undefined);
    const disconnectBleTpms = vi.fn();

    const closedActive = await closeObdOnVisibilityPause({
      reason: 'hidden',
      hasActiveTransport: () => true,
      disconnectCan,
      hasBleTpms: () => true,
      disconnectBleTpms,
    });
    expect(closedActive).toBe(true);
    expect(disconnectCan).toHaveBeenCalledTimes(1);
    expect(disconnectBleTpms).toHaveBeenCalledTimes(1);

    // Demo stays paused gently on hidden, and disconnects completely on pagehide
    disconnectCan.mockClear();
    const onPauseDemo = vi.fn();
    await closeObdOnVisibilityPause({
      reason: 'hidden',
      hasActiveTransport: () => false,
      disconnectCan,
      hasBleTpms: () => false,
      disconnectBleTpms,
      isDemoActive: () => true,
      onPauseDemo,
    });
    expect(onPauseDemo).toHaveBeenCalledTimes(1);
    expect(disconnectCan).not.toHaveBeenCalled();

    await closeObdOnVisibilityPause({
      reason: 'pagehide',
      hasActiveTransport: () => false,
      disconnectCan,
      hasBleTpms: () => false,
      disconnectBleTpms,
      isDemoActive: () => true,
    });
    expect(disconnectCan).toHaveBeenCalledTimes(1);
  });
});
