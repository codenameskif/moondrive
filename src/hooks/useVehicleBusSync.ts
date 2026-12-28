import { useHostForeground } from './useHostForeground';
import { useEffect } from 'react';
import type {
  CanBusStatus,
  CarTelemetry,
  GpsReading,
  ObdDiagnosticsState,
  TpmsBridgeStatus,
} from '../types/launcher';
import type { NativeMcuEventPayload, NativeMcuSnapshot } from '../types/nativeBridge';
import { subscribeNativeEvent } from '../utils/nativeBridge';
import { useVehicleBus } from '../contexts/VehicleBusContext';
import {
  publishGpsToBus,
  publishMcuStateToBus,
  publishTelemetryToBus,
  publishWeatherToBus,
} from '../utils/vehicleBusAdapters';

export interface UseVehicleBusSyncOptions {
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  obdState: ObdDiagnosticsState;
  tpmsStatus: TpmsBridgeStatus;
  gps: GpsReading;
  weatherTempC: number | null | undefined;
  mcuSnapshot?: NativeMcuSnapshot | null;
}

/**
 * Synchronizes all live MoonDrive data sources into the unified Vehicle Bus
 * and periodically prunes expired measurements so stale data cleanly falls back.
 */
export function useVehicleBusSync({
  telemetry,
  canStatus,
  obdState,
  tpmsStatus,
  gps,
  weatherTempC,
  mcuSnapshot,
}: UseVehicleBusSyncOptions) {
  const bus = useVehicleBus();
  const foreground = useHostForeground();

  useEffect(() => {
    publishTelemetryToBus(bus, telemetry, canStatus, obdState, tpmsStatus);
  }, [bus, telemetry, canStatus, obdState, tpmsStatus]);

  useEffect(() => {
    publishGpsToBus(bus, gps);
  }, [bus, gps]);

  useEffect(() => {
    publishWeatherToBus(bus, weatherTempC);
  }, [bus, weatherTempC]);

  useEffect(() => {
    if (mcuSnapshot) {
      publishMcuStateToBus(bus, mcuSnapshot);
    }
  }, [bus, mcuSnapshot]);

  useEffect(() => {
    const onMcuEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeMcuEventPayload | undefined>).detail;
      if (detail) {
        publishMcuStateToBus(bus, detail);
      }
    };
    return subscribeNativeEvent('mcu', onMcuEvent);
  }, [bus]);

  useEffect(() => {
    if (!foreground) return;
    bus.pruneExpired();
    const timer = window.setInterval(() => {
      bus.pruneExpired();
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [bus, foreground]);

  return bus;
}
