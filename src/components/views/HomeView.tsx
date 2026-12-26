import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type { SpeedVolumeStatus } from '../../utils/speedVolume';
import type { WeatherData } from '../../hooks/useWeather';
import {
  ActiveScreen,
  AudioSettings,
  BackgroundStyle,
  CalendarReminder,
  CanBusStatus,
  CarTelemetry,
  DockItemId,
  EcoScoreSummary,
  FatigueStatus,
  FirstAidSettings,
  GpsReading,
  HardwareModules,
  HeadUnitShortcutId,
  HeadUnitShortcutsSettings,
  HomeWidgetStyle,
  LanguageCode,
  LauncherLayout,
  MaintenanceSettings,
  MediaSource,
  MediaTrack,
  ObdAlertEvent,
  ObdDiagnosticsState,
  OsmRoadMatch,
  PinnedContactItem,
  QuickMapAppTarget,
  SafetySettings,
  TempUnit,
  TimeFormatMode,
  TpmsBridgeStatus,
  VehicleMetricKey,
  VehicleSettings,
  WidgetId,
  WidgetSize,
} from '../../types/launcher';
import type {
  ExternalMediaHistoryItem,
  ExternalMediaSessionState,
  InstalledAndroidApp,
} from '../../types/nativeBridge';
import { computeHomeGridPlan } from '../../utils/gridLayout';
import type { ScreenFormFactor } from '../../utils/screenLayout';
import { LauncherBackground } from '../LauncherBackground';
import { WidgetPickerModal } from '../modals/WidgetPickerModal';
import { AppsWidget } from '../widgets/AppsWidget';
import { CalendarWidget } from '../widgets/CalendarWidget';
import { ClockWidget } from '../widgets/ClockWidget';
import { ClockWeatherWidget } from '../widgets/ClockWeatherWidget';
import { ContactsWidget } from '../widgets/ContactsWidget';
import { DriverBriefingBanner } from '../widgets/DriverBriefingBanner';
import { EcoWidget } from '../widgets/EcoWidget';
import { EngineWarmupCardWidget } from '../widgets/EngineWarmupCardWidget';
import { HomeEcoWidget } from '../widgets/HomeEcoWidget';
import { HomeFirstAidWidget } from '../widgets/HomeFirstAidWidget';
import { MaintenanceCardWidget } from '../widgets/MaintenanceCardWidget';
import { MapWidget } from '../widgets/MapWidget';
import { MediaWidget } from '../widgets/MediaWidget';
import { NearestMaintenanceWidget } from '../widgets/NearestMaintenanceWidget';
import { SpeedTripWidget } from '../widgets/SpeedTripWidget';
import { VehicleHealthWidget } from '../widgets/VehicleHealthWidget';
import { VehicleMetricsWidget } from '../widgets/VehicleMetricsWidget';
import { VehicleTpmsWidget } from '../widgets/VehicleTpmsWidget';
import { WeatherWidget } from '../widgets/WeatherWidget';
import type { MaintenanceModalTarget } from '../modals/NearestMaintenanceModal';

interface HomeViewProps {
  now: Date;
  layout: LauncherLayout;
  formFactor?: ScreenFormFactor;
  driverName: string;
  carBrandLogo?: import('../../types/launcher').CarBrandLogoId;
  vehicleName: string;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  tpmsStatus?: TpmsBridgeStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents: ObdAlertEvent[];
  gps: GpsReading;
  osmRoadInfo?: OsmRoadMatch;
  vehicleSettings: VehicleSettings;
  audioSettings: AudioSettings;
  speedVolumeStatus?: SpeedVolumeStatus;
  maintenanceSettings?: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  safetySettings?: SafetySettings;
  ecoSummary?: EcoScoreSummary;
  fatigueStatus?: FatigueStatus;
  onMarkRested?: () => void;
  onResetEco?: () => void;
  onOpenRoadChecklist?: () => void;
  language?: LanguageCode;
  tempUnit?: TempUnit;
  backgroundStyle?: BackgroundStyle;
  hideBackground?: boolean;
  reduceMotion: boolean;
  playLaunchAnimation?: boolean;
  onLaunchAnimationDone?: () => void;
  startupBriefingDone?: boolean;
  onStartupBriefingDone?: () => void;
  warmupWidget?: React.ReactNode;
  hideBriefingBanner?: boolean;
  tracks: MediaTrack[];
  currentTrack: MediaTrack | null;
  isPlaying: boolean;
  elapsedSec?: number;
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  externalMedia?: ExternalMediaSessionState | null;
  externalMediaHistory?: ExternalMediaHistoryItem[];
  onSkipToExternalQueueItem?: (queueId: number) => void;
  onClearExternalMediaHistory?: () => void;
  usingExternalMedia?: boolean;
  activeSource: MediaSource;
  fmFrequency: string;
  fmPresets: FmPreset[];
  isLiked: boolean;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  onRefreshWeather: () => void;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSeekTrack: (sec: number) => void;
  onToggleLike: () => void;
  onSourceChange: (src: MediaSource) => void;
  onSelectTrack: (idx: number) => void;
  onAddAudioFiles: (files: FileList, source: MediaSource) => void;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
  readSpectrum: (target: Uint8Array<ArrayBuffer>) => boolean;
  readWaveform: (target: Uint8Array<ArrayBuffer>) => boolean;
  onOpenFullMedia: () => void;
  onOpenFullWeather?: () => void;
  onOpenWeatherSettings?: () => void;
  onOpenVehicleView: () => void;
  onOpenTpmsView?: () => void;
  onOpenMaintenance?: () => void;
  onOpenKit?: () => void;
  onOpenMaintenanceTarget?: (target: MaintenanceModalTarget) => void;
  onOpenWarnings?: () => void;
  quickMapApp?: QuickMapAppTarget;
  androidApps?: InstalledAndroidApp[];
  isDark?: boolean;
  onNavigateScreen?: (screen: ActiveScreen) => void;
  onOpenMaps?: () => void;
  onOpenObd?: () => void;
  onOpenConnectivity?: () => void;
  onToggleTheme?: () => void;
  headUnitShortcuts?: HeadUnitShortcutsSettings;
  onLaunchShortcut?: (id: HeadUnitShortcutId) => void;
  timeFormat?: TimeFormatMode;
  onOpenCalendar?: () => void;
  expandedWidget: WidgetId | null;
  onToggleExpandWidget: (id: WidgetId) => void;
  onReplaceWidget?: (targetId: WidgetId, nextId: WidgetId) => void;
  hardwareModules?: HardwareModules;
  calendarReminders?: CalendarReminder[];
  onUpdatePinnedContacts?: (next: PinnedContactItem[]) => void;
  onUpdateAppsWidgetApps?: (next: DockItemId[]) => void;
  onUpdateVehicleWidgetMetrics?: (next: VehicleMetricKey[]) => void;
}

const COL_START_CLASS: Record<1 | 2 | 3, string> = {
  1: 'md:col-start-1',
  2: 'md:col-start-2',
  3: 'md:col-start-3',
};

const ROW_START_CLASS: Record<1 | 2, string> = {
  1: 'md:row-start-1',
  2: 'md:row-start-2',
};

const COL_SPAN_CLASS: Record<1 | 3, string> = {
  1: 'md:col-span-1',
  3: 'md:col-span-3',
};

const ROW_SPAN_CLASS: Record<1 | 2, string> = {
  1: 'md:row-span-1',
  2: 'md:row-span-2',
};

export const HomeView = React.memo<HomeViewProps>(({
  now,
  layout,
  formFactor = 'standard',
  driverName,
  carBrandLogo = 'none',
  vehicleName,
  telemetry,
  canStatus,
  obdState,
  obdEvents,
  gps,
  osmRoadInfo,
  vehicleSettings,
  audioSettings,
  speedVolumeStatus,
  maintenanceSettings,
  firstAidSettings,
  safetySettings,
  ecoSummary,
  fatigueStatus,
  onMarkRested,
  onResetEco,
  onOpenRoadChecklist,
  language = 'auto',
  tempUnit = 'c',
  backgroundStyle = 'orbit',
  hideBackground = false,
  reduceMotion,
  playLaunchAnimation = false,
  onLaunchAnimationDone,
  startupBriefingDone = false,
  onStartupBriefingDone,
  warmupWidget = null,
  hideBriefingBanner = false,
  tracks,
  currentTrack,
  isPlaying,
  elapsedSec = 0,
  getElapsedSec,
  subscribeElapsed,
  externalMedia = null,
  externalMediaHistory,
  onSkipToExternalQueueItem,
  onClearExternalMediaHistory,
  usingExternalMedia = false,
  activeSource,
  fmFrequency,
  fmPresets,
  isLiked,
  weather,
  weatherLoading,
  weatherError,
  onRefreshWeather,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSeekTrack,
  onToggleLike,
  onSourceChange,
  onSelectTrack,
  onAddAudioFiles,
  onAudioChange,
  readSpectrum,
  readWaveform,
  onOpenFullMedia,
  onOpenFullWeather,
  onOpenWeatherSettings,
  onOpenVehicleView,
  onOpenMaintenance,
  onOpenKit,
  onOpenMaintenanceTarget,
  onOpenWarnings,
  quickMapApp,
  androidApps,
  isDark = false,
  onNavigateScreen,
  onOpenMaps,
  onOpenObd,
  onOpenConnectivity,
  onToggleTheme,
  headUnitShortcuts,
  onLaunchShortcut,
  timeFormat = 'auto',
  onOpenCalendar,
  expandedWidget,
  onToggleExpandWidget,
  onReplaceWidget,
  hardwareModules,
  calendarReminders,
  onUpdatePinnedContacts,
  onUpdateAppsWidgetApps,
  onUpdateVehicleWidgetMetrics,
}) => {
  const [animateLaunchOnMount] = useState<boolean>(() => {
    if (!playLaunchAnimation || reduceMotion) return false;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return false;
    }
    return true;
  });
  const [launchSettled, setLaunchSettled] = useState<boolean>(() => !animateLaunchOnMount);

  useEffect(() => {
    if (!animateLaunchOnMount) return;
    onLaunchAnimationDone?.();
    const timer = window.setTimeout(() => {
      setLaunchSettled(true);
    }, 950);
    return () => window.clearTimeout(timer);
  }, [animateLaunchOnMount, onLaunchAnimationDone]);

  const launchActive = animateLaunchOnMount && !launchSettled && !reduceMotion;

  const defaultPresetSize: WidgetSize =
    layout.homePreset === 'three-columns' ? 'column' : 'compact';
  const baseSizes = (Object.keys(layout.widgetSizes) as WidgetId[]).reduce(
    (acc, widgetId) => {
      const sz = layout.widgetSizes[widgetId];
      acc[widgetId] = sz === 'full' ? defaultPresetSize : sz;
      return acc;
    },
    { ...layout.widgetSizes } as Record<WidgetId, WidgetSize>,
  );
  const effectiveSizes: Record<WidgetId, WidgetSize> = expandedWidget
    ? { ...baseSizes, [expandedWidget]: 'full' }
    : baseSizes;

  const plan = computeHomeGridPlan(layout.homeWidgets, effectiveSizes, layout.homePreset);
  const widgetStyle: HomeWidgetStyle = layout.homeWidgetStyle ?? 'compact';
  const isExpandedStyle = widgetStyle === 'expanded';

  const [pickerTargetId, setPickerTargetId] = useState<WidgetId | null>(null);
  const [pressingWidgetId, setPressingWidgetId] = useState<WidgetId | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
    setPressingWidgetId(null);
  };

  useEffect(() => () => clearLongPressTimer(), []);

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    id: WidgetId,
    size: WidgetSize,
  ) => {
    if (!onReplaceWidget || size === 'full' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('input[type="range"], [role="slider"], [data-widget-longpress-ignore="true"]')
    ) {
      return;
    }

    clearLongPressTimer();
    suppressNextClickRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    setPressingWidgetId(id);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
      setPressingWidgetId(null);
      suppressNextClickRef.current = true;
      try {
        navigator.vibrate?.(16);
      } catch {
        // Ignore unsupported vibration
      }
      setPickerTargetId(id);
    }, 550);
  };

  const handleWidgetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = longPressStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      clearLongPressTimer();
    }
  };

  const handleWidgetClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressNextClickRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    suppressNextClickRef.current = false;
  };

  const handleWidgetContextMenu = (e: React.MouseEvent<HTMLDivElement>, size: WidgetSize) => {
    if (!onReplaceWidget || size === 'full') return;
    e.preventDefault();
  };

  const cycleHandlers = useMemo<Record<WidgetId, () => void>>(
    () => ({
      media: () => onToggleExpandWidget('media'),
      vehicle_tpms: () => onToggleExpandWidget('vehicle_tpms'),
      clock_weather: () => onToggleExpandWidget('clock_weather'),
      speed_trip: () => onToggleExpandWidget('speed_trip'),
      apps: () => onToggleExpandWidget('apps'),
      clock: () => onToggleExpandWidget('clock'),
      weather: () => onToggleExpandWidget('weather'),
      contacts: () => onToggleExpandWidget('contacts'),
      eco: () => onToggleExpandWidget('eco'),
      vehicle_metrics: () => onToggleExpandWidget('vehicle_metrics'),
      calendar: () => onToggleExpandWidget('calendar'),
      engine_warmup: () => onToggleExpandWidget('engine_warmup'),
      maintenance: () => onToggleExpandWidget('maintenance'),
      vehicle_health: () => onToggleExpandWidget('vehicle_health'),
      map: () => onToggleExpandWidget('map'),
    }),
    [onToggleExpandWidget],
  );

  const renderWidget = (id: WidgetId, size: WidgetSize) => {
    const onCycleSize = cycleHandlers[id];

    switch (id) {
      case 'media':
        return (
          <MediaWidget
            size={size}
            widgetStyle={widgetStyle}
            tracks={tracks}
            track={currentTrack}
            isPlaying={isPlaying}
            elapsedSec={elapsedSec}
            getElapsedSec={getElapsedSec}
            subscribeElapsed={subscribeElapsed}
            externalMedia={externalMedia}
            externalMediaHistory={externalMediaHistory}
            onSkipToExternalQueueItem={onSkipToExternalQueueItem}
            onClearExternalMediaHistory={onClearExternalMediaHistory}
            usingExternalMedia={usingExternalMedia}
            activeSource={activeSource}
            fmFrequency={fmFrequency}
            fmPresets={fmPresets}
            audioSettings={audioSettings}
            speedVolumeStatus={speedVolumeStatus}
            isLiked={isLiked}
            reduceMotion={reduceMotion}
            onTogglePlay={onTogglePlay}
            onPrev={onPrevTrack}
            onNext={onNextTrack}
            onSeek={onSeekTrack}
            onToggleLike={onToggleLike}
            onSourceChange={onSourceChange}
            onSelectTrack={onSelectTrack}
            onAddAudioFiles={onAddAudioFiles}
            onAudioChange={onAudioChange}
            readSpectrum={readSpectrum}
            readWaveform={readWaveform}
            onOpenFullMedia={onOpenFullMedia}
            onCycleSize={onCycleSize}
          />
        );
      case 'vehicle_tpms':
        return (
          <VehicleTpmsWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            canStatus={canStatus}
            tpmsUnit={vehicleSettings.tpmsUnit}
            tempUnit={tempUnit}
            vehicleName={vehicleName}
            onOpenVehicleView={onOpenVehicleView}
            onCycleSize={onCycleSize}
          />
        );
      case 'clock_weather':
        return (
          <ClockWeatherWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            gps={gps}
            showMapTile={layout.showMapTile}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            tempUnit={tempUnit}
            reduceMotion={reduceMotion}
            onRefreshWeather={onRefreshWeather}
            onOpenFullWeather={onOpenFullWeather}
            onOpenWeatherSettings={onOpenWeatherSettings}
            onCycleSize={onCycleSize}
          />
        );
      case 'speed_trip':
        return (
          <SpeedTripWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            canStatus={canStatus}
            obdState={obdState}
            gps={gps}
            osmRoadInfo={osmRoadInfo}
            speedUnit={vehicleSettings.speedUnit}
            distanceUnit={vehicleSettings.distanceUnit}
            language={language}
            maintenanceSettings={maintenanceSettings}
            safetySettings={safetySettings}
            ecoSummary={ecoSummary}
            fatigueStatus={fatigueStatus}
            onMarkRested={onMarkRested}
            onCycleSize={onCycleSize}
          />
        );
      case 'apps':
        return (
          <AppsWidget
            size={size}
            widgetStyle={widgetStyle}
            reduceMotion={reduceMotion}
            quickMapApp={quickMapApp}
            widgetApps={layout.appsWidgetApps}
            pinnedAndroidApps={layout.pinnedAndroidApps}
            androidApps={androidApps}
            isDark={isDark}
            onNavigate={onNavigateScreen}
            onOpenMaps={onOpenMaps}
            onOpenObd={onOpenObd}
            onOpenKit={onOpenKit}
            onOpenVehicle={onOpenVehicleView}
            onOpenConnectivity={onOpenConnectivity}
            onToggleTheme={onToggleTheme}
            headUnitShortcuts={headUnitShortcuts}
            onLaunchShortcut={onLaunchShortcut}
            onChangeWidgetApps={onUpdateAppsWidgetApps}
            onCycleSize={onCycleSize}
          />
        );
      case 'clock':
        return (
          <ClockWidget
            size={size}
            widgetStyle={widgetStyle}
            timeFormat={timeFormat}
            reduceMotion={reduceMotion}
            onOpenCalendar={onOpenCalendar}
            onCycleSize={onCycleSize}
          />
        );
      case 'weather':
        return (
          <WeatherWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            gps={gps}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            tempUnit={tempUnit}
            reduceMotion={reduceMotion}
            onRefreshWeather={onRefreshWeather}
            onOpenFullWeather={onOpenFullWeather}
            onOpenWeatherSettings={onOpenWeatherSettings}
            onCycleSize={onCycleSize}
          />
        );
      case 'contacts':
        return (
          <ContactsWidget
            size={size}
            widgetStyle={widgetStyle}
            pinnedContacts={layout.pinnedContacts}
            hardwareModules={hardwareModules}
            onUpdatePinnedContacts={onUpdatePinnedContacts}
            onOpenPhone={onNavigateScreen ? () => onNavigateScreen('phone') : undefined}
            onCycleSize={onCycleSize}
          />
        );
      case 'eco':
        return (
          <EcoWidget
            size={size}
            widgetStyle={widgetStyle}
            ecoSummary={ecoSummary}
            rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
            obdConnected={canStatus.connected || Boolean(obdState?.demo)}
            obdState={obdState}
            speedKmh={telemetry.speedKmh ?? gps.speedKmh}
            speedUnit={vehicleSettings.speedUnit}
            reduceMotion={reduceMotion}
            onResetEco={onResetEco}
            onOpenDetails={onOpenRoadChecklist}
            onCycleSize={onCycleSize}
          />
        );
      case 'vehicle_metrics':
        return (
          <VehicleMetricsWidget
            size={size}
            widgetStyle={widgetStyle}
            metrics={layout.vehicleWidgetMetrics}
            telemetry={telemetry}
            obdState={obdState}
            vehicleSettings={vehicleSettings}
            maintenanceSettings={maintenanceSettings}
            safetySettings={safetySettings}
            tempUnit={tempUnit}
            language={language}
            onUpdateMetrics={onUpdateVehicleWidgetMetrics}
            onCycleSize={onCycleSize}
          />
        );
      case 'calendar':
        return (
          <CalendarWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            language={language}
            maintenanceSettings={maintenanceSettings}
            firstAidSettings={firstAidSettings}
            calendarReminders={calendarReminders}
            onOpenCalendar={onOpenCalendar}
            onCycleSize={onCycleSize}
          />
        );
      case 'engine_warmup':
        return (
          <EngineWarmupCardWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            obdState={obdState}
            tempUnit={tempUnit}
            onCycleSize={onCycleSize}
          />
        );
      case 'maintenance':
        return (
          <MaintenanceCardWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            telemetry={telemetry}
            maintenanceSettings={maintenanceSettings}
            firstAidSettings={firstAidSettings}
            weather={weather}
            distanceUnit={vehicleSettings.distanceUnit}
            speedUnit={vehicleSettings.speedUnit}
            language={language}
            onOpenMaintenance={onOpenMaintenance}
            onOpenTarget={onOpenMaintenanceTarget}
            onCycleSize={onCycleSize}
          />
        );
      case 'vehicle_health':
        return (
          <VehicleHealthWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            obdState={obdState}
            safetySettings={safetySettings}
            tempUnit={tempUnit}
            onOpenObd={onOpenObd}
            onCycleSize={onCycleSize}
          />
        );
      case 'map':
        return (
          <MapWidget
            size={size}
            widgetStyle={widgetStyle}
            gps={gps}
            telemetrySpeedKmh={telemetry.speedKmh}
            speedUnit={vehicleSettings.speedUnit}
            osmRoadInfo={osmRoadInfo}
            isDark={isDark}
            onOpenMaps={onOpenMaps}
            onCycleSize={onCycleSize}
          />
        );
    }
  };

  const isBottomCompactBarOnly =
    !plan.fullWidgetId &&
    layout.homePreset === 'bottom-row' &&
    plan.placed.length > 0 &&
    plan.placed.every((item) => item.rowStart === 2);

  const isUltrawide = formFactor === 'ultrawide';
  const isPortrait = formFactor === 'portrait';
  const hasFullWidget = Boolean(plan.fullWidgetId);

  const isBottomTwoOrOne =
    isBottomCompactBarOnly && !isPortrait && !isUltrawide && plan.placed.length < 3;

  const gridClassName = (() => {
    const gapClass = isUltrawide
      ? 'gap-2.5'
      : isExpandedStyle
        ? 'gap-2.5 lg:gap-3'
        : 'gap-2 lg:gap-2.5';
    if (isPortrait) {
      if (hasFullWidget) {
        return `relative z-10 grid grid-cols-1 h-full ${gapClass}`;
      }
      if (isBottomCompactBarOnly) {
        return `relative z-10 grid grid-cols-2 grid-rows-[minmax(0,1fr)_auto_auto] min-h-full ${gapClass}`;
      }
      return `relative z-10 grid grid-cols-2 auto-rows-min content-start min-h-full ${gapClass}`;
    }
    if (isUltrawide) {
      if (hasFullWidget) {
        return `relative z-10 grid grid-cols-1 grid-rows-1 h-full ${gapClass}`;
      }
      if (isBottomCompactBarOnly) {
        return `relative z-10 grid h-full grid-rows-[auto_minmax(160px,1fr)] ${gapClass}`;
      }
      return `relative z-10 grid h-full ${gapClass}`;
    }
    const desktopColsClass = isBottomTwoOrOne
      ? plan.placed.length === 1
        ? 'md:grid-cols-1'
        : 'md:grid-cols-2'
      : 'md:grid-cols-3';
    return `relative z-10 grid grid-cols-1 ${desktopColsClass} ${
      hasFullWidget ? 'h-full' : 'min-h-full md:h-full'
    } ${gapClass} ${
      isBottomCompactBarOnly
        ? isExpandedStyle
          ? 'md:grid-rows-[minmax(0,1fr)_204px] lg:grid-rows-[minmax(0,1fr)_224px] xl:grid-rows-[minmax(0,1fr)_240px] [@media(max-height:560px)]:md:grid-rows-[minmax(0,1fr)_172px]'
          : 'md:grid-rows-[minmax(0,1fr)_168px] lg:grid-rows-[minmax(0,1fr)_184px] xl:grid-rows-[minmax(0,1fr)_204px] [@media(max-height:560px)]:md:grid-rows-[minmax(0,1fr)_148px]'
        : 'md:grid-rows-2'
    }`;
  })();

  const ultrawideCols = Math.max(1, Math.min(4, plan.placed.length));
  const gridInlineStyle: React.CSSProperties | undefined = (() => {
    if (!isUltrawide || hasFullWidget) return undefined;
    if (isBottomCompactBarOnly) {
      return {
        gridTemplateColumns: `repeat(${ultrawideCols}, minmax(0, 1fr))`,
      };
    }
    if (plan.placed.length <= 4) {
      return {
        gridTemplateColumns: `repeat(${ultrawideCols}, minmax(0, 1fr))`,
        gridTemplateRows: 'minmax(0, 1fr)',
      };
    }
    return {
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
    };
  })();

  const hasEcoCard = Boolean(
    layout.showHomeEco && (safetySettings?.ecoScoreEnabled ?? true) && ecoSummary,
  );

  const getItemLayoutClass = (
    item: (typeof plan.placed)[number],
    idx: number,
    total: number,
  ): string => {
    if (isPortrait) {
      if (hasFullWidget) {
        return 'col-span-1 h-full min-h-0 min-w-0';
      }
      if (item.size === 'column' || total === 1) {
        return 'col-span-2 min-h-[210px] min-w-0';
      }
      if (total === 3 && idx === 0) {
        return 'col-span-2 min-h-[216px] min-w-0';
      }
      const isOrphanLast = total > 3 && total % 2 === 1 && idx === total - 1;
      if (isOrphanLast) {
        return 'col-span-2 min-h-[188px] min-w-0';
      }
      return 'col-span-1 min-h-[184px] min-w-0';
    }
    if (isUltrawide) {
      if (hasFullWidget) {
        return 'min-h-0 min-w-0 h-full';
      }
      if (isBottomCompactBarOnly) {
        return 'row-start-2 min-h-0 min-w-0 h-full';
      }
      return 'min-h-0 min-w-0 h-full';
    }
    if (isBottomTwoOrOne) {
      return 'md:row-start-2 min-h-0 min-w-0 h-full';
    }
    return `min-h-0 min-w-0 h-full ${COL_START_CLASS[item.colStart]} ${COL_SPAN_CLASS[item.colSpan]} ${ROW_START_CLASS[item.rowStart]} ${ROW_SPAN_CLASS[item.rowSpan]}`;
  };

  return (
    <div
      data-home-widget-style={widgetStyle}
      data-form-factor={formFactor}
      className={`relative h-full overflow-y-auto overflow-x-hidden car-scroll select-none touch-pan-y ${
        isPortrait
          ? hasFullWidget
            ? 'overflow-hidden p-2.5'
            : 'p-2.5 pb-4'
          : isUltrawide
            ? 'overflow-hidden p-2.5'
            : `${hasFullWidget ? 'overflow-hidden' : 'md:overflow-hidden md:touch-none'} ${
                isExpandedStyle ? 'p-2.5 lg:p-3' : 'p-2 lg:p-2.5'
              }`
      }`}
    >
      {/* Subtle Automotive Abstract Background */}
      {!hideBackground && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 overflow-hidden select-none text-zinc-900 dark:text-zinc-100 ${
            launchActive ? 'home-bg-launch-in' : ''
          }`}
        >
          <LauncherBackground style={backgroundStyle} variant="home" />
        </div>
      )}

      {/* Adaptive Bento Grid (Standard 3×2 / Ultrawide Panoramic / Portrait Tesla-style) */}
      <div className={gridClassName} style={gridInlineStyle}>
        {isBottomCompactBarOnly && (
          <div
            className={`${
              isPortrait
                ? `col-span-2 flex flex-col ${hideBriefingBanner ? 'justify-center' : 'justify-between'} gap-2 px-1 pt-1 pb-1 min-w-0`
                : isUltrawide
                  ? `col-span-full row-start-1 flex items-center ${hideBriefingBanner ? 'justify-end' : 'justify-between'} gap-3.5 px-2 py-1 min-w-0`
                  : `col-span-full md:row-start-1 flex flex-col ${hideBriefingBanner ? 'justify-center' : 'justify-between'} gap-2 px-1.5 sm:px-2 lg:px-2.5 pt-1 sm:pt-1.5 pb-1.5 sm:pb-2 min-w-0`
            }`}
          >
            {isUltrawide ? (
              <>
                {!hideBriefingBanner && (
                  <div
                    className={`min-w-0 flex-1 ${launchActive ? 'widget-launch-in' : ''}`}
                    style={launchActive ? { animationDelay: '60ms' } : undefined}
                  >
                    <DriverBriefingBanner
                      now={now}
                      driverName={driverName}
                      carBrandLogo={carBrandLogo}
                      telemetry={telemetry}
                      canStatus={canStatus}
                      obdState={obdState}
                      obdEvents={obdEvents}
                      maintenanceSettings={maintenanceSettings}
                      firstAidSettings={firstAidSettings}
                      safetySettings={safetySettings}
                      fatigueStatus={fatigueStatus}
                      weather={weather}
                      weatherLoading={weatherLoading}
                      weatherError={weatherError}
                      reduceMotion={reduceMotion}
                      startupDone={startupBriefingDone}
                      onStartupDone={onStartupBriefingDone}
                      warmupWidget={warmupWidget}
                      onRefreshWeather={onRefreshWeather}
                      onOpenWarnings={onOpenWarnings}
                    />
                  </div>
                )}
                {hasEcoCard && ecoSummary && (
                  <div
                    className={`w-[280px] xl:w-[320px] shrink-0 ${
                      launchActive ? 'widget-launch-in' : ''
                    }`}
                    style={launchActive ? { animationDelay: '85ms' } : undefined}
                  >
                    <HomeEcoWidget
                      ecoSummary={ecoSummary}
                      rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
                      obdConnected={canStatus.connected || Boolean(obdState?.demo)}
                      obdState={obdState}
                      speedKmh={telemetry.speedKmh ?? gps.speedKmh}
                      speedUnit={vehicleSettings.speedUnit}
                      reduceMotion={reduceMotion}
                      onOpenDetails={onOpenRoadChecklist}
                    />
                  </div>
                )}
                <div
                  className={`flex flex-col items-end gap-1 shrink-0 ${
                    launchActive ? 'widget-launch-in' : ''
                  }`}
                  style={launchActive ? { animationDelay: '100ms' } : undefined}
                >
                  <NearestMaintenanceWidget
                    now={now}
                    telemetry={telemetry}
                    maintenanceSettings={maintenanceSettings}
                    firstAidSettings={firstAidSettings}
                    distanceUnit={vehicleSettings.distanceUnit}
                    speedUnit={vehicleSettings.speedUnit}
                    language={language}
                    weather={weather}
                    onOpenMaintenance={onOpenMaintenance}
                    onOpenTarget={onOpenMaintenanceTarget}
                  />
                </div>
              </>
            ) : (
              <>
                <div
                  className={
                    isPortrait
                      ? 'flex flex-col gap-2 min-w-0'
                      : 'grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(240px,320px)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_340px_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_372px_minmax(0,1fr)] items-center gap-2.5 sm:gap-3.5 min-w-0'
                  }
                >
                  {isPortrait ? (
                    <>
                      <div className="flex items-start justify-end gap-2 min-w-0">
                        <div
                          className={`flex flex-col items-end gap-1 min-w-0 shrink-0 ${
                            launchActive ? 'widget-launch-in' : ''
                          }`}
                          style={launchActive ? { animationDelay: '90ms' } : undefined}
                        >
                          <NearestMaintenanceWidget
                            now={now}
                            telemetry={telemetry}
                            maintenanceSettings={maintenanceSettings}
                            firstAidSettings={firstAidSettings}
                            distanceUnit={vehicleSettings.distanceUnit}
                            speedUnit={vehicleSettings.speedUnit}
                            language={language}
                            weather={weather}
                            onOpenMaintenance={onOpenMaintenance}
                            onOpenTarget={onOpenMaintenanceTarget}
                          />
                          <HomeFirstAidWidget
                            now={now}
                            firstAidSettings={firstAidSettings}
                            onOpenKit={onOpenKit}
                            onOpenTarget={onOpenMaintenanceTarget}
                          />
                        </div>
                      </div>
                      {hasEcoCard && ecoSummary && (
                        <div
                          className={`w-full flex justify-center ${
                            launchActive ? 'widget-launch-in' : ''
                          }`}
                          style={launchActive ? { animationDelay: '65ms' } : undefined}
                        >
                          <HomeEcoWidget
                            ecoSummary={ecoSummary}
                            rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
                            obdConnected={canStatus.connected || Boolean(obdState?.demo)}
                            obdState={obdState}
                            speedKmh={telemetry.speedKmh ?? gps.speedKmh}
                            speedUnit={vehicleSettings.speedUnit}
                            reduceMotion={reduceMotion}
                            onOpenDetails={onOpenRoadChecklist}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="hidden md:block" />

                      {hasEcoCard && ecoSummary ? (
                        <div
                          className={`min-w-0 w-full md:justify-self-center flex justify-center ${
                            launchActive ? 'widget-launch-in' : ''
                          }`}
                          style={launchActive ? { animationDelay: '65ms' } : undefined}
                        >
                          <HomeEcoWidget
                            ecoSummary={ecoSummary}
                            rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
                            obdConnected={canStatus.connected || Boolean(obdState?.demo)}
                            obdState={obdState}
                            speedKmh={telemetry.speedKmh ?? gps.speedKmh}
                            speedUnit={vehicleSettings.speedUnit}
                            reduceMotion={reduceMotion}
                            onOpenDetails={onOpenRoadChecklist}
                          />
                        </div>
                      ) : (
                        <div className="hidden md:block" />
                      )}

                      <div
                        className={`flex flex-col items-end gap-1 min-w-0 md:justify-self-end shrink-0 ${
                          launchActive ? 'widget-launch-in' : ''
                        }`}
                        style={launchActive ? { animationDelay: '90ms' } : undefined}
                      >
                        <NearestMaintenanceWidget
                          now={now}
                          telemetry={telemetry}
                          maintenanceSettings={maintenanceSettings}
                          firstAidSettings={firstAidSettings}
                          distanceUnit={vehicleSettings.distanceUnit}
                          speedUnit={vehicleSettings.speedUnit}
                          language={language}
                          weather={weather}
                          onOpenMaintenance={onOpenMaintenance}
                          onOpenTarget={onOpenMaintenanceTarget}
                        />
                        <HomeFirstAidWidget
                          now={now}
                          firstAidSettings={firstAidSettings}
                          onOpenKit={onOpenKit}
                          onOpenTarget={onOpenMaintenanceTarget}
                        />
                      </div>
                    </>
                  )}
                </div>
                {!hideBriefingBanner && (
                  <div
                    className={`min-w-0 ${launchActive ? 'widget-launch-in' : ''}`}
                    style={launchActive ? { animationDelay: '130ms' } : undefined}
                  >
                    <DriverBriefingBanner
                      now={now}
                      driverName={driverName}
                      carBrandLogo={carBrandLogo}
                      telemetry={telemetry}
                      canStatus={canStatus}
                      obdState={obdState}
                      obdEvents={obdEvents}
                      maintenanceSettings={maintenanceSettings}
                      firstAidSettings={firstAidSettings}
                      safetySettings={safetySettings}
                      fatigueStatus={fatigueStatus}
                      weather={weather}
                      weatherLoading={weatherLoading}
                      weatherError={weatherError}
                      reduceMotion={reduceMotion}
                      startupDone={startupBriefingDone}
                      onStartupDone={onStartupBriefingDone}
                      warmupWidget={warmupWidget}
                      onRefreshWeather={onRefreshWeather}
                      onOpenWarnings={onOpenWarnings}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {plan.placed.map((item, idx) => (
          <div
            key={item.id}
            data-widget-slot={item.id}
            onPointerDown={(e) => handleWidgetPointerDown(e, item.id, item.size)}
            onPointerMove={handleWidgetPointerMove}
            onPointerUp={clearLongPressTimer}
            onPointerCancel={clearLongPressTimer}
            onPointerLeave={clearLongPressTimer}
            onClickCapture={handleWidgetClickCapture}
            onContextMenu={(e) => handleWidgetContextMenu(e, item.size)}
            className={`${getItemLayoutClass(item, idx, plan.placed.length)} ${
              launchActive ? 'widget-launch-in' : ''
            } ${pressingWidgetId === item.id ? 'widget-longpress-active' : ''}`}
            style={
              launchActive
                ? { animationDelay: `${(isBottomCompactBarOnly ? 160 : 60) + idx * 75}ms` }
                : undefined
            }
          >
            {renderWidget(item.id, item.size)}
          </div>
        ))}
      </div>

      <WidgetPickerModal
        open={pickerTargetId !== null}
        targetWidgetId={pickerTargetId}
        activeWidgets={plan.placed.map((p) => p.id)}
        onMoveWidget={(targetId, dir) => {
          if (!onReplaceWidget) return;
          const ordered = plan.placed.map((p) => p.id);
          const idx = ordered.indexOf(targetId);
          const nextIdx = idx + dir;
          if (idx === -1 || nextIdx < 0 || nextIdx >= ordered.length) return;
          const neighborId = ordered[nextIdx];
          onReplaceWidget(targetId, neighborId);
        }}
        onClose={() => {
          suppressNextClickRef.current = false;
          setPickerTargetId(null);
        }}
        onSelectWidget={(nextId) => {
          suppressNextClickRef.current = false;
          if (pickerTargetId && onReplaceWidget) {
            onReplaceWidget(pickerTargetId, nextId);
          }
          setPickerTargetId(null);
        }}
      />
    </div>
  );
});
