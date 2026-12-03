import { useCallback, useEffect, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import { ControlCenterModal } from './components/ControlCenterModal';
import { TopStatusBar } from './components/TopStatusBar';
import { WidgetCustomizerModal } from './components/WidgetCustomizerModal';
import { AppsView } from './components/views/AppsView';
import { HomeView } from './components/views/HomeView';
import { MediaView } from './components/views/MediaView';
import { PhoneView } from './components/views/PhoneView';
import { SettingsView } from './components/views/SettingsView';
import { VehicleView } from './components/views/VehicleView';
import { INITIAL_TELEMETRY } from './data/defaults';
import { useAudioEngine } from './hooks/useAudioEngine';
import { useAutoNightMode } from './hooks/useAutoNightMode';
import { useLocalSettings } from './hooks/useLocalSettings';
import type {
  ActiveScreen,
  CarTelemetry,
  DriveMode,
  HardwareModules,
  ThemeMode,
} from './types/launcher';

const DRIVE_MODES: DriveMode[] = ['eco', 'comfort', 'sport', 'snow'];

export default function App() {
  const [now, setNow] = useState<Date>(() => new Date());
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  const [controlCenterOpen, setControlCenterOpen] = useState<boolean>(false);
  const [widgetCustomizerOpen, setWidgetCustomizerOpen] = useState<boolean>(false);
  const [displayOff, setDisplayOff] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<CarTelemetry>(INITIAL_TELEMETRY);
  const [driveSimActive, setDriveSimActive] = useState<boolean>(false);

  const {
    settings: profile,
    updateSettings: updateProfile,
    resetDefaults,
  } = useLocalSettings();

  const { isDark, reason, currentLux, sensorAvailable, setSimulatedLux } = useAutoNightMode(
    profile.themeSettings,
    now,
  );

  const audio = useAudioEngine(profile.audioSettings, telemetry.speedKmh);

  // Live clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Optional Drive Simulation tick
  useEffect(() => {
    if (!driveSimActive) return;
    const id = window.setInterval(() => {
      setTelemetry((prev) => {
        const nextSpeed = prev.gear === 'D' ? Math.max(36, Math.min(82, prev.speedKmh + (Math.random() > 0.45 ? 2 : -2))) : 0;
        return {
          ...prev,
          speedKmh: nextSpeed,
          tripKm: Number((prev.tripKm + nextSpeed / 3600).toFixed(2)),
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [driveSimActive]);

  const handleToggleDriveSim = useCallback(() => {
    setDriveSimActive((prev) => {
      const next = !prev;
      setTelemetry((t) => ({
        ...t,
        gear: next ? 'D' : 'P',
        speedKmh: next ? 62 : 0,
      }));
      return next;
    });
  }, []);

  const handleToggleHardware = useCallback(
    (
      key: keyof Pick<
        HardwareModules,
        'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'
      >,
    ) => {
      updateProfile((p) => {
        const nextVal = !p.hardwareModules[key];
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
    },
    [updateProfile],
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

  const handleQuickToggleNight = useCallback(() => {
    updateProfile((p) => ({
      ...p,
      themeSettings: {
        ...p.themeSettings,
        mode: isDark ? 'light' : 'dark',
      },
    }));
  }, [isDark, updateProfile]);

  const handleCycleDriveMode = useCallback(() => {
    updateProfile((p) => {
      const idx = DRIVE_MODES.indexOf(p.vehicleSettings.driveMode);
      return {
        ...p,
        vehicleSettings: {
          ...p.vehicleSettings,
          driveMode: DRIVE_MODES[(idx + 1) % DRIVE_MODES.length],
        },
      };
    });
  }, [updateProfile]);

  const handleCycleSeatHeat = useCallback((side: 'left' | 'right') => {
    setTelemetry((prev) => {
      const key = side === 'left' ? 'seatHeatLeft' : 'seatHeatRight';
      const next = ((prev[key] + 1) % 4) as 0 | 1 | 2 | 3;
      return { ...prev, [key]: next };
    });
  }, []);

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

  const brightnessOverlayOpacity = Math.max(0, Math.min(0.65, (100 - profile.audioSettings.brightness) / 115));

  return (
    <div className="h-screen w-screen bg-zinc-200 dark:bg-black flex items-center justify-center overflow-hidden">
      <div
        style={resolutionStyle}
        className="relative w-full h-full flex flex-col bg-[#F3F4F6] dark:bg-[#0B0B0D] text-[#111113] dark:text-[#F4F4F6] overflow-hidden shadow-2xl"
      >
        <TopStatusBar
          now={now}
          telemetry={telemetry}
          hardware={profile.hardwareModules}
          isDark={isDark}
          themeMode={profile.themeSettings.mode}
          currentLux={currentLux}
          onOpenControlCenter={() => setControlCenterOpen(true)}
          onQuickToggleNight={handleQuickToggleNight}
        />

        <main className="flex-1 min-h-0 overflow-hidden">
          {activeScreen === 'home' && (
            <HomeView
              now={now}
              layout={profile.launcherLayout}
              vehicleName={profile.vehicleName}
              telemetry={telemetry}
              hardware={profile.hardwareModules}
              vehicleSettings={profile.vehicleSettings}
              audioSettings={profile.audioSettings}
              isDark={isDark}
              themeMode={profile.themeSettings.mode}
              currentLux={currentLux}
              reduceMotion={profile.themeSettings.reduceMotion}
              currentTrack={audio.currentTrack}
              isPlaying={audio.isPlaying}
              elapsedSec={audio.elapsedSec}
              activeSource={audio.activeSource}
              fmFrequency={audio.fmFrequency}
              isLiked={audio.likedIds.includes(audio.currentTrack.id)}
              onTogglePlay={audio.togglePlay}
              onPrevTrack={audio.prevTrack}
              onNextTrack={audio.nextTrack}
              onSeekTrack={audio.setElapsedSec}
              onToggleLike={() => audio.toggleLike(audio.currentTrack.id)}
              onSourceChange={audio.setActiveSource}
              onOpenFullMedia={() => setActiveScreen('media')}
              onToggleLock={() =>
                setTelemetry((t) => ({ ...t, doorsLocked: !t.doorsLocked }))
              }
              onToggleTrunk={() =>
                setTelemetry((t) => ({ ...t, trunkOpen: !t.trunkOpen }))
              }
              onToggleHeadlights={() =>
                setTelemetry((t) => ({ ...t, headlightsOn: !t.headlightsOn }))
              }
              onCycleDriveMode={handleCycleDriveMode}
              onOpenVehicleView={() => setActiveScreen('vehicle')}
              onToggleHardware={(k) => handleToggleHardware(k)}
              onOpenWirelessSettings={() => setActiveScreen('settings')}
              onUpdateClimate={(patch) =>
                updateProfile((p) => ({
                  ...p,
                  vehicleSettings: { ...p.vehicleSettings, ...patch },
                }))
              }
              onCycleSeatHeat={handleCycleSeatHeat}
              onQuickToggleNight={handleQuickToggleNight}
              onToggleDriveSim={handleToggleDriveSim}
              onResetTrip={() =>
                setTelemetry((t) => ({ ...t, tripKm: 0, driveMinutes: 0, avgSpeedKmh: 0 }))
              }
            />
          )}

          {activeScreen === 'media' && (
            <MediaView
              tracks={audio.tracks}
              currentTrack={audio.currentTrack}
              trackIndex={audio.trackIndex}
              isPlaying={audio.isPlaying}
              elapsedSec={audio.elapsedSec}
              shuffle={audio.shuffle}
              repeat={audio.repeat}
              likedIds={audio.likedIds}
              activeSource={audio.activeSource}
              fmFrequency={audio.fmFrequency}
              audioSettings={profile.audioSettings}
              effectiveVolume={audio.effectiveVolume}
              soundPreviewActive={audio.soundPreviewActive}
              reduceMotion={profile.themeSettings.reduceMotion}
              onTogglePlay={audio.togglePlay}
              onPrev={audio.prevTrack}
              onNext={audio.nextTrack}
              onSeek={audio.setElapsedSec}
              onToggleShuffle={() => audio.setShuffle((s) => !s)}
              onToggleRepeat={() => audio.setRepeat((r) => !r)}
              onToggleLike={audio.toggleLike}
              onSelectTrack={audio.selectTrack}
              onSourceChange={audio.setActiveSource}
              onFmChange={audio.setFmFrequency}
              onToggleSoundPreview={audio.toggleSoundPreview}
              onAudioChange={(patch) =>
                updateProfile((p) => ({
                  ...p,
                  audioSettings: { ...p.audioSettings, ...patch },
                }))
              }
            />
          )}

          {activeScreen === 'vehicle' && (
            <VehicleView
              vehicleName={profile.vehicleName}
              telemetry={telemetry}
              vehicleSettings={profile.vehicleSettings}
              onUpdateVehicleSettings={(patch) =>
                updateProfile((p) => ({
                  ...p,
                  vehicleSettings: { ...p.vehicleSettings, ...patch },
                }))
              }
              onToggleLock={() =>
                setTelemetry((t) => ({ ...t, doorsLocked: !t.doorsLocked }))
              }
              onToggleTrunk={() =>
                setTelemetry((t) => ({ ...t, trunkOpen: !t.trunkOpen }))
              }
              onToggleHeadlights={() =>
                setTelemetry((t) => ({ ...t, headlightsOn: !t.headlightsOn }))
              }
              onCycleSeatHeat={handleCycleSeatHeat}
              onToggleRecirculation={() =>
                setTelemetry((t) => ({ ...t, recirculation: !t.recirculation }))
              }
              onToggleDefrost={() =>
                setTelemetry((t) => ({ ...t, defrostFront: !t.defrostFront }))
              }
              onCalibrateTpms={() =>
                setTelemetry((t) => ({
                  ...t,
                  tiresBar: {
                    fl: { bar: 2.5, tempC: 23 },
                    fr: { bar: 2.5, tempC: 23 },
                    rl: { bar: 2.5, tempC: 22 },
                    rr: { bar: 2.5, tempC: 22 },
                  },
                }))
              }
            />
          )}

          {activeScreen === 'phone' && (
            <PhoneView
              hardware={profile.hardwareModules}
              onEnableBluetooth={() =>
                updateProfile((p) => ({
                  ...p,
                  hardwareModules: {
                    ...p.hardwareModules,
                    airplaneMode: false,
                    bluetoothEnabled: true,
                  },
                }))
              }
            />
          )}

          {activeScreen === 'apps' && (
            <AppsView
              androidTarget={profile.launcherLayout.androidTarget}
              resolutionPreset={profile.launcherLayout.resolutionPreset}
              telemetry={telemetry}
              onNavigate={setActiveScreen}
              onOpenControlCenter={() => setControlCenterOpen(true)}
              onOpenWidgets={() => setWidgetCustomizerOpen(true)}
            />
          )}

          {activeScreen === 'settings' && (
            <SettingsView
              settings={profile}
              isDark={isDark}
              nightReason={reason}
              currentLux={currentLux}
              sensorAvailable={sensorAvailable}
              onSetSimulatedLux={setSimulatedLux}
              onUpdateSettings={updateProfile}
              onResetDefaults={resetDefaults}
              onOpenWidgetCustomizer={() => setWidgetCustomizerOpen(true)}
            />
          )}
        </main>

        <BottomDock
          activeScreen={activeScreen}
          dockApps={profile.launcherLayout.dockApps}
          volume={profile.audioSettings.volume}
          isPlaying={audio.isPlaying}
          currentTrack={audio.currentTrack}
          onNavigate={setActiveScreen}
          onBackHome={() => setActiveScreen('home')}
          onVolumeDelta={handleVolumeDelta}
          onTogglePlay={audio.togglePlay}
          onOpenControlCenter={() => setControlCenterOpen(true)}
        />

        {/* Quick Control Center */}
        <ControlCenterModal
          open={controlCenterOpen}
          onClose={() => setControlCenterOpen(false)}
          hardware={profile.hardwareModules}
          audio={profile.audioSettings}
          themeMode={profile.themeSettings.mode}
          isDark={isDark}
          currentLux={currentLux}
          onToggleHardware={handleToggleHardware}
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
        />

        {/* Aggregated Widget Customizer */}
        <WidgetCustomizerModal
          open={widgetCustomizerOpen}
          onClose={() => setWidgetCustomizerOpen(false)}
          layout={profile.launcherLayout}
          onChangeLayout={(nextLayout) =>
            updateProfile((p) => ({ ...p, launcherLayout: nextLayout }))
          }
        />

        {/* Hardware Brightness Dimmer Overlay */}
        {brightnessOverlayOpacity > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-black z-40"
            style={{ opacity: brightnessOverlayOpacity }}
          />
        )}

        {/* Display Off / Standby Clock Screensaver */}
        {displayOff && (
          <button
            type="button"
            onClick={() => setDisplayOff(false)}
            className="absolute inset-0 z-50 bg-black text-zinc-200 flex flex-col items-center justify-center gap-2 cursor-pointer"
          >
            <span className="font-mono-tabular text-6xl font-bold tracking-tight">
              {now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className="text-xs text-zinc-500">
              Режим ожидания · Коснитесь экрана для включения
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
