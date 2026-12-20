import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type { SpeedVolumeStatus } from '../../utils/speedVolume';
import type { WeatherData } from '../../hooks/useWeather';
import {
  ActiveScreen,
  AudioSettings,
  BackgroundStyle,
  CanBusStatus,
  CarTelemetry,
  EcoScoreSummary,
  FatigueStatus,
  FirstAidSettings,
  GpsReading,
  HardwareModules,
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
  VehicleSettings,
  WidgetId,
  WidgetSize,
} from '../../types/launcher';
import type {
  ExternalMediaSessionState,
  InstalledAndroidApp,
} from '../../types/nativeBridge';
import { computeHomeGridPlan } from '../../utils/gridLayout';
import { hasTpmsReadings } from '../../utils/tpms';
import { LauncherBackground } from '../LauncherBackground';
import { WidgetPickerModal } from '../modals/WidgetPickerModal';
import { AppsWidget } from '../widgets/AppsWidget';
import { ClockWidget } from '../widgets/ClockWidget';
import { ClockWeatherWidget } from '../widgets/ClockWeatherWidget';
import { ContactsWidget } from '../widgets/ContactsWidget';
import { DriverBriefingBanner } from '../widgets/DriverBriefingBanner';
import { HomeCompassWidget } from '../widgets/HomeCompassWidget';
import { HomeEcoWidget } from '../widgets/HomeEcoWidget';
import { HomeFirstAidWidget } from '../widgets/HomeFirstAidWidget';
import { HomeTpmsWidget } from '../widgets/HomeTpmsWidget';
import { MediaWidget } from '../widgets/MediaWidget';
import { NearestMaintenanceWidget } from '../widgets/NearestMaintenanceWidget';
import { SpeedTripWidget } from '../widgets/SpeedTripWidget';
import { VehicleTpmsWidget } from '../widgets/VehicleTpmsWidget';
import { WeatherWidget } from '../widgets/WeatherWidget';
import type { MaintenanceModalTarget } from '../modals/NearestMaintenanceModal';

interface HomeViewProps {
  now: Date;
  layout: LauncherLayout;
  driverName: string;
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
  tracks: MediaTrack[];
  currentTrack: MediaTrack | null;
  isPlaying: boolean;
  elapsedSec?: number;
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  externalMedia?: ExternalMediaSessionState | null;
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
  onToggleTheme?: () => void;
  timeFormat?: TimeFormatMode;
  onOpenCalendar?: () => void;
  expandedWidget: WidgetId | null;
  onToggleExpandWidget: (id: WidgetId) => void;
  onReplaceWidget?: (targetId: WidgetId, nextId: WidgetId) => void;
  hardwareModules?: HardwareModules;
  onUpdatePinnedContacts?: (next: PinnedContactItem[]) => void;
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
  driverName,
  vehicleName,
  telemetry,
  canStatus,
  tpmsStatus,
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
  onOpenRoadChecklist,
  language = 'auto',
  tempUnit = 'c',
  backgroundStyle = 'aero',
  hideBackground = false,
  reduceMotion,
  playLaunchAnimation = false,
  onLaunchAnimationDone,
  startupBriefingDone = false,
  onStartupBriefingDone,
  warmupWidget = null,
  tracks,
  currentTrack,
  isPlaying,
  elapsedSec = 0,
  getElapsedSec,
  subscribeElapsed,
  externalMedia = null,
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
  onOpenTpmsView,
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
  onToggleTheme,
  timeFormat = 'auto',
  onOpenCalendar,
  expandedWidget,
  onToggleExpandWidget,
  onReplaceWidget,
  hardwareModules,
  onUpdatePinnedContacts,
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
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  useEffect(() => () => clearLongPressTimer(), []);

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    id: WidgetId,
    size: WidgetSize,
  ) => {
    if (!onReplaceWidget || size === 'full' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input[type="range"], [role="slider"]')) return;

    clearLongPressTimer();
    suppressNextClickRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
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
            androidApps={androidApps}
            isDark={isDark}
            onNavigate={onNavigateScreen}
            onOpenMaps={onOpenMaps}
            onOpenObd={onOpenObd}
            onOpenKit={onOpenKit}
            onToggleTheme={onToggleTheme}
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
    }
  };

  const isBottomCompactBarOnly =
    !plan.fullWidgetId &&
    layout.homePreset === 'bottom-row' &&
    plan.placed.length > 0 &&
    plan.placed.every((item) => item.rowStart === 2);

  return (
    <div
      data-home-widget-style={widgetStyle}
      className={`relative h-full overflow-y-auto overflow-x-hidden md:overflow-hidden car-scroll select-none touch-pan-y ${
        !plan.fullWidgetId ? 'md:touch-none' : ''
      } ${
        isExpandedStyle ? 'p-2.5' : 'p-2'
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

      {/* 6-Region (3-Column × 2-Row) Viewport-Locked Bento Grid */}
      <div
        className={`relative z-10 grid grid-cols-1 md:grid-cols-3 min-h-full md:h-full ${
          isExpandedStyle ? 'gap-2.5' : 'gap-2'
        } ${
          isBottomCompactBarOnly
            ? isExpandedStyle
              ? 'md:grid-rows-[minmax(0,1fr)_184px] xl:grid-rows-[minmax(0,1fr)_200px]'
              : 'md:grid-rows-[minmax(0,1fr)_144px] xl:grid-rows-[minmax(0,1fr)_152px]'
            : 'md:grid-rows-2'
        }`}
      >
        {isBottomCompactBarOnly && (
          <div
            className={`md:col-start-1 md:col-span-3 md:row-start-1 flex flex-col justify-between gap-2 px-1.5 sm:px-2 pt-1 sm:pt-1.5 pb-1.5 sm:pb-2.5 min-w-0 ${
              backgroundStyle === 'matte-black' ? 'dark text-zinc-100' : ''
            }`}
          >
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2.5 sm:gap-3 min-w-0">
              <div
                className={`min-w-0 md:justify-self-start flex flex-col items-start gap-1 ${
                  launchActive ? 'widget-launch-in' : ''
                }`}
                style={launchActive ? { animationDelay: '40ms' } : undefined}
              >
                {layout.showHomeCompass && (
                  <HomeCompassWidget gps={gps} reduceMotion={reduceMotion} />
                )}
                {layout.showHomeTpms && hasTpmsReadings(telemetry) && (
                  <HomeTpmsWidget
                    telemetry={telemetry}
                    tpmsUnit={vehicleSettings.tpmsUnit}
                    tpmsStatus={tpmsStatus}
                    onOpenDetails={onOpenTpmsView ?? onOpenVehicleView}
                  />
                )}
              </div>

              {layout.showHomeEco && (safetySettings?.ecoScoreEnabled ?? true) && ecoSummary ? (
                <div
                  className={`min-w-0 w-full md:w-[315px] lg:w-[340px] xl:w-[355px] md:justify-self-center flex justify-center ${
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
            </div>
            <div
              className={`min-w-0 ${launchActive ? 'widget-launch-in' : ''}`}
              style={launchActive ? { animationDelay: '130ms' } : undefined}
            >
              <DriverBriefingBanner
                now={now}
                driverName={driverName}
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
            className={`min-h-0 min-w-0 h-full ${COL_START_CLASS[item.colStart]} ${COL_SPAN_CLASS[item.colSpan]} ${ROW_START_CLASS[item.rowStart]} ${ROW_SPAN_CLASS[item.rowSpan]} ${
              launchActive ? 'widget-launch-in' : ''
            }`}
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
