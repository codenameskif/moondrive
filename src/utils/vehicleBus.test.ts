import { describe, expect, it, vi } from 'vitest';
import { EMPTY_TELEMETRY, INITIAL_CAN_STATUS, INITIAL_TPMS_STATUS } from '../data/defaults';
import { createInitialObdState } from './obdDiagnostics';
import { createVehicleBus } from './vehicleBus';
import {
  BUS_SOURCES,
  publishGpsToBus,
  publishMcuStateToBus,
  publishTelemetryToBus,
  publishWeatherToBus,
} from './vehicleBusAdapters';

describe('VehicleBus', () => {
  it('resolves competing sources by source rank (lower wins)', () => {
    const bus = createVehicleBus();

    bus.publish(BUS_SOURCES.gps, 'batteryVolts', 12.1, { nowMs: 1000 });
    bus.publish(BUS_SOURCES.obd, 'batteryVolts', 13.8, { nowMs: 1000 });
    expect(bus.getValue('batteryVolts', 1000)).toBe(13.8);
    expect(bus.resolve('batteryVolts', 1000)?.source.id).toBe(BUS_SOURCES.obd.id);

    bus.publish(BUS_SOURCES.mcu, 'batteryVolts', 14.2, { nowMs: 1000 });
    expect(bus.getValue('batteryVolts', 1000)).toBe(14.2);
    expect(bus.resolve('batteryVolts', 1000)?.source.id).toBe(BUS_SOURCES.mcu.id);

    bus.publish(BUS_SOURCES.demo, 'batteryVolts', 14.5, { nowMs: 1000 });
    expect(bus.getValue('batteryVolts', 1000)).toBe(14.5);
    expect(bus.resolve('batteryVolts', 1000)?.source.id).toBe(BUS_SOURCES.demo.id);
  });

  it('prefers non-degraded readings over higher-ranked degraded readings', () => {
    const bus = createVehicleBus();

    bus.publish(BUS_SOURCES.obd, 'coolantTemp', 105, { quality: 'degraded', nowMs: 1000 });
    bus.publish(BUS_SOURCES.computed, 'coolantTemp', 90, { quality: 'estimated', nowMs: 1000 });

    const resolved = bus.resolve('coolantTemp', 1000);
    expect(resolved?.value).toBe(90);
    expect(resolved?.source.id).toBe(BUS_SOURCES.computed.id);
    expect(resolved?.quality).toBe('estimated');
  });

  it('resolves bestOf keys and falls back when primary expires by TTL', () => {
    const bus = createVehicleBus();

    bus.publish(BUS_SOURCES.gps, 'gpsSpeed', 62, { nowMs: 1000 });
    expect(bus.resolve('speed', 1000)?.value).toBe(62);
    expect(bus.resolve('speed', 1000)?.source.kind).toBe('gps');

    bus.publish(BUS_SOURCES.obd, 'vehicleSpeed', 65, { nowMs: 1000 });
    expect(bus.resolve('speed', 1500)?.value).toBe(65);
    expect(bus.resolve('speed', 1500)?.source.kind).toBe('obd');

    // vehicleSpeed TTL is 3000ms, gpsSpeed TTL is 5000ms
    expect(bus.resolve('speed', 4100)?.value).toBe(62);
    expect(bus.resolve('speed', 4100)?.source.kind).toBe('gps');

    // Both expired
    expect(bus.resolve('speed', 6500)).toBeNull();
  });

  it('resolves ambientTemp from car sensor before forecast temperature', () => {
    const bus = createVehicleBus();

    bus.publish(BUS_SOURCES.weather, 'forecastTemp', -4, { quality: 'estimated', nowMs: 1000 });
    expect(bus.getValue('ambientTemp', 1000)).toBe(-4);
    expect(bus.resolve('ambientTemp', 1000)?.source.kind).toBe('network');

    bus.publish(BUS_SOURCES.mcu, 'outsideTemp', -2, { quality: 'good', nowMs: 1000 });
    expect(bus.getValue('ambientTemp', 1000)).toBe(-2);
    expect(bus.resolve('ambientTemp', 1000)?.source.kind).toBe('mcu');

    bus.clearSourceKey(BUS_SOURCES.mcu.id, 'outsideTemp', 2000);
    expect(bus.getValue('ambientTemp', 2000)).toBe(-4);
  });

  it('drops monotonic counter glitches for odometer unless reset is allowed', () => {
    const bus = createVehicleBus();

    expect(bus.publish(BUS_SOURCES.canbox, 'odometer', 124500, { nowMs: 1000 })).toBe(true);
    expect(bus.publish(BUS_SOURCES.canbox, 'odometer', 124490, { nowMs: 2000 })).toBe(false);
    expect(bus.getValue('odometer', 2000)).toBe(124500);

    expect(bus.publish(BUS_SOURCES.canbox, 'odometer', 124510, { nowMs: 3000 })).toBe(true);
    expect(bus.getValue('odometer', 3000)).toBe(124510);

    expect(
      bus.publish(BUS_SOURCES.canbox, 'odometer', 100, { nowMs: 4000, allowCounterReset: true }),
    ).toBe(true);
    expect(bus.getValue('odometer', 4000)).toBe(100);
  });

  it('throttles measurement emissions by maxHz while notifying on structural changes', () => {
    const bus = createVehicleBus();
    const speedListener = vi.fn();
    bus.subscribe('vehicleSpeed', speedListener);

    // vehicleSpeed has maxHz: 10 => minGapMs = 100ms
    bus.publish(BUS_SOURCES.obd, 'vehicleSpeed', 50, { nowMs: 1000 });
    bus.publish(BUS_SOURCES.obd, 'vehicleSpeed', 51, { nowMs: 1030 }); // dropped by maxHz
    bus.publish(BUS_SOURCES.obd, 'vehicleSpeed', 52, { nowMs: 1120 }); // emitted
    expect(speedListener).toHaveBeenCalledTimes(2);

    // Structural change (clear to null) notifies immediately even inside window
    bus.clearSourceKey(BUS_SOURCES.obd.id, 'vehicleSpeed', 1140);
    expect(speedListener).toHaveBeenCalledTimes(3);
  });

  it('emits discrete change events for state and bestOf keys', () => {
    const bus = createVehicleBus();
    const onEvent = vi.fn();
    bus.onEvent(onEvent);

    bus.publish(BUS_SOURCES.mcu, 'reverseGear', false, { nowMs: 1000 });
    bus.publish(BUS_SOURCES.mcu, 'reverseGear', false, { nowMs: 2000 }); // duplicate, ignored
    bus.publish(BUS_SOURCES.mcu, 'reverseGear', true, { nowMs: 3000 });

    expect(onEvent).toHaveBeenCalledTimes(2);
    expect(onEvent.mock.calls[0][0]).toMatchObject({
      type: 'changed',
      key: 'reverseGear',
      prev: null,
      next: expect.objectContaining({ value: false }),
    });
    expect(onEvent.mock.calls[1][0]).toMatchObject({
      type: 'changed',
      key: 'reverseGear',
      prev: expect.objectContaining({ value: false }),
      next: expect.objectContaining({ value: true }),
    });
  });

  it('keeps cached resolve() references stable for useSyncExternalStore', () => {
    const bus = createVehicleBus();
    const baseNow = Date.now();
    bus.publish(BUS_SOURCES.obd, 'rpm', 1800, { nowMs: baseNow });
    const r1 = bus.resolve('rpm');
    const r2 = bus.resolve('rpm');
    expect(r1).toBe(r2);

    bus.publish(BUS_SOURCES.obd, 'rpm', 2100, { nowMs: baseNow + 200 });
    const r3 = bus.resolve('rpm');
    expect(r3).not.toBe(r1);
    expect(r3?.value).toBe(2100);
  });

  it('syncs telemetry, GPS, weather, and MCU adapters cleanly', () => {
    const bus = createVehicleBus();
    const obdState = createInitialObdState();
    obdState.values.rpm = 2400;
    obdState.values.tmp = 88;
    obdState.values.iat = 31;

    publishGpsToBus(
      bus,
      {
        available: true,
        latitude: 55.7,
        longitude: 37.6,
        headingDeg: 180,
        altitudeM: 140,
        speedKmh: 72,
        accuracyM: 5,
        error: null,
      },
      1000,
    );
    publishWeatherToBus(bus, 7, 1000);
    publishMcuStateToBus(
      bus,
      {
        reverseGear: false,
        headlightsOn: true,
        accPowered: true,
        outsideTempC: 9,
      },
      1000,
    );

    expect(bus.getValue('speed', 1000)).toBe(72);
    expect(bus.getValue('ambientTemp', 1000)).toBe(9);
    expect(bus.getValue('headlightsOn', 1000)).toBe(true);
    expect(bus.getValue('ignition', 1000)).toBe(true);

    publishTelemetryToBus(
      bus,
      {
        ...EMPTY_TELEMETRY,
        speedKmh: 75,
        gear: 'D',
      },
      {
        ...INITIAL_CAN_STATUS,
        connected: true,
        source: 'obd-ble',
      },
      obdState,
      INITIAL_TPMS_STATUS,
      1000,
    );

    expect(bus.getValue('speed', 1000)).toBe(75);
    expect(bus.resolve('speed', 1000)?.source.kind).toBe('obd');
    expect(bus.getValue('coolantTemp', 1000)).toBe(88);
    expect(bus.getValue('intakeTemp', 1000)).toBe(31);
    expect(bus.getValue('engineRunning', 1000)).toBe(true);
    expect(bus.getValue('gear', 1000)).toBe('D');

    // Disconnecting OBD clears OBD values and restores GPS speed seamlessly
    publishTelemetryToBus(
      bus,
      EMPTY_TELEMETRY,
      INITIAL_CAN_STATUS,
      createInitialObdState(),
      INITIAL_TPMS_STATUS,
      2000,
    );
    expect(bus.getValue('speed', 2000)).toBe(72);
    expect(bus.resolve('speed', 2000)?.source.kind).toBe('gps');
    expect(bus.getValue('coolantTemp', 2000)).toBeNull();
    expect(bus.getValue('engineRunning', 2000)).toBeNull();
    // Direct MCU state stays intact when OBD disconnects
    expect(bus.getValue('headlightsOn', 2000)).toBe(true);
  });
});

it('classifies native Bluetooth SPP as OBD and not MCU CAN', async () => {
  const { resolveTelemetrySource } = await import('./vehicleBusAdapters');
  expect(resolveTelemetrySource({...INITIAL_CAN_STATUS, connected:true, source:'android-bridge', adapterName:'ELM327 (BT SPP)'} )?.kind).toBe('obd');
  expect(resolveTelemetrySource({...INITIAL_CAN_STATUS, connected:true, source:'can-ws'})?.kind).toBe('canbox');
  expect(resolveTelemetrySource({...INITIAL_CAN_STATUS, connected:true, source:'android-bridge', adapterName:'Android Telemetry'})?.kind).toBe('mcu');
});
