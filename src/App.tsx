import {BodyAlerts,BodyContext,useBody} from './hooks/useBody';
import {bodyWarnings} from './utils/bodySignals';
import { isDiagnosticAdapter } from './utils/vehicleStability';
import {resolveWall} from './utils/wallpaper';
import {WallContext} from './components/AdaptiveWall';
import {useFuelComparison} from './hooks/useFuelComparison'
import {performAutomation} from './utils/automationActions';
import {loadActiveRouteDestination as storedNavigation} from './utils/mapNavigation';
import {useHardwareHub} from "./hooks/useHardwareHub";
import { ModuleRecovery } from './components/ModuleRecovery';
import { useIntelligentJournal } from './hooks/useIntelligentJournal';
import { NavigationProvider } from './navigation/NavigationCore';
import { AdaptiveContext } from './contexts/AdaptiveContext';
import { useAdaptiveRuntime } from './hooks/useAdaptiveRuntime';
import { MapRuntimeFallback } from './components/map/MapRuntimeFallback';
import { useCockpitAutoSwitch } from './hooks/useCockpitAutoSwitch';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DevicePairingTab } from './components/modals/DevicePairingModal';
import { LauncherModalsHost } from './components/modals/LauncherModalsHost';
import { PowerOverlays } from './components/PowerOverlays';
import { DOCK_SIZE_PX, LauncherDockSlot } from './components/shell/LauncherDockSlot';
import { LauncherToast } from './components/shell/LauncherToast';
import type { SettingsCategory } from './components/views/SettingsView';
import {
  AppsView,
  DrivingSpeedScreen,
  MapView,
  PhoneView,
  RoadChecklistView,
  SettingsView,
  WeatherView,
  preloadSecondaryScreens,
} from './components/lazyScreens';
import { GestureOverlayHud } from './components/GestureOverlayHud';
import { IncomingCallHud } from './components/IncomingCallHud';
import { LauncherBackground } from './components/LauncherBackground';
import { LauncherOverlayContext } from './components/LauncherOverlayContext';
import { ScreenTransition } from './components/ScreenTransition';
import { TopStatusBar } from './components/TopStatusBar';
import { HomeView } from './components/views/HomeView';
import { DriverBriefingBanner } from './components/widgets/DriverBriefingBanner';
import { EngineWarmupWidget } from './components/widgets/EngineWarmupWidget';
import { MediaWidget } from './components/widgets/MediaWidget';
import { LauncherModalsProvider, useLauncherModals } from './contexts/LauncherModalsContext';
import {
  VehicleBusProvider,
  useVehicleReading,
  useVehicleValue,
} from './contexts/VehicleBusContext';
import { DEFAULT_DOCK_MAX_APPS, getAndroidPackageFromDockId } from './data/dockIcons';
import { useAudioBrightnessController } from './hooks/useAudioBrightnessController';
import { useAudioDucking } from './hooks/useAudioDucking';
import { useAudioEngine } from './hooks/useAudioEngine';
import { useAutoDrivingMode } from './hooks/useAutoDrivingMode';
import { useAutomationEngine } from './hooks/useAutomationEngine';
import { useAutoNightMode } from './hooks/useAutoNightMode';
import { useDemoTrip } from './hooks/useDemoTrip';
import { useEngineWarmup } from './hooks/useEngineWarmup';
import { useGitHubUpdate } from './hooks/useGitHubUpdate';
import { useHeadUnitHardware } from './hooks/useHeadUnitHardware';
import { useLauncherLayoutActions } from './hooks/useLauncherLayoutActions';
import { useGlobalTouchSounds, useParkingExpiryAlert } from './hooks/useLauncherShellEffects';
import { useLocalSettings } from './hooks/useLocalSettings';
import { useLongTripAssistant } from './hooks/useLongTripAssistant';
import { useMediaSwipeActions } from './hooks/useMediaSwipeActions';
import { useAutomotiveSession } from './hooks/useAutomotiveSession';
import { initialAutomotiveScreen } from './utils/automotiveCore';
import { useMoonDriveBridgeSync } from './hooks/useMoonDriveBridgeSync';
import { useNearbyPoi } from './hooks/useNearbyPoi';
import { useNow } from './hooks/useNow';
import { useOdometerSync } from './hooks/useOdometerSync';
import { useOsmRoadData } from './hooks/useOsmRoadData';
import { usePoiNavigation } from './hooks/usePoiNavigation';
import { useScreenFormFactor } from './hooks/useScreenFormFactor';
import { useShortcutLauncher } from './hooks/useShortcutLauncher';
import { useSwipeGestures } from './hooks/useSwipeGestures';
import { useVehicleBridge } from './hooks/useVehicleBridge';
import { useVehicleBusSync } from './hooks/useVehicleBusSync';
import { describeWmoCode, useWeather } from './hooks/useWeather';
import { formatSignedTemp } from './utils/weatherInsights';
import { ENGINE_WARMUP_TARGET_C, collectDetectedProblems } from './utils/driverBriefing';
import { hasTpmsReadings } from './utils/tpms';
import { applyGpsSpeedCorrection } from './utils/units';
import {useRoad,RoadContext} from './hooks/useRoad';
import { useLang } from './utils/i18n';
import { getNativeBridge } from './utils/nativeBridge';
import { computeAudioDucking } from './utils/audioDucking';
import type { ActiveScreen, DockItemId, PinnedContactItem, VehicleMetricKey, WidgetId } from './types/launcher';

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

  const lang = useLang();
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>(initialAutomotiveScreen);
  useAutomotiveSession(activeScreen);
  const [expandedWidget, setExpandedWidget] = useState<WidgetId | null>(null);
  const [appsUtility, setAppsUtility] = useState<'none' | 'obd'>('none');
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>('view');
  const [displayOff, setDisplayOff] = useState<boolean>(false);
  const [powerOff, setPowerOff] = useState<boolean>(false);
  const [rebooting, setRebooting] = useState<boolean>(false);
  const [startupBriefingDone, setStartupBriefingDone] = useState<boolean>(false);
  const [homeLaunchIntroDone, setHomeLaunchIntroDone] = useState<boolean>(false);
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

  const cockpitSettings = profile.cockpitSettings;
  const activeDesktop = cockpitSettings.desktops.find(d=>d.id===cockpitSettings.activeDesktopId) ?? cockpitSettings.desktops[0];
  const isClassic = activeDesktop.id==='classic';

  const homeLayout = useMemo(()=>isClassic ? profile.launcherLayout : {
    ...profile.launcherLayout, homePreset: 'three-columns' as const, homeWidgetStyle:activeDesktop.style,
    homeWidgets:activeDesktop.placements.map(p=>p.widget),
    appsWidgetApps:activeDesktop.appsWidgetApps ?? profile.launcherLayout.appsWidgetApps,
    pinnedContacts:activeDesktop.pinnedContacts ?? profile.launcherLayout.pinnedContacts,
    vehicleWidgetMetrics:activeDesktop.vehicleWidgetMetrics ?? profile.launcherLayout.vehicleWidgetMetrics,
  },[isClassic,profile.launcherLayout,activeDesktop]);
  const selectDesktop = useCallback((id:string)=>{
    setExpandedWidget(null);
    updateProfile(p=>p.cockpitSettings.activeDesktopId===id?p:({...p,cockpitSettings:{...p.cockpitSettings,activeDesktopId:id}}));
  },[updateProfile]);

  // Root clock: ticks every minute, or every second while tourniquet timer is active
  const now = useNow(profile.firstAidSettings.tourniquetTimer.running ? 1000 : 60_000);

  useEffect(() => {
    setExpandedWidget(null);
  }, [profile.launcherLayout.homePreset, cockpitSettings.activeDesktopId]);

  useGlobalTouchSounds(
    profile.systemSettings.touchSoundsEnabled !== false,
    profile.systemSettings.touchSoundStyle ?? 'ios',
  );

  useParkingExpiryAlert(
    profile.audioSettings.parkingAlertEnabled !== false,
    profile.audioSettings.parkingAlertSound ?? 'chime',
  );

  const performanceMode = profile.themeSettings.performanceMode ?? 'adaptive';
  const runtime=useAdaptiveRuntime(performanceMode,(activeScreen==='home'||activeScreen==='settings')&&!displayOff&&!powerOff&&!rebooting);
  const isReducedMotion = runtime.reduceMotion || profile.themeSettings.reduceMotion || profile.themeSettings.effectsMode === 'off';
  const effectiveTheme=useMemo(()=>runtime.reduceMotion?{...profile.themeSettings,reduceMotion:true}:profile.themeSettings,[runtime.reduceMotion,profile.themeSettings]);
  useEffect(()=>{
    if(!runtime.foreground||activeScreen!=='home'||displayOff||powerOff||rebooting)return;
    return preloadSecondaryScreens(runtime.preload);
  },[runtime.preload,runtime.foreground,activeScreen,displayOff,powerOff,rebooting]);
  const EffectiveMapView=runtime.vectorFullMap?MapView:MapRuntimeFallback;

  const {
    telemetry: baseTelemetry, usbLog,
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
    engineName: profile.vehicleName, fuelPrice: profile.maintenanceSettings.fuelPrice,
    tempUnit: profile.mapWeatherSettings.tempUnit,
    thresholds: profile.safetySettings.obdThresholds,
    obdAlertsEnabled: profile.safetySettings.obdAlertsEnabled,
  });

  const {
    network,
    gps: builtInGps,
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
    effectiveTheme,
    now,
  );

  const desktopBackground = resolveWall(profile.themeSettings,isDark,activeDesktop.background);
  const wallContext=useMemo(()=>({dark:isDark,options:profile.themeSettings.wallpaper,
    low:!!(runtime.device.lowRam||runtime.device.lowMemory||runtime.effective==='lite'||(runtime.device.totalRamMb??4096)<=2048)
  }),[isDark,profile.themeSettings.wallpaper,runtime.device,runtime.effective]);
  const {gps,telemetry,storage:usbStorage,ports,usbTyres,usbGps}=useHardwareHub(baseTelemetry,builtInGps,!obdState.demo,profile.hardwareModules.gpsEnabled,usbLog);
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

  useIntelligentJournal({
    gps, telemetry, can:canStatus, obd:obdState, demo:demoTripActive,
    fuelPrice:profile.maintenanceSettings.fuelPrice, currency:profile.maintenanceSettings.currency,
    vehicle:profile.vehicleName, accOff:headUnitPlatform?.accPowered===false && Boolean(headUnitPlatform.accSource),
  });
  const weatherState = useWeather(correctedGps, network.online && !profile.hardwareModules.airplaneMode, runtime.foreground && !displayOff && !powerOff && !rebooting);

  useVehicleBusSync({
    telemetry:baseTelemetry,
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

  const githubUpdate = useGitHubUpdate(profile.systemSettings.autoCheckUpdates !== false, profile);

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
    window.dispatchEvent(new Event('md:workspace-home'));
    closeAllModals();
    setExpandedWidget(null);
    setActiveScreen('home');
  }, [closeAllModals]);

  const {
    androidApps,
    refreshAndroidApps,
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

  const [routeRunning,setRouteRunning]=useState(()=>Boolean(storedNavigation()?.route));
  useEffect(()=>{
    const listener=(e:Event)=>setRouteRunning((e as CustomEvent).detail===true);
    window.addEventListener('moondrive:guidance-active',listener);
    return ()=>window.removeEventListener('moondrive:guidance-active',listener);
  },[]);
  const automationSensors = useMemo(
    () => ({
      devices:connectedBtDevices.flatMap(d=>[d.name,d.address??'',d.id]),
      ssid:wifiState?.connected?wifiState.ssid?.replace(/^"|"$/g,''):wifiState?'':null,
      storage:usbStorage,route:routeRunning,position:demoTripActive?undefined:correctedGps,
      acc:headUnitPlatform?.accSource?headUnitPlatform.accPowered:null,
      rpm:canStatus.connected&&!obdState.demo?telemetry.rpm:null,
      fuel:canStatus.connected&&!obdState.demo?telemetry.fuelLevelPct:null,
      codes:canStatus.connected&&!obdState.demo?(obdState.dtc?[...obdState.dtc.st,...obdState.dtc.pe,...obdState.dtc.pm]:canStatus.dtcCodes):null,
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
      connectedBtDevices,wifiState,usbStorage,routeRunning,correctedGps,demoTripActive,headUnitPlatform,canStatus,obdState.demo,obdState.dtc,telemetry.rpm,telemetry.fuelLevelPct,
      headlightsOn,
      isDark,
      liveSpeedKmh,
      network.connectionType,
      network.online,
    ],
  );

  const automation = useAutomationEngine({
    perform:action=>performAutomation(action,{gps:correctedGps,profile,obd:obdState,adapter:canStatus.adapterName,source:audio.setActiveSource,openMap:()=>setActiveScreen('map')}),
    settings: profile.automationSettings,
    sensors: automationSensors,
    updateProfile,
    onTogglePlay: audio.togglePlay,
    onNavigateScreen: setActiveScreen,
  });

  useEffect(()=>{if(routeRunning||demoTripActive||obdState.demo)window.dispatchEvent(new CustomEvent("md-road",{detail:routeRunning&&!demoTripActive&&!obdState.demo?"end-guidance":"stop"}))},[routeRunning,demoTripActive,obdState.demo])
  useFuelComparison(profile.vehicleName,obdState,Boolean(canStatus.connected&&!demoTripActive&&!obdState.demo))
  const road=useRoad({profile,gps:correctedGps,car:telemetry,speed:liveSpeedKmh,values:canStatus.connected?obdState.values:{},
    codes:automationSensors.codes,simulate:demoTripActive||obdState.demo,action:id=>{
      if(id.startsWith('rule:')){
        const rule=profile.automationSettings?.rules.find(r=>r.id===id.slice(5))
        if(profile.automationSettings?.enabled&&rule?.enabled)automation.runRuleNow(rule.id)
      }else if(id==='play')audio.togglePlay()
      else if(id==='mute')handleToggleMute()
      else if(id==='next')audio.nextTrack()
      else if(id==='prev')audio.prevTrack()
      else if(id==='home'||id==='map'||id==='media'||id==='phone'){setExpandedWidget(null);setActiveScreen(id)}
    }});
  const {
    drivingScreenMode,
    handleTestDrivingMode,
    handleExitDrivingTest,
    handleUnlockDrivingScreen,
  } = useAutoDrivingMode({
    activeScreen,
    autoDrivingMode: profile.safetySettings.autoDrivingMode,
    drivingSpeedThreshold: profile.safetySettings.drivingSpeedThreshold,
    liveSpeedKmh,
  });

  useOdometerSync({
    odometerKm: telemetry.odometerKm,
    tripKm: telemetry.tripKm,
    autoSyncOdometer: Boolean(profile.maintenanceSettings.autoSyncOdometer),
    currentOdoKm: profile.maintenanceSettings.currentOdoKm,
    updateProfile,
  });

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
      if (connect && isNativeAndroid && idOrAddress) {
        const device = [...androidPairedDevices, ...savedBtDevices, ...connectedBtDevices].find(
          d => d.id === idOrAddress || d.address === idOrAddress,
        );
        if (isDiagnosticAdapter(device)) {
          openDevicePairingModal('obd');
          return { status: 'success' as const, message: 'OBD-II BT / BLE (ELM327)' };
        }
      }
      return connectOrDisconnectNativeBt(idOrAddress, connect);
    },
    [connectOrDisconnectNativeBt, isNativeAndroid, androidPairedDevices, savedBtDevices, connectedBtDevices, openDevicePairingModal],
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

  const {
    handleTogglePinDockApp,
    handleReplaceWidget,
    handleReorderWidget,
    handleApplyHomeScenario,
    handleUpdatePinnedContacts,
    handleUpdateAppsWidgetApps,
    handleUpdateVehicleWidgetMetrics,
    handleUpdateCustomPids,
    handleChangeDock,
    screenOrder,
  } = useLauncherLayoutActions({
    dockApps: profile.launcherLayout.dockApps,
    androidApps,
    updateProfile,
  });

  const updateDesktopContacts = (next:PinnedContactItem[])=>{
    if(isClassic){handleUpdatePinnedContacts(next);return;}
    updateProfile(p=>({...p,cockpitSettings:{...p.cockpitSettings,desktops:p.cockpitSettings.desktops.map(d=>d.id===activeDesktop.id?{...d,pinnedContacts:next}:d)}}));
  };
  const updateDesktopMetrics=(next:VehicleMetricKey[])=>{
    if(isClassic){handleUpdateVehicleWidgetMetrics(next);return;}
    updateProfile(p=>({...p,cockpitSettings:{...p.cockpitSettings,desktops:p.cockpitSettings.desktops.map(d=>d.id===activeDesktop.id?{...d,vehicleWidgetMetrics:next}:d)}}));
  };
  const handleUpdateTaxiBannerText = useCallback(
    (next: string) => {
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          taxiBannerText: next,
        },
      }));
    },
    [updateProfile],
  );
  const updateDesktopApps=(next:DockItemId[])=>{
    if(isClassic){handleUpdateAppsWidgetApps(next);return;}
    updateProfile(p=>{
      const pinnedAndroidApps={...p.launcherLayout.pinnedAndroidApps};
      for(const id of next){const pkg=getAndroidPackageFromDockId(id);if(!pkg)continue;const live=androidApps.find(a=>a.packageName===pkg);if(live)pinnedAndroidApps[pkg]={packageName:pkg,label:live.label,category:live.category,iconDataUrl:live.iconDataUrl};}
      return {...p,launcherLayout:{...p.launcherLayout,pinnedAndroidApps},cockpitSettings:{...p.cockpitSettings,desktops:p.cockpitSettings.desktops.map(d=>d.id===activeDesktop.id?{...d,appsWidgetApps:next}:d)}};
    });
  };

  const { shortcutToast, handleLaunchShortcut, handleLaunchAndroidApp, clearShortcutToast, recentApps, clearRecentApps } = useShortcutLauncher({
    androidApps,
    headUnitShortcuts: profile.headUnitShortcuts,
  });

  const setActiveAudioSource = audio.setActiveSource;
  const handleDockAction = useCallback(
    (id: DockItemId) => {
      const androidPkg = getAndroidPackageFromDockId(id);
      if (androidPkg !== null) {
        handleLaunchAndroidApp(androidPkg);
        return;
      }
      switch (id) {
        case 'home':
          setExpandedWidget(null);
          setActiveScreen('home');
          break;
        case 'connectivity':
          openConnectionsModal('system');
          break;
        case 'media':
          setActiveScreen('media');
          break;
        case 'radio':
          setActiveAudioSource('fm');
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
      setActiveAudioSource,
      handleLaunchShortcut,
      handleLaunchAndroidApp,
      handleQuickToggleNight,
      openConnectionsModal,
      openTelemetryModal,
    ],
  );

  const { formFactor } = useScreenFormFactor();

  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const tourniquetTick = profile.firstAidSettings.tourniquetTimer.running
    ? Math.floor(now.getTime() / 1000)
    : 0;

  const bodyValues = useBody(profile.bodyControl,
    runtime.foreground && !displayOff && !powerOff && !rebooting && !obdState.demo && !demoTripActive,
    canStatus.connected,profile.vehicleName,profile.customPids);
  const bodyProblems = useMemo(()=>bodyWarnings(bodyValues,liveSpeedKmh),[bodyValues,liveSpeedKmh,lang]);
  const detectedProblems = useMemo(
    () => {
      void lang;
      return [...bodyProblems, ...collectDetectedProblems({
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
      })];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      bodyProblems,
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

  const {
    warmupPhase,
    warmupProgressPct,
    showWarmupWidget,
    handleDismissWarmup,
  } = useEngineWarmup({
    obdConnected,
    startupBriefingDone,
    coolantTempC: liveCoolantTempC,
    outsideTempC: liveOutsideTempC,
  });

  const handleStartupBriefingDone = useCallback(() => {
    setStartupBriefingDone(true);
  }, []);

  const handlePreviewGreeting = useCallback(() => {
    setExpandedWidget(null);
    setStartupBriefingDone(false);
    setHomeLaunchIntroDone(false);
    setActiveScreen('home');
  }, []);

  const workspaceVisible = activeScreen === 'home' && !expandedWidget && profile.workspace?.enabled && isClassic && !demoTripActive && !obdState.demo;
  const isPillStatusBar =
    profile.statusBarSettings.enabled !== false &&
    profile.statusBarSettings.style === 'pill';

  const showTopBriefing =
    activeScreen === 'home' &&
    !expandedWidget &&
    isPillStatusBar &&
    (!isClassic ||
      profile.launcherLayout.homePreset === 'bottom-row' ||
      profile.launcherLayout.homePreset === 'three-columns');

  const warmupWidgetVariant = showTopBriefing ? 'pill' : 'default';
  const warmupWidgetNode = useMemo(
    () =>
      showWarmupWidget && liveCoolantTempC !== null ? (
        <EngineWarmupWidget
          phase={warmupPhase === 'ready' ? 'ready' : 'heating'}
          coolantTempC={liveCoolantTempC}
          progressPct={warmupProgressPct}
          targetTempC={ENGINE_WARMUP_TARGET_C}
          tempUnit={profile.mapWeatherSettings.tempUnit}
          reduceMotion={isReducedMotion}
          onDismiss={handleDismissWarmup}
          variant={warmupWidgetVariant}
        />
      ) : null,
    [
      handleDismissWarmup,
      liveCoolantTempC,
      profile.mapWeatherSettings.tempUnit,
      isReducedMotion,
      showWarmupWidget,
      warmupPhase,
      warmupProgressPct,
      warmupWidgetVariant,
    ],
  );

  const handleOpenConnectionsFromBar = useCallback(
    (tab?: 'bluetooth' | 'wifi' | 'vehicle' | 'system') =>
      openConnectionsModal(tab ?? 'system'),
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
    window.dispatchEvent(new Event('md:workspace-home'));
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
  const isLikedCurrent = useMemo(
    () => (currentTrackId ? audio.likedIds.includes(currentTrackId) : false),
    [audio.likedIds, currentTrackId],
  );
  const {
    handleSwipeNext,
    handleSwipePrev,
    handleToggleLikeCurrent,
    handleToggleShuffle,
    handleToggleRepeat,
  } = useMediaSwipeActions({
    activeSource: audio.activeSource,
    fmFrequency: audio.fmFrequency,
    fmPresets: audio.fmPresets,
    currentTrackId,
    setFmFrequency: audio.setFmFrequency,
    nextTrack: audio.nextTrack,
    prevTrack: audio.prevTrack,
    toggleLike: audio.toggleLike,
    setShuffle: audio.setShuffle,
    setRepeat: audio.setRepeat,
  });

  const handleToggleExpandWidget = useCallback(
    (id: WidgetId) => setExpandedWidget((prev) => (prev === id ? null : id)),
    [],
  );
  const handleOpenConnectivityFromWidget = useCallback(() => {
    openConnectionsModal('system');
  }, [openConnectionsModal]);
  const handleOpenObdFromWidget = useCallback(() => {
    setAppsUtility('obd');
    setActiveScreen('apps');
  }, []);
  const handleNavigateFromApps = useCallback((screen: ActiveScreen) => {
    if (screen !== 'apps') setAppsUtility('none');
    setActiveScreen(screen);
  }, []);
  const handleOpenMapsFromApps = useCallback(() => {
    setAppsUtility('none');
    setExpandedWidget(null);
    setActiveScreen('map');
  }, []);
  useEffect(()=>{window.addEventListener("moondrive:open-route", handleOpenMapsFromApps);return ()=>window.removeEventListener("moondrive:open-route",handleOpenMapsFromApps)},[handleOpenMapsFromApps]);
  const handleHomeLaunchIntroDone = useCallback(() => setHomeLaunchIntroDone(true), []);
  const handleConfigureQuickLaunch = useCallback((target: 'navi' | 'media') => {
    setSettingsCategory(target === 'media' ? 'media' : 'wx');
    setActiveScreen('settings');
  }, []);

  const {
    navigatorLabel,
    handleNavigateToPoi,
    handleSearchNavigatorPoi,
    handleFindRestStop,
    handleRefreshPois,
  } = usePoiNavigation({
    quickMapApp: profile.mapWeatherSettings.quickMapApp,
    latitude: correctedGps.latitude,
    longitude: correctedGps.longitude,
    lang,
    restPois,
    fuelPois,
    refreshPois,
  });

  const handleOpenRoadChecklist = useCallback(() => {
    setActiveScreen('checklist');
  }, []);

  const handleClearHardwareFeedback = useCallback(() => {
    setHardwareFeedback(null);
  }, [setHardwareFeedback]);

  const handleDisplayOff = useCallback(() => setDisplayOff(true), []);
  const handleWakeDisplay = useCallback(() => setDisplayOff(false), []);
  const handlePowerOn = useCallback(() => setPowerOff(false), []);
  const handleOpenFirstRunWizard = useCallback(() => setFirstRunSetupOpen(true), [setFirstRunSetupOpen]);
  const handleSetObdAutoReconnect = useCallback(
    (enabled: boolean) => {
      updateProfile((p) => ({
        ...p,
        systemSettings: { ...p.systemSettings, obdAutoReconnect: enabled },
      }));
      setObdAutoReconnectEnabled(enabled);
    },
    [setObdAutoReconnectEnabled, updateProfile],
  );
  const handleSetTpmsAutoReconnect = useCallback(
    (enabled: boolean) => {
      updateProfile((p) => ({
        ...p,
        systemSettings: { ...p.systemSettings, tpmsAutoReconnect: enabled },
      }));
      setTpmsAutoReconnectEnabled(enabled);
    },
    [setTpmsAutoReconnectEnabled, updateProfile],
  );
  const handleEnableBluetoothFromPhone = useCallback(() => {
    if (!profile.hardwareModules.bluetoothEnabled) {
      void handleToggleHardware('bluetoothEnabled');
    } else if (profile.hardwareModules.airplaneMode) {
      void handleToggleHardware('airplaneMode');
    }
  }, [handleToggleHardware, profile.hardwareModules.airplaneMode, profile.hardwareModules.bluetoothEnabled]);
  const handleConnectWifiObdFromApps = useCallback(
    () => connectWifiObd(profile.obdWifiAddress),
    [connectWifiObd, profile.obdWifiAddress],
  );
  const dismissAutomationToast = automation.dismissToast;
  const handleDismissToast = useCallback(() => {
    if (shortcutToast) clearShortcutToast();
    else dismissAutomationToast();
  }, [clearShortcutToast, dismissAutomationToast, shortcutToast]);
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

  useCockpitAutoSwitch(cockpitSettings.autoSwitch,
    activeScreen!=='home'||!!expandedWidget||hasBlockingModal||displayOff||powerOff||rebooting||drivingScreenMode!=='closed',
    canStatus.source==='demo-emu' || speedReading?.source.kind==='demo' || speedReading?.quality==='degraded' ? null : liveSpeedKmh, selectDesktop);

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

  const dropdownsBlocked =
    drivingScreenMode !== 'closed' || displayOff || powerOff || rebooting || !runtime.foreground;
  const overlayContextValue = useMemo(
    () => ({ frameEl, modalHostEl, dropdownHostEl, dropdownsBlocked }),
    [frameEl, modalHostEl, dropdownHostEl, dropdownsBlocked],
  );

  const dockPosition = formFactor === 'portrait' ? 'bottom' : (profile.themeSettings.dockPosition ?? 'left');
  const isMapFullscreenDock = activeScreen === 'map';
  const mapDockInset = useMemo(
    () =>
      isMapFullscreenDock
        ? {
            left: dockPosition === 'left' ? DOCK_SIZE_PX : 0,
            right: dockPosition === 'right' ? DOCK_SIZE_PX : 0,
            bottom: dockPosition === 'bottom' ? DOCK_SIZE_PX : 0,
          }
        : undefined,
    [isMapFullscreenDock, dockPosition],
  );

  const renderedDockNode = (
    <LauncherDockSlot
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

  const briefingPillNode = useMemo(
    () =>
      showTopBriefing ? (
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
          reduceMotion={isReducedMotion}
          startupDone={startupBriefingDone}
          onStartupDone={handleStartupBriefingDone}
          warmupWidget={warmupWidgetNode}
          onRefreshWeather={weatherState.refreshWeather}
          onOpenWarnings={handleOpenWarningsModal}
          variant="pill"
        />
      ) : undefined,
    [
      canStatus,
      fatigueStatus,
      handleOpenWarningsModal,
      handleStartupBriefingDone,
      now,
      obdEvents,
      obdState,
      profile.carBrandLogo,
      profile.driverName,
      profile.firstAidSettings,
      profile.maintenanceSettings,
      profile.safetySettings,
      isReducedMotion,
      showTopBriefing,
      startupBriefingDone,
      telemetry,
      warmupWidgetNode,
      weatherState.error,
      weatherState.loading,
      weatherState.refreshWeather,
      weatherState.weather,
    ],
  );

  const statusBarEnabled = profile.statusBarSettings.enabled !== false;
  const showStatusBar = activeScreen === 'home' && !expandedWidget && !workspaceVisible;
  const openCalendarHandler = profile.statusBarSettings.openCalendarOnClockClick
    ? handleToggleCalendarModal
    : undefined;
  const statusBarNode = useMemo(
    () =>
      statusBarEnabled ? (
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
          onOpenCalendar={openCalendarHandler}
        />
      ) : null,
    [
      briefingPillNode,
      calendarModalOpen,
      canStatus,
      correctedGps,
      currentLux,
      demoTripActive,
      detectedProblems.length,
      handleOpenConnectionsFromBar,
      handleOpenFullWeather,
      handleOpenMaintenanceSettings,
      handleOpenTelemetryModal,
      handleOpenWarningsModal,
      handleQuickToggleNight,
      isDark,
      network,
      now,
      obdEvents.length,
      obdState,
      openCalendarHandler,
      profile.hardwareModules,
      profile.maintenanceSettings,
      profile.mapWeatherSettings.tempUnit,
      profile.safetySettings.obdAlertsEnabled,
      profile.safetySettings.obdThresholds,
      profile.statusBarSettings,
      profile.systemSettings.language,
      profile.themeSettings.mode,
      profile.vehicleSettings.distanceUnit,
      profile.vehicleSettings.speedUnit,
      statusBarEnabled,
      telemetry,
      toggleDemoTrip,
      weatherState.savedCityName,
      weatherState.weather,
    ],
  );

  const weatherSummary = useMemo(
    () =>
      weatherState.weather
        ? `${formatSignedTemp(weatherState.weather.temperatureC, profile.mapWeatherSettings.tempUnit)} · ${describeWmoCode(weatherState.weather.weatherCode)}`
        : undefined,
    [profile.mapWeatherSettings.tempUnit, weatherState.weather],
  );

  return (
    <BodyAlerts.Provider value={bodyProblems}><BodyContext.Provider value={bodyValues}><RoadContext.Provider value={{recording:road.recording,progress:road.progress,blocked:routeRunning||demoTripActive||obdState.demo,ports,usbGps,usbTyres}}><NavigationProvider returnPath={road.path} gps={correctedGps} speedKmh={liveSpeedKmh} road={osmRoadInfo} roadEnabled={(profile.safetySettings.osmRoadAssistEnabled ?? true) && (profile.safetySettings.osmHazardAlertsEnabled ?? true)} roadSound={(profile.safetySettings.osmHazardSoundEnabled ?? true) && profile.audioSettings.volume > 0} online={network.online && !profile.hardwareModules.airplaneMode} prefetchEnabled={!demoTripActive && !displayOff && !powerOff && !rebooting && runtime.effective !== 'lite' && !runtime.lowStorage && (wifiState?.connected === true || network.connectionType === 'wifi')}>
    <AdaptiveContext.Provider value={runtime}>
    <WallContext.Provider value={wallContext}>
    <LauncherOverlayContext.Provider value={overlayContextValue}>
      <div className="h-screen w-screen md-frame-backdrop flex items-center justify-center overflow-hidden">
        <div
          ref={setFrameEl}
          data-form-factor={formFactor}
          data-adaptive={runtime.effective}
          data-foreground={runtime.foreground && !displayOff && !powerOff && !rebooting}
          className="relative w-full h-full flex flex-col md-shell overflow-hidden"
        >
          {!isPillStatusBar && showStatusBar && statusBarNode}

          <div
            className={`relative flex-1 min-h-0 flex overflow-hidden ${
              dockPosition === 'bottom' ? 'flex-col' : 'flex-row'
            }`}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 overflow-hidden select-none text-zinc-900 dark:text-zinc-100 ${
                isReducedMotion ? '' : 'md-screen-bg-layer'
              } ${activeScreen === 'home' ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.018]'}`}
            >
              {activeScreen === 'home' && !workspaceVisible && !(isClassic && homeLayout.homePreset === 'bottom-row' && !expandedWidget && homeLayout.homeWidgets.length <= 3 && homeLayout.homeWidgets.every(id => homeLayout.widgetSizes[id] !== 'column')) && <LauncherBackground
                style={desktopBackground}
                variant="home"
              />}
            </div>
            {!workspaceVisible && dockPosition === 'left' && renderedDockNode}

            <div className="relative z-10 flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              {isPillStatusBar && showStatusBar && statusBarNode}
              <main className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
              <ScreenTransition
                activeScreen={activeScreen}
                transitionKey={activeScreen === 'apps' ? `apps:${appsUtility}` : activeScreen}
                screenOrder={screenOrder}
                reduceMotion={isReducedMotion}
              >
              {activeScreen === 'home' && (
                <div className="flex flex-col h-full w-full min-h-0 overflow-hidden">
                  <div className="flex-1 min-h-0 overflow-hidden">
                    <HomeView
                  workspace={
                    workspaceVisible
                      ? {
                          settings: profile.workspace!,
                          save: (next) => updateProfile((p) => ({ ...p, workspace: next })),
                          dock: renderedDockNode,
                          dockPosition,
                          network,
                          wifi: wifiState?.connected,
                          shuffle: audio.shuffle,
                          toggleShuffle: handleToggleShuffle,
                          speed: liveSpeedKmh,
                          city: weatherState.savedCityName,
                          status: statusBarEnabled,
                          demoBlocked: hasBlockingModal || dropdownsBlocked,
                          action: handleDockAction,
                          userWall:
                            profile.themeSettings.wallpaper?.all ||
                            profile.themeSettings.wallpaper?.day ||
                            profile.themeSettings.wallpaper?.night ||
                            profile.themeSettings.backgroundStyle !== 'orbit'
                              ? desktopBackground
                              : undefined,
                          briefing: briefingPillNode,
                          started: startupBriefingDone || !briefingPillNode,
                        }
                      : undefined
                  }
                  now={now}
                  layout={homeLayout}
                  cockpitPlacements={isClassic?undefined:activeDesktop.placements}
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
                  backgroundStyle={desktopBackground}
                  hideBackground
                  reduceMotion={isReducedMotion}
                  playLaunchAnimation={!homeLaunchIntroDone && !isReducedMotion}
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
                  isLiked={isLikedCurrent}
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
                  onLaunchAndroidApp={handleLaunchAndroidApp}
                  timeFormat={profile.statusBarSettings.timeFormat}
                  onOpenCalendar={handleToggleCalendarModal}
                  expandedWidget={expandedWidget}
                  onToggleExpandWidget={handleToggleExpandWidget}
                  onReplaceWidget={isClassic?handleReplaceWidget:undefined}
                  onReorderWidget={isClassic?handleReorderWidget:undefined}
                  onApplyHomeScenario={isClassic?handleApplyHomeScenario:undefined}
                  hardwareModules={profile.hardwareModules}
                  calendarReminders={profile.calendarReminders}
                  onUpdatePinnedContacts={updateDesktopContacts}
                  onUpdateAppsWidgetApps={updateDesktopApps}
                  onUpdateVehicleWidgetMetrics={updateDesktopMetrics}
                  onUpdateTaxiBannerText={handleUpdateTaxiBannerText}
                />
                  </div>
                </div>
              )}

              {activeScreen === 'media' && (
                <div className="h-full p-2 overflow-hidden">
                  <ModuleRecovery name="media">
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
                    isLiked={isLikedCurrent}
                    reduceMotion={isReducedMotion}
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
                  </ModuleRecovery>
                </div>
              )}

              {activeScreen !== 'home' && activeScreen !== 'media' && (
                <>
                  {activeScreen === 'phone' && (
                    <PhoneView
                      hardware={profile.hardwareModules}
                      onEnableBluetooth={handleEnableBluetoothFromPhone}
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
                    <EffectiveMapView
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
                      onConnectWifiObd={handleConnectWifiObdFromApps}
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
                      weatherSummary={weatherSummary}
                      firstAidSettings={profile.firstAidSettings}
                      onOpenKit={handleOpenKitSettings}
                      headUnitShortcuts={profile.headUnitShortcuts}
                      onLaunchShortcut={handleLaunchShortcut}
                      onLaunchAndroidApp={handleLaunchAndroidApp}
                      recentApps={recentApps}
                      onClearRecentApps={clearRecentApps}
                      onRefreshApps={refreshAndroidApps}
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
                      onSetObdAutoReconnect={handleSetObdAutoReconnect}
                      onTriggerObdReconnect={triggerObdReconnect}
                      onSetTpmsAutoReconnect={handleSetTpmsAutoReconnect}
                      onTriggerTpmsReconnect={triggerTpmsReconnect}
                      onOpenDevicePairing={handleOpenDevicePairing}
                      onOpenFirstRunWizard={handleOpenFirstRunWizard}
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
            {!workspaceVisible && dockPosition !== 'left' && renderedDockNode}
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
              backgroundStyle={resolveWall(profile.themeSettings,isDark)}
              reduceMotion={isReducedMotion}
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
              onExitTest={handleExitDrivingTest}
              onUnlock={handleUnlockDrivingScreen}
            />
          )}

          <LauncherModalsHost
            profile={profile}
            updateProfile={updateProfile}
            now={now}
            isDark={isDark}
            ramTotalGb={runtime.device.totalRamMb===undefined?ramTotalGb:Math.round(runtime.device.totalRamMb/1024*10)/10}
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

          {/* Dropdowns above ordinary modals, but below the driving lock. The
              context closes menus; hiding this host is a second visual/input barrier. */}
          <div
            ref={setDropdownHostEl}
            data-dropdown-host="true"
            hidden={dropdownsBlocked}
            className="pointer-events-none absolute inset-0 z-[60]"
          />

          {!shortcutToast && !automation.toast && (road.notice || (road.progress && activeScreen==='map')) && (
            <LauncherToast title={road.notice?'MoonDrive':'TrackBack'} subtitle={road.notice||road.progress} onDismiss={()=>{if(road.notice)road.show('');else {setSettingsCategory('wx');setActiveScreen('settings')}}}/>
          )}
          {(shortcutToast || automation.toast) && (
            <LauncherToast
              title={shortcutToast ? shortcutToast.title : (automation.toast?.ruleName ?? '')}
              subtitle={shortcutToast ? shortcutToast.sub : (automation.toast?.summary ?? '')}
              onDismiss={handleDismissToast}
            />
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

          {/* The Android bridge can dim its own window even without WRITE_SETTINGS. Never dim it twice. */}
          {!capabilities.canSetBrightness && typeof getNativeBridge()?.setBrightness !== 'function' && (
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
            onWakeDisplay={handleWakeDisplay}
            onPowerOn={handlePowerOn}
          />
        </div>
      </div>
    </LauncherOverlayContext.Provider>
    </WallContext.Provider>
    </AdaptiveContext.Provider>
    </NavigationProvider></RoadContext.Provider></BodyContext.Provider></BodyAlerts.Provider>
  );
}
