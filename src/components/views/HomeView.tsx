import React from 'react';
import type {
  AudioSettings,
  CarTelemetry,
  HardwareModules,
  LauncherLayout,
  MediaSource,
  MediaTrack,
  ThemeMode,
  VehicleSettings,
  WidgetId,
} from '../../types/launcher';
import { ClimateWidget } from '../widgets/ClimateWidget';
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
  hardware: HardwareModules;
  vehicleSettings: VehicleSettings;
  audioSettings: AudioSettings;
  isDark: boolean;
  themeMode: ThemeMode;
  currentLux: number;
  reduceMotion: boolean;
  currentTrack: MediaTrack;
  isPlaying: boolean;
  elapsedSec: number;
  activeSource: MediaSource;
  fmFrequency: string;
  isLiked: boolean;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSeekTrack: (sec: number) => void;
  onToggleLike: () => void;
  onSourceChange: (src: MediaSource) => void;
  onOpenFullMedia: () => void;
  onToggleLock: () => void;
  onToggleTrunk: () => void;
  onToggleHeadlights: () => void;
  onCycleDriveMode: () => void;
  onOpenVehicleView: () => void;
  onToggleHardware: (
    key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'gpsEnabled'>,
  ) => void;
  onOpenWirelessSettings: () => void;
  onUpdateClimate: (patch: Partial<VehicleSettings>) => void;
  onCycleSeatHeat: (side: 'left' | 'right') => void;
  onQuickToggleNight: () => void;
  onToggleDriveSim: () => void;
  onResetTrip: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  now,
  layout,
  vehicleName,
  telemetry,
  hardware,
  vehicleSettings,
  isDark,
  themeMode,
  currentLux,
  reduceMotion,
  currentTrack,
  isPlaying,
  elapsedSec,
  activeSource,
  fmFrequency,
  isLiked,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSeekTrack,
  onToggleLike,
  onSourceChange,
  onOpenFullMedia,
  onToggleLock,
  onToggleTrunk,
  onToggleHeadlights,
  onCycleDriveMode,
  onOpenVehicleView,
  onToggleHardware,
  onOpenWirelessSettings,
  onUpdateClimate,
  onCycleSeatHeat,
  onQuickToggleNight,
  onToggleDriveSim,
  onResetTrip,
}) => {
  const renderWidget = (id: WidgetId) => {
    switch (id) {
      case 'media':
        return (
          <MediaWidget
            track={currentTrack}
            isPlaying={isPlaying}
            elapsedSec={elapsedSec}
            activeSource={activeSource}
            fmFrequency={fmFrequency}
            isLiked={isLiked}
            reduceMotion={reduceMotion}
            onTogglePlay={onTogglePlay}
            onPrev={onPrevTrack}
            onNext={onNextTrack}
            onSeek={onSeekTrack}
            onToggleLike={onToggleLike}
            onSourceChange={onSourceChange}
            onOpenFullMedia={onOpenFullMedia}
          />
        );
      case 'vehicle_tpms':
        return (
          <VehicleTpmsWidget
            telemetry={telemetry}
            tpmsUnit={vehicleSettings.tpmsUnit}
            driveMode={vehicleSettings.driveMode}
            vehicleName={vehicleName}
            onToggleLock={onToggleLock}
            onToggleTrunk={onToggleTrunk}
            onToggleHeadlights={onToggleHeadlights}
            onCycleDriveMode={onCycleDriveMode}
            onOpenVehicleView={onOpenVehicleView}
          />
        );
      case 'connectivity':
        return (
          <ConnectivityWidget
            hardware={hardware}
            onToggleModule={onToggleHardware}
            onOpenWirelessSettings={onOpenWirelessSettings}
          />
        );
      case 'climate':
        return (
          <ClimateWidget
            vehicleSettings={vehicleSettings}
            telemetry={telemetry}
            onUpdateClimate={onUpdateClimate}
            onCycleSeatHeat={onCycleSeatHeat}
          />
        );
      case 'clock_weather':
        return (
          <ClockWeatherWidget
            now={now}
            outsideTempC={telemetry.outsideTempC}
            isDark={isDark}
            themeMode={themeMode}
            currentLux={currentLux}
            showMapTile={layout.showMapTile}
            onQuickToggleNight={onQuickToggleNight}
          />
        );
      case 'speed_trip':
        return (
          <SpeedTripWidget
            telemetry={telemetry}
            onToggleDriveSim={onToggleDriveSim}
            onResetTrip={onResetTrip}
          />
        );
    }
  };

  const count = layout.homeWidgets.length;
  const gridClass =
    count <= 2
      ? 'grid-cols-1 md:grid-cols-2 md:grid-rows-1'
      : count <= 3
        ? 'grid-cols-1 md:grid-cols-3 md:grid-rows-1'
        : 'grid-cols-1 md:grid-cols-3 md:grid-rows-2';

  return (
    <div className="h-full p-2 overflow-y-auto md:overflow-hidden car-scroll">
      {/* 3-Column Viewport-Locked Bento Grid */}
      <div className={`grid ${gridClass} gap-2 h-full`}>
        {layout.homeWidgets.map((widgetId) => (
          <div key={widgetId} className="min-h-0 min-w-0 h-full">
            {renderWidget(widgetId)}
          </div>
        ))}
      </div>
    </div>
  );
};
