import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BluetoothDevice, GpsReading, NetworkLiveStatus } from '../types/launcher';
import type {
  NativeHardwareActionResult,
  NativeHardwareEventPayload,
  SystemCapabilities,
} from '../types/nativeBridge';
import {
  getNativeBridge,
  parseBridgePayload,
  parseHardwareActionResult,
  subscribeNativeEvent,
} from '../utils/nativeBridge';

const SAVED_BT_STORAGE_KEY = 'moondrive_saved_bt_v1';
const LEGACY_SAVED_BT_STORAGE_KEY = 'monodrive_saved_bt_v1';
const LEGACY_BT_STORAGE_KEY = 'monodrive_paired_bt_v1';

const DEFAULT_CAPABILITIES: SystemCapabilities = {
  canToggleWifi: false,
  canToggleMobileData: false,
  canToggleBluetooth: false,
  canToggleHotspot: false,
  canToggleGps: false,
  canToggleAirplaneMode: false,
  canSetVolume: false,
  canSetBrightness: false,
  canRebootShutdown: false,
  canControlFmTuner: false,
};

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

function normalizeSavedDevice(raw: BluetoothDevice): BluetoothDevice {
  return {
    ...raw,
    paired: false,
    connected: false,
    origin: 'saved',
  };
}

function normalizeAndroidDevice(raw: BluetoothDevice): BluetoothDevice {
  return {
    ...raw,
    paired: raw.paired ?? true,
    connected: Boolean(raw.connected),
    origin: 'android',
  };
}

function loadSavedBtDevices(): BluetoothDevice[] {
  try {
    const raw =
      localStorage.getItem(SAVED_BT_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_SAVED_BT_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_BT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as BluetoothDevice[]).map(normalizeSavedDevice);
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
  const [savedBtDevices, setSavedBtDevices] = useState<BluetoothDevice[]>(() =>
    loadSavedBtDevices(),
  );
  const [androidPairedDevices, setAndroidPairedDevices] = useState<BluetoothDevice[]>([]);
  const [capabilities, setCapabilities] = useState<SystemCapabilities>(() => {
    const bridge = getNativeBridge();
    const initial = parseBridgePayload<Partial<SystemCapabilities>>(
      bridge?.getSystemCapabilities?.(),
    );
    return {
      ...DEFAULT_CAPABILITIES,
      canSetVolume: typeof bridge?.setVolume === 'function',
      canSetBrightness: typeof bridge?.setBrightness === 'function',
      canControlFmTuner: typeof bridge?.setFmFrequency === 'function',
      ...(initial ?? {}),
    };
  });
  const [ramTotalGb] = useState<number | null>(() => {
    const dm = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    return typeof dm === 'number' ? dm : null;
  });
  const nativeGpsActiveRef = useRef<boolean>(false);

  const isNativeAndroid = Boolean(getNativeBridge());

  const connectedBtDevices = useMemo(
    () => androidPairedDevices.filter((d) => d.connected),
    [androidPairedDevices],
  );

  useEffect(() => {
    localStorage.setItem(SAVED_BT_STORAGE_KEY, JSON.stringify(savedBtDevices));
    localStorage.removeItem(LEGACY_BT_STORAGE_KEY);
  }, [savedBtDevices]);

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

  // Native Android paired/connected Bluetooth devices & system capabilities sync
  useEffect(() => {
    const bridge = getNativeBridge();
    const initialBt = parseBridgePayload<BluetoothDevice[]>(
      bridge?.getBluetoothDevices?.() ?? bridge?.getPairedBluetoothDevices?.(),
    );
    if (Array.isArray(initialBt)) {
      setAndroidPairedDevices(initialBt.map(normalizeAndroidDevice));
    }

    const onHardwareEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeHardwareEventPayload>).detail;
      if (!detail || typeof detail !== 'object') return;

      if (Array.isArray(detail.pairedDevices) || Array.isArray(detail.connectedDevices)) {
        const connectedIds = new Set(
          (detail.connectedDevices ?? [])
            .filter((d) => d.connected !== false)
            .map((d) => d.address || d.id),
        );
        const merged = (detail.pairedDevices ?? detail.connectedDevices ?? []).map((d) =>
          normalizeAndroidDevice({
            ...d,
            connected: Boolean(d.connected) || connectedIds.has(d.address || d.id),
          }),
        );
        setAndroidPairedDevices(merged);
      }

      if (detail.capabilities && typeof detail.capabilities === 'object') {
        setCapabilities((prev) => ({ ...prev, ...detail.capabilities }));
      }
    };
    return subscribeNativeEvent('hardware', onHardwareEvent);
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
    const unsubNativeGps = subscribeNativeEvent('gps', onNativeGps);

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
      unsubNativeGps();
      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [gpsEnabled, airplaneMode]);

  const refreshNativeBluetooth = useCallback((): BluetoothDevice[] | null => {
    const bridge = getNativeBridge();
    if (!bridge) return null;
    const raw = bridge.getBluetoothDevices?.() ?? bridge.getPairedBluetoothDevices?.();
    const list = parseBridgePayload<BluetoothDevice[]>(raw);
    if (!Array.isArray(list)) return null;
    const normalized = list.map(normalizeAndroidDevice);
    setAndroidPairedDevices(normalized);
    return normalized;
  }, []);

  const connectOrDisconnectNativeBt = useCallback(
    (idOrAddress: string, connect: boolean): NativeHardwareActionResult => {
      const bridge = getNativeBridge();
      if (!bridge) {
        return {
          status: 'unavailable',
          reason: 'Android Bridge недоступен в браузерном режиме',
        };
      }
      const fn = connect ? bridge.connectBluetoothDevice : bridge.disconnectBluetoothDevice;
      if (typeof fn !== 'function') {
        return {
          status: 'unavailable',
          reason: connect
            ? 'Метод connectBluetoothDevice отсутствует в Kotlin-модуле'
            : 'Метод disconnectBluetoothDevice отсутствует в Kotlin-модуле',
        };
      }
      try {
        const raw = fn(idOrAddress);
        const parsed = parseHardwareActionResult(raw);
        if (parsed.status === 'rejected' && !parsed.reason) {
          return {
            status: 'rejected',
            reason: connect
              ? 'Система отклонила подключение к Bluetooth-устройству'
              : 'Система отклонила отключение Bluetooth-устройства',
          };
        }
        return parsed;
      } catch {
        return {
          status: 'rejected',
          reason: 'Ошибка вызова нативного Bluetooth-метода',
        };
      }
    },
    [],
  );

  const saveBtDevice = useCallback((name: string, type: BluetoothDevice['type'] = 'audio') => {
    const clean = name.trim();
    if (!clean) return;
    const entry: BluetoothDevice = {
      id: `saved-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      type,
      paired: false,
      connected: false,
      origin: 'saved',
      profiles: 'Локальный профиль',
    };
    setSavedBtDevices((prev) => [entry, ...prev.filter((d) => d.name !== clean)].slice(0, 12));
  }, []);

  const removeSavedBtDevice = useCallback((id: string) => {
    setSavedBtDevices((prev) => prev.filter((d) => d.id !== id));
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
    savedBtDevices,
    androidPairedDevices,
    connectedBtDevices,
    refreshNativeBluetooth,
    connectOrDisconnectNativeBt,
    saveBtDevice,
    removeSavedBtDevice,
    capabilities,
    isNativeAndroid,
    ramTotalGb,
    readJsHeapMb,
  };
}
