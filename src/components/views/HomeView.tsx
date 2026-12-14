import React, { useEffect, useMemo, useState } from 'react';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type { WeatherData } from '../../hooks/useWeather';
import type {
  AudioSettings,
  CanBusStatus,
  CarTelemetry,
  EcoScoreSummary,
  FatigueStatus,
  FirstAidSettings,
  GpsReading,
  LanguageCode,
  LauncherLayout,
  MaintenanceSettings,
  MediaSource,
  MediaTrack,
  ObdAlertEvent,
  ObdDiagnosticsState,
  OsmRoadMatch,
  SafetySettings,
  TempUnit,
  TpmsBridgeStatus,
  UiStyle,
  VehicleSettings,
  WidgetId,
  WidgetSize,
} from '../../types/launcher';
import type { ExternalMediaSessionState } from '../../types/nativeBridge';
import { computeHomeGridPlan } from '../../utils/gridLayout';
import { hasTpmsReadings } from '../../utils/tpms';
import { ClockWeatherWidget } from '../widgets/ClockWeatherWidget';
import { DriverBriefingBanner } from '../widgets/DriverBriefingBanner';
import { HomeCompassWidget } from '../widgets/HomeCompassWidget';
import { HomeEcoWidget } from '../widgets/HomeEcoWidget';
import { HomeFirstAidWidget } from '../widgets/HomeFirstAidWidget';
import { HomeTpmsWidget } from '../widgets/HomeTpmsWidget';
import { MediaWidget } from '../widgets/MediaWidget';
import { NearestMaintenanceWidget } from '../widgets/NearestMaintenanceWidget';
import { SpeedTripWidget } from '../widgets/SpeedTripWidget';
import { VehicleTpmsWidget } from '../widgets/VehicleTpmsWidget';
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
  maintenanceSettings?: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  safetySettings?: SafetySettings;
  ecoSummary?: EcoScoreSummary;
  fatigueStatus?: FatigueStatus;
  onMarkRested?: () => void;
  onOpenRoadChecklist?: () => void;
  language?: LanguageCode;
  tempUnit?: TempUnit;
  uiStyle?: UiStyle;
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
  onOpenVehicleView: () => void;
  onOpenTpmsView?: () => void;
  onOpenMaintenance?: () => void;
  onOpenKit?: () => void;
  onOpenMaintenanceTarget?: (target: MaintenanceModalTarget) => void;
  onOpenWarnings?: () => void;
  expandedWidget: WidgetId | null;
  onToggleExpandWidget: (id: WidgetId) => void;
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
  maintenanceSettings,
  firstAidSettings,
  safetySettings,
  ecoSummary,
  fatigueStatus,
  onMarkRested,
  onOpenRoadChecklist,
  language = 'auto',
  tempUnit = 'c',
  uiStyle = 'moondrive',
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
  onOpenVehicleView,
  onOpenTpmsView,
  onOpenMaintenance,
  onOpenKit,
  onOpenMaintenanceTarget,
  onOpenWarnings,
  expandedWidget,
  onToggleExpandWidget,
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

  const cycleHandlers = useMemo<Record<WidgetId, () => void>>(
    () => ({
      media: () => onToggleExpandWidget('media'),
      vehicle_tpms: () => onToggleExpandWidget('vehicle_tpms'),
      clock_weather: () => onToggleExpandWidget('clock_weather'),
      speed_trip: () => onToggleExpandWidget('speed_trip'),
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
            now={now}
            gps={gps}
            showMapTile={layout.showMapTile}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            tempUnit={tempUnit}
            onRefreshWeather={onRefreshWeather}
            onCycleSize={onCycleSize}
          />
        );
      case 'speed_trip':
        return (
          <SpeedTripWidget
            size={size}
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
    }
  };

  const isBottomCompactBarOnly =
    !plan.fullWidgetId &&
    layout.homePreset === 'bottom-row' &&
    plan.placed.length > 0 &&
    plan.placed.every((item) => item.rowStart === 2);

  return (
    <div className="relative h-full p-2 overflow-y-auto md:overflow-hidden car-scroll">
      {/* Subtle Automotive Abstract Background (parallel speed ribbons, telemetry arcs & dot grid) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none text-zinc-900 dark:text-zinc-100 ${
          launchActive ? 'home-bg-launch-in' : ''
        }`}
      >
        {uiStyle === 'apple-tesla' ? (
          <svg
            viewBox="0 0 1280 720"
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full"
          >
            <defs>
              <radialGradient id="atStudioHalo" cx="50%" cy="-6%" r="68%">
                <stop offset="0%" stopColor="var(--accent-color)" stopOpacity="0.16" />
                <stop offset="48%" stopColor="var(--accent-color)" stopOpacity="0.045" />
                <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="atStudioSoftCorner" cx="84%" cy="84%" r="48%">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.055" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="atHorizonStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
                <stop offset="30%" stopColor="currentColor" stopOpacity="0.12" />
                <stop offset="50%" stopColor="var(--accent-color)" stopOpacity="0.28" />
                <stop offset="70%" stopColor="currentColor" stopOpacity="0.12" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Calm Apple Studio overhead light + Tesla cockpit horizon */}
            <rect width="1280" height="720" fill="url(#atStudioHalo)" />
            <rect width="1280" height="720" fill="url(#atStudioSoftCorner)" />

            <ellipse
              cx="640"
              cy="640"
              rx="660"
              ry="180"
              fill="none"
              stroke="url(#atHorizonStroke)"
              strokeWidth="1.25"
            />
            <ellipse
              cx="640"
              cy="668"
              rx="520"
              ry="135"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.06"
              strokeWidth="1"
            />
          </svg>
        ) : (
          <svg
            viewBox="0 0 1280 720"
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full"
          >
            <defs>
              <radialGradient id="homeBgAccentGlow" cx="76%" cy="24%" r="48%">
                <stop offset="0%" stopColor="var(--accent-color)" stopOpacity="0.11" />
                <stop offset="55%" stopColor="var(--accent-color)" stopOpacity="0.03" />
                <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="homeBgNeutralGlow" cx="18%" cy="32%" r="45%">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.045" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </radialGradient>
              <pattern id="homeBgDots" width="22" height="22" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="currentColor" fillOpacity="0.09" />
              </pattern>
              <linearGradient id="homeBgDotFade" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
                <stop offset="55%" stopColor="#ffffff" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
              <mask id="homeBgDotMask">
                <rect width="1280" height="720" fill="url(#homeBgDotFade)" />
              </mask>
            </defs>

            {/* Soft ambient glow & subtle Nothing-inspired dot matrix */}
            <rect width="1280" height="720" fill="url(#homeBgAccentGlow)" />
            <rect width="1280" height="720" fill="url(#homeBgNeutralGlow)" />
            <rect width="1280" height="720" fill="url(#homeBgDots)" mask="url(#homeBgDotMask)" />

            {/* Precision geometric instrument arcs */}
            <g fill="none" stroke="currentColor">
              <circle cx="980" cy="150" r="210" strokeOpacity="0.06" strokeWidth="1" />
              <circle
                cx="980"
                cy="150"
                r="285"
                strokeOpacity="0.055"
                strokeWidth="1"
                strokeDasharray="4 8"
              />
              <circle cx="980" cy="150" r="365" strokeOpacity="0.04" strokeWidth="1" />
              <line x1="980" y1="138" x2="980" y2="162" strokeOpacity="0.1" strokeWidth="1" />
              <line x1="968" y1="150" x2="992" y2="150" strokeOpacity="0.1" strokeWidth="1" />
            </g>

            {/* Flowing parallel aerodynamic contour stripes */}
            <g fill="none">
              <path
                d="M -120 390 C 160 220, 470 430, 810 235 C 1030 108, 1210 155, 1400 70"
                stroke="currentColor"
                strokeOpacity="0.05"
                strokeWidth="1.2"
              />
              <path
                d="M -120 412 C 168 242, 478 452, 818 257 C 1038 130, 1218 177, 1400 92"
                stroke="currentColor"
                strokeOpacity="0.06"
                strokeWidth="1.2"
              />
              <path
                d="M -120 434 C 176 264, 486 474, 826 279 C 1046 152, 1226 199, 1400 114"
                stroke="var(--accent-color)"
                strokeOpacity="0.22"
                strokeWidth="1.5"
              />
              <path
                d="M -120 456 C 184 286, 494 496, 834 301 C 1054 174, 1234 221, 1400 136"
                stroke="currentColor"
                strokeOpacity="0.07"
                strokeWidth="1.2"
              />
              <path
                d="M -120 478 C 192 308, 502 518, 842 323 C 1062 196, 1242 243, 1400 158"
                stroke="currentColor"
                strokeOpacity="0.055"
                strokeWidth="1.2"
              />
              <path
                d="M -120 500 C 200 330, 510 540, 850 345 C 1070 218, 1250 265, 1400 180"
                stroke="currentColor"
                strokeOpacity="0.045"
                strokeWidth="1.1"
              />
              <path
                d="M -120 522 C 208 352, 518 562, 858 367 C 1078 240, 1258 287, 1400 202"
                stroke="var(--accent-color)"
                strokeOpacity="0.11"
                strokeWidth="1.1"
              />
            </g>

            {/* Crisp diagonal speed lines in upper-left open canvas */}
            <g fill="none" stroke="currentColor" strokeOpacity="0.055" strokeWidth="1">
              <line x1="64" y1="78" x2="210" y2="78" />
              <line x1="64" y1="88" x2="152" y2="88" />
              <line x1="64" y1="98" x2="112" y2="98" />
            </g>
          </svg>
        )}
      </div>

      {/* 6-Region (3-Column × 2-Row) Viewport-Locked Bento Grid */}
      <div
        className={`relative z-10 grid grid-cols-1 md:grid-cols-3 gap-2 h-full ${
          isBottomCompactBarOnly
            ? 'md:grid-rows-[minmax(0,1fr)_144px] xl:grid-rows-[minmax(0,1fr)_152px]'
            : 'md:grid-rows-2'
        }`}
      >
        {isBottomCompactBarOnly && (
          <div className="md:col-start-1 md:col-span-3 md:row-start-1 flex flex-col justify-between gap-2 px-1.5 sm:px-2 pt-1 sm:pt-1.5 pb-1.5 sm:pb-2.5 min-w-0">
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
              className={`flex items-end min-w-0 ${launchActive ? 'widget-launch-in' : ''}`}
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
    </div>
  );
});

