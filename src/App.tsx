import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import type { ConnectionsModalTab } from './components/ConnectionsModal';
import { LauncherOverlayContext } from './components/LauncherOverlayContext';
import type { MaintenanceModalTarget } from './components/modals/NearestMaintenanceModal';
import { TopStatusBar } from './components/TopStatusBar';
import { HomeView } from './components/views/HomeView';
import type { SettingsCategory } from './components/views/SettingsView';
import {
  EngineWarmupWidget,
} from './components/widgets/EngineWarmupWidget';
import { MediaWidget } from './components/widgets/MediaWidget';

const AppsView = lazy(() =>
  import('./components/views/AppsView').then((m) => ({ default: m.AppsView })),
);
const PhoneView = lazy(() =>
  import('./components/views/PhoneView').then((m) => ({ default: m.PhoneView })),
);
const RoadChecklistView = lazy(() =>
  import('./components/views/RoadChecklistView').then((m) => ({ default: m.RoadChecklistView })),
);
const SettingsView = lazy(() =>
  import('./components/views/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const DrivingSpeedScreen = lazy(() =>
  import('./components/DrivingSpeedScreen').then((m) => ({ default: m.DrivingSpeedScreen })),
);
const ConnectionsModal = lazy(() =>
  import('./components/ConnectionsModal').then((m) => ({ default: m.ConnectionsModal })),
);
const TelemetryModal = lazy(() =>
  import('./components/TelemetryModal').then((m) => ({ default: m.TelemetryModal })),
);
const VehicleTpmsModal = lazy(() =>
  import('./components/modals/VehicleTpmsModal').then((m) => ({ default: m.VehicleTpmsModal })),
);
const WarningsModal = lazy(() =>
  import('./components/modals/WarningsModal').then((m) => ({ default: m.WarningsModal })),
);
const NearestMaintenanceModal = lazy(() =>
  import('./components/modals/NearestMaintenanceModal').then((m) => ({
    default: m.NearestMaintenanceModal,
  })),
);
const CalendarModal = lazy(() =>
  import('./components/modals/CalendarModal').then((m) => ({ default: m.CalendarModal })),
);
const BleObdPickerModal = lazy(() =>
  import('./components/modals/BleObdPickerModal').then((m) => ({ default: m.BleObdPickerModal })),
);
import { getAndroidPackageFromDockId, MAX_DOCK_APPS } from './data/dockIcons';
import { useAudioEngine } from './hooks/useAudioEngine';
import { computeEffectiveBrightness, useAutoNightMode } from './hooks/useAutoNightMode';
import { useHeadUnitHardware } from './hooks/useHeadUnitHardware';
import { useLocalSettings } from './hooks/useLocalSettings';
import { useLongTripAssistant } from './hooks/useLongTripAssistant';
import { useNearbyPoi } from './hooks/useNearbyPoi';
import { useNow } from './hooks/useNow';
import { useOsmRoadData } from './hooks/useOsmRoadData';
import { useVehicleBridge } from './hooks/useVehicleBridge';
import { useWeather } from './hooks/useWeather';
import {
  ENGINE_WARMUP_TARGET_C,
  collectDetectedProblems,
  computeWarmupBaseTempC,
  computeWarmupPercent,
} from './utils/driverBriefing';
import {
  getNavigatorLabel,
  launchExternalNavigator,
  launchNavigatorSearch,
} from './utils/navigation';
import { hasTpmsReadings } from './utils/tpms';
import { applyGpsSpeedCorrection } from './utils/units';
import { getAppLocale, t, useLang } from './utils/i18n';
import {
  getNativeBridge,
  parseBridgeOperationResult,
  parseBridgePayload,
  subscribeNativeEvent,
} from './utils/nativeBridge';
import type {
  HardwareActionFeedback,
  HardwareActionOutcome,
  InstalledAndroidApp,
  NativeHardwareActionResult,
  NativeHardwareEventPayload,
  NativeLauncherEventPayload,
  NativeSystemSettingsSection,
} from './types/nativeBridge';
import type {
  ActiveScreen,
  AudioSettings,
  CustomPidDef,
  DockIconKey,
  DockItemId,
  HardwareModules,
  OsmNearbyPoi,
  OsmPoiKind,
  PinnedAndroidAppMeta,
  ThemeMode,
  WidgetId,
} from './types/launcher';

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  const [expandedWidget, setExpandedWidget] = useState<WidgetId | null>(null);
  const [appsUtility, setAppsUtility] = useState<'none' | 'obd'>('none');
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>('view');
  const [connectionsModalOpen, setConnectionsModalOpen] = useState<boolean>(false);
  const [connectionsModalTab, setConnectionsModalTab] = useState<ConnectionsModalTab>('bluetooth');
  const [telemetryModalOpen, setTelemetryModalOpen] = useState<boolean>(false);
  const [telemetryInitialTab, setTelemetryInitialTab] = useState<'live' | 'dtc'>('live');
  const [tpmsModalOpen, setTpmsModalOpen] = useState<boolean>(false);
  const [warningsModalOpen, setWarningsModalOpen] = useState<boolean>(false);
  const [calendarModalOpen, setCalendarModalOpen] = useState<boolean>(false);
  const [maintModalTarget, setMaintModalTarget] = useState<MaintenanceModalTarget | null>(null);
  const [displayOff, setDisplayOff] = useState<boolean>(false);
  const [powerOff, setPowerOff] = useState<boolean>(false);
  const [rebooting, setRebooting] = useState<boolean>(false);
  const [drivingScreenMode, setDrivingScreenMode] = useState<'closed' | 'test' | 'auto'>('closed');
  const [drivingBypassed, setDrivingBypassed] = useState<boolean>(false);
  const [startupBriefingDone, setStartupBriefingDone] = useState<boolean>(false);
  const [homeLaunchIntroDone, setHomeLaunchIntroDone] = useState<boolean>(false);
  const [warmupPhase, setWarmupPhase] = useState<'idle' | 'heating' | 'ready' | 'done'>('idle');
  const warmupBaseTempRef = useRef<number | null>(null);
  const [hardwareFeedback, setHardwareFeedback] = useState<HardwareActionFeedback | null>(null);
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null);
  const [modalHostEl, setModalHostEl] = useState<HTMLDivElement | null>(null);
  const [dropdownHostEl, setDropdownHostEl] = useState<HTMLDivElement | null>(null);
  const [androidApps, setAndroidApps] = useState<InstalledAndroidApp[]>(() => {
    const bridge = getNativeBridge();
    const list = parseBridgePayload<InstalledAndroidApp[]>(bridge?.getInstalledApps?.());
    return Array.isArray(list) ? list : [];
  });
  const lastNonZeroVolumeRef = useRef<number>(40);
  const nativeHwReadyRef = useRef<boolean>(!Boolean(getNativeBridge()));
  const lastNativeVolumeRef = useRef<number | null>(null);
  const lastNativeBrightnessRef = useRef<number | null>(null);
  const lastVolumeUiEditAtRef = useRef<number>(0);
  const lastBrightnessUiEditAtRef = useRef<number>(0);
  const lastVolumeSyncSentAtRef = useRef<number>(0);
  const lastBrightnessSyncSentAtRef = useRef<number>(0);
  const pendingVolumeRef = useRef<number | null>(null);
  const pendingBrightnessRef = useRef<number | null>(null);
  const volumeThrottleTimerRef = useRef<number | null>(null);
  const brightnessThrottleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!hardwareFeedback) return;
    const timer = window.setTimeout(() => setHardwareFeedback(null), 4500);
    return () => window.clearTimeout(timer);
  }, [hardwareFeedback]);

  const {
    settings: profile,
    updateSettings: updateProfile,
    resetDefaults,
  } = useLocalSettings();

  // Корневые часы: раз в минуту; раз в секунду только пока идёт таймер жгута
  const now = useNow(profile.firstAidSettings.tourniquetTimer.running ? 1000 : 60_000);

  useEffect(() => {
    setExpandedWidget(null);
  }, [profile.launcherLayout.homePreset]);

  const {
    telemetry,
    canStatus,
    tpmsStatus,
    obdState,
    obdEvents,
    demoScenario,
    setDemoScenario,
    blePickerOpen,
    bleScanState,
    bleConnectingAddress,
    blePickerError,
    closeBlePicker,
    rescanBleObd,
    stopBleScanObd,
    selectBleObdDevice,
    requestBleScanPermission,
    openBleBluetoothSettings,
    connectWsCan,
    connectSerialObd,
    connectBleObd,
    connectWifiObd,
    connectBleTpms,
    disconnectBleTpms,
    startDemoObd,
    toggleDemoObd,
    disconnectCan,
    sendCanCommand,
    readDtc,
    clearDtc,
    readFreezeFrame,
    sendRawObdCommand,
    clearObdLog,
    toggleShowPoll,
    clearObdEvents,
  } = useVehicleBridge({
    customPids: profile.customPids,
    tempUnit: profile.mapWeatherSettings.tempUnit,
    thresholds: profile.safetySettings.obdThresholds,
    obdAlertsEnabled: profile.safetySettings.obdAlertsEnabled,
  });

  const {
    network,
    gps,
    savedBtDevices,
    androidPairedDevices,
    connectedBtDevices,
    wifiState,
    btScanState,
    refreshNativeBluetooth,
    connectOrDisconnectNativeBt,
    refreshWifiState,
    scanWifiNetworks,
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
    recheckPermissions,
    requestPermission,
    requestAllRuntimePermissions,
    openPermissionSettings,
    isNativeAndroid,
    ramTotalGb,
    readJsHeapMb,
  } = useHeadUnitHardware(
    profile.hardwareModules.gpsEnabled,
    profile.hardwareModules.airplaneMode,
  );

  const { isDark, reason, currentLux, headlightsOn, darkByLux } = useAutoNightMode(
    profile.themeSettings,
    now,
  );

  const effectiveBrightness = useMemo(
    () =>
      computeEffectiveBrightness(
        profile.audioSettings.brightness,
        profile.themeSettings,
        now,
        currentLux,
        headlightsOn,
        darkByLux,
      ).brightness,
    [profile.audioSettings.brightness, profile.themeSettings, now, currentLux, headlightsOn, darkByLux],
  );
  const autoBrightnessActiveRef = useRef<boolean>(profile.themeSettings.autoBrightness);
  autoBrightnessActiveRef.current = profile.themeSettings.autoBrightness;

  const correctedGps = useMemo(
    () => ({
      ...gps,
      speedKmh: applyGpsSpeedCorrection(
        gps.speedKmh,
        profile.vehicleSettings.gpsSpeedOffsetKmh,
      ),
    }),
    [gps, profile.vehicleSettings.gpsSpeedOffsetKmh],
  );

  const weatherState = useWeather(correctedGps, network.online && !profile.hardwareModules.airplaneMode);

  const liveSpeedKmh = telemetry.speedKmh ?? correctedGps.speedKmh;
  const liveSpeedSource: 'OBD' | 'GPS' | null =
    telemetry.speedKmh !== null && Number.isFinite(telemetry.speedKmh)
      ? 'OBD'
      : correctedGps.speedKmh !== null && Number.isFinite(correctedGps.speedKmh)
        ? 'GPS'
        : null;

  const { roadInfo: osmRoadInfo } = useOsmRoadData({
    gps: correctedGps,
    speedKmh: liveSpeedKmh,
    enabled:
      (profile.safetySettings.osmRoadAssistEnabled ?? true) &&
      profile.hardwareModules.gpsEnabled,
    online: network.online && !profile.hardwareModules.airplaneMode,
    hazardAlertsEnabled: profile.safetySettings.osmHazardAlertsEnabled ?? true,
    soundEnabled:
      (profile.safetySettings.osmHazardSoundEnabled ?? true) &&
      profile.audioSettings.volume > 0,
  });

  const resolvedOsmLimitKmh =
    osmRoadInfo.speedLimitKmh ?? osmRoadInfo.lastKnownSpeedLimitKmh ?? null;

  const effectiveSpeedLimitKmh = useMemo(() => {
    if (
      (profile.safetySettings.osmRoadAssistEnabled ?? true) &&
      (profile.safetySettings.osmUseRoadLimit ?? true) &&
      resolvedOsmLimitKmh !== null
    ) {
      return resolvedOsmLimitKmh + (profile.safetySettings.osmSpeedToleranceKmh ?? 10);
    }
    return profile.safetySettings.speedLimitKmh;
  }, [
    resolvedOsmLimitKmh,
    profile.safetySettings.osmRoadAssistEnabled,
    profile.safetySettings.osmSpeedToleranceKmh,
    profile.safetySettings.osmUseRoadLimit,
    profile.safetySettings.speedLimitKmh,
  ]);

  const {
    ecoSummary,
    fatigueStatus,
    markRested,
    snoozeFatigue,
    resetEcoSession,
  } = useLongTripAssistant({
    speedKmh: liveSpeedKmh,
    rpm: telemetry.rpm ?? obdState?.values.rpm ?? null,
    hasObd: canStatus.connected || Boolean(obdState?.demo),
    speedLimitKmh:
      resolvedOsmLimitKmh ??
      (profile.safetySettings.speedLimitAlert ? profile.safetySettings.speedLimitKmh : null),
    safetySettings: profile.safetySettings,
    isDarkTheme: isDark,
    soundEnabled: profile.audioSettings.volume > 0,
  });

  const audio = useAudioEngine(
    profile.audioSettings,
    liveSpeedKmh,
    profile.mediaSettings.interceptExternalMedia,
    profile.mediaSettings.autoFetchCovers ?? true,
  );
  const speedVolumeOffsetRef = useRef<number>(0);
  speedVolumeOffsetRef.current =
    profile.audioSettings.speedVolumeComp &&
    profile.audioSettings.volume > 0 &&
    liveSpeedKmh !== null &&
    Number.isFinite(liveSpeedKmh) &&
    liveSpeedKmh > 0
      ? Math.round(liveSpeedKmh * 0.12)
      : 0;

  // Keep installed Android apps synchronized across Dock and AppsView
  useEffect(() => {
    const onAppsEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ apps?: InstalledAndroidApp[] } | InstalledAndroidApp[]>).detail;
      const list = Array.isArray(detail) ? detail : detail?.apps;
      if (Array.isArray(list)) {
        setAndroidApps(list);
      }
    };
    return subscribeNativeEvent('apps', onAppsEvent);
  }, []);

  // Keep native ANR telemetry endpoint & auto-upload config synchronized
  useEffect(() => {
    const endpoint = (profile.systemSettings.anrTelemetryEndpoint ?? '').trim();
    const autoUpload = Boolean(profile.systemSettings.anrAutoUpload);
    if (!endpoint) {
      syncAnrTelemetryConfig('', false);
      return;
    }
    try {
      const parsed = new URL(endpoint);
      if (parsed.protocol === 'https:') {
        syncAnrTelemetryConfig(endpoint, autoUpload);
      }
    } catch {
      // ignore partial/invalid input until valid HTTPS URL
    }
  }, [
    profile.systemSettings.anrTelemetryEndpoint,
    profile.systemSettings.anrAutoUpload,
    syncAnrTelemetryConfig,
  ]);

  // Cleanup pending throttle timers on unmount
  useEffect(() => {
    return () => {
      if (volumeThrottleTimerRef.current !== null) {
        window.clearTimeout(volumeThrottleTimerRef.current);
      }
      if (brightnessThrottleTimerRef.current !== null) {
        window.clearTimeout(brightnessThrottleTimerRef.current);
      }
    };
  }, []);

  // Track last non-zero volume and sync effective volume (including speed compensation) to Android Native Bridge
  useEffect(() => {
    if (profile.audioSettings.volume > 0) {
      lastNonZeroVolumeRef.current = profile.audioSettings.volume;
    }
    if (!nativeHwReadyRef.current) return;
    const targetVolume = audio.effectiveVolume;
    const skippedNativeVol = lastNativeVolumeRef.current;
    lastNativeVolumeRef.current = null;
    if (skippedNativeVol === targetVolume) {
      return;
    }
    const nowMs = Date.now();
    lastVolumeUiEditAtRef.current = nowMs;
    pendingVolumeRef.current = targetVolume;

    const sendVolume = (val: number) => {
      lastVolumeSyncSentAtRef.current = Date.now();
      lastVolumeUiEditAtRef.current = lastVolumeSyncSentAtRef.current;
      const raw = getNativeBridge()?.setVolume?.(val);
      if (raw !== undefined) {
        const res = parseBridgeOperationResult(raw);
        if (res.status !== 'success') {
          setHardwareFeedback({
            outcome: res.status,
            module: 'volume',
            message: res.reason || t('Не удалось изменить громкость ОС'),
          });
        }
      }
    };

    const elapsed = nowMs - lastVolumeSyncSentAtRef.current;
    if (elapsed >= 50) {
      if (volumeThrottleTimerRef.current !== null) {
        window.clearTimeout(volumeThrottleTimerRef.current);
        volumeThrottleTimerRef.current = null;
      }
      pendingVolumeRef.current = null;
      sendVolume(targetVolume);
    } else if (volumeThrottleTimerRef.current === null) {
      volumeThrottleTimerRef.current = window.setTimeout(() => {
        volumeThrottleTimerRef.current = null;
        const pending = pendingVolumeRef.current;
        pendingVolumeRef.current = null;
        if (pending !== null) {
          sendVolume(pending);
        }
      }, 50 - elapsed);
    }
  }, [profile.audioSettings.volume, audio.effectiveVolume]);

  useEffect(() => {
    if (!nativeHwReadyRef.current) return;
    const targetBrightness = effectiveBrightness;
    const skippedNativeBri = lastNativeBrightnessRef.current;
    lastNativeBrightnessRef.current = null;
    if (skippedNativeBri === targetBrightness) {
      return;
    }
    const nowMs = Date.now();
    lastBrightnessUiEditAtRef.current = nowMs;
    pendingBrightnessRef.current = targetBrightness;

    const sendBrightness = (val: number) => {
      lastBrightnessSyncSentAtRef.current = Date.now();
      lastBrightnessUiEditAtRef.current = lastBrightnessSyncSentAtRef.current;
      const raw = getNativeBridge()?.setBrightness?.(val);
      if (raw !== undefined) {
        const res = parseBridgeOperationResult(raw);
        if (res.status !== 'success') {
          setHardwareFeedback({
            outcome: res.status,
            module: 'brightness',
            message: res.reason || t('Не удалось изменить яркость экрана'),
          });
        }
      }
    };

    const elapsed = nowMs - lastBrightnessSyncSentAtRef.current;
    if (elapsed >= 50) {
      if (brightnessThrottleTimerRef.current !== null) {
        window.clearTimeout(brightnessThrottleTimerRef.current);
        brightnessThrottleTimerRef.current = null;
      }
      pendingBrightnessRef.current = null;
      sendBrightness(targetBrightness);
    } else if (brightnessThrottleTimerRef.current === null) {
      brightnessThrottleTimerRef.current = window.setTimeout(() => {
        brightnessThrottleTimerRef.current = null;
        const pending = pendingBrightnessRef.current;
        pendingBrightnessRef.current = null;
        if (pending !== null) {
          sendBrightness(pending);
        }
      }, 50 - elapsed);
    }
  }, [effectiveBrightness]);

  const latestEffectiveVolumeRef = useRef<number>(audio.effectiveVolume);
  latestEffectiveVolumeRef.current = audio.effectiveVolume;
  const latestEffectiveBrightnessRef = useRef<number>(effectiveBrightness);
  latestEffectiveBrightnessRef.current = effectiveBrightness;

  // Listen to native hardware state changes and HOME launcher events pushed from Android Core
  useEffect(() => {
    const bridge = getNativeBridge();
    const initialHw = parseBridgePayload<NativeHardwareEventPayload>(
      bridge?.getActualSystemState?.() ?? bridge?.getHardwareState?.(),
    );
    const nativeVol = bridge?.getVolume?.();
    const nativeBri = bridge?.getBrightness?.();
    const nativeMuted = bridge?.isMuted?.() === true || initialHw?.isMuted === true;
    const rawInitVol =
      typeof initialHw?.volume === 'number'
        ? initialHw.volume
        : typeof nativeVol === 'number' && nativeVol >= 0
          ? nativeVol
          : null;
    const resolvedInitVol = nativeMuted ? 0 : rawInitVol;
    const resolvedInitBri =
      typeof initialHw?.brightness === 'number'
        ? initialHw.brightness
        : typeof nativeBri === 'number' && nativeBri >= 0
          ? nativeBri
          : null;

    nativeHwReadyRef.current = true;

    if (initialHw || resolvedInitVol !== null || resolvedInitBri !== null) {
      if (resolvedInitVol !== null) {
        const clampedInitVol = Math.min(100, Math.max(0, resolvedInitVol));
        if (clampedInitVol !== latestEffectiveVolumeRef.current) {
          lastNativeVolumeRef.current = clampedInitVol;
        }
      }
      if (resolvedInitBri !== null) {
        const clampedInitBri = Math.min(100, Math.max(5, resolvedInitBri));
        if (clampedInitBri !== latestEffectiveBrightnessRef.current) {
          lastNativeBrightnessRef.current = clampedInitBri;
        }
      }
      updateProfile((p) => ({
        ...p,
        hardwareModules: {
          ...p.hardwareModules,
          ...(typeof initialHw?.wifiEnabled === 'boolean' ? { wifiEnabled: initialHw.wifiEnabled } : {}),
          ...(typeof initialHw?.wifiSsid === 'string' ? { wifiSsid: initialHw.wifiSsid } : {}),
          ...(typeof initialHw?.hotspotEnabled === 'boolean' ? { hotspotEnabled: initialHw.hotspotEnabled } : {}),
          ...(typeof initialHw?.bluetoothEnabled === 'boolean' ? { bluetoothEnabled: initialHw.bluetoothEnabled } : {}),
          ...(typeof initialHw?.bluetoothDevice === 'string' ? { bluetoothDevice: initialHw.bluetoothDevice } : {}),
          ...(typeof initialHw?.gsmEnabled === 'boolean' ? { gsmEnabled: initialHw.gsmEnabled } : {}),
          ...(typeof initialHw?.gsmOperator === 'string' ? { gsmOperator: initialHw.gsmOperator } : {}),
          ...(typeof initialHw?.airplaneMode === 'boolean' ? { airplaneMode: initialHw.airplaneMode } : {}),
          ...(typeof initialHw?.gpsEnabled === 'boolean' ? { gpsEnabled: initialHw.gpsEnabled } : {}),
        },
        audioSettings: {
          ...p.audioSettings,
          ...(resolvedInitVol !== null ? { volume: Math.min(100, Math.max(0, resolvedInitVol)) } : {}),
          ...(resolvedInitBri !== null ? { brightness: Math.min(100, Math.max(5, resolvedInitBri)) } : {}),
        },
      }));
    }

    const onHardwareEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeHardwareEventPayload>).detail;
      if (!detail || typeof detail !== 'object') return;
      const nowMs = Date.now();
      const allowVolumeSync =
        (typeof detail.volume === 'number' || typeof detail.isMuted === 'boolean') &&
        nowMs - lastVolumeUiEditAtRef.current >= 1800;
      const allowBrightnessSync =
        !autoBrightnessActiveRef.current &&
        typeof detail.brightness === 'number' &&
        nowMs - lastBrightnessUiEditAtRef.current >= 1800;

      const rawHardwareVol = allowVolumeSync
        ? detail.isMuted === true
          ? 0
          : typeof detail.volume === 'number'
            ? Math.min(100, Math.max(0, detail.volume))
            : null
        : null;
      const syncedVolume =
        rawHardwareVol !== null
          ? rawHardwareVol === 0
            ? 0
            : Math.min(100, Math.max(1, rawHardwareVol - speedVolumeOffsetRef.current))
          : null;
      const syncedBrightness = allowBrightnessSync
        ? Math.min(100, Math.max(5, detail.brightness!))
        : null;

      if (rawHardwareVol !== null) {
        lastNativeVolumeRef.current = rawHardwareVol;
      }
      if (syncedBrightness !== null) {
        lastNativeBrightnessRef.current = syncedBrightness;
      }
      updateProfile((p) => ({
        ...p,
        hardwareModules: {
          ...p.hardwareModules,
          ...(typeof detail.wifiEnabled === 'boolean' ? { wifiEnabled: detail.wifiEnabled } : {}),
          ...(typeof detail.wifiSsid === 'string' ? { wifiSsid: detail.wifiSsid } : {}),
          ...(typeof detail.hotspotEnabled === 'boolean' ? { hotspotEnabled: detail.hotspotEnabled } : {}),
          ...(typeof detail.bluetoothEnabled === 'boolean' ? { bluetoothEnabled: detail.bluetoothEnabled } : {}),
          ...(typeof detail.bluetoothDevice === 'string' ? { bluetoothDevice: detail.bluetoothDevice } : {}),
          ...(typeof detail.gsmEnabled === 'boolean' ? { gsmEnabled: detail.gsmEnabled } : {}),
          ...(typeof detail.gsmOperator === 'string' ? { gsmOperator: detail.gsmOperator } : {}),
          ...(typeof detail.airplaneMode === 'boolean' ? { airplaneMode: detail.airplaneMode } : {}),
          ...(typeof detail.gpsEnabled === 'boolean' ? { gpsEnabled: detail.gpsEnabled } : {}),
        },
        audioSettings: {
          ...p.audioSettings,
          ...(syncedVolume !== null ? { volume: syncedVolume } : {}),
          ...(syncedBrightness !== null ? { brightness: syncedBrightness } : {}),
        },
      }));
    };

    const unsubHw = subscribeNativeEvent('hardware', onHardwareEvent);
    const unsubLauncher = subscribeNativeEvent('launcher', (ev: Event) => {
      const detail = (ev as CustomEvent<NativeLauncherEventPayload>).detail;
      if (detail?.action === 'home_pressed') {
        setConnectionsModalOpen(false);
        setTelemetryModalOpen(false);
        setTpmsModalOpen(false);
        setWarningsModalOpen(false);
        setMaintModalTarget(null);
        setExpandedWidget(null);
        setActiveScreen('home');
      }
    });

    return () => {
      unsubHw();
      unsubLauncher();
    };
  }, [updateProfile]);

  // Automatic Driving Mode based on speed threshold
  useEffect(() => {
    const { autoDrivingMode, drivingSpeedThreshold } = profile.safetySettings;
    if (!autoDrivingMode) {
      if (drivingScreenMode === 'auto') setDrivingScreenMode('closed');
      if (drivingBypassed) setDrivingBypassed(false);
      return;
    }
    if (liveSpeedKmh === null) return;

    if (liveSpeedKmh >= drivingSpeedThreshold) {
      if (!drivingBypassed && drivingScreenMode === 'closed') {
        setDrivingScreenMode('auto');
      }
    } else if (liveSpeedKmh < Math.max(5, drivingSpeedThreshold - 5)) {
      if (drivingBypassed) setDrivingBypassed(false);
      if (drivingScreenMode === 'auto' && liveSpeedKmh < 5) {
        setDrivingScreenMode('closed');
      }
    }
  }, [
    drivingBypassed,
    drivingScreenMode,
    liveSpeedKmh,
    profile.safetySettings,
  ]);

  // Screen Wake Lock (PowerManager via Android Bridge or Web WakeLock fallback)
  useEffect(() => {
    const bridge = getNativeBridge();
    if (typeof bridge?.setWakeLock === 'function') {
      bridge.setWakeLock(profile.themeSettings.wakeLock);
      const releaseNative = () => {
        bridge.setWakeLock?.(false);
      };
      window.addEventListener('pagehide', releaseNative);
      return () => {
        window.removeEventListener('pagehide', releaseNative);
        releaseNative();
      };
    }

    if (!profile.themeSettings.wakeLock) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let active = true;
    const acquire = async () => {
      try {
        const s = await nav.wakeLock!.request('screen');
        if (active) sentinel = s;
        else void s.release();
      } catch {
        // Ignore browser permission/visibility denial
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [profile.themeSettings.wakeLock]);

  const handleToggleHardware = useCallback(
    (
      key: keyof Pick<
        HardwareModules,
        'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'
      >,
    ): HardwareActionOutcome => {
      const bridge = getNativeBridge();
      const nextVal = !profile.hardwareModules[key];
      const moduleLabels: Record<typeof key, string> = {
        wifiEnabled: 'Wi-Fi',
        hotspotEnabled: t('Точка доступа'),
        bluetoothEnabled: 'Bluetooth',
        gsmEnabled: t('Мобильная сеть'),
        airplaneMode: t('Режим полёта'),
        gpsEnabled: 'GPS',
      };
      const moduleLabel = moduleLabels[key];

      if (bridge) {
        const capAllowed =
          key === 'wifiEnabled'
            ? capabilities.canToggleWifi
            : key === 'gsmEnabled'
              ? capabilities.canToggleMobileData
              : key === 'bluetoothEnabled'
                ? capabilities.canToggleBluetooth
                : key === 'hotspotEnabled'
                  ? capabilities.canToggleHotspot
                  : key === 'gpsEnabled'
                    ? capabilities.canToggleGps
                    : Boolean(capabilities.canToggleAirplaneMode);

        const section: NativeSystemSettingsSection =
          key === 'wifiEnabled'
            ? 'wifi'
            : key === 'hotspotEnabled'
              ? 'hotspot'
              : key === 'gsmEnabled' || key === 'airplaneMode'
                ? 'internet'
                : key === 'bluetoothEnabled'
                  ? !profile.hardwareModules.bluetoothEnabled
                    ? 'bt_enable'
                    : 'bluetooth'
                  : key === 'gpsEnabled'
                    ? 'location'
                    : 'main';

        // 1. Функция недоступна (ограничение ОС или отсутствует метод в Kotlin)
        if (!capAllowed || typeof bridge.setHardwareModule !== 'function') {
          const opened = bridge.openSystemSettings?.(section) === true;
          const msg = opened
            ? t('{}: прямое переключение недоступно в Android — открыты настройки ОС', moduleLabel)
            : t('{}: прямое переключение недоступно в Android', moduleLabel);
          setHardwareFeedback({
            outcome: 'unavailable',
            module: key,
            openedSettings: opened,
            message: msg,
          });
          appendSystemEvent({
            level: 'warn',
            category: 'hardware',
            code: 'UNAVAILABLE',
            operation: `setHardwareModule:${key}`,
            status: 'unavailable',
            message: msg,
          });
          return 'unavailable';
        }

        let result: NativeHardwareActionResult;
        try {
          const raw = bridge.setHardwareModule(key, nextVal);
          result = parseBridgeOperationResult(raw);
        } catch (err) {
          result = {
            status: 'error',
            reason:
              err instanceof Error ? err.message : t('Ошибка обращения к системному модулю'),
          };
        }

        if (result.status === 'unavailable') {
          const opened =
            result.openedSettings || bridge.openSystemSettings?.(section) === true;
          setHardwareFeedback({
            outcome: 'unavailable',
            module: key,
            openedSettings: opened,
            message:
              result.reason ||
              (opened
                ? t('{}: функция недоступна на устройстве — открыты настройки ОС', moduleLabel)
                : t('{}: функция недоступна на устройстве', moduleLabel)),
          });
          return 'unavailable';
        }

        if (result.status === 'error') {
          setHardwareFeedback({
            outcome: 'error',
            module: key,
            message: result.reason || t('{}: ошибка выполнения системной команды', moduleLabel),
          });
          return 'error';
        }

        // 2. Операция отклонена системой / контроллером
        if (result.status === 'rejected') {
          setHardwareFeedback({
            outcome: 'rejected',
            module: key,
            message: result.reason || t('{}: операция отклонена системой', moduleLabel),
          });
          return 'rejected';
        }

        // 3. Состояние успешно изменено
        const confirmedVal = typeof result.enabled === 'boolean' ? result.enabled : nextVal;
        updateProfile((p) => {
          if (key === 'airplaneMode') {
            return {
              ...p,
              hardwareModules: {
                ...p.hardwareModules,
                airplaneMode: confirmedVal,
              },
            };
          }
          return {
            ...p,
            hardwareModules: {
              ...p.hardwareModules,
              airplaneMode: false,
              [key]: confirmedVal,
            },
          };
        });
        setHardwareFeedback({
          outcome: 'success',
          module: key,
          message: confirmedVal ? t('{}: включено', moduleLabel) : t('{}: выключено', moduleLabel),
        });
        return 'success';
      }

      // Веб-режим (без Android Kotlin Bridge)
      updateProfile((p) => {
        if (key === 'airplaneMode') {
          return {
            ...p,
            hardwareModules: {
              ...p.hardwareModules,
              airplaneMode: nextVal,
            },
          };
        }
        return {
          ...p,
          hardwareModules: {
            ...p.hardwareModules,
            airplaneMode: false,
            [key]: nextVal,
          },
        };
      });
      setHardwareFeedback({
        outcome: 'success',
        module: key,
        message: nextVal ? t('{}: включено', moduleLabel) : t('{}: выключено', moduleLabel),
      });
      return 'success';
    },
    [appendSystemEvent, capabilities, profile.hardwareModules, updateProfile],
  );

  const handleVolumeDelta = useCallback(
    (delta: number) => {
      updateProfile((p) => ({
        ...p,
        audioSettings: {
          ...p.audioSettings,
          volume: Math.min(100, Math.max(0, p.audioSettings.volume + delta)),
        },
      }));
    },
    [updateProfile],
  );

  const handleToggleMute = useCallback(() => {
    const current = profile.audioSettings.volume;
    const nextMuted = current > 0;
    const nextVolume = nextMuted ? 0 : Math.max(10, lastNonZeroVolumeRef.current || 40);

    const bridge = getNativeBridge();
    if (typeof bridge?.setMuted === 'function') {
      lastVolumeUiEditAtRef.current = Date.now();
      if (nextMuted) {
        lastNativeVolumeRef.current = 0;
      }
      const raw = bridge.setMuted(nextMuted);
      const res = parseBridgeOperationResult(raw);
      if (res.status !== 'success') {
        setHardwareFeedback({
          outcome: res.status,
          module: 'volume',
          message: res.reason || t('Не удалось отключить звук устройства'),
        });
      }
    }

    updateProfile((p) => ({
      ...p,
      audioSettings: {
        ...p.audioSettings,
        volume: nextVolume,
      },
    }));
  }, [profile.audioSettings.volume, updateProfile]);

  const handleQuickToggleNight = useCallback(() => {
    updateProfile((p) => ({
      ...p,
      themeSettings: {
        ...p.themeSettings,
        mode: isDark ? 'light' : 'dark',
      },
    }));
  }, [isDark, updateProfile]);

  const handleConnectBtDevice = useCallback(
    (idOrAddress: string, connect: boolean) => {
      return connectOrDisconnectNativeBt(idOrAddress, connect);
    },
    [connectOrDisconnectNativeBt],
  );

  const openConnectionsModal = useCallback((tab: ConnectionsModalTab = 'bluetooth') => {
    setConnectionsModalTab(tab);
    setConnectionsModalOpen(true);
  }, []);

  const buildPinnedAndroidAppsMap = useCallback(
    (
      nextApps: DockItemId[],
      existingPinned?: Record<string, PinnedAndroidAppMeta>,
    ): Record<string, PinnedAndroidAppMeta> => {
      const map: Record<string, PinnedAndroidAppMeta> = {};
      for (const item of nextApps) {
        const pkg = getAndroidPackageFromDockId(item);
        if (!pkg) continue;
        const live = androidApps.find((a) => a.packageName === pkg);
        const saved = existingPinned?.[pkg];
        if (live) {
          map[pkg] = {
            packageName: live.packageName,
            label: live.label,
            category: live.category,
            iconDataUrl: live.iconDataUrl,
          };
        } else if (saved) {
          map[pkg] = saved;
        } else {
          map[pkg] = { packageName: pkg, label: pkg };
        }
      }
      return map;
    },
    [androidApps],
  );

  const handleDockAction = useCallback(
    (id: DockItemId) => {
      const androidPkg = getAndroidPackageFromDockId(id);
      if (androidPkg !== null) {
        getNativeBridge()?.launchApp?.(androidPkg);
        return;
      }
      switch (id) {
        case 'home':
          setExpandedWidget(null);
          setActiveScreen('home');
          break;
        case 'connectivity':
          openConnectionsModal('bluetooth');
          break;
        case 'media':
          setActiveScreen('media');
          break;
        case 'radio':
          audio.setActiveSource('fm');
          setActiveScreen('media');
          break;
        case 'vehicle':
          setTelemetryModalOpen(true);
          break;
        case 'phone':
          setActiveScreen('phone');
          break;
        case 'settings':
          setActiveScreen('settings');
          break;
        case 'apps':
          setAppsUtility('none');
          setActiveScreen('apps');
          break;
        case 'obd':
          setAppsUtility('obd');
          setActiveScreen('apps');
          break;
        case 'navi': {
          launchExternalNavigator(profile.mapWeatherSettings.quickMapApp, gps.latitude, gps.longitude);
          break;
        }
        case 'widgets':
          setActiveScreen('home');
          break;
        case 'checklist':
          setActiveScreen('checklist');
          break;
        case 'kit':
          setSettingsCategory('kit');
          setActiveScreen('settings');
          break;
      }
    },
    [audio, gps.latitude, gps.longitude, openConnectionsModal, profile.mapWeatherSettings.quickMapApp],
  );

  const handleTogglePinDockApp = useCallback(
    (id: DockItemId) => {
      updateProfile((p) => {
        const current = p.launcherLayout.dockApps
          .filter((d): d is DockItemId => d !== 'home')
          .slice(0, MAX_DOCK_APPS);
        let nextApps: DockItemId[];
        if (current.includes(id)) {
          if (current.length <= 1) return p;
          nextApps = current.filter((d) => d !== id);
        } else {
          if (current.length >= MAX_DOCK_APPS) return p;
          nextApps = [...current, id];
        }
        return {
          ...p,
          launcherLayout: {
            ...p.launcherLayout,
            dockApps: nextApps,
            pinnedAndroidApps: buildPinnedAndroidAppsMap(
              nextApps,
              p.launcherLayout.pinnedAndroidApps,
            ),
          },
        };
      });
    },
    [buildPinnedAndroidAppsMap, updateProfile],
  );

  const resolutionStyle = (() => {
    switch (profile.launcherLayout.resolutionPreset) {
      case '1024x600':
        return { maxWidth: '1024px', maxHeight: '600px' };
      case '1280x720':
        return { maxWidth: '1280px', maxHeight: '720px' };
      case '2000x1200':
        return { maxWidth: '2000px', maxHeight: '1200px' };
      default:
        return undefined;
    }
  })();

  const brightnessOverlayOpacity = Math.max(
    0,
    Math.min(0.75, (100 - effectiveBrightness) / 115),
  );

  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const tourniquetTick = profile.firstAidSettings.tourniquetTimer.running
    ? Math.floor(now.getTime() / 1000)
    : 0;

  const detectedProblems = useMemo(
    () =>
      collectDetectedProblems({
        now,
        telemetry,
        canStatus,
        obdState,
        obdEvents,
        maintenanceSettings: profile.maintenanceSettings,
        firstAidSettings: profile.firstAidSettings,
        safetySettings: profile.safetySettings,
        weather: weatherState.weather,
        fatigueStatus,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      todayKey,
      tourniquetTick,
      telemetry,
      canStatus,
      obdState,
      obdEvents,
      profile.maintenanceSettings,
      profile.firstAidSettings,
      profile.safetySettings,
      weatherState.weather,
      fatigueStatus,
    ],
  );

  const hasPoiProblem = detectedProblems.some((p) => Boolean(p.poiKind));
  const {
    hasGpsFix,
    loading: poiLoading,
    fuelPois,
    repairPois,
    restPois,
    refreshPois,
  } = useNearbyPoi({
    gps: correctedGps,
    enabled:
      (profile.safetySettings.nearbyPoiAssistEnabled ?? true) &&
      profile.hardwareModules.gpsEnabled,
    online: network.online && !profile.hardwareModules.airplaneMode,
    autoTrigger:
      activeScreen === 'checklist' ||
      warningsModalOpen ||
      fatigueStatus.due ||
      hasPoiProblem,
  });

  const obdConnected = canStatus.connected || Boolean(obdState?.demo);
  const liveCoolantTempC = telemetry.coolantTempC ?? obdState?.values.tmp ?? null;
  const liveOutsideTempC =
    telemetry.outsideTempC ?? obdState?.values.out ?? weatherState.weather?.temperatureC ?? null;

  useEffect(() => {
    if (!obdConnected) {
      warmupBaseTempRef.current = null;
      if (warmupPhase !== 'idle') {
        setWarmupPhase('idle');
      }
      return;
    }

    if (!startupBriefingDone || liveCoolantTempC === null || !Number.isFinite(liveCoolantTempC)) {
      return;
    }

    if (warmupPhase === 'idle') {
      if (liveCoolantTempC < ENGINE_WARMUP_TARGET_C) {
        warmupBaseTempRef.current = computeWarmupBaseTempC(liveCoolantTempC, liveOutsideTempC);
        setWarmupPhase('heating');
      } else {
        setWarmupPhase('done');
      }
      return;
    }

    if (warmupPhase === 'heating' && liveCoolantTempC >= ENGINE_WARMUP_TARGET_C) {
      setWarmupPhase('ready');
    }
  }, [obdConnected, startupBriefingDone, warmupPhase, liveCoolantTempC, liveOutsideTempC]);

  useEffect(() => {
    if (warmupPhase !== 'ready') return;
    const timer = window.setTimeout(() => {
      setWarmupPhase('done');
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [warmupPhase]);

  const warmupProgressPct = useMemo(() => {
    if (warmupPhase === 'ready') return 100;
    if (
      warmupPhase !== 'heating' ||
      liveCoolantTempC === null ||
      !Number.isFinite(liveCoolantTempC)
    ) {
      return 0;
    }
    const base =
      warmupBaseTempRef.current ?? computeWarmupBaseTempC(liveCoolantTempC, liveOutsideTempC);
    return computeWarmupPercent(liveCoolantTempC, base, ENGINE_WARMUP_TARGET_C);
  }, [warmupPhase, liveCoolantTempC, liveOutsideTempC]);

  const handleStartupBriefingDone = useCallback(() => {
    setStartupBriefingDone(true);
  }, []);

  const handleDismissWarmup = useCallback(() => {
    setWarmupPhase('done');
  }, []);

  const warmupWidgetNode =
    startupBriefingDone &&
    (warmupPhase === 'heating' || warmupPhase === 'ready') &&
    liveCoolantTempC !== null &&
    Number.isFinite(liveCoolantTempC) ? (
      <EngineWarmupWidget
        phase={warmupPhase}
        coolantTempC={liveCoolantTempC}
        progressPct={warmupProgressPct}
        targetTempC={ENGINE_WARMUP_TARGET_C}
        tempUnit={profile.mapWeatherSettings.tempUnit}
        reduceMotion={profile.themeSettings.reduceMotion}
        onDismiss={handleDismissWarmup}
      />
    ) : null;

  const handleOpenConnectionsFromBar = useCallback(
    (tab?: 'bluetooth' | 'wifi' | 'vehicle' | 'system') =>
      openConnectionsModal(tab ?? 'bluetooth'),
    [openConnectionsModal],
  );
  const handleOpenTelemetryModal = useCallback(() => {
    setTelemetryInitialTab('live');
    setTelemetryModalOpen(true);
  }, []);
  const handleOpenWarningsModal = useCallback(() => setWarningsModalOpen(true), []);
  const handleOpenTpmsModal = useCallback(() => setTpmsModalOpen(true), []);
  const handleOpenMaintenanceSettings = useCallback(() => {
    setSettingsCategory('maint');
    setActiveScreen('settings');
  }, []);
  const handleOpenKitSettings = useCallback(() => {
    setSettingsCategory('kit');
    setActiveScreen('settings');
  }, []);
  const handleOpenWeatherSettings = useCallback(() => {
    setSettingsCategory('wx');
    setActiveScreen('settings');
  }, []);
  const handleToggleCalendarModal = useCallback(
    () => setCalendarModalOpen((prev) => !prev),
    [],
  );
  const handleOpenFullMedia = useCallback(() => setActiveScreen('media'), []);
  const handleBackHome = useCallback(() => {
    setExpandedWidget(null);
    setActiveScreen('home');
  }, []);
  const handleAudioChange = useCallback(
    (patch: Partial<AudioSettings>) =>
      updateProfile((p) => ({
        ...p,
        audioSettings: { ...p.audioSettings, ...patch },
      })),
    [updateProfile],
  );
  const currentTrackId = audio.currentTrack?.id ?? null;
  const { toggleLike, setShuffle, setRepeat } = audio;
  const handleToggleLikeCurrent = useCallback(() => {
    if (currentTrackId) toggleLike(currentTrackId);
  }, [currentTrackId, toggleLike]);
  const handleToggleShuffle = useCallback(() => setShuffle((s) => !s), [setShuffle]);
  const handleToggleRepeat = useCallback(() => setRepeat((r) => !r), [setRepeat]);
  const handleToggleExpandWidget = useCallback(
    (id: WidgetId) => setExpandedWidget((prev) => (prev === id ? null : id)),
    [],
  );
  const handleUpdateCustomPids = useCallback(
    (updater: (prev: CustomPidDef[]) => CustomPidDef[]) =>
      updateProfile((p) => ({
        ...p,
        customPids: updater(p.customPids),
      })),
    [updateProfile],
  );
  const handleNavigateFromApps = useCallback((screen: ActiveScreen) => {
    if (screen !== 'apps') setAppsUtility('none');
    setActiveScreen(screen);
  }, []);
  const handleOpenMapsFromApps = useCallback(
    () =>
      launchExternalNavigator(
        profile.mapWeatherSettings.quickMapApp,
        gps.latitude,
        gps.longitude,
      ),
    [profile.mapWeatherSettings.quickMapApp, gps.latitude, gps.longitude],
  );
  const handleTestDrivingMode = useCallback(() => setDrivingScreenMode('test'), []);
  const handleHomeLaunchIntroDone = useCallback(() => setHomeLaunchIntroDone(true), []);
  const handleChangeDock = useCallback(
    (
      nextApps: DockItemId[],
      nextOverrides?: Partial<Record<DockItemId, DockIconKey>>,
    ) =>
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          dockApps: nextApps,
          pinnedAndroidApps: buildPinnedAndroidAppsMap(
            nextApps,
            p.launcherLayout.pinnedAndroidApps,
          ),
          ...(nextOverrides !== undefined ? { dockIconOverrides: nextOverrides } : {}),
        },
      })),
    [buildPinnedAndroidAppsMap, updateProfile],
  );
  const handleConfigureQuickLaunch = useCallback((target: 'navi' | 'media') => {
    setSettingsCategory(target === 'media' ? 'media' : 'wx');
    setActiveScreen('settings');
  }, []);

  const navigatorLabel = useMemo(
    () => getNavigatorLabel(profile.mapWeatherSettings.quickMapApp),
    [profile.mapWeatherSettings.quickMapApp],
  );

  const handleNavigateToPoi = useCallback(
    (poi: OsmNearbyPoi) => {
      launchExternalNavigator(profile.mapWeatherSettings.quickMapApp, poi.lat, poi.lon);
    },
    [profile.mapWeatherSettings.quickMapApp],
  );

  const handleSearchNavigatorPoi = useCallback(
    (kind: OsmPoiKind) => {
      const query =
        kind === 'fuel'
          ? t('АЗС')
          : kind === 'repair'
            ? t('Автосервис')
            : t('Парковка отдых');
      launchNavigatorSearch(
        profile.mapWeatherSettings.quickMapApp,
        query,
        correctedGps.latitude,
        correctedGps.longitude,
      );
    },
    [profile.mapWeatherSettings.quickMapApp, correctedGps.latitude, correctedGps.longitude],
  );

  const handleFindRestStop = useCallback(() => {
    const best = restPois[0] ?? fuelPois[0];
    if (best) {
      handleNavigateToPoi(best);
      return;
    }
    handleSearchNavigatorPoi('rest');
  }, [restPois, fuelPois, handleNavigateToPoi, handleSearchNavigatorPoi]);

  const handleRefreshPois = useCallback(() => {
    refreshPois(true);
  }, [refreshPois]);

  const handleOpenRoadChecklist = useCallback(() => {
    setActiveScreen('checklist');
  }, []);

  const overlayContextValue = useMemo(
    () => ({ frameEl, modalHostEl, dropdownHostEl }),
    [frameEl, modalHostEl, dropdownHostEl],
  );

  return (
    <LauncherOverlayContext.Provider value={overlayContextValue}>
      <div className="h-screen w-screen bg-zinc-200 dark:bg-[#1B1D23] flex items-center justify-center overflow-hidden">
        <div
          ref={setFrameEl}
          style={resolutionStyle}
          className="relative w-full h-full flex flex-col bg-[#F4F5F7] dark:bg-[#21232A] text-[#1E2024] dark:text-[#F1F2F4] overflow-hidden"
        >
        <TopStatusBar
          now={now}
          telemetry={telemetry}
          canStatus={canStatus}
          obdState={obdState}
          obdAlertsCount={obdEvents.length}
          warningsCount={detectedProblems.length}
          obdThresholds={profile.safetySettings.obdThresholds}
          obdAlertsEnabled={profile.safetySettings.obdAlertsEnabled}
          hardware={profile.hardwareModules}
          network={network}
          gps={correctedGps}
          weather={weatherState.weather}
          savedCityName={weatherState.savedCityName}
          maintenanceSettings={profile.maintenanceSettings}
          wakeLock={profile.themeSettings.wakeLock}
          language={profile.systemSettings.language}
          isDark={isDark}
          themeMode={profile.themeSettings.mode}
          currentLux={currentLux}
          statusBarSettings={profile.statusBarSettings}
          tempUnit={profile.mapWeatherSettings.tempUnit}
          speedUnit={profile.vehicleSettings.speedUnit}
          distanceUnit={profile.vehicleSettings.distanceUnit}
          onOpenConnections={handleOpenConnectionsFromBar}
          onQuickToggleNight={handleQuickToggleNight}
          onOpenTelemetry={handleOpenTelemetryModal}
          onOpenWarnings={handleOpenWarningsModal}
          onOpenMaintenance={handleOpenMaintenanceSettings}
          onOpenWeatherSettings={handleOpenWeatherSettings}
          calendarOpen={calendarModalOpen}
          onOpenCalendar={
            profile.statusBarSettings.openCalendarOnClockClick
              ? handleToggleCalendarModal
              : undefined
          }
        />

        <main className="flex-1 min-h-0 overflow-hidden">
          {activeScreen === 'home' && (
            <HomeView
              now={now}
              layout={profile.launcherLayout}
              driverName={profile.driverName}
              vehicleName={profile.vehicleName}
              telemetry={telemetry}
              canStatus={canStatus}
              tpmsStatus={tpmsStatus}
              obdState={obdState}
              obdEvents={obdEvents}
              gps={correctedGps}
              osmRoadInfo={osmRoadInfo}
              vehicleSettings={profile.vehicleSettings}
              audioSettings={profile.audioSettings}
              maintenanceSettings={profile.maintenanceSettings}
              firstAidSettings={profile.firstAidSettings}
              safetySettings={profile.safetySettings}
              ecoSummary={ecoSummary}
              fatigueStatus={fatigueStatus}
              onMarkRested={markRested}
              onOpenRoadChecklist={handleOpenRoadChecklist}
              language={profile.systemSettings.language}
              tempUnit={profile.mapWeatherSettings.tempUnit}
              reduceMotion={profile.themeSettings.reduceMotion}
              playLaunchAnimation={!homeLaunchIntroDone && profile.themeSettings.effectsMode !== 'off'}
              onLaunchAnimationDone={handleHomeLaunchIntroDone}
              startupBriefingDone={startupBriefingDone}
              onStartupBriefingDone={handleStartupBriefingDone}
              warmupWidget={warmupWidgetNode}
              tracks={audio.tracks}
              currentTrack={audio.currentTrack}
              isPlaying={audio.isPlaying}
              getElapsedSec={audio.getElapsedSec}
              subscribeElapsed={audio.subscribeElapsed}
              externalMedia={audio.externalMedia}
              usingExternalMedia={audio.usingExternalMedia}
              activeSource={audio.activeSource}
              fmFrequency={audio.fmFrequency}
              fmPresets={audio.fmPresets}
              isLiked={audio.currentTrack ? audio.likedIds.includes(audio.currentTrack.id) : false}
              weather={weatherState.weather}
              weatherLoading={weatherState.loading}
              weatherError={weatherState.error}
              onRefreshWeather={weatherState.refreshWeather}
              onTogglePlay={audio.togglePlay}
              onPrevTrack={audio.prevTrack}
              onNextTrack={audio.nextTrack}
              onSeekTrack={audio.setElapsedSec}
              onToggleLike={handleToggleLikeCurrent}
              onSourceChange={audio.setActiveSource}
              onSelectTrack={audio.selectTrack}
              onAddAudioFiles={audio.addAudioFiles}
              onAudioChange={handleAudioChange}
              readSpectrum={audio.readSpectrum}
              readWaveform={audio.readWaveform}
              onOpenFullMedia={handleOpenFullMedia}
              onOpenVehicleView={handleOpenTelemetryModal}
              onOpenTpmsView={handleOpenTpmsModal}
              onOpenMaintenance={handleOpenMaintenanceSettings}
              onOpenKit={handleOpenKitSettings}
              onOpenMaintenanceTarget={setMaintModalTarget}
              onOpenWarnings={handleOpenWarningsModal}
              expandedWidget={expandedWidget}
              onToggleExpandWidget={handleToggleExpandWidget}
            />
          )}

          {activeScreen === 'media' && (
            <div className="h-full p-2 overflow-hidden">
              <MediaWidget
                size="full"
                isStandaloneFullScreen
                tracks={audio.tracks}
                track={audio.currentTrack}
                isPlaying={audio.isPlaying}
                getElapsedSec={audio.getElapsedSec}
                subscribeElapsed={audio.subscribeElapsed}
                externalMedia={audio.externalMedia}
                usingExternalMedia={audio.usingExternalMedia}
                activeSource={audio.activeSource}
                fmFrequency={audio.fmFrequency}
                fmPresets={audio.fmPresets}
                audioSettings={profile.audioSettings}
                isLiked={audio.currentTrack ? audio.likedIds.includes(audio.currentTrack.id) : false}
                reduceMotion={profile.themeSettings.reduceMotion}
                shuffle={audio.shuffle}
                repeat={audio.repeat}
                onToggleShuffle={handleToggleShuffle}
                onToggleRepeat={handleToggleRepeat}
                onTogglePlay={audio.togglePlay}
                onPrev={audio.prevTrack}
                onNext={audio.nextTrack}
                onSeek={audio.setElapsedSec}
                onToggleLike={handleToggleLikeCurrent}
                onSourceChange={audio.setActiveSource}
                onSelectTrack={audio.selectTrack}
                onAddAudioFiles={audio.addAudioFiles}
                onFmChange={audio.setFmFrequency}
                onSaveFmPreset={audio.saveFmPreset}
                onRemoveFmPreset={audio.removeFmPreset}
                onAudioChange={handleAudioChange}
                readSpectrum={audio.readSpectrum}
                readWaveform={audio.readWaveform}
                onOpenFullMedia={handleOpenFullMedia}
                onCycleSize={handleBackHome}
              />
            </div>
          )}

          {activeScreen !== 'home' && activeScreen !== 'media' && (
            <Suspense
              fallback={
                <div className="h-full flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Загрузка экрана…')}
                </div>
              }
            >
              {activeScreen === 'phone' && (
                <PhoneView
                  hardware={profile.hardwareModules}
                  onEnableBluetooth={() => {
                    if (!profile.hardwareModules.bluetoothEnabled) {
                      void handleToggleHardware('bluetoothEnabled');
                    } else if (profile.hardwareModules.airplaneMode) {
                      void handleToggleHardware('airplaneMode');
                    }
                  }}
                />
              )}

              {activeScreen === 'checklist' && (
                <RoadChecklistView
                  now={now}
                  weather={weatherState.weather}
                  weatherLoading={weatherState.loading}
                  weatherError={weatherState.error}
                  tempUnit={profile.mapWeatherSettings.tempUnit}
                  onRefreshWeather={weatherState.refreshWeather}
                  telemetry={telemetry}
                  canStatus={canStatus}
                  obdState={obdState}
                  maintenanceSettings={profile.maintenanceSettings}
                  firstAidSettings={profile.firstAidSettings}
                  safetySettings={profile.safetySettings}
                  ecoSummary={ecoSummary}
                  fatigueStatus={fatigueStatus}
                  fuelPois={fuelPois}
                  repairPois={repairPois}
                  restPois={restPois}
                  poiLoading={poiLoading}
                  hasGpsFix={hasGpsFix}
                  navigatorLabel={navigatorLabel}
                  onMarkRested={markRested}
                  onSnoozeFatigue={snoozeFatigue}
                  onResetEco={resetEcoSession}
                  onRefreshPois={handleRefreshPois}
                  onNavigateToPoi={handleNavigateToPoi}
                  onSearchNavigatorPoi={handleSearchNavigatorPoi}
                  onOpenTelemetry={() => setTelemetryModalOpen(true)}
                  onOpenKit={() => {
                    setSettingsCategory('kit');
                    setActiveScreen('settings');
                  }}
                />
              )}

              {activeScreen === 'apps' && (
                <AppsView
                  resolutionPreset={profile.launcherLayout.resolutionPreset}
                  canStatus={canStatus}
                  obdState={obdState}
                  demoScenario={demoScenario}
                  onChangeDemoScenario={setDemoScenario}
                  customPids={profile.customPids}
                  tempUnit={profile.mapWeatherSettings.tempUnit}
                  thresholds={profile.safetySettings.obdThresholds}
                  obdAlertsEnabled={profile.safetySettings.obdAlertsEnabled}
                  ramTotalGb={ramTotalGb}
                  readJsHeapMb={readJsHeapMb}
                  activeUtility={appsUtility}
                  onUtilityChange={setAppsUtility}
                  dockApps={profile.launcherLayout.dockApps}
                  androidApps={androidApps}
                  onTogglePinApp={handleTogglePinDockApp}
                  onStartDemoObd={startDemoObd}
                  onToggleDemoObd={toggleDemoObd}
                  onConnectSerialObd={connectSerialObd}
                  onConnectBleObd={connectBleObd}
                  onConnectWifiObd={() => connectWifiObd(profile.obdWifiAddress)}
                  onDisconnectCan={disconnectCan}
                  onReadDtc={readDtc}
                  onClearDtc={clearDtc}
                  onReadFreezeFrame={readFreezeFrame}
                  onSendRawCommand={sendRawObdCommand}
                  onClearObdLog={clearObdLog}
                  onToggleShowPoll={toggleShowPoll}
                  onUpdateCustomPids={handleUpdateCustomPids}
                  onNavigate={handleNavigateFromApps}
                  quickMapApp={profile.mapWeatherSettings.quickMapApp}
                  onOpenMaps={handleOpenMapsFromApps}
                  firstAidSettings={profile.firstAidSettings}
                  onOpenKit={handleOpenKitSettings}
                />
              )}

              {activeScreen === 'settings' && (
                <SettingsView
                  settings={profile}
                  isDark={isDark}
                  nightReason={reason}
                  network={network}
                  canStatus={canStatus}
                  obdState={obdState}
                  obdEvents={obdEvents}
                  savedBtDevices={savedBtDevices}
                  androidPairedDevices={androidPairedDevices}
                  connectedBtDevices={connectedBtDevices}
                  capabilities={capabilities}
                  deviceFeatures={deviceFeatures}
                  launcherStatus={launcherStatus}
                  systemEvents={systemEvents}
                  anrTelemetry={anrTelemetry}
                  onClearSystemEvents={clearSystemEvents}
                  onClearAnrReports={clearAnrReports}
                  onRefreshSystemDiagnostics={refreshSystemDiagnostics}
                  onRequestDefaultLauncher={requestDefaultLauncher}
                  permissionsState={permissionsState}
                  permissionFeedback={permissionFeedback}
                  onRecheckPermissions={recheckPermissions}
                  onRequestPermission={requestPermission}
                  onRequestAllRuntimePermissions={requestAllRuntimePermissions}
                  onOpenPermissionSettings={openPermissionSettings}
                  isNativeAndroid={isNativeAndroid}
                  hardwareFeedback={hardwareFeedback}
                  savedCityName={weatherState.savedCityName}
                  weatherData={weatherState.weather}
                  weatherLoading={weatherState.loading}
                  gpsActive={gps.available}
                  hasTpmsData={hasTpmsReadings(telemetry)}
                  tpmsStatus={tpmsStatus}
                  activeCategory={settingsCategory}
                  onCategoryChange={setSettingsCategory}
                  onSearchCities={weatherState.searchCities}
                  onSelectCity={weatherState.selectCity}
                  onUseAutoLocation={weatherState.useAutoLocation}
                  onRefreshWeather={weatherState.refreshWeather}
                  onRefreshBluetooth={refreshNativeBluetooth}
                  onConnectBtDevice={handleConnectBtDevice}
                  onSaveBtDevice={saveBtDevice}
                  onRemoveSavedBtDevice={removeSavedBtDevice}
                  onToggleHardware={handleToggleHardware}
                  onConnectSerialObd={connectSerialObd}
                  onConnectBleObd={connectBleObd}
                  onConnectWifiObd={connectWifiObd}
                  onConnectBleTpms={connectBleTpms}
                  onDisconnectBleTpms={disconnectBleTpms}
                  onToggleDemoObd={toggleDemoObd}
                  onOpenTelemetryModal={handleOpenTelemetryModal}
                  onConnectWsCan={connectWsCan}
                  onDisconnectCan={disconnectCan}
                  onClearObdEvents={clearObdEvents}
                  onUpdateSettings={updateProfile}
                  onResetDefaults={resetDefaults}
                  onTestDrivingMode={handleTestDrivingMode}
                />
              )}
            </Suspense>
          )}
        </main>

        <BottomDock
          activeScreen={activeScreen}
          activeUtility={appsUtility}
          settingsCategory={settingsCategory}
          dockApps={profile.launcherLayout.dockApps}
          dockIconOverrides={profile.launcherLayout.dockIconOverrides}
          pinnedAndroidApps={profile.launcherLayout.pinnedAndroidApps}
          androidApps={androidApps}
          volume={profile.audioSettings.volume}
          onDockAction={handleDockAction}
          onChangeDock={handleChangeDock}
          onConfigureQuickLaunch={handleConfigureQuickLaunch}
          onBackHome={handleBackHome}
          onVolumeDelta={handleVolumeDelta}
        />

        {/* Fullscreen Driving / Speed Screen */}
        {drivingScreenMode !== 'closed' && (
          <Suspense fallback={null}>
            <DrivingSpeedScreen
              open
              isTestMode={drivingScreenMode === 'test'}
              timeFormat={profile.statusBarSettings.timeFormat}
              showSeconds={profile.statusBarSettings.showSeconds}
              weather={weatherState.weather}
              tempUnit={profile.mapWeatherSettings.tempUnit}
              speedKmh={liveSpeedKmh}
              speedSource={liveSpeedSource}
              speedUnit={profile.vehicleSettings.speedUnit}
              language={profile.systemSettings.language}
              speedLimitAlert={profile.safetySettings.speedLimitAlert}
              speedLimitKmh={effectiveSpeedLimitKmh}
              manualSpeedLimitKmh={profile.safetySettings.speedLimitKmh}
              roadAssistEnabled={
                (profile.safetySettings.osmRoadAssistEnabled ?? true) &&
                profile.hardwareModules.gpsEnabled
              }
              roadSpeedLimitKmh={osmRoadInfo.speedLimitKmh}
              lastKnownRoadLimitKmh={osmRoadInfo.lastKnownSpeedLimitKmh ?? null}
              streetName={
                (profile.safetySettings.osmRoadAssistEnabled ?? true)
                  ? osmRoadInfo.streetName
                  : null
              }
              upcomingHazard={
                (profile.safetySettings.osmRoadAssistEnabled ?? true) &&
                (profile.safetySettings.osmHazardAlertsEnabled ?? true)
                  ? osmRoadInfo.upcomingHazard
                  : null
              }
              inTunnel={
                (profile.safetySettings.osmRoadAssistEnabled ?? true) && osmRoadInfo.inTunnel
              }
              obdConnected={obdConnected}
              rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
              rpmWarn={profile.safetySettings.obdThresholds.rpm.warn}
              rpmCrit={profile.safetySettings.obdThresholds.rpm.crit}
              reduceMotion={profile.themeSettings.reduceMotion}
              volume={profile.audioSettings.volume}
              isPlaying={audio.isPlaying}
              currentTrack={audio.currentTrack}
              activeSource={audio.activeSource}
              fmFrequency={audio.fmFrequency}
              externalMedia={audio.externalMedia}
              usingExternalMedia={audio.usingExternalMedia}
              ecoScoreEnabled={profile.safetySettings.ecoScoreEnabled ?? true}
              ecoSummary={ecoSummary}
              fatigueStatus={fatigueStatus}
              onMarkRested={markRested}
              onSnoozeFatigue={snoozeFatigue}
              onFindRestStop={handleFindRestStop}
              onToggleMute={handleToggleMute}
              onExitTest={() => setDrivingScreenMode('closed')}
              onUnlock={() => {
                if (drivingScreenMode === 'auto') {
                  setDrivingBypassed(true);
                }
                setDrivingScreenMode('closed');
              }}
            />
          </Suspense>
        )}

        {/* In-Launcher Wireless & Connections Window */}
        {connectionsModalOpen && (
          <Suspense fallback={null}>
            <ConnectionsModal
              open
              initialTab={connectionsModalTab}
              onClose={() => setConnectionsModalOpen(false)}
              hardware={profile.hardwareModules}
              network={network}
              gps={gps}
              canStatus={canStatus}
              isNativeAndroid={isNativeAndroid}
              capabilities={capabilities}
              hardwareFeedback={hardwareFeedback}
              btFeedback={btFeedback}
              onClearBtFeedback={clearBtFeedback}
              onClearHardwareFeedback={() => setHardwareFeedback(null)}
              androidPairedDevices={androidPairedDevices}
              connectedBtDevices={connectedBtDevices}
              wifiState={wifiState}
              btScanState={btScanState}
              onToggleHardware={handleToggleHardware}
              onRefreshBluetooth={refreshNativeBluetooth}
              onConnectBtDevice={handleConnectBtDevice}
              onScanBluetooth={scanBluetoothDevices}
              onStopBluetoothScan={stopBluetoothScan}
              onPairBluetooth={pairBluetoothDevice}
              onUnpairBluetooth={unpairBluetoothDevice}
              onRefreshWifi={refreshWifiState}
              onScanWifi={scanWifiNetworks}
              onRequestPermission={requestPermission}
              onOpenTelemetry={() => setTelemetryModalOpen(true)}
              onDisconnectCan={disconnectCan}
              audio={profile.audioSettings}
              themeMode={profile.themeSettings.mode}
              isDark={isDark}
              ramTotalGb={ramTotalGb}
              onAudioChange={(patch) =>
                updateProfile((p) => ({
                  ...p,
                  audioSettings: { ...p.audioSettings, ...patch },
                }))
              }
              onThemeModeChange={(mode: ThemeMode) =>
                updateProfile((p) => ({
                  ...p,
                  themeSettings: { ...p.themeSettings, mode },
                }))
              }
              onDisplayOff={() => setDisplayOff(true)}
              onOpenSettings={() => setActiveScreen('settings')}
              onOpenPermissionSettings={openPermissionSettings}
              onReboot={() => {
                const bridge = getNativeBridge();
                bridge?.reboot?.();
                sendCanCommand('reboot');
                setRebooting(true);
                window.setTimeout(() => {
                  window.location.reload();
                }, 900);
              }}
              onPowerOff={() => {
                const bridge = getNativeBridge();
                bridge?.shutdown?.();
                sendCanCommand('shutdown');
                setPowerOff(true);
              }}
            />
          </Suspense>
        )}

        {/* Fullscreen / Modal OBD-II Telemetry Console */}
        {telemetryModalOpen && (
          <Suspense fallback={null}>
            <TelemetryModal
              open
              onClose={() => setTelemetryModalOpen(false)}
              canStatus={canStatus}
              obdState={obdState}
              initialTab={telemetryInitialTab}
              demoScenario={demoScenario}
              onChangeDemoScenario={setDemoScenario}
              customPids={profile.customPids}
              tempUnit={profile.mapWeatherSettings.tempUnit}
              thresholds={profile.safetySettings.obdThresholds}
              obdAlertsEnabled={profile.safetySettings.obdAlertsEnabled}
              onStartDemo={startDemoObd}
              onToggleDemo={toggleDemoObd}
              onConnectSerialObd={connectSerialObd}
              onConnectBleObd={connectBleObd}
              onConnectWifiObd={() => connectWifiObd(profile.obdWifiAddress)}
              onDisconnectCan={disconnectCan}
              onReadDtc={readDtc}
              onClearDtc={clearDtc}
              onReadFreezeFrame={readFreezeFrame}
              onSendRawCommand={sendRawObdCommand}
              onClearLog={clearObdLog}
              onToggleShowPoll={toggleShowPoll}
              onUpdateCustomPids={(updater) =>
                updateProfile((p) => ({
                  ...p,
                  customPids: updater(p.customPids),
                }))
              }
            />
          </Suspense>
        )}

        {/* Extended Vehicle TPMS View */}
        {tpmsModalOpen && (
          <Suspense fallback={null}>
            <VehicleTpmsModal
              open
              onClose={() => setTpmsModalOpen(false)}
              vehicleName={profile.vehicleName}
              telemetry={telemetry}
              canStatus={canStatus}
              tpmsStatus={tpmsStatus}
              tpmsUnit={profile.vehicleSettings.tpmsUnit}
              tempUnit={profile.mapWeatherSettings.tempUnit}
              onChangeTpmsUnit={(tpmsUnit) =>
                updateProfile((p) => ({
                  ...p,
                  vehicleSettings: { ...p.vehicleSettings, tpmsUnit },
                }))
              }
              onConnectBleTpms={connectBleTpms}
              onDisconnectBleTpms={disconnectBleTpms}
              onCalibrateTpms={() => sendCanCommand('calibrate_tpms')}
              onOpenTelemetry={() => {
                setTpmsModalOpen(false);
                setTelemetryInitialTab('live');
                setTelemetryModalOpen(true);
              }}
            />
          </Suspense>
        )}

        {/* Detected Problems / Warnings Modal */}
        {warningsModalOpen && (
          <Suspense fallback={null}>
            <WarningsModal
              open
              problems={detectedProblems}
              hasObdEvents={obdEvents.length > 0}
              nearbyPoiEnabled={
                (profile.safetySettings.nearbyPoiAssistEnabled ?? true) &&
                profile.hardwareModules.gpsEnabled
              }
              fuelPois={fuelPois}
              repairPois={repairPois}
              restPois={restPois}
              poiLoading={poiLoading}
              hasGpsFix={hasGpsFix}
              navigatorLabel={navigatorLabel}
              onNavigateToPoi={handleNavigateToPoi}
              onSearchNavigatorPoi={handleSearchNavigatorPoi}
              onMarkRested={markRested}
              onSnoozeFatigue={snoozeFatigue}
              onClearObdEvents={clearObdEvents}
              onClose={() => setWarningsModalOpen(false)}
              onAction={(target, opts) => {
                setWarningsModalOpen(false);
                if (target === 'telemetry') {
                  setTelemetryInitialTab(opts?.telemetryTab ?? 'live');
                  setTelemetryModalOpen(true);
                } else if (target === 'tpms') {
                  setTpmsModalOpen(true);
                } else if (target === 'checklist') {
                  setActiveScreen('checklist');
                } else if (target === 'maintenance') {
                  setSettingsCategory('maint');
                  setActiveScreen('settings');
                } else if (target === 'kit') {
                  setSettingsCategory('kit');
                  setActiveScreen('settings');
                } else if (target === 'weather') {
                  setSettingsCategory('wx');
                  setActiveScreen('settings');
                }
              }}
            />
          </Suspense>
        )}

        {/* Quick Maintenance / Nearest Parameter Modal */}
        {Boolean(maintModalTarget) && (
          <Suspense fallback={null}>
            <NearestMaintenanceModal
              open
              target={maintModalTarget}
              now={now}
              telemetry={telemetry}
              maintenanceSettings={profile.maintenanceSettings}
              firstAidSettings={profile.firstAidSettings}
              distanceUnit={profile.vehicleSettings.distanceUnit}
              speedUnit={profile.vehicleSettings.speedUnit}
              language={profile.systemSettings.language}
              weather={weatherState.weather}
              onClose={() => setMaintModalTarget(null)}
              onOpenKit={() => {
                setSettingsCategory('kit');
                setActiveScreen('settings');
              }}
              onUpdateSettings={updateProfile}
            />
          </Suspense>
        )}

        {/* Quick 3-Month Calendar Modal */}
        {calendarModalOpen && (
          <Suspense fallback={null}>
            <CalendarModal
              open
              now={now}
              language={profile.systemSettings.language}
              maintenanceSettings={profile.maintenanceSettings}
              firstAidSettings={profile.firstAidSettings}
              calendarReminders={profile.calendarReminders}
              onAddReminder={({ dateIso, title, repeatYearly }) =>
                updateProfile((p) => ({
                  ...p,
                  calendarReminders: [
                    ...(p.calendarReminders ?? []),
                    {
                      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      dateIso,
                      title,
                      repeatYearly,
                      createdAt: Date.now(),
                    },
                  ],
                }))
              }
              onRemoveReminder={(id) =>
                updateProfile((p) => ({
                  ...p,
                  calendarReminders: (p.calendarReminders ?? []).filter((r) => r.id !== id),
                }))
              }
              onOpenMaintenance={() => {
                setCalendarModalOpen(false);
                setSettingsCategory('maint');
                setActiveScreen('settings');
              }}
              onOpenKit={() => {
                setCalendarModalOpen(false);
                setSettingsCategory('kit');
                setActiveScreen('settings');
              }}
              onClose={() => setCalendarModalOpen(false)}
            />
          </Suspense>
        )}

        {/* Native Android BLE ELM327 Scanner Picker Modal */}
        {blePickerOpen && (
          <Suspense fallback={null}>
            <BleObdPickerModal
              open
              scanState={bleScanState}
              connectingAddress={bleConnectingAddress}
              errorMessage={blePickerError}
              onClose={closeBlePicker}
              onRescan={rescanBleObd}
              onStopScan={stopBleScanObd}
              onSelectDevice={selectBleObdDevice}
              onRequestPermission={requestBleScanPermission}
              onOpenBluetoothSettings={openBleBluetoothSettings}
            />
          </Suspense>
        )}

        {/* Portaled Modals & Dock/Visualizer Overlays (clamped to launcher frame, below DrivingScreen z-[65] and dimmer z-[90]) */}
        <div
          ref={setModalHostEl}
          className="pointer-events-none absolute inset-0 z-50"
        />

        {/* Portaled Dropdown Menus (above modals z-50 & DrivingScreen z-[65], strictly below dimmer z-[90]) */}
        <div
          ref={setDropdownHostEl}
          className="pointer-events-none absolute inset-0 z-[80]"
        />

        {/* Software Brightness Dimmer Overlay (active whenever global Settings.System brightness is unavailable) */}
        {!capabilities.canSetBrightness && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-black z-[90] transition-opacity duration-500 ease-out"
            style={{ opacity: brightnessOverlayOpacity }}
          />
        )}

        <PowerOverlays
          now={now}
          displayOff={displayOff}
          rebooting={rebooting}
          powerOff={powerOff}
          onWakeDisplay={() => setDisplayOff(false)}
          onPowerOn={() => setPowerOff(false)}
        />
        </div>
      </div>
    </LauncherOverlayContext.Provider>
  );
}

function PowerOverlays({
  now,
  displayOff,
  rebooting,
  powerOff,
  onWakeDisplay,
  onPowerOn,
}: {
  now: Date;
  displayOff: boolean;
  rebooting: boolean;
  powerOff: boolean;
  onWakeDisplay: () => void;
  onPowerOn: () => void;
}) {
  useLang();
  return (
    <>
      {/* Display Off / Standby Clock Screensaver */}
      {displayOff && (
        <button
          type="button"
          onClick={onWakeDisplay}
          className="absolute inset-0 z-[100] bg-black text-zinc-200 flex flex-col items-center justify-center gap-2 cursor-pointer"
        >
          <span className="font-mono-tabular text-6xl font-bold tracking-tight">
            {now.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' })}
          </span>
          <span className="text-xs text-zinc-500">
            {t('Режим ожидания · Коснитесь экрана для включения')}
          </span>
        </button>
      )}

      {/* Rebooting Overlay */}
      {rebooting && (
        <div className="absolute inset-0 z-[100] bg-black text-white flex flex-col items-center justify-center gap-3">
          <div className="w-9 h-9 rounded-full border-2 border-zinc-700 border-t-[var(--accent-color)] animate-spin" />
          <span className="font-display text-sm tracking-wide text-zinc-300">
            {t('Перезагрузка системы...')}
          </span>
        </div>
      )}

      {/* Powered Off Overlay */}
      {powerOff && (
        <button
          type="button"
          onClick={onPowerOn}
          className="absolute inset-0 z-[100] bg-black text-zinc-500 flex flex-col items-center justify-center gap-2 cursor-pointer"
        >
          <span className="text-sm font-medium text-zinc-400">{t('Устройство выключено')}</span>
          <span className="text-xs text-zinc-600">{t('Коснитесь экрана для включения')}</span>
        </button>
      )}
    </>
  );
}
