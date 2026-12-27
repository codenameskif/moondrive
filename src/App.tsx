import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { BottomDock } from './components/BottomDock';
import { CarBrandLogo } from './components/CarBrandLogo';
import type { DevicePairingTab } from './components/modals/DevicePairingModal';
import { LauncherModalsHost } from './components/modals/LauncherModalsHost';
import type { SettingsCategory } from './components/views/SettingsView';
import {
  AppsView,
  MapView,
  PhoneView,
  RoadChecklistView,
  SettingsView,
  preloadSecondaryScreens,
} from './components/lazyScreens';
import { DrivingSpeedScreen } from './components/DrivingSpeedScreen';
import { GestureOverlayHud } from './components/GestureOverlayHud';
import { IncomingCallHud } from './components/IncomingCallHud';
import { LauncherBackground } from './components/LauncherBackground';
import { LauncherOverlayContext } from './components/LauncherOverlayContext';
import { ScreenTransition } from './components/ScreenTransition';
import { TopStatusBar } from './components/TopStatusBar';
import { HomeView } from './components/views/HomeView';
import { WeatherView } from './components/views/WeatherView';
import { DriverBriefingBanner } from './components/widgets/DriverBriefingBanner';
import { EngineWarmupWidget } from './components/widgets/EngineWarmupWidget';
import { MediaWidget } from './components/widgets/MediaWidget';
import { LauncherModalsProvider, useLauncherModals } from './contexts/LauncherModalsContext';
import {
  VehicleBusProvider,
  useVehicleReading,
  useVehicleValue,
} from './contexts/VehicleBusContext';
import {
  DEFAULT_DOCK_MAX_APPS,
  getAndroidPackageFromDockId,
  MAX_DOCK_APPS,
  MIN_DOCK_APPS,
} from './data/dockIcons';
import { useAudioBrightnessController } from './hooks/useAudioBrightnessController';
import { useAudioDucking } from './hooks/useAudioDucking';
import { useAudioEngine } from './hooks/useAudioEngine';
import { useAutomationEngine } from './hooks/useAutomationEngine';
import { useAutoNightMode } from './hooks/useAutoNightMode';
import { useDemoTrip } from './hooks/useDemoTrip';
import { useGitHubUpdate } from './hooks/useGitHubUpdate';
import { useHeadUnitHardware } from './hooks/useHeadUnitHardware';
import { useLocalSettings } from './hooks/useLocalSettings';
import { useLongTripAssistant } from './hooks/useLongTripAssistant';
import { useMoonDriveBridgeSync } from './hooks/useMoonDriveBridgeSync';
import { useNearbyPoi } from './hooks/useNearbyPoi';
import { useNow } from './hooks/useNow';
import { useOsmRoadData } from './hooks/useOsmRoadData';
import { useScreenFormFactor } from './hooks/useScreenFormFactor';
import { useSwipeGestures } from './hooks/useSwipeGestures';
import { useVehicleBridge } from './hooks/useVehicleBridge';
import { useVehicleBusSync } from './hooks/useVehicleBusSync';
import { describeWmoCode, useWeather } from './hooks/useWeather';
import { formatSignedTemp } from './utils/weatherInsights';
import {
  ENGINE_WARMUP_TARGET_C,
  collectDetectedProblems,
  computeWarmupBaseTempC,
  computeWarmupPercent,
} from './utils/driverBriefing';
import type { HomeScenarioDefinition } from './utils/homeScenarios';
import {
  getNavigatorLabel,
  launchExternalNavigator,
  launchNavigatorSearch,
} from './utils/navigation';
import { hasTpmsReadings } from './utils/tpms';
import { applyGpsSpeedCorrection } from './utils/units';
import { getAppLocale, t, useLang } from './utils/i18n';
import { getNativeBridge } from './utils/nativeBridge';
import {
  computeParkingTimerStatus,
  getParkingExpiryKey,
  loadParkingSpot,
  PARKING_CHANGED_EVENT,
  PARKING_STORAGE_KEY,
} from './utils/parking';
import {
  playParkingTimerAlertSound,
  playUiClickSound,
  primeAlertAudio,
} from './utils/soundAlert';
import {
  HEAD_UNIT_SHORTCUT_META,
  launchHeadUnitShortcut,
} from './utils/headUnitShortcuts';
import { computeAudioDucking } from './utils/audioDucking';
import type {
  ActiveScreen,
  CarBrandLogoId,
  CustomPidDef,
  DockIconKey,
  DockItemId,
  HeadUnitShortcutId,
  OsmNearbyPoi,
  OsmPoiKind,
  ParkingAlertSound,
  TouchSoundStyle,
  PinnedAndroidAppMeta,
  PinnedContactItem,
  VehicleMetricKey,
  WidgetId,
} from './types/launcher';

export default function App() {
  return (
    <VehicleBusProvider>
      <LauncherModalsProvider>
        <MoonDriveAppShell />
      </LauncherModalsProvider>
    </VehicleBusProvider>
  );
}

function MoonDriveAppShell() {
  useEffect(() => preloadSecondaryScreens(), []);

  const lang = useLang();
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  const [expandedWidget, setExpandedWidget] = useState<WidgetId | null>(null);
  const [appsUtility, setAppsUtility] = useState<'none' | 'obd'>('none');
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>('view');
  const [displayOff, setDisplayOff] = useState<boolean>(false);
  const [powerOff, setPowerOff] = useState<boolean>(false);
  const [rebooting, setRebooting] = useState<boolean>(false);
  const [drivingScreenMode, setDrivingScreenMode] = useState<'closed' | 'test' | 'auto'>('closed');
  const [drivingBypassed, setDrivingBypassed] = useState<boolean>(false);
  const [startupBriefingDone, setStartupBriefingDone] = useState<boolean>(false);
  const [homeLaunchIntroDone, setHomeLaunchIntroDone] = useState<boolean>(false);
  const [warmupPhase, setWarmupPhase] = useState<'idle' | 'heating' | 'ready' | 'done'>('idle');
  const warmupBaseTempRef = useRef<number | null>(null);
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null);
  const [modalHostEl, setModalHostEl] = useState<HTMLDivElement | null>(null);
  const [dropdownHostEl, setDropdownHostEl] = useState<HTMLDivElement | null>(null);

  const {
    connectionsModalOpen,
    telemetryModalOpen,
    tpmsModalOpen,
    setTpmsModalOpen,
    warningsModalOpen,
    setWarningsModalOpen,
    calendarModalOpen,
    setCalendarModalOpen,
    devicePairingOpen,
    firstRunSetupOpen,
    setFirstRunSetupOpen,
    maintModalTarget,
    setMaintModalTarget,
    openConnectionsModal,
    openTelemetryModal,
    openDevicePairingModal,
    closeAllModals,
  } = useLauncherModals();

  const {
    settings: profile,
    updateSettings: updateProfile,
    resetDefaults,
  } = useLocalSettings();

  // Root clock: ticks every minute, or every second while tourniquet timer is active
  const now = useNow(profile.firstAidSettings.tourniquetTimer.running ? 1000 : 60_000);

  useEffect(() => {
    setExpandedWidget(null);
  }, [profile.launcherLayout.homePreset]);

  const touchSoundsEnabledRef = useRef<boolean>(profile.systemSettings.touchSoundsEnabled !== false);
  touchSoundsEnabledRef.current = profile.systemSettings.touchSoundsEnabled !== false;
  const touchSoundStyleRef = useRef<TouchSoundStyle>(profile.systemSettings.touchSoundStyle ?? 'ios');
  touchSoundStyleRef.current = profile.systemSettings.touchSoundStyle ?? 'ios';

  useEffect(() => {
    const INTERACTIVE_SELECTOR =
      'button, a[href], [role="button"], [role="switch"], [role="radio"], [role="tab"], [role="option"], [role="menuitem"], [role="checkbox"], summary';
    const handlePointerDown = () => {
      if (touchSoundsEnabledRef.current) primeAlertAudio();
    };
    const handleGlobalClick = (e: MouseEvent) => {
      if (!touchSoundsEnabledRef.current) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-no-global-click-sound="true"]')) return;
      const control = target.closest(INTERACTIVE_SELECTOR);
      if (!control) return;
      if (control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true') {
        return;
      }
      playUiClickSound(touchSoundStyleRef.current);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('click', handleGlobalClick, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('click', handleGlobalClick, true);
    };
  }, []);

  const parkingAlertEnabledRef = useRef<boolean>(
    profile.audioSettings.parkingAlertEnabled !== false,
  );
  parkingAlertEnabledRef.current = profile.audioSettings.parkingAlertEnabled !== false;
  const parkingAlertSoundRef = useRef<ParkingAlertSound>(
    profile.audioSettings.parkingAlertSound ?? 'chime',
  );
  parkingAlertSoundRef.current = profile.audioSettings.parkingAlertSound ?? 'chime';
  const alertedParkingKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let intervalId: number | null = null;

    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const checkExpiry = (isInitialLoad = false) => {
      const spot = loadParkingSpot();
      const expiryKey = getParkingExpiryKey(spot);
      if (!spot || !expiryKey) {
        stopPolling();
        return;
      }
      const status = computeParkingTimerStatus(spot, Date.now());
      if (status.isExpired) {
        if (!alertedParkingKeysRef.current.has(expiryKey)) {
          alertedParkingKeysRef.current.add(expiryKey);
          const staleMs = status.remainingMs !== null ? Math.abs(status.remainingMs) : 0;
          if ((!isInitialLoad || staleMs < 10_000) && parkingAlertEnabledRef.current) {
            playParkingTimerAlertSound(parkingAlertSoundRef.current);
          }
        }
        stopPolling();
        return;
      }
      if (intervalId === null) {
        intervalId = window.setInterval(() => checkExpiry(false), 1000);
      }
    };

    const handleParkingChanged = () => checkExpiry(false);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === PARKING_STORAGE_KEY) {
        checkExpiry(false);
      }
    };

    checkExpiry(true);
    window.addEventListener(PARKING_CHANGED_EVENT, handleParkingChanged);
    window.addEventListener('storage', handleStorage);
    return () => {
      stopPolling();
      window.removeEventListener(PARKING_CHANGED_EVENT, handleParkingChanged);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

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
  } = useHeadUnitHardware(
    profile.hardwareModules.gpsEnabled,
    profile.hardwareModules.airplaneMode,
  );

  const { isDark, reason, currentLux, headlightsOn, darkByLux } = useAutoNightMode(
    profile.themeSettings,
    now,
  );

  const { demoTripActive, demoGps, toggleDemoTrip } = useDemoTrip({
    canStatus,
    telemetrySpeedKmh: telemetry.speedKmh,
    language: profile.systemSettings.language,
    realGps: gps,
    startDemoObd,
    disconnectCan,
  });

  const activeGps = demoTripActive && demoGps ? demoGps : gps;

  const correctedGps = useMemo(
    () => ({
      ...activeGps,
      speedKmh: applyGpsSpeedCorrection(
        activeGps.speedKmh,
        profile.vehicleSettings.gpsSpeedOffsetKmh,
      ),
    }),
    [activeGps, profile.vehicleSettings.gpsSpeedOffsetKmh],
  );

  const weatherState = useWeather(correctedGps, network.online && !profile.hardwareModules.airplaneMode);

  useVehicleBusSync({
    telemetry,
    canStatus,
    obdState,
    tpmsStatus,
    gps: correctedGps,
    weatherTempC: weatherState.weather?.temperatureC ?? null,
    mcuSnapshot: headUnitPlatform,
  });

  const speedReading = useVehicleReading('speed');
  const rpmValue = useVehicleValue('rpm');
  const coolantTempValue = useVehicleValue('coolantTemp');
  const ambientTempValue = useVehicleValue('ambientTemp');

  const liveSpeedKmh = speedReading?.value ?? null;
  const liveSpeedSource: 'OBD' | 'GPS' | null =
    speedReading === null
      ? null
      : speedReading.source.kind === 'gps'
        ? 'GPS'
        : 'OBD';

  const githubUpdate = useGitHubUpdate(profile.systemSettings.autoCheckUpdates !== false);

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
    rpm: rpmValue,
    hasObd: canStatus.connected || Boolean(obdState?.demo),
    speedLimitKmh:
      resolvedOsmLimitKmh ??
      (profile.safetySettings.speedLimitAlert ? profile.safetySettings.speedLimitKmh : null),
    safetySettings: profile.safetySettings,
    isDarkTheme: isDark,
    soundEnabled: profile.audioSettings.volume > 0,
  });

  const isReverseGear = Boolean(headUnitPlatform?.reverseGear || telemetry.gear === 'R');
  const audioDucking = useAudioDucking({
    audioSettings: profile.audioSettings,
    baseEffectiveVolume: profile.audioSettings.volume,
    reverseGear: isReverseGear,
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
    audioDucking.duckingState.factor,
  );

  const effectiveDuckingState = useMemo(
    () =>
      computeAudioDucking(audio.effectiveVolume, profile.audioSettings, {
        navPromptActive: audioDucking.duckingState.reason === 'nav',
        reverseGear: isReverseGear || audioDucking.testReason === 'reverse',
      }),
    [
      audio.effectiveVolume,
      audioDucking.duckingState.reason,
      audioDucking.testReason,
      isReverseGear,
      profile.audioSettings,
    ],
  );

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

  const handleNativeHomePressed = useCallback(() => {
    closeAllModals();
    setExpandedWidget(null);
    setActiveScreen('home');
  }, [closeAllModals]);

  const {
    androidApps,
    hardwareFeedback,
    setHardwareFeedback,
    handleToggleHardware,
    latestEffectiveBrightnessRef,
    bridgeSyncRefs,
  } = useMoonDriveBridgeSync({
    profile,
    updateProfile,
    capabilities,
    headUnitPlatform,
    effectiveVolume: audio.effectiveVolume,
    pauseForSleep: audio.pauseForSleep,
    resumeAfterWake: audio.resumeAfterWake,
    setObdAutoReconnectEnabled,
    setTpmsAutoReconnectEnabled,
    syncAnrTelemetryConfig,
    appendSystemEvent,
    onHomePressed: handleNativeHomePressed,
  });

  const {
    effectiveBrightness,
    brightnessOverlayOpacity,
    handleVolumeDelta,
    handleBrightnessDelta,
    handleToggleMute,
    handleAudioChange,
  } = useAudioBrightnessController({
    audioSettings: profile.audioSettings,
    themeSettings: profile.themeSettings,
    effectiveVolume: audio.effectiveVolume,
    speedVolumeBoost: audio.speedVolumeBoost,
    now,
    currentLux,
    headlightsOn,
    darkByLux,
    updateProfile,
    setHardwareFeedback,
    ...bridgeSyncRefs,
  });
  latestEffectiveBrightnessRef.current = effectiveBrightness;

  const automationSensors = useMemo(
    () => ({
      btConnected: connectedBtDevices.length > 0,
      headlightsOn,
      speedKmh: liveSpeedKmh,
      isDark,
      obdConnected: canStatus.connected,
      wifiConnected: network.online && network.connectionType === 'wifi',
      isPlaying: audio.isPlaying,
    }),
    [
      audio.isPlaying,
      canStatus.connected,
      connectedBtDevices.length,
      headlightsOn,
      isDark,
      liveSpeedKmh,
      network.connectionType,
      network.online,
    ],
  );

  const automation = useAutomationEngine({
    settings: profile.automationSettings,
    sensors: automationSensors,
    updateProfile,
    onTogglePlay: audio.togglePlay,
    onNavigateScreen: setActiveScreen,
  });

  // Automatic Driving Mode based on speed threshold (suppressed while built-in map is active)
  useEffect(() => {
    const { autoDrivingMode, drivingSpeedThreshold } = profile.safetySettings;
    if (!autoDrivingMode) {
      if (drivingScreenMode === 'auto') setDrivingScreenMode('closed');
      if (drivingBypassed) setDrivingBypassed(false);
      return;
    }
    if (activeScreen === 'map') {
      if (drivingScreenMode === 'auto') setDrivingScreenMode('closed');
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
  }, [activeScreen, drivingBypassed, drivingScreenMode, liveSpeedKmh, profile.safetySettings]);

  // Automatic odometer sync for mileage maintenance reminders (OBD odometer or accumulated tripKm)
  const lastSyncedTripKmRef = useRef<number>(0);
  useEffect(() => {
    if (!profile.maintenanceSettings.autoSyncOdometer) {
      lastSyncedTripKmRef.current = telemetry.tripKm ?? 0;
      return;
    }

    const liveOdo =
      telemetry.odometerKm !== null && Number.isFinite(telemetry.odometerKm) && telemetry.odometerKm > 0
        ? Math.round(telemetry.odometerKm)
        : null;

    if (liveOdo !== null) {
      if (Math.abs(liveOdo - profile.maintenanceSettings.currentOdoKm) >= 1) {
        updateProfile((p) => ({
          ...p,
          maintenanceSettings: {
            ...p.maintenanceSettings,
            currentOdoKm: liveOdo,
          },
        }));
      }
      if (telemetry.tripKm !== null && Number.isFinite(telemetry.tripKm)) {
        lastSyncedTripKmRef.current = telemetry.tripKm;
      }
      return;
    }

    const trip = telemetry.tripKm;
    if (trip === null || !Number.isFinite(trip)) return;
    if (trip < lastSyncedTripKmRef.current) {
      lastSyncedTripKmRef.current = trip;
      return;
    }
    const deltaWholeKm = Math.floor(trip - lastSyncedTripKmRef.current);
    if (deltaWholeKm >= 1) {
      lastSyncedTripKmRef.current += deltaWholeKm;
      updateProfile((p) => ({
        ...p,
        maintenanceSettings: {
          ...p.maintenanceSettings,
          currentOdoKm: Math.min(2_000_000, p.maintenanceSettings.currentOdoKm + deltaWholeKm),
        },
      }));
    }
  }, [
    telemetry.odometerKm,
    telemetry.tripKm,
    profile.maintenanceSettings.autoSyncOdometer,
    profile.maintenanceSettings.currentOdoKm,
    updateProfile,
  ]);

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

  const handleOpenDevicePairing = useCallback(
    (tab: DevicePairingTab = 'bluetooth') => {
      openDevicePairingModal(tab);
      if (isNativeAndroid) {
        refreshNativeBluetooth();
        refreshNativeTpmsState();
      }
    },
    [isNativeAndroid, openDevicePairingModal, refreshNativeBluetooth, refreshNativeTpmsState],
  );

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

  const [shortcutToast, setShortcutToast] = useState<{ title: string; sub: string } | null>(null);
  const shortcutToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shortcutToastTimerRef.current !== null) {
        window.clearTimeout(shortcutToastTimerRef.current);
      }
    };
  }, []);

  const handleLaunchShortcut = useCallback(
    (id: HeadUnitShortcutId) => {
      const result = launchHeadUnitShortcut(id, androidApps, profile.headUnitShortcuts);
      if (!result.launched) {
        const meta = HEAD_UNIT_SHORTCUT_META[id];
        setShortcutToast({
          title: t(meta.titleKey),
          sub: result.packageName
            ? t('Запуск доступен в Android APK ({})', result.packageName)
            : t('Приложение не найдено — укажите пакет в Настройках → Связь и авто'),
        });
        if (shortcutToastTimerRef.current !== null) {
          window.clearTimeout(shortcutToastTimerRef.current);
        }
        shortcutToastTimerRef.current = window.setTimeout(() => {
          shortcutToastTimerRef.current = null;
          setShortcutToast(null);
        }, 3200);
      }
    },
    [androidApps, profile.headUnitShortcuts],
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
          openTelemetryModal('live');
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
        case 'navi':
          setActiveScreen('map');
          break;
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
        case 'theme':
          handleQuickToggleNight();
          break;
        case 'carplay':
        case 'android_auto':
        case 'dvr':
        case 'cam360':
          handleLaunchShortcut(id);
          break;
      }
    },
    [
      audio,
      handleLaunchShortcut,
      handleQuickToggleNight,
      openConnectionsModal,
      openTelemetryModal,
    ],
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
              [...nextApps, ...(p.launcherLayout.appsWidgetApps ?? [])],
              p.launcherLayout.pinnedAndroidApps,
            ),
          },
        };
      });
    },
    [buildPinnedAndroidAppsMap, updateProfile],
  );

  const { formFactor } = useScreenFormFactor('auto');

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
  const liveCoolantTempC = coolantTempValue;
  const liveOutsideTempC = ambientTempValue;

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

  const handlePreviewGreeting = useCallback(() => {
    setExpandedWidget(null);
    setStartupBriefingDone(false);
    setHomeLaunchIntroDone(false);
    setActiveScreen('home');
  }, []);

  const handleDismissWarmup = useCallback(() => {
    setWarmupPhase('done');
  }, []);

  const isPillStatusBar =
    profile.statusBarSettings.enabled !== false &&
    profile.statusBarSettings.style === 'pill';

  const showTopBriefing =
    activeScreen === 'home' &&
    !expandedWidget &&
    isPillStatusBar &&
    profile.launcherLayout.homePreset === 'bottom-row';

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
        variant={showTopBriefing ? 'pill' : 'default'}
      />
    ) : null;

  const handleOpenConnectionsFromBar = useCallback(
    (tab?: 'bluetooth' | 'wifi' | 'vehicle' | 'system') =>
      openConnectionsModal(tab ?? 'bluetooth'),
    [openConnectionsModal],
  );
  const handleOpenTelemetryModal = useCallback(
    () => openTelemetryModal('live'),
    [openTelemetryModal],
  );
  const handleOpenWarningsModal = useCallback(
    () => setWarningsModalOpen(true),
    [setWarningsModalOpen],
  );
  const handleOpenTpmsModal = useCallback(
    () => setTpmsModalOpen(true),
    [setTpmsModalOpen],
  );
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
    [setCalendarModalOpen],
  );
  const handleOpenFullMedia = useCallback(() => setActiveScreen('media'), []);
  const handleOpenFullWeather = useCallback(() => setActiveScreen('weather'), []);
  const handleBackHome = useCallback(() => {
    setExpandedWidget(null);
    setActiveScreen('home');
  }, []);
  const handleNavigateScreen = useCallback((screen: ActiveScreen, settingsCat?: SettingsCategory) => {
    if (settingsCat) {
      setSettingsCategory(settingsCat);
    }
    setActiveScreen(screen);
  }, []);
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
  const handleReplaceWidget = useCallback(
    (targetId: WidgetId, nextId: WidgetId) => {
      if (targetId === nextId) return;
      updateProfile((p) => {
        const list = [...p.launcherLayout.homeWidgets];
        const targetIdx = list.indexOf(targetId);
        if (targetIdx === -1) return p;
        const existingIdx = list.indexOf(nextId);
        const nextSizes = { ...p.launcherLayout.widgetSizes };
        if (existingIdx !== -1) {
          // Swap slots so no widget is duplicated
          list[targetIdx] = nextId;
          list[existingIdx] = targetId;
          const targetSize = nextSizes[targetId];
          nextSizes[targetId] = nextSizes[nextId];
          nextSizes[nextId] = targetSize;
        } else {
          list[targetIdx] = nextId;
          nextSizes[nextId] =
            nextSizes[targetId] === 'column' ? 'column' : 'compact';
        }
        return {
          ...p,
          launcherLayout: {
            ...p.launcherLayout,
            homeWidgets: list,
            widgetSizes: nextSizes,
          },
        };
      });
    },
    [updateProfile],
  );
  const handleReorderWidget = useCallback(
    (sourceId: WidgetId, targetId: WidgetId) => {
      if (sourceId === targetId) return;
      updateProfile((p) => {
        const list = [...p.launcherLayout.homeWidgets];
        const fromIdx = list.indexOf(sourceId);
        const toIdx = list.indexOf(targetId);
        if (fromIdx === -1 || toIdx === -1) return p;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        return {
          ...p,
          launcherLayout: {
            ...p.launcherLayout,
            homeWidgets: list,
          },
        };
      });
    },
    [updateProfile],
  );
  const handleApplyHomeScenario = useCallback(
    (scenario: HomeScenarioDefinition) => {
      updateProfile((p) => {
        const nextSizes = { ...p.launcherLayout.widgetSizes };
        for (const id of scenario.widgets) {
          nextSizes[id] = scenario.preset === 'three-columns' ? 'column' : 'compact';
        }
        return {
          ...p,
          launcherLayout: {
            ...p.launcherLayout,
            homePreset: scenario.preset,
            homeWidgets: [...scenario.widgets],
            widgetSizes: nextSizes,
          },
        };
      });
    },
    [updateProfile],
  );
  const handleUpdatePinnedContacts = useCallback(
    (next: PinnedContactItem[]) => {
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          pinnedContacts: next.slice(0, 3),
        },
      }));
    },
    [updateProfile],
  );
  const handleUpdateAppsWidgetApps = useCallback(
    (next: DockItemId[]) => {
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          appsWidgetApps: next,
          pinnedAndroidApps: buildPinnedAndroidAppsMap(
            [...p.launcherLayout.dockApps, ...next],
            p.launcherLayout.pinnedAndroidApps,
          ),
        },
      }));
    },
    [buildPinnedAndroidAppsMap, updateProfile],
  );
  const handleUpdateVehicleWidgetMetrics = useCallback(
    (next: VehicleMetricKey[]) => {
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          vehicleWidgetMetrics: next.slice(0, 4),
        },
      }));
    },
    [updateProfile],
  );
  const handleOpenConnectivityFromWidget = useCallback(() => {
    openConnectionsModal('bluetooth');
  }, [openConnectionsModal]);
  const handleOpenObdFromWidget = useCallback(() => {
    setAppsUtility('obd');
    setActiveScreen('apps');
  }, []);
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
  const handleOpenMapsFromApps = useCallback(() => {
    setAppsUtility('none');
    setExpandedWidget(null);
    setActiveScreen('map');
  }, []);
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
            [...nextApps, ...(p.launcherLayout.appsWidgetApps ?? [])],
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

  const handleClearHardwareFeedback = useCallback(() => {
    setHardwareFeedback(null);
  }, [setHardwareFeedback]);

  const handleDisplayOff = useCallback(() => setDisplayOff(true), []);
  const handleReboot = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.reboot?.();
    sendCanCommand('reboot');
    setRebooting(true);
    window.setTimeout(() => {
      window.location.reload();
    }, 900);
  }, [sendCanCommand]);
  const handlePowerOff = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.shutdown?.();
    sendCanCommand('shutdown');
    setPowerOff(true);
  }, [sendCanCommand]);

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
    (profile.swipeGestures?.enabled ?? profile.audioSettings.swipeGesturesEnabled ?? true) &&
    !displayOff &&
    !rebooting &&
    !powerOff &&
    !hasBlockingModal;

  const gestureHudState = useSwipeGestures({
    enabled: swipeEnabled,
    containerEl: frameEl,
    config: profile.swipeGestures,
    onNextTrack: handleSwipeNext,
    onPrevTrack: handleSwipePrev,
    onVolumeDelta: handleVolumeDelta,
    onBrightnessDelta: handleBrightnessDelta,
  });

  const overlayContextValue = useMemo(
    () => ({ frameEl, modalHostEl, dropdownHostEl }),
    [frameEl, modalHostEl, dropdownHostEl],
  );

  const screenOrder = useMemo<ActiveScreen[]>(() => {
    const order: ActiveScreen[] = ['home'];
    const add = (screen: ActiveScreen) => {
      if (!order.includes(screen)) order.push(screen);
    };
    for (const item of profile.launcherLayout.dockApps) {
      switch (item) {
        case 'media':
        case 'radio':
          add('media');
          break;
        case 'phone':
          add('phone');
          break;
        case 'apps':
        case 'obd':
          add('apps');
          break;
        case 'settings':
        case 'kit':
          add('settings');
          break;
        case 'checklist':
          add('checklist');
          break;
        case 'weather':
          add('weather');
          break;
        case 'navi':
          add('map');
          break;
        default:
          break;
      }
    }
    const fallback: ActiveScreen[] = ['map', 'media', 'phone', 'apps', 'settings', 'checklist', 'weather'];
    for (const s of fallback) add(s);
    return order;
  }, [profile.launcherLayout.dockApps]);

  const dockPosition = profile.themeSettings.dockPosition ?? 'left';
  const dockNode = (
    <BottomDock
      activeScreen={activeScreen}
      activeUtility={appsUtility}
      settingsCategory={settingsCategory}
      dockPosition={dockPosition}
      dockApps={profile.launcherLayout.dockApps}
      maxDockApps={profile.launcherLayout.dockMaxApps ?? DEFAULT_DOCK_MAX_APPS}
      dockIconOverrides={profile.launcherLayout.dockIconOverrides}
      pinnedAndroidApps={profile.launcherLayout.pinnedAndroidApps}
      androidApps={androidApps}
      volume={audio.effectiveVolume}
      baseVolume={profile.audioSettings.volume}
      speedVolumeBoost={audio.speedVolumeBoost}
      isDark={isDark}
      onDockAction={handleDockAction}
      onChangeDock={handleChangeDock}
      onConfigureQuickLaunch={handleConfigureQuickLaunch}
      onBackHome={handleBackHome}
      onVolumeDelta={handleVolumeDelta}
    />
  );

  const isMapFullscreenDock = activeScreen === 'map';
  const dockSizePx = 58;
  const mapDockInset = useMemo(
    () =>
      isMapFullscreenDock
        ? {
            left: dockPosition === 'left' ? dockSizePx : 0,
            right: dockPosition === 'right' ? dockSizePx : 0,
            bottom: dockPosition === 'bottom' ? dockSizePx : 0,
          }
        : undefined,
    [isMapFullscreenDock, dockPosition, dockSizePx],
  );
  const renderedDockNode = isMapFullscreenDock ? (
    <div
      data-dock-over-map="true"
      className={`pointer-events-auto absolute z-20 flex ${
        dockPosition === 'left'
          ? 'inset-y-0 left-0'
          : dockPosition === 'right'
            ? 'inset-y-0 right-0'
            : 'inset-x-0 bottom-0'
      }`}
    >
      {dockNode}
    </div>
  ) : (
    dockNode
  );

  const briefingPillNode = showTopBriefing ? (
    <DriverBriefingBanner
      now={now}
      driverName={profile.driverName}
      carBrandLogo={profile.carBrandLogo}
      telemetry={telemetry}
      canStatus={canStatus}
      obdState={obdState}
      obdEvents={obdEvents}
      maintenanceSettings={profile.maintenanceSettings}
      firstAidSettings={profile.firstAidSettings}
      safetySettings={profile.safetySettings}
      fatigueStatus={fatigueStatus}
      weather={weatherState.weather}
      weatherLoading={weatherState.loading}
      weatherError={weatherState.error}
      reduceMotion={profile.themeSettings.reduceMotion}
      startupDone={startupBriefingDone}
      onStartupDone={handleStartupBriefingDone}
      warmupWidget={warmupWidgetNode}
      onRefreshWeather={weatherState.refreshWeather}
      onOpenWarnings={handleOpenWarningsModal}
      variant="pill"
    />
  ) : undefined;

  const statusBarNode =
    profile.statusBarSettings.enabled !== false ? (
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
        demoTripActive={demoTripActive}
        onToggleDemoTrip={toggleDemoTrip}
        leftSlot={briefingPillNode}
        onOpenCalendar={
          profile.statusBarSettings.openCalendarOnClockClick
            ? handleToggleCalendarModal
            : undefined
        }
      />
    ) : null;

  return (
    <LauncherOverlayContext.Provider value={overlayContextValue}>
      <div className="h-screen w-screen md-frame-backdrop flex items-center justify-center overflow-hidden">
        <div
          ref={setFrameEl}
          data-form-factor={formFactor}
          data-resolution-preset="auto"
          className="relative w-full h-full flex flex-col md-shell overflow-hidden"
        >
          {!isPillStatusBar && statusBarNode}

          <div
            className={`relative flex-1 min-h-0 flex overflow-hidden ${
              dockPosition === 'bottom' ? 'flex-col' : 'flex-row'
            }`}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 overflow-hidden select-none text-zinc-900 dark:text-zinc-100 ${
                profile.themeSettings.reduceMotion || profile.themeSettings.effectsMode === 'off'
                  ? ''
                  : 'md-screen-bg-layer'
              } ${activeScreen === 'home' ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.018]'}`}
            >
              <LauncherBackground
                style={profile.themeSettings.backgroundStyle ?? 'orbit'}
                variant="home"
              />
            </div>
            {dockPosition === 'left' && renderedDockNode}

            <div className="relative z-10 flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              <main className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
              <ScreenTransition
                activeScreen={activeScreen}
                transitionKey={activeScreen === 'apps' ? `apps:${appsUtility}` : activeScreen}
                screenOrder={screenOrder}
                reduceMotion={
                  profile.themeSettings.reduceMotion || profile.themeSettings.effectsMode === 'off'
                }
              >
              {activeScreen === 'home' && (
                <div className="flex flex-col h-full w-full min-h-0 overflow-hidden">
                  {isPillStatusBar && !expandedWidget && statusBarNode}
                  <div className="flex-1 min-h-0 overflow-hidden">
                    <HomeView
                  now={now}
                  layout={profile.launcherLayout}
                  formFactor={formFactor}
                  driverName={profile.driverName}
                  carBrandLogo={profile.carBrandLogo}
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
                  onResetEco={resetEcoSession}
                  onOpenRoadChecklist={handleOpenRoadChecklist}
                  language={profile.systemSettings.language}
                  tempUnit={profile.mapWeatherSettings.tempUnit}
                  backgroundStyle={profile.themeSettings.backgroundStyle ?? 'orbit'}
                  hideBackground
                  reduceMotion={
                    profile.themeSettings.reduceMotion || profile.themeSettings.effectsMode === 'off'
                  }
                  playLaunchAnimation={
                    !homeLaunchIntroDone &&
                    !profile.themeSettings.reduceMotion &&
                    profile.themeSettings.effectsMode !== 'off'
                  }
                  onLaunchAnimationDone={handleHomeLaunchIntroDone}
                  startupBriefingDone={startupBriefingDone}
                  onStartupBriefingDone={handleStartupBriefingDone}
                  warmupWidget={warmupWidgetNode}
                  hideBriefingBanner={showTopBriefing}
                  tracks={audio.tracks}
                  currentTrack={audio.currentTrack}
                  isPlaying={audio.isPlaying}
                  getElapsedSec={audio.getElapsedSec}
                  subscribeElapsed={audio.subscribeElapsed}
                  externalMedia={audio.externalMedia}
                  externalMediaHistory={audio.externalMediaHistory}
                  onSkipToExternalQueueItem={audio.skipToExternalQueueItem}
                  onClearExternalMediaHistory={audio.clearExternalMediaHistory}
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
                  quickMapApp={profile.mapWeatherSettings.quickMapApp}
                  androidApps={androidApps}
                  isDark={isDark}
                  onNavigateScreen={handleNavigateFromApps}
                  onOpenMaps={handleOpenMapsFromApps}
                  onOpenObd={handleOpenObdFromWidget}
                  onOpenConnectivity={handleOpenConnectivityFromWidget}
                  onToggleTheme={handleQuickToggleNight}
                  headUnitShortcuts={profile.headUnitShortcuts}
                  onLaunchShortcut={handleLaunchShortcut}
                  timeFormat={profile.statusBarSettings.timeFormat}
                  onOpenCalendar={handleToggleCalendarModal}
                  expandedWidget={expandedWidget}
                  onToggleExpandWidget={handleToggleExpandWidget}
                  onReplaceWidget={handleReplaceWidget}
                  onReorderWidget={handleReorderWidget}
                  onApplyHomeScenario={handleApplyHomeScenario}
                  hardwareModules={profile.hardwareModules}
                  calendarReminders={profile.calendarReminders}
                  onUpdatePinnedContacts={handleUpdatePinnedContacts}
                  onUpdateAppsWidgetApps={handleUpdateAppsWidgetApps}
                  onUpdateVehicleWidgetMetrics={handleUpdateVehicleWidgetMetrics}
                />
                  </div>
                </div>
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
                    externalMediaHistory={audio.externalMediaHistory}
                    onSkipToExternalQueueItem={audio.skipToExternalQueueItem}
                    onClearExternalMediaHistory={audio.clearExternalMediaHistory}
                    usingExternalMedia={audio.usingExternalMedia}
                    activeSource={audio.activeSource}
                    fmFrequency={audio.fmFrequency}
                    fmPresets={audio.fmPresets}
                    audioSettings={profile.audioSettings}
                    speedVolumeStatus={speedVolumeStatus}
                    isLiked={audio.currentTrack ? audio.likedIds.includes(audio.currentTrack.id) : false}
                    reduceMotion={
                      profile.themeSettings.reduceMotion || profile.themeSettings.effectsMode === 'off'
                    }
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
                      onOpenTelemetry={handleOpenTelemetryModal}
                      onOpenKit={handleOpenKitSettings}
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

                  {activeScreen === 'map' && (
                    <MapView
                      isDark={isDark}
                      mapColorMode={profile.mapWeatherSettings.mapColorMode}
                      defaultView3D={profile.mapWeatherSettings.map3d}
                      defaultAutoFollow={profile.mapWeatherSettings.autoFollow}
                      gps={correctedGps}
                      telemetry={telemetry}
                      osmRoadInfo={osmRoadInfo}
                      weather={weatherState.weather}
                      tempUnit={profile.mapWeatherSettings.tempUnit}
                      quickMapApp={profile.mapWeatherSettings.quickMapApp}
                      speedUnit={profile.vehicleSettings.speedUnit}
                      language={profile.systemSettings.language}
                      contentInset={mapDockInset}
                    />
                  )}

                  {activeScreen === 'apps' && (
                    <AppsView
                      canStatus={canStatus}
                      obdState={obdState}
                      demoScenario={demoScenario}
                      onChangeDemoScenario={setDemoScenario}
                      customPids={profile.customPids}
                      tempUnit={profile.mapWeatherSettings.tempUnit}
                      thresholds={profile.safetySettings.obdThresholds}
                      obdAlertsEnabled={profile.safetySettings.obdAlertsEnabled}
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
                      headUnitShortcuts={profile.headUnitShortcuts}
                      onLaunchShortcut={handleLaunchShortcut}
                      isDark={isDark}
                      onToggleTheme={handleQuickToggleNight}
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
                      gpsActive={activeGps.available}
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
                      demoTripActive={demoTripActive}
                      onToggleDemoTrip={toggleDemoTrip}
                      onOpenTelemetryModal={handleOpenTelemetryModal}
                      onConnectWsCan={connectWsCan}
                      onDisconnectCan={disconnectCan}
                      onClearObdEvents={clearObdEvents}
                      onUpdateSettings={updateProfile}
                      onResetDefaults={resetDefaults}
                      onTestDrivingMode={handleTestDrivingMode}
                      onPreviewGreeting={handlePreviewGreeting}
                      speedVolumeStatus={speedVolumeStatus}
                      duckingState={effectiveDuckingState}
                      onTestDucking={audioDucking.triggerDuckTest}
                      onStopDuckingTest={audioDucking.stopDuckTest}
                      duckingTestReason={audioDucking.testReason}
                      androidApps={androidApps}
                      githubUpdate={githubUpdate}
                      onRunAutomationRule={automation.runRuleNow}
                      automationLastTriggered={automation.lastTriggeredMap}
                      driveFocusActive={automation.driveFocusActive}
                    />
                  )}
                </>
              )}
              </ScreenTransition>
              </main>
            </div>
            {dockPosition !== 'left' && renderedDockNode}
          </div>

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
              distanceUnit={profile.vehicleSettings.distanceUnit}
              tripKm={telemetry.tripKm}
              avgSpeedKmh={telemetry.avgSpeedKmh}
              driveMinutes={telemetry.driveMinutes}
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
              backgroundStyle={profile.themeSettings.backgroundStyle ?? 'orbit'}
              reduceMotion={
                profile.themeSettings.reduceMotion || profile.themeSettings.effectsMode === 'off'
              }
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

          <LauncherModalsHost
            profile={profile}
            updateProfile={updateProfile}
            now={now}
            isDark={isDark}
            ramTotalGb={ramTotalGb}
            isNativeAndroid={isNativeAndroid}
            headUnitPlatform={headUnitPlatform}
            network={network}
            gps={activeGps}
            capabilities={capabilities}
            permissionsState={permissionsState}
            permissionFeedback={permissionFeedback}
            launcherStatus={launcherStatus}
            canStatus={canStatus}
            obdState={obdState}
            obdEvents={obdEvents}
            tpmsStatus={tpmsStatus}
            telemetry={telemetry}
            demoScenario={demoScenario}
            setDemoScenario={setDemoScenario}
            blePickerOpen={blePickerOpen}
            bleScanState={bleScanState}
            bleConnectingAddress={bleConnectingAddress}
            blePickerError={blePickerError}
            closeBlePicker={closeBlePicker}
            rescanBleObd={rescanBleObd}
            stopBleScanObd={stopBleScanObd}
            selectBleObdDevice={selectBleObdDevice}
            requestBleScanPermission={requestBleScanPermission}
            openBleBluetoothSettings={openBleBluetoothSettings}
            tpmsScanState={tpmsScanState}
            startTpmsScan={startTpmsScan}
            stopTpmsScan={stopTpmsScan}
            connectNativeTpmsDevice={connectNativeTpmsDevice}
            setTpmsAutoReconnectEnabled={setTpmsAutoReconnectEnabled}
            triggerTpmsReconnect={triggerTpmsReconnect}
            connectBleTpms={connectBleTpms}
            disconnectBleTpms={disconnectBleTpms}
            startDemoObd={startDemoObd}
            toggleDemoObd={toggleDemoObd}
            connectSerialObd={connectSerialObd}
            connectBleObd={connectBleObd}
            connectWifiObd={connectWifiObd}
            connectWsCan={connectWsCan}
            disconnectCan={disconnectCan}
            sendCanCommand={sendCanCommand}
            readDtc={readDtc}
            clearDtc={clearDtc}
            readFreezeFrame={readFreezeFrame}
            sendRawObdCommand={sendRawObdCommand}
            clearObdLog={clearObdLog}
            toggleShowPoll={toggleShowPoll}
            clearObdEvents={clearObdEvents}
            setObdAutoReconnectEnabled={setObdAutoReconnectEnabled}
            triggerObdReconnect={triggerObdReconnect}
            hardwareFeedback={hardwareFeedback}
            onClearHardwareFeedback={handleClearHardwareFeedback}
            btFeedback={btFeedback}
            clearBtFeedback={clearBtFeedback}
            androidPairedDevices={androidPairedDevices}
            savedBtDevices={savedBtDevices}
            connectedBtDevices={connectedBtDevices}
            wifiState={wifiState}
            btScanState={btScanState}
            refreshNativeBluetooth={refreshNativeBluetooth}
            scanBluetoothDevices={scanBluetoothDevices}
            stopBluetoothScan={stopBluetoothScan}
            pairBluetoothDevice={pairBluetoothDevice}
            unpairBluetoothDevice={unpairBluetoothDevice}
            onConnectBtDevice={handleConnectBtDevice}
            saveBtDevice={saveBtDevice}
            removeSavedBtDevice={removeSavedBtDevice}
            refreshWifiState={refreshWifiState}
            scanWifiNetworks={scanWifiNetworks}
            requestPermission={requestPermission}
            requestPermissionsForKeys={requestPermissionsForKeys}
            openPermissionSettings={openPermissionSettings}
            recheckPermissions={recheckPermissions}
            requestDefaultLauncher={requestDefaultLauncher}
            onToggleHardware={handleToggleHardware}
            detectedProblems={detectedProblems}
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
            weather={weatherState.weather}
            githubUpdate={githubUpdate}
            liveSpeedKmh={liveSpeedKmh}
            drivingScreenMode={drivingScreenMode}
            onDisplayOff={handleDisplayOff}
            onReboot={handleReboot}
            onPowerOff={handlePowerOff}
            onNavigateScreen={handleNavigateScreen}
            onOpenDevicePairing={handleOpenDevicePairing}
          />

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

          {(shortcutToast || automation.toast) && (
            <button
              type="button"
              onClick={() => {
                if (shortcutToast) setShortcutToast(null);
                else automation.dismissToast();
              }}
              role="status"
              aria-live="polite"
              className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-[85] max-w-[min(420px,92vw)] px-3.5 py-2 rounded-2xl bg-white/95 dark:bg-[#1a1f28]/95 text-zinc-900 dark:text-white shadow-[0_8px_24px_rgba(0,0,0,0.22)] backdrop-blur-md flex items-center gap-2.5 text-left cursor-pointer"
            >
              <span className="w-7 h-7 rounded-xl bg-[var(--accent-color)]/15 text-[var(--accent-color)] flex items-center justify-center shrink-0">
                <Zap className="w-3.5 h-3.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold truncate leading-tight">
                  {shortcutToast ? shortcutToast.title : automation.toast?.ruleName}
                </span>
                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate leading-tight mt-0.5">
                  {shortcutToast ? shortcutToast.sub : automation.toast?.summary}
                </span>
              </span>
            </button>
          )}

          <GestureOverlayHud
            hudState={gestureHudState}
            volume={audio.effectiveVolume}
            brightness={effectiveBrightness}
            activeSource={audio.activeSource}
            currentTrack={audio.currentTrack}
            fmFrequency={audio.fmFrequency}
            externalMedia={audio.externalMedia}
            usingExternalMedia={audio.usingExternalMedia}
          />

          <IncomingCallHud
            suppressForPhoneScreen={activeScreen === 'phone' && drivingScreenMode === 'closed'}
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
            carBrandLogo={profile.carBrandLogo}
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
  carBrandLogo = 'none',
  onWakeDisplay,
  onPowerOn,
}: {
  now: Date;
  displayOff: boolean;
  rebooting: boolean;
  powerOff: boolean;
  carBrandLogo?: CarBrandLogoId;
  onWakeDisplay: () => void;
  onPowerOn: () => void;
}) {
  useLang();
  return (
    <>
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

      {rebooting && (
        <div className="absolute inset-0 z-[100] bg-black text-white flex flex-col items-center justify-center gap-4">
          {carBrandLogo !== 'none' && (
            <CarBrandLogo brand={carBrandLogo} className="w-20 h-20 text-zinc-100" />
          )}
          <div className="w-9 h-9 rounded-full border-2 border-zinc-700 border-t-[var(--accent-color)] animate-spin" />
          <span className="font-display text-sm tracking-wide text-zinc-300">
            {t('Перезагрузка системы...')}
          </span>
        </div>
      )}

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
