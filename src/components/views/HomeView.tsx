import { Workspace, type WorkspaceProps } from '../workspace/Workspace';
import { useContext as useBodyContext } from 'react';
import { BodyAlerts } from '../../hooks/useBody';
import React, { useMemo } from 'react';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type { SpeedVolumeStatus } from '../../utils/speedVolume';
import type { WeatherData } from '../../hooks/useWeather';
import {
  ActiveScreen,
  AudioSettings,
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
import { AppsWidget } from '../widgets/AppsWidget';
import { CalendarWidget } from '../widgets/CalendarWidget';
import { ClockWidget } from '../widgets/ClockWidget';
import { ClockWeatherWidget } from '../widgets/ClockWeatherWidget';
import { ContactsWidget } from '../widgets/ContactsWidget';
import { EcoWidget } from '../widgets/EcoWidget';
import { EngineWarmupCardWidget } from '../widgets/EngineWarmupCardWidget';
import { MaintenanceCardWidget } from '../widgets/MaintenanceCardWidget';
import { MapWidget } from '../widgets/MapWidget';
import { MediaWidget } from '../widgets/MediaWidget';
import { ParkingWidget } from '../widgets/ParkingWidget';
import { SpeedTripWidget } from '../widgets/SpeedTripWidget';
import { VehicleHealthWidget } from '../widgets/VehicleHealthWidget';
import { VehicleMetricsWidget } from '../widgets/VehicleMetricsWidget';
import { VehicleTpmsWidget } from '../widgets/VehicleTpmsWidget';
import { WeatherWidget } from '../widgets/WeatherWidget';
import { AndroidTile } from '../widgets/AndroidTile';
import { collectDetectedProblems } from '../../utils/driverBriefing';
import type { MaintenanceModalTarget } from '../modals/NearestMaintenanceModal';

export interface HomeViewProps {
  workspace?: WorkspaceProps;
  now: Date;
  layout: LauncherLayout;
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
  reduceMotion: boolean;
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
  onLaunchAndroidApp?: (pkg: string) => void;
  timeFormat?: TimeFormatMode;
  onOpenCalendar?: () => void;
  expandedWidget: WidgetId | null;
  onToggleExpandWidget: (id: WidgetId) => void;
  hardwareModules?: HardwareModules;
  calendarReminders?: CalendarReminder[];
  onUpdatePinnedContacts?: (next: PinnedContactItem[]) => void;
  onUpdateAppsWidgetApps?: (next: DockItemId[]) => void;
  onUpdateVehicleWidgetMetrics?: (next: VehicleMetricKey[]) => void;
}
export const HomeView = React.memo<HomeViewProps>((props) => {
  const {
    now,
    layout,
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
    reduceMotion,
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
    onLaunchAndroidApp,
    timeFormat = 'auto',
    onOpenCalendar,
    expandedWidget,
    onToggleExpandWidget,
    hardwareModules,
    calendarReminders,
    onUpdatePinnedContacts,
    onUpdateAppsWidgetApps,
    onUpdateVehicleWidgetMetrics,
  } = props;
  const widgetStyle: HomeWidgetStyle = layout.homeWidgetStyle ?? 'compact';
  const bodyProblems = useBodyContext(BodyAlerts);
  const detectedProblems = useMemo(
    () => [
      ...bodyProblems,
      ...collectDetectedProblems({
        now,
        telemetry,
        canStatus,
        obdState,
        obdEvents,
        maintenanceSettings,
        firstAidSettings,
        safetySettings,
        fatigueStatus,
        weather,
      }),
    ],
    [
      bodyProblems,
      now,
      telemetry,
      canStatus,
      obdState,
      obdEvents,
      maintenanceSettings,
      firstAidSettings,
      safetySettings,
      fatigueStatus,
      weather,
      language,
    ],
  );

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
      android_1: () => onToggleExpandWidget('android_1'),
      android_2: () => onToggleExpandWidget('android_2'),
      android_3: () => onToggleExpandWidget('android_3'),
      parking: () => onToggleExpandWidget('parking'),
    }),
    [onToggleExpandWidget],
  );

  const renderWidget = (id: WidgetId, size: WidgetSize) => {
    const onCycleSize = cycleHandlers[id];

    switch (id) {
      case 'android_1':
      case 'android_2':
      case 'android_3':
        return (
          <AndroidTile
            slot={Number(id.slice(-1))}
            editing={!!props.workspace?.editing}
            full={size === 'full'}
            expand={onCycleSize}
          />
        );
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
            onOpenParking={props.workspace?.editing ? undefined : () => onToggleExpandWidget('parking')}
            tempUnit={tempUnit}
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
            onLaunchAndroidApp={onLaunchAndroidApp}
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
      case 'parking':
        return (
          <ParkingWidget
            size={size}
            widgetStyle={widgetStyle}
            gps={gps}
            osmRoadInfo={osmRoadInfo}
            onOpenMaps={onOpenMaps}
            onCycleSize={onCycleSize}
          />
        );
    }
  };

  if (expandedWidget)
    return (
      <section
        data-cockpit-full="true"
        data-fullscreen-widget={expandedWidget}
        className="relative h-full min-h-0 w-full p-2 overflow-hidden"
      >
        {renderWidget(expandedWidget, 'full')}
      </section>
    );
  return props.workspace ? (
    <Workspace home={props} ctx={props.workspace} renderWidget={renderWidget} alerts={detectedProblems} />
  ) : null;
});
