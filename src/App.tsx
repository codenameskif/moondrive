import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import type { ConnectionsModalTab } from './components/ConnectionsModal';
import type { DevicePairingTab } from './components/modals/DevicePairingModal';
import type { MaintenanceModalTarget } from './components/modals/NearestMaintenanceModal';
import type { SettingsCategory } from './components/views/SettingsView';
import {
  AppUpdateModal,
  AppsView,
  BleObdPickerModal,
  CalendarModal,
  ConnectionsModal,
  DevicePairingModal,
  FirstRunSetupModal,
  NearestMaintenanceModal,
  PhoneView,
  RoadChecklistView,
  SettingsView,
  TelemetryModal,
  VehicleTpmsModal,
  WarningsModal,
  preloadSecondaryScreens,
} from './components/lazyScreens';
import { DrivingSpeedScreen } from './components/DrivingSpeedScreen';
import { GestureOverlayHud } from './components/GestureOverlayHud';
import { LauncherBackground } from './components/LauncherBackground';
import { LauncherOverlayContext } from './components/LauncherOverlayContext';
import {
  FIRST_RUN_SETUP_STORAGE_KEY,
  shouldAutoOpenFirstRunWizard,
} from './components/modals/firstRunSetup';
import { TopStatusBar } from './components/TopStatusBar';
import { HomeView } from './components/views/HomeView';
import { WeatherView } from './components/views/WeatherView';
import { EngineWarmupWidget } from './components/widgets/EngineWarmupWidget';
import { MediaWidget } from './components/widgets/MediaWidget';
import {
  DEFAULT_DOCK_MAX_APPS,
  getAndroidPackageFromDockId,
  MAX_DOCK_APPS,
  MIN_DOCK_APPS,
} from './data/dockIcons';
import { useAudioEngine } from './hooks/useAudioEngine';
import { computeEffectiveBrightness, useAutoNightMode } from './hooks/useAutoNightMode';
import { useGitHubUpdate } from './hooks/useGitHubUpdate';
import { useHeadUnitHardware } from './hooks/useHeadUnitHardware';
import { useLocalSettings } from './hooks/useLocalSettings';
import { useLongTripAssistant } from './hooks/useLongTripAssistant';
import { useNearbyPoi } from './hooks/useNearbyPoi';
import { useNow } from './hooks/useNow';
import { useOsmRoadData } from './hooks/useOsmRoadData';
import { useSwipeGestures } from './hooks/useSwipeGestures';
import { useVehicleBridge } from './hooks/useVehicleBridge';
import { describeWmoCode, useWeather } from './hooks/useWeather';
import { formatSignedTemp } from './utils/weatherInsights';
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
  NativeMcuEventPayload,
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
  useEffect(() => preloadSecondaryScreens(), []);

  const lang = useLang();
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
  const [updateModalOpen, setUpdateModalOpen] = useState<boolean>(false);
  const [devicePairingOpen, setDevicePairingOpen] = useState<boolean>(false);
  const [devicePairingTab, setDevicePairingTab] = useState<DevicePairingTab>('bluetooth');
  const [firstRunSetupOpen, setFirstRunSetupOpen] = useState<boolean>(false);
  const firstRunPromptedRef = useRef<boolean>(false);
  const prevMcuSleepStateRef = useRef<string | null>(null);
  const updatePromptShownRef = useRef<string | null>(null);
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
  const prevBaseVolumeRef = useRef<number | null>(null);
  const lastDispatchedNativeVolumeRef = useRef<number | null>(null);
  const lastSpeedVolumePushRef = useRef<{ vol: number; at: number } | null>(null);
  const lastBrightnessSyncSentAtRef = useRef<number>(0);
  const pendingVolumeRef = useRef<{ vol: number; fromUserEdit: boolean } | null>(null);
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
    tpmsScanState,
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
    setObdAutoReconnectEnabled,
    triggerObdReconnect,
    refreshNativeTpmsState,
    startTpmsScan,
    stopTpmsScan,
    connectNativeTpmsDevice,
    setTpmsAutoReconnectEnabled,
    triggerTpmsReconnect,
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
    requestPermissionsForKeys,
    openPermissionSettings,
    isNativeAndroid,
    headUnitPlatform,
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

  const githubUpdate = useGitHubUpdate(true);

  useEffect(() => {
    const release = githubUpdate.latestRelease;
    if (!githubUpdate.hasUpdate || githubUpdate.isVersionSkipped || !release) return;
    if (updatePromptShownRef.current === release.version) return;
    // Безопасность за рулём: показываем диалог обновления только на стоянке
    if ((liveSpeedKmh ?? 0) > 5 || drivingScreenMode !== 'closed') return;
    const timer = window.setTimeout(() => {
      updatePromptShownRef.current = release.version;
      setUpdateModalOpen(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    drivingScreenMode,
    githubUpdate.hasUpdate,
    githubUpdate.isVersionSkipped,
    githubUpdate.latestRelease,
    liveSpeedKmh,
  ]);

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
    {
      obdSpeedKmh: telemetry.speedKmh,
      gpsSpeedKmh: correctedGps.speedKmh,
    },
  );
  const speedVolumeOffsetRef = useRef<number>(0);
  speedVolumeOffsetRef.current = audio.speedVolumeBoost;
  const speedVolumeStatus = useMemo(
    () => ({
      effectiveVolume: audio.effectiveVolume,
      boost: audio.speedVolumeBoost,
      targetBoost: audio.speedVolumeTargetBoost,
      activeSource: audio.speedVolumeActiveSource,
      speedKmh: audio.speedVolumeSpeedKmh,
    }),
    [
      audio.effectiveVolume,
      audio.speedVolumeBoost,
      audio.speedVolumeTargetBoost,
      audio.speedVolumeActiveSource,
      audio.speedVolumeSpeedKmh,
    ],
  );

  // Sync MCU sleep/wake media pause-resume policy to Android native bridge
  const autoPauseOnSleep = profile.mediaSettings.autoPauseOnSleep !== false;
  const autoResumeOnWake = profile.mediaSettings.autoResumeOnWake === true;
  const mediaSleepPolicyRef = useRef({ autoPauseOnSleep, autoResumeOnWake });
  mediaSleepPolicyRef.current = { autoPauseOnSleep, autoResumeOnWake };
  const pauseForSleepRef = useRef(audio.pauseForSleep);
  pauseForSleepRef.current = audio.pauseForSleep;
  const resumeAfterWakeRef = useRef(audio.resumeAfterWake);
  resumeAfterWakeRef.current = audio.resumeAfterWake;

  useEffect(() => {
    getNativeBridge()?.setMcuMediaPolicy?.(autoPauseOnSleep, autoResumeOnWake);
  }, [autoPauseOnSleep, autoResumeOnWake]);

  // Sync OBD-II and BLE TPMS auto-reconnect policies
  const obdAutoReconnect = profile.systemSettings.obdAutoReconnect !== false;
  const tpmsAutoReconnect = profile.systemSettings.tpmsAutoReconnect !== false;
  useEffect(() => {
    setObdAutoReconnectEnabled(obdAutoReconnect);
  }, [obdAutoReconnect, setObdAutoReconnectEnabled]);

  useEffect(() => {
    setTpmsAutoReconnectEnabled(tpmsAutoReconnect);
  }, [tpmsAutoReconnect, setTpmsAutoReconnectEnabled]);

  // React to MCU sleep/wake broadcasts for web/local audio engine pause & resume
  useEffect(() => {
    if (headUnitPlatform?.sleepState && prevMcuSleepStateRef.current === null) {
      prevMcuSleepStateRef.current = headUnitPlatform.sleepState;
    }
    const onMcuEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeMcuEventPayload | undefined>).detail;
      const nextSleep = detail?.sleepState;
      if (!nextSleep) return;
      const prevSleep = prevMcuSleepStateRef.current;
      prevMcuSleepStateRef.current = nextSleep;
      const isSleeping = nextSleep === 'sleeping' || nextSleep === 'shutting_down';
      const wasSleeping = prevSleep === 'sleeping' || prevSleep === 'shutting_down';
      if (isSleeping && !wasSleeping && mediaSleepPolicyRef.current.autoPauseOnSleep) {
        pauseForSleepRef.current();
      } else if (nextSleep === 'awake' && wasSleeping && mediaSleepPolicyRef.current.autoResumeOnWake) {
        resumeAfterWakeRef.current();
      }
    };
    return subscribeNativeEvent('mcu', onMcuEvent);
  }, [headUnitPlatform?.sleepState]);

  // Auto-open 3-step first-run setup wizard on native Android only when parked
  useEffect(() => {
    if (firstRunPromptedRef.current) return;
    let alreadyDone = false;
    try {
      alreadyDone = window.localStorage.getItem(FIRST_RUN_SETUP_STORAGE_KEY) === '1';
    } catch {
      alreadyDone = false;
    }
    if (
      !shouldAutoOpenFirstRunWizard({
        isNativeAndroid,
        alreadyDone,
        drivingScreenMode,
        liveSpeedKmh,
        updateModalOpen,
      })
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      firstRunPromptedRef.current = true;
      setFirstRunSetupOpen(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [isNativeAndroid, drivingScreenMode, liveSpeedKmh, updateModalOpen]);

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

  // Track last non-zero volume and sync effective volume (including smooth SpeedVolume boost) to Android Native Bridge
  useEffect(() => {
    const baseVol = profile.audioSettings.volume;
    const baseChanged = prevBaseVolumeRef.current !== null && prevBaseVolumeRef.current !== baseVol;
    prevBaseVolumeRef.current = baseVol;

    if (baseVol > 0) {
      lastNonZeroVolumeRef.current = baseVol;
    }
    if (!nativeHwReadyRef.current) return;
    const targetVolume = audio.effectiveVolume;
    const skippedNativeVol = lastNativeVolumeRef.current;
    lastNativeVolumeRef.current = null;
    if (skippedNativeVol === targetVolume) {
      lastDispatchedNativeVolumeRef.current = targetVolume;
      return;
    }
    if (!baseChanged && lastDispatchedNativeVolumeRef.current === targetVolume) {
      return;
    }
    const nowMs = Date.now();
    if (baseChanged) {
      lastVolumeUiEditAtRef.current = nowMs;
    }
    pendingVolumeRef.current = { vol: targetVolume, fromUserEdit: baseChanged };

    const sendVolume = (val: number, fromUserEdit: boolean) => {
      const sentAt = Date.now();
      lastVolumeSyncSentAtRef.current = sentAt;
      lastDispatchedNativeVolumeRef.current = val;
      if (fromUserEdit) {
        lastVolumeUiEditAtRef.current = sentAt;
      }
      const raw = getNativeBridge()?.setVolume?.(val);
      let actualVol = val;
      if (raw !== undefined) {
        const res = parseBridgeOperationResult(raw);
        if (typeof res.volume === 'number' && Number.isFinite(res.volume)) {
          actualVol = Math.min(100, Math.max(0, Math.round(res.volume)));
        }
        if (res.status !== 'success') {
          setHardwareFeedback({
            outcome: res.status,
            module: 'volume',
            message: res.reason || t('Не удалось изменить громкость ОС'),
          });
        }
      }
      if (!fromUserEdit) {
        lastSpeedVolumePushRef.current = { vol: actualVol, at: Date.now() };
      }
    };

    const elapsed = nowMs - lastVolumeSyncSentAtRef.current;
    if (elapsed >= 50) {
      if (volumeThrottleTimerRef.current !== null) {
        window.clearTimeout(volumeThrottleTimerRef.current);
        volumeThrottleTimerRef.current = null;
      }
      pendingVolumeRef.current = null;
      sendVolume(targetVolume, baseChanged);
    } else if (volumeThrottleTimerRef.current === null) {
      volumeThrottleTimerRef.current = window.setTimeout(() => {
        volumeThrottleTimerRef.current = null;
        const pending = pendingVolumeRef.current;
        pendingVolumeRef.current = null;
        if (pending !== null) {
          sendVolume(pending.vol, pending.fromUserEdit);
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
      const rawHardwareVolCandidate =
        (typeof detail.volume === 'number' || typeof detail.isMuted === 'boolean') &&
        nowMs - lastVolumeUiEditAtRef.current >= 1800
          ? detail.isMuted === true
            ? 0
            : typeof detail.volume === 'number'
              ? Math.min(100, Math.max(0, detail.volume))
              : null
          : null;
      const speedPush = lastSpeedVolumePushRef.current;
      const isSpeedVolumeEcho =
        speedPush !== null &&
        nowMs - speedPush.at < 900 &&
        rawHardwareVolCandidate !== null &&
        Math.abs(rawHardwareVolCandidate - speedPush.vol) <= 2;
      const rawHardwareVol = isSpeedVolumeEcho ? null : rawHardwareVolCandidate;
      const allowBrightnessSync =
        !autoBrightnessActiveRef.current &&
        typeof detail.brightness === 'number' &&
        nowMs - lastBrightnessUiEditAtRef.current >= 1800;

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
        lastDispatchedNativeVolumeRef.current = rawHardwareVol;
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
        setDevicePairingOpen(false);
        setFirstRunSetupOpen(false);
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

  const handleOpenDevicePairing = useCallback(
    (tab: DevicePairingTab = 'bluetooth') => {
      setDevicePairingTab(tab);
      setDevicePairingOpen(true);
      if (isNativeAndroid) {
        refreshNativeBluetooth();
        refreshNativeTpmsState();
      }
    },
    [isNativeAndroid, refreshNativeBluetooth, refreshNativeTpmsState],
  );

  const handleFinishFirstRunSetup = useCallback(() => {
    try {
      localStorage.setItem(FIRST_RUN_SETUP_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors in restricted webviews
    }
    firstRunPromptedRef.current = true;
    setFirstRunSetupOpen(false);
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
        case 'weather':
          setActiveScreen('weather');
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
        const limit = Math.max(
          MIN_DOCK_APPS,
          Math.min(MAX_DOCK_APPS, Math.round(p.launcherLayout.dockMaxApps ?? DEFAULT_DOCK_MAX_APPS)),
        );
        const current = p.launcherLayout.dockApps
          .filter((d): d is DockItemId => d !== 'home')
          .slice(0, limit);
        let nextApps: DockItemId[];
        if (current.includes(id)) {
          if (current.length <= 1) return p;
          nextApps = current.filter((d) => d !== id);
        } else {
          if (current.length >= limit) return p;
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
    () => {
      void lang;
      return collectDetectedProblems({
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
      });
    },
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
      lang,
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
  const handleOpenFullWeather = useCallback(() => setActiveScreen('weather'), []);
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

  const navigatorLabel = useMemo(() => {
    void lang;
    return getNavigatorLabel(profile.mapWeatherSettings.quickMapApp);
  }, [profile.mapWeatherSettings.quickMapApp, lang]);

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

  const stepFmBySwipe = useCallback(
    (dir: 1 | -1) => {
      if (audio.fmPresets.length > 0) {
        const idx = audio.fmPresets.findIndex((p) => p.freq === audio.fmFrequency);
        const nextIdx =
          idx >= 0
            ? (idx + dir + audio.fmPresets.length) % audio.fmPresets.length
            : dir > 0
              ? 0
              : audio.fmPresets.length - 1;
        audio.setFmFrequency(audio.fmPresets[nextIdx].freq);
        return;
      }
      const cur = parseFloat(audio.fmFrequency);
      const base = Number.isFinite(cur) ? cur : 101.2;
      let next = Number((base + dir * 0.1).toFixed(1));
      if (next > 108.0) next = 87.5;
      if (next < 87.5) next = 108.0;
      audio.setFmFrequency(next.toFixed(1));
    },
    [audio],
  );

  const handleSwipeNext = useCallback(() => {
    if (audio.activeSource === 'fm') {
      stepFmBySwipe(1);
    } else {
      audio.nextTrack();
    }
  }, [audio, stepFmBySwipe]);

  const handleSwipePrev = useCallback(() => {
    if (audio.activeSource === 'fm') {
      stepFmBySwipe(-1);
    } else {
      audio.prevTrack();
    }
  }, [audio, stepFmBySwipe]);

  const hasBlockingModal =
    drivingScreenMode === 'closed' &&
    (connectionsModalOpen ||
      telemetryModalOpen ||
      tpmsModalOpen ||
      warningsModalOpen ||
      calendarModalOpen ||
      devicePairingOpen ||
      firstRunSetupOpen ||
      maintModalTarget !== null ||
      blePickerOpen);

  const swipeEnabled =
    (profile.audioSettings.swipeGesturesEnabled ?? true) &&
    !displayOff &&
    !rebooting &&
    !powerOff &&
    !hasBlockingModal;

  const gestureHudState = useSwipeGestures({
    enabled: swipeEnabled,
    containerEl: frameEl,
    onNextTrack: handleSwipeNext,
    onPrevTrack: handleSwipePrev,
    onVolumeDelta: handleVolumeDelta,
  });

  const overlayContextValue = useMemo(
    () => ({ frameEl, modalHostEl, dropdownHostEl }),
    [frameEl, modalHostEl, dropdownHostEl],
  );

  return (
    <LauncherOverlayContext.Provider value={overlayContextValue}>
      <div className="h-screen w-screen md-frame-backdrop flex items-center justify-center overflow-hidden">
        <div
          ref={setFrameEl}
          style={resolutionStyle}
          className="relative w-full h-full flex flex-col md-shell overflow-hidden"
        >
        {profile.statusBarSettings.enabled !== false && (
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
            onOpenWeatherSettings={handleOpenFullWeather}
            calendarOpen={calendarModalOpen}
            onOpenCalendar={
              profile.statusBarSettings.openCalendarOnClockClick
                ? handleToggleCalendarModal
                : undefined
            }
          />
        )}

        {(() => {
          const dockPosition = profile.themeSettings.dockPosition ?? 'bottom';
          const dockNode = (
            <BottomDock
              activeScreen={activeScreen}
              activeUtility={appsUtility}
              settingsCategory={settingsCategory}
              dockStyle={profile.themeSettings.dockStyle ?? 'classic'}
              dockPosition={dockPosition}
              dockApps={profile.launcherLayout.dockApps}
              maxDockApps={profile.launcherLayout.dockMaxApps ?? DEFAULT_DOCK_MAX_APPS}
              dockIconOverrides={profile.launcherLayout.dockIconOverrides}
              pinnedAndroidApps={profile.launcherLayout.pinnedAndroidApps}
              androidApps={androidApps}
              volume={audio.effectiveVolume}
              baseVolume={profile.audioSettings.volume}
              speedVolumeBoost={audio.speedVolumeBoost}
              onDockAction={handleDockAction}
              onChangeDock={handleChangeDock}
              onConfigureQuickLaunch={handleConfigureQuickLaunch}
              onBackHome={handleBackHome}
              onVolumeDelta={handleVolumeDelta}
            />
          );
          return (
            <div
              className={`relative flex-1 min-h-0 flex overflow-hidden ${
                dockPosition === 'bottom' ? 'flex-col' : 'flex-row'
              }`}
            >
              {activeScreen === 'home' && profile.themeSettings.dockStyle === 'm3-expressive' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden select-none text-zinc-900 dark:text-zinc-100"
                >
                  <LauncherBackground
                    style={profile.themeSettings.backgroundStyle ?? 'aero'}
                    variant="home"
                  />
                </div>
              )}
              {dockPosition === 'left' && dockNode}

              <main className="relative z-10 flex-1 min-w-0 min-h-0 overflow-hidden">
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
              speedVolumeStatus={speedVolumeStatus}
              maintenanceSettings={profile.maintenanceSettings}
              firstAidSettings={profile.firstAidSettings}
              safetySettings={profile.safetySettings}
              ecoSummary={ecoSummary}
              fatigueStatus={fatigueStatus}
              onMarkRested={markRested}
              onOpenRoadChecklist={handleOpenRoadChecklist}
              language={profile.systemSettings.language}
              tempUnit={profile.mapWeatherSettings.tempUnit}
              backgroundStyle={profile.themeSettings.backgroundStyle ?? 'aero'}
              hideBackground={profile.themeSettings.dockStyle === 'm3-expressive'}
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
              onOpenFullWeather={handleOpenFullWeather}
              onOpenWeatherSettings={handleOpenWeatherSettings}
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
                speedVolumeStatus={speedVolumeStatus}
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
            <>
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

              {activeScreen === 'weather' && (
                <WeatherView
                  weather={weatherState.weather}
                  weatherLoading={weatherState.loading}
                  weatherError={weatherState.error}
                  tempUnit={profile.mapWeatherSettings.tempUnit}
                  gps={correctedGps}
                  now={now}
                  onRefreshWeather={weatherState.refreshWeather}
                  onOpenWeatherSettings={handleOpenWeatherSettings}
                  onBack={handleBackHome}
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
                  maxDockApps={profile.launcherLayout.dockMaxApps ?? DEFAULT_DOCK_MAX_APPS}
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
                  weatherSummary={
                    weatherState.weather
                      ? `${formatSignedTemp(weatherState.weather.temperatureC, profile.mapWeatherSettings.tempUnit)} · ${describeWmoCode(weatherState.weather.weatherCode)}`
                      : undefined
                  }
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
                  headUnitPlatform={headUnitPlatform}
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
                  onSetObdAutoReconnect={(enabled) => {
                    updateProfile((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, obdAutoReconnect: enabled },
                    }));
                    setObdAutoReconnectEnabled(enabled);
                  }}
                  onTriggerObdReconnect={triggerObdReconnect}
                  onSetTpmsAutoReconnect={(enabled) => {
                    updateProfile((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, tpmsAutoReconnect: enabled },
                    }));
                    setTpmsAutoReconnectEnabled(enabled);
                  }}
                  onTriggerTpmsReconnect={triggerTpmsReconnect}
                  onOpenDevicePairing={handleOpenDevicePairing}
                  onOpenFirstRunWizard={() => setFirstRunSetupOpen(true)}
                  onToggleDemoObd={toggleDemoObd}
                  onOpenTelemetryModal={handleOpenTelemetryModal}
                  onConnectWsCan={connectWsCan}
                  onDisconnectCan={disconnectCan}
                  onClearObdEvents={clearObdEvents}
                  onUpdateSettings={updateProfile}
                  onResetDefaults={resetDefaults}
                  onTestDrivingMode={handleTestDrivingMode}
                  speedVolumeStatus={speedVolumeStatus}
                  githubUpdate={githubUpdate}
                />
              )}
            </>
          )}
              </main>
              {dockPosition !== 'left' && dockNode}
            </div>
          );
        })()}

        {/* Fullscreen Driving / Speed Screen */}
        {drivingScreenMode !== 'closed' && (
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
              backgroundStyle={profile.themeSettings.backgroundStyle ?? 'aero'}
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
        )}

        {/* In-Launcher Wireless & Connections Window */}
        {connectionsModalOpen && (
          <ConnectionsModal
              open
              initialTab={connectionsModalTab}
              onClose={() => setConnectionsModalOpen(false)}
              hardware={profile.hardwareModules}
              network={network}
              gps={gps}
              canStatus={canStatus}
              isNativeAndroid={isNativeAndroid}
              headUnitPlatform={headUnitPlatform}
              permissionsState={permissionsState}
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
              onOpenDevicePairing={handleOpenDevicePairing}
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
        )}

        {/* Fullscreen / Modal OBD-II Telemetry Console */}
        {telemetryModalOpen && (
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
        )}

        {/* Extended Vehicle TPMS View */}
        {tpmsModalOpen && (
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
        )}

        {/* Detected Problems / Warnings Modal */}
        {warningsModalOpen && (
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
        )}

        {/* Quick Maintenance / Nearest Parameter Modal */}
        {Boolean(maintModalTarget) && (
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
        )}

        {/* Quick 3-Month Calendar Modal */}
        {calendarModalOpen && (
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
        )}

        {/* Native Android BLE ELM327 Scanner Picker Modal */}
        {blePickerOpen && (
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
        )}

        {/* Startup / In-App Update Modal (StradaOS + Aero TV pattern) */}
        {updateModalOpen && (
          <AppUpdateModal
              open
              updater={githubUpdate}
              isNativeAndroid={isNativeAndroid}
              onClose={() => setUpdateModalOpen(false)}
              onOpenAboutSettings={() => {
                setSettingsCategory('apk');
                setActiveScreen('settings');
              }}
            />
        )}

        {/* Unified Bluetooth / OBD-II / BLE TPMS Discovery & Pairing Modal */}
        {devicePairingOpen && (
          <DevicePairingModal
            open
            initialTab={devicePairingTab}
            onClose={() => setDevicePairingOpen(false)}
            isNativeAndroid={isNativeAndroid}
            bluetoothEnabled={profile.hardwareModules.bluetoothEnabled}
            canAccessBluetooth={capabilities.canAccessBluetooth}
            androidPairedDevices={androidPairedDevices}
            savedBtDevices={savedBtDevices}
            btScanState={btScanState}
            btFeedback={btFeedback}
            onRefreshBluetooth={refreshNativeBluetooth}
            onScanBluetooth={scanBluetoothDevices}
            onStopBluetoothScan={stopBluetoothScan}
            onPairBluetooth={pairBluetoothDevice}
            onUnpairBluetooth={unpairBluetoothDevice}
            onConnectBtDevice={handleConnectBtDevice}
            onSaveBtDevice={saveBtDevice}
            onRemoveSavedBtDevice={removeSavedBtDevice}
            onRequestPermission={requestPermission}
            onOpenBtSettings={() => getNativeBridge()?.openSystemSettings?.('bluetooth')}
            canStatus={canStatus}
            obdAutoReconnect={profile.systemSettings.obdAutoReconnect !== false}
            onSetObdAutoReconnect={(enabled) => {
              updateProfile((p) => ({
                ...p,
                systemSettings: { ...p.systemSettings, obdAutoReconnect: enabled },
              }));
              setObdAutoReconnectEnabled(enabled);
            }}
            onTriggerObdReconnect={triggerObdReconnect}
            bleScanState={bleScanState}
            onStartObdBleScan={rescanBleObd}
            onStopObdBleScan={stopBleScanObd}
            onSelectObdBleDevice={selectBleObdDevice}
            onConnectBleObdWeb={connectBleObd}
            onConnectSerialObd={connectSerialObd}
            onConnectWifiObd={(addr) => connectWifiObd(addr ?? profile.obdWifiAddress)}
            onConnectWsCan={connectWsCan}
            onToggleDemoObd={toggleDemoObd}
            onDisconnectCan={disconnectCan}
            obdWifiAddress={profile.obdWifiAddress ?? '192.168.0.10:35000'}
            canWsUrl={profile.canWsUrl}
            tpmsStatus={tpmsStatus}
            tpmsScanState={tpmsScanState}
            tpmsAutoReconnect={profile.systemSettings.tpmsAutoReconnect !== false}
            telemetry={telemetry}
            tpmsUnit={profile.vehicleSettings.tpmsUnit}
            onSetTpmsAutoReconnect={(enabled) => {
              updateProfile((p) => ({
                ...p,
                systemSettings: { ...p.systemSettings, tpmsAutoReconnect: enabled },
              }));
              setTpmsAutoReconnectEnabled(enabled);
            }}
            onTriggerTpmsReconnect={triggerTpmsReconnect}
            onStartTpmsScan={startTpmsScan}
            onStopTpmsScan={stopTpmsScan}
            onConnectTpmsDevice={connectNativeTpmsDevice}
            onConnectBleTpmsWeb={connectBleTpms}
            onDisconnectBleTpms={disconnectBleTpms}
          />
        )}

        {/* 3-Step First-Run Setup & Permissions Wizard */}
        {firstRunSetupOpen && (
          <FirstRunSetupModal
            open
            onClose={() => setFirstRunSetupOpen(false)}
            onFinish={handleFinishFirstRunSetup}
            isNativeAndroid={isNativeAndroid}
            permissionsState={permissionsState}
            permissionFeedback={permissionFeedback}
            launcherStatus={launcherStatus}
            headUnitPlatform={headUnitPlatform}
            onRequestPermissionsForKeys={requestPermissionsForKeys}
            onRequestPermission={requestPermission}
            onOpenPermissionSettings={openPermissionSettings}
            onRecheckPermissions={recheckPermissions}
            onRequestDefaultLauncher={requestDefaultLauncher}
            onOpenDevicePairing={handleOpenDevicePairing}
          />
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

        <GestureOverlayHud
          hudState={gestureHudState}
          volume={audio.effectiveVolume}
          activeSource={audio.activeSource}
          currentTrack={audio.currentTrack}
          fmFrequency={audio.fmFrequency}
          externalMedia={audio.externalMedia}
          usingExternalMedia={audio.usingExternalMedia}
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
