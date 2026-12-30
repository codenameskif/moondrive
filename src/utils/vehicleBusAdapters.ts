import type {
  CanBusStatus,
  CarTelemetry,
  GpsReading,
  ObdDiagnosticsState,
  TpmsBridgeStatus,
} from '../types/launcher';
import type { NativeMcuSnapshot } from '../types/nativeBridge';
import { VEHICLE_KEYS, type VehicleBus, type VehicleSource, type VehicleKeyId } from './vehicleBus';
import { isDtcReadIncomplete } from './dtcVerification';

export const BUS_SOURCES = {
  demo: { id: 'demo-emu', kind: 'demo', label: 'DEMO' },
  canbox: { id: 'can-ws', kind: 'canbox', label: 'CAN' },
  mcu: { id: 'headunit-mcu', kind: 'mcu', label: 'MCU' },
  obd: { id: 'elm327-obd', kind: 'obd', label: 'OBD' },
  computed: { id: 'computed', kind: 'computed', label: 'CALC' },
  gps: { id: 'gnss-gps', kind: 'gps', label: 'GPS' },
  weather: { id: 'weather-api', kind: 'network', label: 'METEO' },
  tpmsBle: { id: 'ble-tpms', kind: 'mcu', label: 'TPMS' },
} satisfies Record<string, VehicleSource>;

function finiteOrUndefined(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

/**
 * Transport adapters publish through one read-only typed VehicleBus. Extend the
 * registry for supported hardware rather than guessing undocumented MCU frames.
 */
export const VEHICLE_TRANSPORT_ADAPTERS = {
  'demo-emu': BUS_SOURCES.demo,
  'can-ws': BUS_SOURCES.canbox,
  'android-bridge': BUS_SOURCES.mcu,
  'obd-serial': BUS_SOURCES.obd,
  'obd-ble': BUS_SOURCES.obd,
  'obd-wifi': BUS_SOURCES.obd,
} satisfies Record<Exclude<CanBusStatus['source'], 'disconnected'>, VehicleSource>;

export function resolveTelemetrySource(
  canStatus: CanBusStatus,
  obdState?: ObdDiagnosticsState | null,
): VehicleSource | null {
  if (obdState?.demo || canStatus.source === 'demo-emu') return BUS_SOURCES.demo;
  if (!canStatus.connected || canStatus.source === 'disconnected') return null;
  // Native ELM327 SPP historically uses the android-bridge identifier.
  if (canStatus.source === 'android-bridge' && /(?:ELM|SPP|OBD)/i.test(canStatus.adapterName ?? '')) {
    return BUS_SOURCES.obd;
  }
  return VEHICLE_TRANSPORT_ADAPTERS[canStatus.source] ?? null;
}

function hasAnyValidTire(tires: CarTelemetry['tiresBar']): boolean {
  return (['fl', 'fr', 'rl', 'rr'] as const).some((k) => {
    const bar = tires[k]?.bar;
    return typeof bar === 'number' && Number.isFinite(bar) && bar > 0;
  });
}

/**
 * Publishes MoonDrive's live telemetry, OBD-II PID values, and TPMS state onto the Vehicle Bus.
 * Clears inactive telemetry sources cleanly so fallback sources (GPS, weather, MCU) take over.
 */
export function publishTelemetryToBus(
  bus: VehicleBus,
  telemetry: CarTelemetry,
  canStatus: CanBusStatus,
  obdState?: ObdDiagnosticsState | null,
  tpmsStatus?: TpmsBridgeStatus | null,
  nowMs: number = Date.now(),
): void {
  const activeSource = resolveTelemetrySource(canStatus, obdState);

  for (const candidate of [BUS_SOURCES.demo, BUS_SOURCES.canbox, BUS_SOURCES.obd]) {
    if (!activeSource || candidate.id !== activeSource.id) {
      bus.clearSource(candidate.id, nowMs);
    }
  }

  // Clear telemetry-derived MCU keys only when android-bridge is inactive,
  // preserving direct native MCU signals (reverseGear, headlightsOn, ignition).
  if (!activeSource || activeSource.id !== BUS_SOURCES.mcu.id) {
    bus.clearSourceKey(BUS_SOURCES.mcu.id, 'vehicleSpeed', nowMs);
    bus.clearSourceKey(BUS_SOURCES.mcu.id, 'rpm', nowMs);
    bus.clearSourceKey(BUS_SOURCES.mcu.id, 'coolantTemp', nowMs);
    bus.clearSourceKey(BUS_SOURCES.mcu.id, 'fuelLevel', nowMs);
  }

  if (activeSource) {
    const v = obdState?.values ?? {};
    const measuredAt: Partial<Record<VehicleKeyId, number>> = {};
    const samples = activeSource.kind === 'obd' ? obdState?.lastSamples : undefined;
    const pid = (key: VehicleKeyId, name: string, legacyValue: unknown): number | undefined => {
      if (!samples) return finiteOrUndefined(legacyValue);
      const sample = samples[name];
      const ttl = VEHICLE_KEYS[key].ttlMs;
      if (!sample || !Number.isFinite(sample.t) || sample.t > nowMs ||
          (ttl !== undefined && sample.t + ttl <= nowMs)) return undefined;
      const value = finiteOrUndefined(sample.v);
      if (value !== undefined) measuredAt[key] = sample.t;
      return value;
    };
    const rpm = pid('rpm', 'rpm', telemetry.rpm ?? v.rpm);
    const coolantTemp = pid('coolantTemp', 'tmp', telemetry.coolantTempC ?? v.tmp);
    const outsideTemp = pid('outsideTemp', 'out', telemetry.outsideTempC ?? v.out);
    const batteryVolts = pid('batteryVolts', 'volt', telemetry.voltage12v ?? v.volt);
    const fuelLevel = pid('fuelLevel', 'fuel', telemetry.fuelLevelPct ?? v.fuel);
    const knownDtc = obdState?.dtc
      ? obdState.dtc.st.length + obdState.dtc.pe.length + obdState.dtc.pm.length
      : canStatus.dtcCount;
    const totalDtc = isDtcReadIncomplete(obdState?.dtc) && !knownDtc ? undefined : knownDtc;

    bus.publishMany(
      activeSource,
      {
        vehicleSpeed: pid('vehicleSpeed', 'spd', telemetry.speedKmh ?? v.spd),
        rpm,
        throttle: pid('throttle', 'thr', v.thr),
        engineLoad: pid('engineLoad', 'load', v.load),
        coolantTemp,
        oilTemp: pid('oilTemp', 'oil', v.oil),
        oilPressure: pid('oilPressure', 'oilp', v.oilp),
        intakeTemp: pid('intakeTemp', 'iat', v.iat),
        gear: telemetry.gear ?? undefined,
        fuelLevel,
        fuelConsumption: pid('fuelConsumption', 'cons', v.cons),
        batterySoc: finiteOrUndefined(telemetry.batterySoc),
        batteryVolts,
        outsideTemp,
        cabinTemp: finiteOrUndefined(telemetry.cabinTempC),
        doorsLocked: telemetry.doorsLocked ?? undefined,
        trunkOpen: telemetry.trunkOpen ?? undefined,
        headlightsOn: telemetry.headlightsOn ?? undefined,
        seatHeatLeft: telemetry.seatHeatLeft ?? undefined,
        seatHeatRight: telemetry.seatHeatRight ?? undefined,
        recirculation: telemetry.recirculation ?? undefined,
        defrostFront: telemetry.defrostFront ?? undefined,
        odometer: finiteOrUndefined(telemetry.odometerKm),
        tripDistance: finiteOrUndefined(telemetry.tripKm),
        tripFuelLiters: finiteOrUndefined(telemetry.tripFuelLiters),
        avgSpeed: finiteOrUndefined(telemetry.avgSpeedKmh),
        driveMinutes: finiteOrUndefined(telemetry.driveMinutes),
        vin: obdState?.vin ? obdState.vin : undefined,
        milOn: obdState?.mil ? obdState.mil.on : undefined,
        dtcCount: typeof totalDtc === 'number' && Number.isFinite(totalDtc) ? totalDtc : undefined,
      },
      { nowMs, quality: 'good', measuredAt },
    );

    if (typeof rpm === 'number') {
      bus.publishMany(BUS_SOURCES.computed, {engineRunning: rpm > 200}, {
        quality: 'estimated', nowMs, measuredAt: {engineRunning: measuredAt.rpm ?? nowMs},
      });
    } else {
      bus.clearSourceKey(BUS_SOURCES.computed.id, 'engineRunning', nowMs);
    }

    if (hasAnyValidTire(telemetry.tiresBar) && tpmsStatus?.source === 'obd-can') {
      bus.publish(activeSource, 'tyres', telemetry.tiresBar, { nowMs, quality: 'good' });
    } else {
      bus.clearSourceKey(activeSource.id, 'tyres', nowMs);
    }
  } else {
    bus.clearSourceKey(BUS_SOURCES.computed.id, 'engineRunning', nowMs);
  }

  // Standalone BLE / Android Bluetooth TPMS has its own source independent of OBD.
  const hasDedicatedTpms =
    tpmsStatus?.connected &&
    (tpmsStatus.source === 'ble-tpms' || tpmsStatus.source === 'android-bt-tpms') &&
    hasAnyValidTire(telemetry.tiresBar);

  if (hasDedicatedTpms) {
    bus.publish(BUS_SOURCES.tpmsBle, 'tyres', telemetry.tiresBar, { nowMs, quality: 'good' });
  } else {
    bus.clearSourceKey(BUS_SOURCES.tpmsBle.id, 'tyres', nowMs);
  }
}

export function publishGpsToBus(
  bus: VehicleBus,
  gps: GpsReading,
  nowMs: number = Date.now(),
): void {
  if (!gps.available) {
    bus.clearSource(BUS_SOURCES.gps.id, nowMs);
    return;
  }

  const age = gps.fixAgeMs;
  if (age !== undefined && (!Number.isFinite(age) || age < 0)) {
    bus.clearSource(BUS_SOURCES.gps.id, nowMs);
    return;
  }
  const measuredAt = nowMs - (age ?? 0);
  bus.publishMany(
    BUS_SOURCES.gps,
    {
      gpsSpeed: finiteOrUndefined(gps.speedKmh),
      headingDeg: finiteOrUndefined(gps.headingDeg),
      altitudeM: finiteOrUndefined(gps.altitudeM),
    },
    { nowMs, quality: 'good', measuredAt: { gpsSpeed: measuredAt, headingDeg: measuredAt, altitudeM: measuredAt } },
  );
}

export function publishWeatherToBus(
  bus: VehicleBus,
  temperatureC: number | null | undefined,
  nowMs: number = Date.now(),
): void {
  const temp = finiteOrUndefined(temperatureC);
  if (temp === undefined) {
    bus.clearSourceKey(BUS_SOURCES.weather.id, 'forecastTemp', nowMs);
    return;
  }
  bus.publish(BUS_SOURCES.weather, 'forecastTemp', temp, {
    quality: 'estimated',
    nowMs,
  });
}

export function publishMcuStateToBus(
  bus: VehicleBus,
  mcu: NativeMcuSnapshot | null | undefined,
  nowMs: number = Date.now(),
): void {
  if (!mcu) return;
  if (mcu.accPowered === null) bus.clearSourceKey(BUS_SOURCES.mcu.id, 'ignition', nowMs);
  if (mcu.headlightsOn === null) bus.clearSourceKey(BUS_SOURCES.mcu.id, 'headlightsOn', nowMs);
  if (mcu.reverseGear === null) bus.clearSourceKey(BUS_SOURCES.mcu.id, 'reverseGear', nowMs);
  bus.publishMany(
    BUS_SOURCES.mcu,
    {
      reverseGear: typeof mcu.reverseGear === 'boolean' ? mcu.reverseGear : undefined,
      headlightsOn: typeof mcu.headlightsOn === 'boolean' ? mcu.headlightsOn : undefined,
      ignition: typeof mcu.accPowered === 'boolean' ? mcu.accPowered : undefined,
      batteryVolts: finiteOrUndefined(mcu.voltage12v),
      outsideTemp: finiteOrUndefined(mcu.outsideTempC),
    },
    { nowMs, quality: 'good' },
  );
}
