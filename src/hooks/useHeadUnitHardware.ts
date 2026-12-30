import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { subscribeHostForeground } from './useHostForeground';
import type { BluetoothDevice, GpsReading, NetworkLiveStatus } from '../types/launcher';
import type {
  AnrTelemetrySnapshot,
  DeviceFeaturesSnapshot,
  HeadUnitPlatformSnapshot,
  LauncherStatusSnapshot,
  NativeBtScanStateSnapshot,
  NativeHardwareActionResult,
  NativeHardwareEventPayload,
  NativeLauncherEventPayload,
  NativeOperationResult,
  NativePermissionKey,
  NativePermissionRequestResult,
  NativePermissionsSnapshot,
  NativeWifiStateSnapshot,
  SystemCapabilities,
  SystemEventLogEntry,
} from '../types/nativeBridge';
import {
  generateBridgeRequestId,
  getNativeBridge,
  parseBridgeOperationResult,
  parseBridgePayload,
  parseHardwareActionResult,
  subscribeNativeEvent,
} from '../utils/nativeBridge';
import {
  BACKUP_RESTORED_EVENT,
  notifyExtraStoreDirty,
  sanitizeSavedBtDevices,
} from '../utils/backup';
import { safeLocalStorageSet } from '../utils/errorLog';
import { t, useLang } from '../utils/i18n';
import { hasValidGpsCoordinates, updateGpsFreshness, GPS_MOTION_MAX_AGE_MS, GPS_POSITION_MAX_AGE_MS, type GpsFreshness } from '../utils/gpsFreshness';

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
    return sanitizeSavedBtDevices(JSON.parse(raw)).map(normalizeSavedDevice);
  } catch {
    return [];
  }
}

type GpsErrorCode = 'airplane' | 'disabled' | 'denied' | 'waiting' | 'unsupported';

const GPS_SPEED_DEADZONE_KMH = 2;

export function normalizeGpsSpeedKmh(rawKmh: number | null | undefined): number | null {
  if (typeof rawKmh !== 'number' || !Number.isFinite(rawKmh) || rawKmh < 0) {
    return null;
  }
  return rawKmh < GPS_SPEED_DEADZONE_KMH ? 0 : Math.round(rawKmh);
}

export function normalizeNativeGpsPatch(
  prev: GpsReading,
  patch: Partial<GpsReading>,
): GpsReading {
  const hasCoords = hasValidGpsCoordinates(patch);
  const available = patch.available === false ? false : hasCoords || prev.available;

  let speedKmh: number | null;
  if (!available) {
    speedKmh = null;
  } else if ('speedKmh' in patch) {
    speedKmh = normalizeGpsSpeedKmh(patch.speedKmh);
  } else if (hasCoords) {
    speedKmh = null;
  } else {
    speedKmh = prev.speedKmh;
  }

  let headingDeg: number | null;
  if (!available) {
    headingDeg = null;
  } else if ('headingDeg' in patch) {
    headingDeg =
      typeof patch.headingDeg === 'number' && Number.isFinite(patch.headingDeg)
        ? Math.round(patch.headingDeg)
        : null;
  } else if (hasCoords) {
    headingDeg = null;
  } else {
    headingDeg = prev.headingDeg;
  }

  return {
    available,
    latitude:
      !available ? null : hasCoords
        ? Number(patch.latitude!.toFixed(5))
        : prev.latitude,
    longitude:
      !available ? null : hasCoords
        ? Number(patch.longitude!.toFixed(5))
        : prev.longitude,
    headingDeg,
    altitudeM:
      !available ? null : typeof patch.altitudeM === 'number' && Number.isFinite(patch.altitudeM)
        ? Math.round(patch.altitudeM)
        : prev.altitudeM,
    speedKmh,
    accuracyM:
      !available ? null : typeof patch.accuracyM === 'number' && Number.isFinite(patch.accuracyM)
        ? Math.round(patch.accuracyM)
        : prev.accuracyM,
    satellites:
      typeof patch.satellites === 'number' && Number.isFinite(patch.satellites)
        ? Math.max(0, Math.round(patch.satellites))
        : prev.satellites ?? null,
    fixAgeMs: !available ? undefined : hasCoords
      ? patch.fixAgeMs === undefined ? undefined
        : Number.isFinite(patch.fixAgeMs) && patch.fixAgeMs >= 0 ? patch.fixAgeMs : GPS_POSITION_MAX_AGE_MS + 1
      : prev.fixAgeMs,
    error: patch.error !== undefined ? patch.error : null,
  };
}

export function useHeadUnitHardware(gpsEnabled: boolean, airplaneMode: boolean) {
  const lang = useLang();
  const [network, setNetwork] = useState<NetworkLiveStatus>(() => readNetworkStatus());
  const [gpsErrorCode, setGpsErrorCode] = useState<GpsErrorCode | null>(null);
  const [gps, setGps] = useState<GpsReading>({
    available: false,
    latitude: null,
    longitude: null,
    headingDeg: null,
    altitudeM: null,
    speedKmh: null,
    accuracyM: null,
    satellites: null,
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
    const canWrite =
      typeof bridge?.canWriteSettings === 'function'
        ? Boolean(bridge.canWriteSettings())
        : undefined;
    return {
      ...DEFAULT_CAPABILITIES,
      canSetVolume: typeof bridge?.setVolume === 'function',
      canSetBrightness:
        initial?.canSetBrightness ??
        (canWrite !== undefined ? canWrite : typeof bridge?.setBrightness === 'function'),
      canWriteSettings: initial?.canWriteSettings ?? canWrite ?? false,
      canControlFmTuner: typeof bridge?.setFmFrequency === 'function',
      ...(initial ?? {}),
    };
  });
  const [ramTotalGb] = useState<number | null>(() => {
    const dm = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    return typeof dm === 'number' ? dm : null;
  });
  const [permissionsState, setPermissionsState] = useState<NativePermissionsSnapshot | null>(() =>
    parseBridgePayload<NativePermissionsSnapshot>(getNativeBridge()?.getPermissionsState?.()),
  );
  const [permissionFeedback, setPermissionFeedback] = useState<string | null>(null);
  const [btFeedback, setBtFeedback] = useState<string | null>(null);
  const [launcherFeedback, setLauncherFeedback] = useState<string | null>(null);
  const [deviceFeatures, setDeviceFeatures] = useState<DeviceFeaturesSnapshot | null>(() =>
    parseBridgePayload<DeviceFeaturesSnapshot>(getNativeBridge()?.getDeviceFeatures?.()),
  );
  const [launcherStatus, setLauncherStatus] = useState<LauncherStatusSnapshot | null>(() =>
    parseBridgePayload<LauncherStatusSnapshot>(getNativeBridge()?.getLauncherStatus?.()),
  );
  const [systemEvents, setSystemEvents] = useState<SystemEventLogEntry[]>(() => {
    const raw = parseBridgePayload<SystemEventLogEntry[]>(getNativeBridge()?.getSystemEvents?.());
    return Array.isArray(raw) ? raw : [];
  });
  const [anrTelemetry, setAnrTelemetry] = useState<AnrTelemetrySnapshot | null>(() =>
    parseBridgePayload<AnrTelemetrySnapshot>(getNativeBridge()?.getAnrTelemetry?.()),
  );
  const [wifiState, setWifiState] = useState<NativeWifiStateSnapshot | null>(() =>
    parseBridgePayload<NativeWifiStateSnapshot>(getNativeBridge()?.getWifiState?.()),
  );
  const [btScanState, setBtScanState] = useState<NativeBtScanStateSnapshot | null>(() =>
    parseBridgePayload<NativeBtScanStateSnapshot>(getNativeBridge()?.getBluetoothScanState?.()),
  );
  const [headUnitPlatform, setHeadUnitPlatform] = useState<HeadUnitPlatformSnapshot | null>(() => {
    const hw = parseBridgePayload<NativeHardwareEventPayload>(getNativeBridge()?.getHardwareState?.());
    if (!hw) return null;
    return {
      platformVendor: hw.platformVendor,
      platformChip: hw.platformChip,
      fytMcuDetected: hw.fytMcuDetected,
      topwayBtDetected: hw.topwayBtDetected,
      mtcDetected: hw.mtcDetected,
      headlightsOn: hw.headlightsOn,
      accPowered: hw.accPowered,
      sleepState: hw.sleepState,
      reverseGear: hw.reverseGear,
      mcuSource: hw.mcuSource,
      accSource: hw.accSource,
      wakeTimestamp: hw.wakeTimestamp,
      btProfilesReady: hw.btProfilesReady ?? null,
    };
  });
  const nativeGpsActiveRef = useRef<boolean>(false);

  const isNativeAndroid = Boolean(getNativeBridge());

  const connectedBtDevices = useMemo(
    () => androidPairedDevices.filter((d) => d.connected),
    [androidPairedDevices],
  );

  const appendSystemEvent = useCallback(
    (entry: Omit<SystemEventLogEntry, 'id' | 'timestamp'>) => {
      const created: SystemEventLogEntry = {
        ...entry,
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
      };
      setSystemEvents((prev) => [created, ...prev].slice(0, 150));
    },
    [],
  );

  const btSkipDirtyRef = useRef<boolean>(true);

  useEffect(() => {
    safeLocalStorageSet(
      SAVED_BT_STORAGE_KEY,
      JSON.stringify(savedBtDevices),
      'SAVED_BT_SAVE_ERROR',
    );
    try {
      localStorage.removeItem(LEGACY_BT_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (btSkipDirtyRef.current) {
      btSkipDirtyRef.current = false;
      return;
    }
    notifyExtraStoreDirty();
  }, [savedBtDevices]);

  useEffect(() => {
    const onBackupRestored = () => {
      btSkipDirtyRef.current = true;
      setSavedBtDevices(loadSavedBtDevices());
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
  }, []);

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
      if (detail.deviceFeatures && typeof detail.deviceFeatures === 'object') {
        setDeviceFeatures(detail.deviceFeatures);
      }
      if (detail.launcher && typeof detail.launcher === 'object') {
        setLauncherStatus(detail.launcher);
      }
      if (
        detail.platformVendor !== undefined ||
        detail.platformChip !== undefined ||
        detail.fytMcuDetected !== undefined ||
        detail.topwayBtDetected !== undefined ||
        detail.mtcDetected !== undefined ||
        detail.headlightsOn !== undefined ||
        detail.accPowered !== undefined ||
        detail.sleepState !== undefined ||
        detail.reverseGear !== undefined ||
        detail.mcuSource !== undefined || detail.accSource !== undefined ||
        detail.wakeTimestamp !== undefined ||
        detail.btProfilesReady !== undefined
      ) {
        setHeadUnitPlatform((prev) => ({
          ...(prev ?? {}),
          ...(detail.platformVendor !== undefined ? { platformVendor: detail.platformVendor } : {}),
          ...(detail.platformChip !== undefined ? { platformChip: detail.platformChip } : {}),
          ...(detail.fytMcuDetected !== undefined ? { fytMcuDetected: detail.fytMcuDetected } : {}),
          ...(detail.topwayBtDetected !== undefined ? { topwayBtDetected: detail.topwayBtDetected } : {}),
          ...(detail.mtcDetected !== undefined ? { mtcDetected: detail.mtcDetected } : {}),
          ...(detail.headlightsOn !== undefined ? { headlightsOn: detail.headlightsOn } : {}),
          ...(detail.accPowered !== undefined ? { accPowered: detail.accPowered } : {}),
          ...(detail.sleepState !== undefined ? { sleepState: detail.sleepState } : {}),
          ...(detail.reverseGear !== undefined ? { reverseGear: detail.reverseGear } : {}),
          ...(detail.mcuSource !== undefined ? { mcuSource: detail.mcuSource } : {}),
          ...(detail.accSource !== undefined ? { accSource: detail.accSource } : {}),
          ...(detail.wakeTimestamp !== undefined ? { wakeTimestamp: detail.wakeTimestamp } : {}),
          ...(detail.btProfilesReady !== undefined ? { btProfilesReady: detail.btProfilesReady } : {}),
        }));
      }
    };
    const unsubHw = subscribeNativeEvent('hardware', onHardwareEvent);
    const unsubMcuPlatform = subscribeNativeEvent('mcu', onHardwareEvent);

    const onPermissionsEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativePermissionsSnapshot>).detail;
      if (!detail || typeof detail !== 'object' || !Array.isArray(detail.permissions)) return;
      setPermissionsState(detail);

      if (detail.recheckedAfterSettings) {
        const changed = detail.changedKeys ?? [];
        setPermissionFeedback(
          changed.length > 0
            ? t('Статус разрешений обновлён после возврата из настроек ({})', changed.join(', '))
            : t('Разрешения повторно проверены после возврата из настроек Android'),
        );
      } else if (detail.lastRequest?.hasPermanentlyDenied) {
        setPermissionFeedback(
          t('Часть разрешений заблокирована («Больше не спрашивать») — выдайте их в настройках приложения'),
        );
      } else if (detail.lastRequest?.hasDenied) {
        setPermissionFeedback(
          t('Пользователь отклонил запрос разрешения — функции могут быть ограничены'),
        );
      } else if (detail.lastRequest && detail.lastRequest.granted.length > 0) {
        setPermissionFeedback(t('Запрошенные разрешения успешно выданы'));
      }
    };
    const unsubPerms = subscribeNativeEvent('permissions', onPermissionsEvent);

    const onSystemEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<SystemEventLogEntry>).detail;
      if (!detail || typeof detail !== 'object' || !detail.message) return;
      setSystemEvents((prev) => {
        if (prev.some((item) => item.id === detail.id)) return prev;
        return [detail, ...prev].slice(0, 150);
      });
    };
    const unsubSystem = subscribeNativeEvent('system', onSystemEvent);

  const onLauncherEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<NativeLauncherEventPayload>).detail;
    if (detail?.launcher) {
      setLauncherStatus(detail.launcher);
    }
  };
  const unsubLauncher = subscribeNativeEvent('launcher', onLauncherEvent);

  const onOperationEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<NativeOperationResult>).detail;
    if (!detail || typeof detail !== 'object') return;
    const op = detail.operation ?? '';
    const msg = detail.message || detail.reason;

    if (op.startsWith('connectBluetoothDevice') || op.startsWith('disconnectBluetoothDevice')) {
      if (msg) setBtFeedback(msg);
      const rawBt = parseBridgePayload<BluetoothDevice[]>(
        bridge?.getBluetoothDevices?.() ?? bridge?.getPairedBluetoothDevices?.(),
      );
      if (Array.isArray(rawBt)) {
        setAndroidPairedDevices(rawBt.map(normalizeAndroidDevice));
      }
    } else if (
      op.startsWith('requestPermission') ||
      op === 'requestAllRuntimePermissions' ||
      op === 'requestPermissionsForKeys'
    ) {
      if (msg) setPermissionFeedback(msg);
      const snap = parseBridgePayload<NativePermissionsSnapshot>(
        bridge?.getPermissionsState?.(),
      );
      if (snap) setPermissionsState(snap);
    } else if (op === 'requestDefaultLauncher') {
      if (msg) setLauncherFeedback(msg);
      const launcher = parseBridgePayload<LauncherStatusSnapshot>(
        bridge?.getLauncherStatus?.(),
      );
      if (launcher) setLauncherStatus(launcher);
    }
  };
  const unsubOperation = subscribeNativeEvent('operation', onOperationEvent);

  const onWifiEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<NativeWifiStateSnapshot>).detail;
    if (detail && typeof detail === 'object') {
      setWifiState(detail);
    }
  };
  const unsubWifi = subscribeNativeEvent('wifi', onWifiEvent);

    const onBtScanEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeBtScanStateSnapshot>).detail;
      if (detail && typeof detail === 'object') {
        setBtScanState(detail);
      }
    };
    const unsubBtScan = subscribeNativeEvent('bluetoothScan', onBtScanEvent);

    const onAnrEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<AnrTelemetrySnapshot>).detail;
      if (detail && typeof detail === 'object') {
        setAnrTelemetry(detail);
      }
    };
    const unsubAnr = subscribeNativeEvent('anr', onAnrEvent);

    return () => {
      unsubHw();
      unsubMcuPlatform();
      unsubPerms();
      unsubSystem();
      unsubLauncher();
      unsubOperation();
      unsubWifi();
      unsubBtScan();
      unsubAnr();
    };
  }, []);

  // Native Android Location API + Browser Geolocation Fallback
  useEffect(() => {
    const bridge = getNativeBridge();
    try { bridge?.setGpsEnabled?.(gpsEnabled && !airplaneMode); } catch { /* optional native API */ }

    if (!gpsEnabled || airplaneMode) {
      nativeGpsActiveRef.current = false;
      setGpsErrorCode(airplaneMode ? 'airplane' : 'disabled');
      setGps({
        available: false,
        latitude: null,
        longitude: null,
        headingDeg: null,
        altitudeM: null,
        speedKmh: null,
        accuracyM: null,
        satellites: null,
        error: null,
      });
      return;
    }

    const isSameGpsReading = (a: GpsReading, b: GpsReading): boolean =>
      a.available === b.available &&
      a.latitude === b.latitude &&
      a.longitude === b.longitude &&
      a.headingDeg === b.headingDeg &&
      a.altitudeM === b.altitudeM &&
      a.speedKmh === b.speedKmh &&
      a.accuracyM === b.accuracyM &&
      a.satellites === b.satellites &&
      a.error === b.error && a.fixAgeMs === b.fixAgeMs;

    let freshness: GpsFreshness | null = null;
    let expiryTimer: number | undefined;
    let disposed = false;
    nativeGpsActiveRef.current = false;
    const clearExpiry = () => {
      if (expiryTimer !== undefined) window.clearTimeout(expiryTimer);
      expiryTimer = undefined;
    };
    const checkExpiry = () => {
      clearExpiry();
      if (disposed || !freshness) return;
      const now = Date.now();
      if (now >= freshness.positionUntil) {
        freshness = null;
        setGpsErrorCode('waiting');
        setGps(prev => prev.available || prev.speedKmh !== null || prev.headingDeg !== null
          ? { ...prev, available: false, latitude: null, longitude: null, speedKmh: null, headingDeg: null, altitudeM: null, accuracyM: null, fixAgeMs: undefined, error: null }
          : prev);
        return;
      }
      if (now >= freshness.motionUntil) {
        const expiredAge = now - (freshness.motionUntil - GPS_MOTION_MAX_AGE_MS);
        setGps(prev => prev.speedKmh !== null || prev.headingDeg !== null ||
          (prev.fixAgeMs ?? 0) < GPS_MOTION_MAX_AGE_MS
          ? { ...prev, speedKmh: null, headingDeg: null, fixAgeMs: Math.max(prev.fixAgeMs ?? 0, expiredAge) } : prev);
      }
      const next = now < freshness.motionUntil ? freshness.motionUntil : freshness.positionUntil;
      expiryTimer = window.setTimeout(checkExpiry, Math.max(1, next - now));
    };
    const applyReading = (patch: Partial<GpsReading>) => {
      if (disposed) return;
      const now = Date.now();
      freshness = updateGpsFreshness(freshness, patch, now);
      const age = freshness ? Math.max(0, now - (freshness.motionUntil - GPS_MOTION_MAX_AGE_MS)) : undefined;
      setGpsErrorCode(null);
      setGps(prev => {
        const next = normalizeNativeGpsPatch(prev, patch);
        if (next.available && age !== undefined) next.fixAgeMs = age;
        // Even unchanged coordinates may be a new physical fix.
        return !hasValidGpsCoordinates(patch) && isSameGpsReading(prev, next) ? prev : next;
      });
      checkExpiry();
    };
    const applyNativeGps = (patch: Partial<GpsReading> | null) => {
      if (!patch || disposed) return false;
      nativeGpsActiveRef.current = true;
      applyReading(patch);
      return true;
    };

    const hasNativeLocationApi = Boolean(bridge?.getLocation);
    const readNativeLocation = () => {
      try { return applyNativeGps(parseBridgePayload<Partial<GpsReading>>(bridge?.getLocation?.())); }
      catch { return false; }
    };

    const onNativeGps = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<GpsReading>>).detail;
      if (detail && typeof detail === 'object') {
        applyNativeGps(detail);
        stopWatch();
      }
    };
    const unsubNativeGps = subscribeNativeEvent('gps', onNativeGps);

    let watchId: number | null = null;
    let watchGeneration = 0;
    const stopWatch = () => {
      watchGeneration++;
      if (watchId !== null) {
        try { navigator.geolocation.clearWatch(watchId); } catch { /* optional browser API */ }
        watchId = null;
      }
    };
    const startWatch = () => {
      if (watchId !== null || nativeGpsActiveRef.current) return;
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!hasNativeLocationApi) setGpsErrorCode('unsupported');
        return;
      }
      const generation = ++watchGeneration;
      try { watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (disposed || generation !== watchGeneration || nativeGpsActiveRef.current) return;
          const next: GpsReading = {
            available: true,
            fixAgeMs: Math.max(0, Date.now() - pos.timestamp),
            latitude: Number(pos.coords.latitude.toFixed(5)),
            longitude: Number(pos.coords.longitude.toFixed(5)),
            headingDeg:
              typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
                ? Math.round(pos.coords.heading)
                : null,
            altitudeM:
              typeof pos.coords.altitude === 'number' ? Math.round(pos.coords.altitude) : null,
            speedKmh:
              typeof pos.coords.speed === 'number'
                ? normalizeGpsSpeedKmh(pos.coords.speed * 3.6)
                : null,
            accuracyM: Math.round(pos.coords.accuracy),
            satellites: null,
            error: null,
          };
          applyReading(next);
        },
        (err) => {
          if (disposed || generation !== watchGeneration || nativeGpsActiveRef.current) return;
          freshness = null;
          clearExpiry();
          setGpsErrorCode(err.code === 1 ? 'denied' : 'waiting');
          setGps((prev) =>
            !prev.available && prev.error === null
              ? prev
              : {
                  ...prev,
                  available: false,
                  latitude: null,
                  longitude: null,
                  speedKmh: null,
                  headingDeg: null,
                  altitudeM: null,
                  accuracyM: null,
                  error: null,
                },
          );
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
      ); } catch { setGpsErrorCode('waiting'); }
    };
    const unsubscribeForeground = subscribeHostForeground(active => {
      if (disposed) return;
      if (!active) { stopWatch(); clearExpiry(); return; }
      checkExpiry();
      if (readNativeLocation() || nativeGpsActiveRef.current) stopWatch();
      else startWatch();
    });
    return () => {
      disposed = true;
      clearExpiry();
      unsubscribeForeground();
      unsubNativeGps();
      stopWatch();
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
          reason: t('Android Bridge недоступен в браузерном режиме'),
        };
      }
      const hasSync = connect
        ? typeof bridge.connectBluetoothDevice === 'function'
        : typeof bridge.disconnectBluetoothDevice === 'function';
      const hasAsync = connect
        ? typeof bridge.connectBluetoothDeviceAsync === 'function'
        : typeof bridge.disconnectBluetoothDeviceAsync === 'function';
      if (!hasSync && !hasAsync) {
        return {
          status: 'unavailable',
          reason: connect
            ? t('Метод connectBluetoothDevice отсутствует в Kotlin-модуле')
            : t('Метод disconnectBluetoothDevice отсутствует в Kotlin-модуле'),
        };
      }
      try {
        const requestId = generateBridgeRequestId(connect ? 'bt-conn' : 'bt-disc');
        const raw = hasAsync
          ? connect
            ? bridge.connectBluetoothDeviceAsync!(idOrAddress, requestId)
            : bridge.disconnectBluetoothDeviceAsync!(idOrAddress, requestId)
          : connect
            ? bridge.connectBluetoothDevice!(idOrAddress)
            : bridge.disconnectBluetoothDevice!(idOrAddress);
        const parsed = parseHardwareActionResult(raw);
        if (parsed.message || parsed.reason) {
          setBtFeedback(parsed.message || parsed.reason || null);
        }
        if (parsed.status === 'rejected' && !parsed.reason) {
          return {
            status: 'rejected',
            reason: connect
              ? t('Система отклонила подключение к Bluetooth-устройству')
              : t('Система отклонила отключение Bluetooth-устройства'),
          };
        }
        return parsed;
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        return {
          status: 'rejected',
          reason: t('Ошибка вызова нативного Bluetooth-метода: {}', detail),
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
      profiles: t('Локальный профиль'),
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

  const recheckPermissions = useCallback((): NativePermissionsSnapshot | null => {
    const bridge = getNativeBridge();
    if (!bridge?.recheckPermissions && !bridge?.getPermissionsState) {
      setPermissionFeedback(t('Управление разрешениями Android доступно только внутри APK'));
      return null;
    }
    const snap = parseBridgePayload<NativePermissionsSnapshot>(
      bridge.recheckPermissions?.() ?? bridge.getPermissionsState?.(),
    );
    if (snap) {
      setPermissionsState(snap);
      setPermissionFeedback(t('Статус разрешений Android обновлён'));
    }
    return snap;
  }, []);

  const requestPermission = useCallback(
    (key: NativePermissionKey | string): NativePermissionRequestResult => {
      const bridge = getNativeBridge();
      if (!bridge?.requestPermission && !bridge?.requestPermissionAsync) {
        setPermissionFeedback(t('Запрос разрешений доступен только внутри Android APK'));
        return { status: 'unavailable', key };
      }
      const reqId = generateBridgeRequestId('perm');
      const raw = bridge.requestPermissionAsync
        ? bridge.requestPermissionAsync(key, reqId)
        : bridge.requestPermission?.(key);
      const parsed = parseBridgeOperationResult(raw);
      if (parsed.granted) {
        setPermissionFeedback(parsed.message || t('Это разрешение уже выдано'));
        const snap = parseBridgePayload<NativePermissionsSnapshot>(bridge.getPermissionsState?.());
        if (snap) setPermissionsState(snap);
      } else if (parsed.openedSettings) {
        setPermissionFeedback(
          parsed.reason ||
            parsed.message ||
            t('Открыты системные настройки — после возврата статус обновится автоматически'),
        );
      } else if (parsed.status === 'rejected' || parsed.status === 'error') {
        setPermissionFeedback(parsed.reason || t('Не удалось запустить запрос разрешения'));
      }
      return parsed;
    },
    [],
  );

  const requestAllRuntimePermissions = useCallback((): NativePermissionRequestResult => {
    const bridge = getNativeBridge();
    if (!bridge?.requestAllRuntimePermissions && !bridge?.requestAllRuntimePermissionsAsync) {
      setPermissionFeedback(t('Запрос разрешений доступен только внутри Android APK'));
      return { status: 'unavailable' };
    }
    const reqId = generateBridgeRequestId('perms');
    const raw = bridge.requestAllRuntimePermissionsAsync
      ? bridge.requestAllRuntimePermissionsAsync(reqId)
      : bridge.requestAllRuntimePermissions?.();
    const parsed = parseBridgeOperationResult(raw);
    if (parsed.granted) {
      setPermissionFeedback(parsed.message || t('Все runtime-разрешения уже выданы'));
    } else if (parsed.openedSettings) {
      setPermissionFeedback(
        parsed.reason || t('Открыты настройки приложения для ручной выдачи разрешений'),
      );
    } else if (parsed.status === 'rejected' || parsed.status === 'error') {
      setPermissionFeedback(parsed.reason || t('Не удалось запросить разрешения'));
    }
    return parsed;
  }, []);

  const requestPermissionsForKeys = useCallback(
    (keys: Array<NativePermissionKey | string>): NativePermissionRequestResult => {
      const bridge = getNativeBridge();
      const csv = keys.map((k) => k.trim()).filter(Boolean).join(',');
      if (!bridge) {
        setPermissionFeedback(t('Запрос разрешений доступен только внутри Android APK'));
        return { status: 'unavailable' };
      }
      if (!bridge.requestPermissionsForKeys && !bridge.requestPermissionsForKeysAsync) {
        return requestAllRuntimePermissions();
      }
      const reqId = generateBridgeRequestId('perms-keys');
      const raw = bridge.requestPermissionsForKeysAsync
        ? bridge.requestPermissionsForKeysAsync(csv, reqId)
        : bridge.requestPermissionsForKeys?.(csv);
      const parsed = parseBridgeOperationResult(raw);
      if (parsed.granted) {
        setPermissionFeedback(parsed.message || t('Выбранные разрешения уже выданы'));
        const snap = parseBridgePayload<NativePermissionsSnapshot>(bridge.getPermissionsState?.());
        if (snap) setPermissionsState(snap);
      } else if (parsed.openedSettings) {
        setPermissionFeedback(
          parsed.reason || t('Открыты настройки приложения для ручной выдачи разрешений'),
        );
      } else if (parsed.status === 'rejected' || parsed.status === 'error') {
        setPermissionFeedback(parsed.reason || t('Не удалось запросить разрешения'));
      }
      return parsed;
    },
    [requestAllRuntimePermissions],
  );

  const openPermissionSettings = useCallback(
    (key: NativePermissionKey | string): boolean => {
      const bridge = getNativeBridge();
      if (!bridge?.openPermissionSettings) {
        setPermissionFeedback(t('Системные настройки доступны только внутри Android APK'));
        return false;
      }
      const opened = bridge.openPermissionSettings(key) === true;
      if (opened) {
        setPermissionFeedback(
          t('Открыты настройки Android — при возврате разрешения проверятся повторно'),
        );
      }
      return opened;
    },
    [],
  );

  const requestDefaultLauncher = useCallback((): NativeOperationResult => {
    const bridge = getNativeBridge();
    const hasAsync = typeof bridge?.requestDefaultLauncherAsync === 'function';
    const hasSync = typeof bridge?.requestDefaultLauncher === 'function';
    const hasLegacy = typeof bridge?.openLauncherChooser === 'function';
    if (!bridge || (!hasAsync && !hasSync && !hasLegacy)) {
      const res: NativeOperationResult = {
        status: 'unavailable',
        operation: 'requestDefaultLauncher',
        reason: t('Назначение главного экрана доступно только внутри Android APK'),
      };
      appendSystemEvent({
        level: 'warn',
        category: 'launcher',
        code: 'APK_ONLY',
        operation: 'requestDefaultLauncher',
        status: 'unavailable',
        message: res.reason!,
      });
      return res;
    }
    try {
      const reqId = generateBridgeRequestId('home');
      const raw = hasAsync
        ? bridge.requestDefaultLauncherAsync!(reqId)
        : hasSync
          ? bridge.requestDefaultLauncher!()
          : bridge.openLauncherChooser!();
      const parsed = parseBridgeOperationResult(raw);
      if (parsed.message || parsed.reason) {
        setLauncherFeedback(parsed.message || parsed.reason || null);
      }
      const freshLauncher = parseBridgePayload<LauncherStatusSnapshot>(
        bridge.getLauncherStatus?.(),
      );
      if (freshLauncher) setLauncherStatus(freshLauncher);
      return parsed;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const reason = t('Ошибка вызова назначения главного экрана: {}', detail);
      setLauncherFeedback(reason);
      appendSystemEvent({
        level: 'error',
        category: 'launcher',
        code: 'LAUNCHER_BRIDGE_ERROR',
        operation: 'requestDefaultLauncher',
        status: 'error',
        message: reason,
      });
      return {
        status: 'error',
        operation: 'requestDefaultLauncher',
        reason,
      };
    }
  }, [appendSystemEvent]);

  const refreshSystemDiagnostics = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge) return;
    const features = parseBridgePayload<DeviceFeaturesSnapshot>(bridge.getDeviceFeatures?.());
    if (features) setDeviceFeatures(features);
    const launcher = parseBridgePayload<LauncherStatusSnapshot>(bridge.getLauncherStatus?.());
    if (launcher) setLauncherStatus(launcher);
    const events = parseBridgePayload<SystemEventLogEntry[]>(bridge.getSystemEvents?.());
    if (Array.isArray(events)) setSystemEvents(events);
    const anr = parseBridgePayload<AnrTelemetrySnapshot>(bridge.getAnrTelemetry?.());
    if (anr) setAnrTelemetry(anr);
  }, []);

  const clearSystemEvents = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.clearSystemEvents?.();
    setSystemEvents([]);
  }, []);

  const clearAnrReports = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.clearAnrReports?.();
    const fresh = parseBridgePayload<AnrTelemetrySnapshot>(bridge?.getAnrTelemetry?.());
    if (fresh) {
      setAnrTelemetry(fresh);
    } else {
      setAnrTelemetry((prev) =>
        prev
          ? {
              ...prev,
              persistedCount: 0,
              lastStallAt: undefined,
              lastStallMs: undefined,
              lastTopFrame: undefined,
              reports: [],
            }
          : null,
      );
    }
  }, []);

  const syncAnrTelemetryConfig = useCallback((endpointUrl: string, autoUpload: boolean) => {
    const bridge = getNativeBridge();
    if (!bridge?.setAnrTelemetryConfig) return;
    bridge.setAnrTelemetryConfig(endpointUrl, autoUpload);
    const fresh = parseBridgePayload<AnrTelemetrySnapshot>(bridge.getAnrTelemetry?.());
    if (fresh) setAnrTelemetry(fresh);
  }, []);

  const refreshWifiState = useCallback((): NativeWifiStateSnapshot | null => {
    const bridge = getNativeBridge();
    const snap = parseBridgePayload<NativeWifiStateSnapshot>(bridge?.getWifiState?.());
    if (snap) setWifiState(snap);
    return snap;
  }, []);

  const scanWifiNetworks = useCallback((): NativeOperationResult => {
    const bridge = getNativeBridge();
    if (!bridge?.scanWifiNetworks) {
      return { status: 'unavailable', reason: t('Сканирование Wi-Fi доступно только в Android APK') };
    }
    const parsed = parseBridgeOperationResult(bridge.scanWifiNetworks());
    const snap = parseBridgePayload<NativeWifiStateSnapshot>(bridge.getWifiState?.());
    if (snap) setWifiState(snap);
    return parsed;
  }, []);

  const refreshBtScanState = useCallback((): NativeBtScanStateSnapshot | null => {
    const bridge = getNativeBridge();
    const snap = parseBridgePayload<NativeBtScanStateSnapshot>(bridge?.getBluetoothScanState?.());
    if (snap) setBtScanState(snap);
    return snap;
  }, []);

  const scanBluetoothDevices = useCallback((): NativeOperationResult => {
    const bridge = getNativeBridge();
    if (!bridge?.scanBluetoothDevices) {
      return { status: 'unavailable', reason: t('Поиск Bluetooth доступен только в Android APK') };
    }
    const parsed = parseBridgeOperationResult(bridge.scanBluetoothDevices());
    if (parsed.message || parsed.reason) setBtFeedback(parsed.message || parsed.reason || null);
    const snap = parseBridgePayload<NativeBtScanStateSnapshot>(bridge.getBluetoothScanState?.());
    if (snap) setBtScanState(snap);
    return parsed;
  }, []);

  const stopBluetoothScan = useCallback((): NativeOperationResult => {
    const bridge = getNativeBridge();
    if (!bridge?.stopBluetoothScan) {
      return { status: 'unavailable', reason: t('Остановка поиска доступна только в Android APK') };
    }
    const parsed = parseBridgeOperationResult(bridge.stopBluetoothScan());
    const snap = parseBridgePayload<NativeBtScanStateSnapshot>(bridge.getBluetoothScanState?.());
    if (snap) setBtScanState(snap);
    return parsed;
  }, []);

  const pairBluetoothDevice = useCallback((address: string): NativeOperationResult => {
    const bridge = getNativeBridge();
    if (!bridge?.pairBluetoothDevice) {
      return { status: 'unavailable', reason: t('Сопряжение Bluetooth доступно только в Android APK') };
    }
    const parsed = parseBridgeOperationResult(bridge.pairBluetoothDevice(address));
    if (parsed.message || parsed.reason) setBtFeedback(parsed.message || parsed.reason || null);
    return parsed;
  }, []);

  const unpairBluetoothDevice = useCallback((address: string): NativeOperationResult => {
    const bridge = getNativeBridge();
    if (!bridge?.unpairBluetoothDevice) {
      return { status: 'unavailable', reason: t('Удаление пары доступно только в Android APK') };
    }
    const parsed = parseBridgeOperationResult(bridge.unpairBluetoothDevice(address));
    if (parsed.message || parsed.reason) setBtFeedback(parsed.message || parsed.reason || null);
    const rawBt = parseBridgePayload<BluetoothDevice[]>(
      bridge.getBluetoothDevices?.() ?? bridge.getPairedBluetoothDevices?.(),
    );
    if (Array.isArray(rawBt)) setAndroidPairedDevices(rawBt.map(normalizeAndroidDevice));
    return parsed;
  }, []);

  const clearBtFeedback = useCallback(() => {
    setBtFeedback(null);
  }, []);

  const localizedGps = useMemo<GpsReading>(() => {
    void lang;
    if (!gpsErrorCode) return gps;
    const translatedError =
      gpsErrorCode === 'airplane'
        ? t('Режим полета')
        : gpsErrorCode === 'disabled'
          ? t('GPS отключен')
          : gpsErrorCode === 'denied'
            ? t('Нет разрешения на GPS')
            : gpsErrorCode === 'waiting'
              ? t('Ожидание сигнала GPS')
              : t('GPS модуль недоступен в браузере');
    return {
      ...gps,
      error: translatedError,
    };
  }, [gps, gpsErrorCode, lang]);

  return {
    network,
    gps: localizedGps,
    savedBtDevices,
    androidPairedDevices,
    connectedBtDevices,
    wifiState,
    btScanState,
    refreshNativeBluetooth,
    connectOrDisconnectNativeBt,
    refreshWifiState,
    scanWifiNetworks,
    refreshBtScanState,
    scanBluetoothDevices,
    stopBluetoothScan,
    pairBluetoothDevice,
    unpairBluetoothDevice,
    saveBtDevice,
    removeSavedBtDevice,
    capabilities,
    deviceFeatures,
    launcherStatus,
    systemEvents,
    anrTelemetry,
    appendSystemEvent,
    clearSystemEvents,
    clearAnrReports,
    syncAnrTelemetryConfig,
    refreshSystemDiagnostics,
    requestDefaultLauncher,
    permissionsState,
    permissionFeedback,
    btFeedback,
    clearBtFeedback,
    launcherFeedback,
    recheckPermissions,
    requestPermission,
    requestAllRuntimePermissions,
    requestPermissionsForKeys,
    openPermissionSettings,
    isNativeAndroid,
    headUnitPlatform,
    ramTotalGb,
    readJsHeapMb,
  };
}
