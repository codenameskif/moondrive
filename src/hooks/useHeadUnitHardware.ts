import { useCallback, useEffect, useRef, useState } from 'react';
import type { BluetoothDevice, GpsReading, NetworkLiveStatus } from '../types/launcher';
import type { NativeHardwareEventPayload } from '../types/nativeBridge';
import { getNativeBridge, NATIVE_EVENTS, parseBridgePayload } from '../utils/nativeBridge';

const PAIRED_BT_STORAGE_KEY = 'monodrive_paired_bt_v1';

interface NetworkInfoLike {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  addEventListener?: (type: string, cb: () => void) => void;
  removeEventListener?: (type: string, cb: () => void) => void;
}

function readNetworkStatus(): NetworkLiveStatus {
  if (typeof navigator === 'undefined') {
    return { online: false, connectionType: null, effectiveType: null, downlinkMbps: null };
  }
  const conn = (navigator as Navigator & { connection?: NetworkInfoLike }).connection;
  return {
    online: navigator.onLine,
    connectionType: conn?.type ?? null,
    effectiveType: conn?.effectiveType ?? null,
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : null,
  };
}

function loadPairedBtDevices(): BluetoothDevice[] {
  try {
    const raw = localStorage.getItem(PAIRED_BT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BluetoothDevice[]) : [];
  } catch {
    return [];
  }
}

export function useHeadUnitHardware(gpsEnabled: boolean, airplaneMode: boolean) {
  const [network, setNetwork] = useState<NetworkLiveStatus>(() => readNetworkStatus());
  const [gps, setGps] = useState<GpsReading>({
    available: false,
    latitude: null,
    longitude: null,
    headingDeg: null,
    altitudeM: null,
    speedKmh: null,
    accuracyM: null,
    error: null,
  });
  const [pairedBtDevices, setPairedBtDevices] = useState<BluetoothDevice[]>(() => loadPairedBtDevices());
  const [ramTotalGb] = useState<number | null>(() => {
    const dm = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    return typeof dm === 'number' ? dm : null;
  });
  const nativeGpsActiveRef = useRef<boolean>(false);

  useEffect(() => {
    localStorage.setItem(PAIRED_BT_STORAGE_KEY, JSON.stringify(pairedBtDevices));
  }, [pairedBtDevices]);

  // Real Browser / Head-Unit Network Listeners
  useEffect(() => {
    const update = () => setNetwork(readNetworkStatus());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const conn = (navigator as Navigator & { connection?: NetworkInfoLike }).connection;
    conn?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      conn?.removeEventListener?.('change', update);
    };
  }, []);

  // Native Android paired Bluetooth devices sync
  useEffect(() => {
    const bridge = getNativeBridge();
    const initialBt = parseBridgePayload<BluetoothDevice[]>(bridge?.getPairedBluetoothDevices?.());
    if (Array.isArray(initialBt)) {
      setPairedBtDevices(initialBt);
    }

    const onHardwareEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeHardwareEventPayload>).detail;
      if (detail && Array.isArray(detail.pairedDevices)) {
        setPairedBtDevices(detail.pairedDevices);
      }
    };
    window.addEventListener(NATIVE_EVENTS.hardware, onHardwareEvent);
    return () => {
      window.removeEventListener(NATIVE_EVENTS.hardware, onHardwareEvent);
    };
  }, []);

  // Native Android Location API + Browser Geolocation Fallback
  useEffect(() => {
    const bridge = getNativeBridge();
    bridge?.setGpsEnabled?.(gpsEnabled && !airplaneMode);

    if (!gpsEnabled || airplaneMode) {
      nativeGpsActiveRef.current = false;
      setGps({
        available: false,
        latitude: null,
        longitude: null,
        headingDeg: null,
        altitudeM: null,
        speedKmh: null,
        accuracyM: null,
        error: airplaneMode ? 'Режим полета' : 'GPS отключен',
      });
      return;
    }

    const applyNativeGps = (patch: Partial<GpsReading> | null) => {
      if (!patch) return false;
      nativeGpsActiveRef.current = true;
      setGps((prev) => ({
        available:
          patch.available ??
          (typeof patch.latitude === 'number' && typeof patch.longitude === 'number'
            ? true
            : prev.available),
        latitude: typeof patch.latitude === 'number' ? Number(patch.latitude.toFixed(5)) : prev.latitude,
        longitude: typeof patch.longitude === 'number' ? Number(patch.longitude.toFixed(5)) : prev.longitude,
        headingDeg:
          typeof patch.headingDeg === 'number' && !Number.isNaN(patch.headingDeg)
            ? Math.round(patch.headingDeg)
            : prev.headingDeg,
        altitudeM: typeof patch.altitudeM === 'number' ? Math.round(patch.altitudeM) : prev.altitudeM,
        speedKmh:
          typeof patch.speedKmh === 'number' && patch.speedKmh >= 0
            ? Math.round(patch.speedKmh)
            : prev.speedKmh,
        accuracyM: typeof patch.accuracyM === 'number' ? Math.round(patch.accuracyM) : prev.accuracyM,
        error: patch.error !== undefined ? patch.error : null,
      }));
      return true;
    };

    const initialNativeLoc = parseBridgePayload<Partial<GpsReading>>(bridge?.getLocation?.());
    const hasNativeLocationApi = Boolean(bridge?.getLocation);
    if (initialNativeLoc) {
      applyNativeGps(initialNativeLoc);
    }

    const onNativeGps = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<GpsReading>>).detail;
      if (detail && typeof detail === 'object') {
        applyNativeGps(detail);
      }
    };
    window.addEventListener(NATIVE_EVENTS.gps, onNativeGps);

    let watchId: number | null = null;
    if (!hasNativeLocationApi && typeof navigator !== 'undefined' && navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (nativeGpsActiveRef.current) return;
          setGps({
            available: true,
            latitude: Number(pos.coords.latitude.toFixed(5)),
            longitude: Number(pos.coords.longitude.toFixed(5)),
            headingDeg:
              typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
                ? Math.round(pos.coords.heading)
                : null,
            altitudeM:
              typeof pos.coords.altitude === 'number' ? Math.round(pos.coords.altitude) : null,
            speedKmh:
              typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
                ? Math.round(pos.coords.speed * 3.6)
                : null,
            accuracyM: Math.round(pos.coords.accuracy),
            error: null,
          });
        },
        (err) => {
          if (nativeGpsActiveRef.current) return;
          setGps((prev) => ({
            ...prev,
            available: false,
            error: err.code === 1 ? 'Нет разрешения на GPS' : 'Ожидание сигнала GPS',
          }));
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
      );
    } else if (!hasNativeLocationApi && (typeof navigator === 'undefined' || !navigator.geolocation)) {
      setGps((prev) => ({
        ...prev,
        available: false,
        error: 'GPS модуль недоступен в браузере',
      }));
    }

    return () => {
      window.removeEventListener(NATIVE_EVENTS.gps, onNativeGps);
      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [gpsEnabled, airplaneMode]);

  const pairRealBluetoothDevice = useCallback(async (): Promise<BluetoothDevice | null> => {
    const bridge = getNativeBridge();
    const nativeDevices = parseBridgePayload<BluetoothDevice[]>(bridge?.getPairedBluetoothDevices?.());
    if (Array.isArray(nativeDevices)) {
      setPairedBtDevices(nativeDevices);
      return nativeDevices[0] ?? null;
    }

    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: { acceptAllDevices?: boolean }) => Promise<{ id: string; name?: string }>;
      };
    };
    if (!nav.bluetooth) return null;
    const dev = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
    const entry: BluetoothDevice = {
      id: dev.id,
      name: dev.name || 'Bluetooth устройство',
      type: dev.name?.toLowerCase().includes('obd') || dev.name?.toLowerCase().includes('elm') ? 'obd' : 'audio',
      connected: true,
      profiles: 'Web Bluetooth GATT',
    };
    setPairedBtDevices((prev) => {
      const rest = prev.filter((d) => d.id !== entry.id).map((d) => ({ ...d, connected: false }));
      return [entry, ...rest];
    });
    return entry;
  }, []);

  const readJsHeapMb = useCallback((): { usedMb: number; limitMb: number } | null => {
    const perf = performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    };
    if (!perf.memory) return null;
    return {
      usedMb: Math.round(perf.memory.usedJSHeapSize / (1024 * 1024)),
      limitMb: Math.round(perf.memory.jsHeapSizeLimit / (1024 * 1024)),
    };
  }, []);

  return {
    network,
    gps,
    pairedBtDevices,
    setPairedBtDevices,
    pairRealBluetoothDevice,
    ramTotalGb,
    readJsHeapMb,
  };
}
