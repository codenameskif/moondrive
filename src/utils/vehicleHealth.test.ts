import { describe, expect, it } from 'vitest';
import { EMPTY_TELEMETRY, INITIAL_CAN_STATUS, INITIAL_TPMS_STATUS } from '../data/defaults';
import { createInitialObdState } from './obdDiagnostics';
import { createVehicleBus } from './vehicleBus';
import { BUS_SOURCES, publishTelemetryToBus } from './vehicleBusAdapters';
import { computeVehicleHealth } from './vehicleHealth';

describe('computeVehicleHealth', () => {
  it('returns no_data when no vehicle sources are available', () => {
    const report = computeVehicleHealth({});
    expect(report.hasData).toBe(false);
    expect(report.score).toBeNull();
    expect(report.status).toBe('no_data');
    expect(report.checkedCount).toBe(0);
  });

  it('scores a healthy car at 100 using Vehicle Bus data', () => {
    const bus = createVehicleBus();
    const obdState = createInitialObdState();
    obdState.mil = { on: false, n: 0 };
    obdState.dtc = { st: [], pe: [], pm: [], at: 1000 };
    obdState.readiness = {
      diesel: false,
      items: [
        { name: 'MIS', ready: true },
        { name: 'FUE', ready: true },
        { name: 'CAT', ready: true },
      ],
    };
    obdState.values = {
      rpm: 820,
      tmp: 90,
      volt: 14.1,
      oil: 92,
      oilp: 2.1,
      ltft: 1.5,
      stft: 0.4,
    };

    const telemetry = {
      ...EMPTY_TELEMETRY,
      tiresBar: {
        fl: { bar: 2.3, tempC: 24 },
        fr: { bar: 2.3, tempC: 24 },
        rl: { bar: 2.2, tempC: 22 },
        rr: { bar: 2.2, tempC: 22 },
      },
    };

    publishTelemetryToBus(
      bus,
      telemetry,
      { ...INITIAL_CAN_STATUS, connected: true, source: 'obd-ble' },
      obdState,
      { ...INITIAL_TPMS_STATUS, connected: true, source: 'obd-can' },
      1000,
    );

    const report = computeVehicleHealth({
      busSnapshot: bus.getSnapshot(1000),
      obdState,
      telemetry,
    });

    expect(report.hasData).toBe(true);
    expect(report.score).toBe(100);
    expect(report.status).toBe('ok');
    expect(report.issueCount).toBe(0);
    expect(report.checkedCount).toBe(7);
  });

  it('caps score and marks status as warn when tyre pressure is low', () => {
    const bus = createVehicleBus();
    bus.publish(BUS_SOURCES.obd, 'coolantTemp', 90, { nowMs: 1000 });
    bus.publish(BUS_SOURCES.obd, 'batteryVolts', 14.0, { nowMs: 1000 });
    bus.publish(BUS_SOURCES.tpmsBle, 'tyres', {
      fl: { bar: 1.9, tempC: 24 },
      fr: { bar: 2.3, tempC: 24 },
      rl: { bar: 2.3, tempC: 24 },
      rr: { bar: 2.3, tempC: 24 },
    }, { nowMs: 1000 });

    const report = computeVehicleHealth({
      busSnapshot: bus.getSnapshot(1000),
    });

    expect(report.status).toBe('warn');
    expect(report.warnCount).toBe(1);
    expect(report.score).not.toBeNull();
    expect(report.score!).toBeLessThanOrEqual(78);
    expect(report.checks.find((c) => c.id === 'tyres')?.status).toBe('warn');
  });

  it('marks status as crit and caps score <= 49 on MIL / active DTC codes', () => {
    const obdState = createInitialObdState();
    obdState.mil = { on: true, n: 2 };
    obdState.dtc = { st: ['P0300', 'P0171'], pe: [], pm: [], at: 1000 };
    obdState.values = { volt: 14.0, tmp: 89 };

    const report = computeVehicleHealth({ obdState });
    expect(report.status).toBe('crit');
    expect(report.critCount).toBe(1);
    expect(report.score).not.toBeNull();
    expect(report.score!).toBeLessThanOrEqual(49);
    expect(report.checks.find((c) => c.id === 'dtc')?.status).toBe('crit');
  });

  it('flags critically low oil pressure when engine is running', () => {
    const bus = createVehicleBus();
    bus.publish(BUS_SOURCES.obd, 'rpm', 1500, { nowMs: 1000 });
    bus.publish(BUS_SOURCES.computed, 'engineRunning', true, { quality: 'estimated', nowMs: 1000 });
    bus.publish(BUS_SOURCES.obd, 'oilPressure', 0.5, { nowMs: 1000 });

    const report = computeVehicleHealth({
      busSnapshot: bus.getSnapshot(1000),
    });

    expect(report.status).toBe('crit');
    expect(report.checks.find((c) => c.id === 'oil')?.status).toBe('crit');
  });
});
