import React from 'react';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type { WeatherData } from '../../hooks/useWeather';
import type {
  AudioSettings,
  CanBusStatus,
  CarTelemetry,
  GpsReading,
  HardwareModules,
  LauncherLayout,
  MediaSource,
  MediaTrack,
  NetworkLiveStatus,
  VehicleSettings,
  WidgetId,
  WidgetSize,
} from '../../types/launcher';
import type { ExternalMediaSessionState } from '../../types/nativeBridge';
import { computeHomeGridPlan, getNextWidgetSize } from '../../utils/gridLayout';
import { ClockWeatherWidget } from '../widgets/ClockWeatherWidget';
import { ConnectivityWidget } from '../widgets/ConnectivityWidget';
import { MediaWidget } from '../widgets/MediaWidget';
import { SpeedTripWidget } from '../widgets/SpeedTripWidget';
import { VehicleTpmsWidget } from '../widgets/VehicleTpmsWidget';

interface HomeViewProps {
  now: Date;
  layout: LauncherLayout;
  vehicleName: string;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  hardware: HardwareModules;
  network: NetworkLiveStatus;
  gps: GpsReading;
  vehicleSettings: VehicleSettings;
  audioSettings: AudioSettings;
  reduceMotion: boolean;
  tracks: MediaTrack[];
  currentTrack: MediaTrack | null;
  isPlaying: boolean;
  elapsedSec: number;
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
  onOpenFullMedia: () => void;
  onOpenVehicleView: () => void;
  onToggleHardware: (
    key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'gpsEnabled'>,
  ) => void;
  onOpenWirelessSettings: () => void;
  onOpenSpeedScreen: () => void;
  onResetTrip: () => void;
  onSetWidgetSize: (id: WidgetId, nextSize: WidgetSize) => void;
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

export const HomeView: React.FC<HomeViewProps> = ({
  now,
  layout,
  vehicleName,
  telemetry,
  canStatus,
  hardware,
  network,
  gps,
  vehicleSettings,
  audioSettings,
  reduceMotion,
  tracks,
  currentTrack,
  isPlaying,
  elapsedSec,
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
  onOpenFullMedia,
  onOpenVehicleView,
  onToggleHardware,
  onOpenWirelessSettings,
  onOpenSpeedScreen,
  onResetTrip,
  onSetWidgetSize,
}) => {
  const plan = computeHomeGridPlan(layout.homeWidgets, layout.widgetSizes);

  const renderWidget = (id: WidgetId, size: WidgetSize) => {
    const onCycleSize = () => onSetWidgetSize(id, getNextWidgetSize(size));

    switch (id) {
      case 'media':
        return (
          <MediaWidget
            size={size}
            tracks={tracks}
            track={currentTrack}
            isPlaying={isPlaying}
            elapsedSec={elapsedSec}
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
            vehicleName={vehicleName}
            onOpenVehicleView={onOpenVehicleView}
            onCycleSize={onCycleSize}
          />
        );
      case 'connectivity':
        return (
          <ConnectivityWidget
            size={size}
            hardware={hardware}
            network={network}
            gps={gps}
            canStatus={canStatus}
            onToggleModule={onToggleHardware}
            onOpenWirelessSettings={onOpenWirelessSettings}
            onOpenVehicleCan={onOpenVehicleView}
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
            gps={gps}
            onOpenVehicleCan={onOpenVehicleView}
            onOpenSpeedScreen={onOpenSpeedScreen}
            onResetTrip={onResetTrip}
            onCycleSize={onCycleSize}
          />
        );
    }
  };

  return (
    <div className="h-full p-2 overflow-y-auto md:overflow-hidden car-scroll">
      {/* 6-Region (3-Column × 2-Row) Viewport-Locked Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 md:grid-rows-2 gap-2 h-full">
        {plan.placed.map((item) => (
          <div
            key={item.id}
            className={`min-h-0 min-w-0 h-full ${COL_START_CLASS[item.colStart]} ${COL_SPAN_CLASS[item.colSpan]} ${ROW_START_CLASS[item.rowStart]} ${ROW_SPAN_CLASS[item.rowSpan]}`}
          >
            {renderWidget(item.id, item.size)}
          </div>
        ))}
      </div>
    </div>
  );
};
