import { useCallback, useEffect, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import { ControlCenterModal } from './components/ControlCenterModal';
import { TopStatusBar } from './components/TopStatusBar';
import { WidgetCustomizerModal } from './components/WidgetCustomizerModal';
import { AppsView } from './components/views/AppsView';
import { HomeView } from './components/views/HomeView';
import { MediaView } from './components/views/MediaView';
import { PhoneView } from './components/views/PhoneView';
import { SettingsView, type SettingsCategory } from './components/views/SettingsView';
import { VehicleView } from './components/views/VehicleView';
import { MAX_DOCK_APPS } from './data/dockIcons';
import { useAudioEngine } from './hooks/useAudioEngine';
import { useAutoNightMode } from './hooks/useAutoNightMode';
import { useHeadUnitHardware } from './hooks/useHeadUnitHardware';
import { useLocalSettings } from './hooks/useLocalSettings';
import { useVehicleBridge } from './hooks/useVehicleBridge';
import { useWeather } from './hooks/useWeather';
import { applyWidgetSizeChange } from './utils/gridLayout';
import type {
  ActiveScreen,
  DockIconKey,
  DockItemId,
  HardwareModules,
  ThemeMode,
  WidgetId,
  WidgetSize,
} from './types/launcher';

export default function App() {
  const [now, setNow] = useState<Date>(() => new Date());
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  const [appsUtility, setAppsUtility] = useState<'none' | 'obd' | 'dvr' | 'compass'>('none');
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>('view');
  const [controlCenterOpen, setControlCenterOpen] = useState<boolean>(false);
  const [widgetCustomizerOpen, setWidgetCustomizerOpen] = useState<boolean>(false);
  const [displayOff, setDisplayOff] = useState<boolean>(false);
  const [powerOff, setPowerOff] = useState<boolean>(false);
  const [rebooting, setRebooting] = useState<boolean>(false);

  const {
    settings: profile,
    updateSettings: updateProfile,
    resetDefaults,
  } = useLocalSettings();

  const {
    telemetry,
    canStatus,
    connectWsCan,
    connectSerialObd,
    connectBleObd,
    disconnectCan,
    sendCanCommand,
    resetTrip,
  } = useVehicleBridge();

  const {
    network,
    gps,
    pairedBtDevices,
    setPairedBtDevices,
    pairRealBluetoothDevice,
    ramTotalGb,
    readJsHeapMb,
  } = useHeadUnitHardware(
    profile.hardwareModules.gpsEnabled,
    profile.hardwareModules.airplaneMode,
  );

  const { isDark, reason, currentLux } = useAutoNightMode(
    profile.themeSettings,
    now,
  );

  const weatherState = useWeather(gps, network.online && !profile.hardwareModules.airplaneMode);

  const audio = useAudioEngine(profile.audioSettings, telemetry.speedKmh);

  // Live clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Screen Wake Lock when enabled
  useEffect(() => {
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

  const handleToggleBtDevice = useCallback(
    (id: string) => {
      setPairedBtDevices((prev) =>
        prev.map((d) => (d.id === id ? { ...d, connected: !d.connected } : d)),
      );
    },
    [setPairedBtDevices],
  );

  const handleDockAction = useCallback(
    (id: DockItemId) => {
      switch (id) {
        case 'home':
          setActiveScreen('home');
          break;
        case 'connectivity':
          setControlCenterOpen(true);
          break;
        case 'media':
          setActiveScreen('media');
          break;
        case 'radio':
          audio.setActiveSource('fm');
          setActiveScreen('media');
          break;
        case 'vehicle':
          setActiveScreen('vehicle');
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
        case 'dvr':
          setAppsUtility('dvr');
          setActiveScreen('apps');
          break;
        case 'compass':
          setAppsUtility('compass');
          setActiveScreen('apps');
          break;
        case 'obd':
          setAppsUtility('obd');
          setActiveScreen('apps');
          break;
        case 'navi': {
          const bridge = window.MonoDriveBridge as
            | { openNavigation?: (target: string, lat?: number | null, lon?: number | null) => void }
            | undefined;
          if (bridge?.openNavigation) {
            bridge.openNavigation(profile.mapWeatherSettings.quickMapApp, gps.latitude, gps.longitude);
          } else {
            setAppsUtility('compass');
            setActiveScreen('apps');
          }
          break;
        }
        case 'widgets':
          setWidgetCustomizerOpen(true);
          break;
      }
    },
    [audio, gps.latitude, gps.longitude, profile.mapWeatherSettings.quickMapApp],
  );

  const handleTogglePinDockApp = useCallback(
    (id: DockItemId) => {
      updateProfile((p) => {
        const current = p.launcherLayout.dockApps
          .filter((d): d is DockItemId => d !== 'home')
          .slice(0, MAX_DOCK_APPS);
        if (current.includes(id)) {
          if (current.length <= 1) return p;
          return {
            ...p,
            launcherLayout: {
              ...p.launcherLayout,
              dockApps: current.filter((d) => d !== id),
            },
          };
        }
        if (current.length >= MAX_DOCK_APPS) return p;
        return {
          ...p,
          launcherLayout: {
            ...p.launcherLayout,
            dockApps: [...current, id],
          },
        };
      });
    },
    [updateProfile],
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
    Math.min(0.65, (100 - profile.audioSettings.brightness) / 115),
  );

  return (
    <div className="h-screen w-screen bg-zinc-200 dark:bg-black flex items-center justify-center overflow-hidden">
      <div
        style={resolutionStyle}
        className="relative w-full h-full flex flex-col bg-[#F3F4F6] dark:bg-[#0B0B0D] text-[#111113] dark:text-[#F4F4F6] overflow-hidden shadow-2xl"
      >
        <TopStatusBar
          now={now}
          telemetry={telemetry}
          canStatus={canStatus}
          hardware={profile.hardwareModules}
          network={network}
          isDark={isDark}
          themeMode={profile.themeSettings.mode}
          currentLux={currentLux}
          statusBarSettings={profile.statusBarSettings}
          tempUnit={profile.mapWeatherSettings.tempUnit}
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
              canStatus={canStatus}
              hardware={profile.hardwareModules}
              network={network}
              gps={gps}
              vehicleSettings={profile.vehicleSettings}
              audioSettings={profile.audioSettings}
              reduceMotion={profile.themeSettings.reduceMotion}
              tracks={audio.tracks}
              currentTrack={audio.currentTrack}
              isPlaying={audio.isPlaying}
              elapsedSec={audio.elapsedSec}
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
              onToggleLike={() => {
                if (audio.currentTrack) audio.toggleLike(audio.currentTrack.id);
              }}
              onSourceChange={audio.setActiveSource}
              onSelectTrack={audio.selectTrack}
              onAddAudioFiles={audio.addAudioFiles}
              onAudioChange={(patch) =>
                updateProfile((p) => ({
                  ...p,
                  audioSettings: { ...p.audioSettings, ...patch },
                }))
              }
              readSpectrum={audio.readSpectrum}
              onOpenFullMedia={() => setActiveScreen('media')}
              onOpenVehicleView={() => setActiveScreen('vehicle')}
              onToggleHardware={(k) => handleToggleHardware(k)}
              onOpenWirelessSettings={() => setActiveScreen('settings')}
              onResetTrip={resetTrip}
              onSetWidgetSize={(id: WidgetId, nextSize: WidgetSize) =>
                updateProfile((p) => ({
                  ...p,
                  launcherLayout: applyWidgetSizeChange(p.launcherLayout, id, nextSize),
                }))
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
              fmPresets={audio.fmPresets}
              audioSettings={profile.audioSettings}
              effectiveVolume={audio.effectiveVolume}
              reduceMotion={profile.themeSettings.reduceMotion}
              onTogglePlay={audio.togglePlay}
              onPrev={audio.prevTrack}
              onNext={audio.nextTrack}
              onSeek={audio.setElapsedSec}
              onToggleShuffle={() => audio.setShuffle((s) => !s)}
              onToggleRepeat={() => audio.setRepeat((r) => !r)}
              onToggleLike={audio.toggleLike}
              onSelectTrack={audio.selectTrack}
              onAddAudioFiles={audio.addAudioFiles}
              onSourceChange={audio.setActiveSource}
              onFmChange={audio.setFmFrequency}
              onSaveFmPreset={audio.saveFmPreset}
              onRemoveFmPreset={audio.removeFmPreset}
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
              canStatus={canStatus}
              canWsUrl={profile.canWsUrl}
              vehicleSettings={profile.vehicleSettings}
              onUpdateVehicleSettings={(patch) => {
                sendCanCommand('set_vehicle_settings', patch);
                updateProfile((p) => ({
                  ...p,
                  vehicleSettings: { ...p.vehicleSettings, ...patch },
                }));
              }}
              onUpdateCanWsUrl={(url) =>
                updateProfile((p) => ({
                  ...p,
                  canWsUrl: url,
                }))
              }
              onConnectSerialObd={connectSerialObd}
              onConnectBleObd={connectBleObd}
              onConnectWsCan={connectWsCan}
              onDisconnectCan={disconnectCan}
              onToggleLock={() =>
                sendCanCommand('set_doors_lock', { locked: !(telemetry.doorsLocked ?? false) })
              }
              onToggleTrunk={() =>
                sendCanCommand('set_trunk', { open: !(telemetry.trunkOpen ?? false) })
              }
              onToggleHeadlights={() =>
                sendCanCommand('set_headlights', { on: !(telemetry.headlightsOn ?? false) })
              }
              onCalibrateTpms={() => sendCanCommand('calibrate_tpms')}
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
              canStatus={canStatus}
              gps={gps}
              ramTotalGb={ramTotalGb}
              readJsHeapMb={readJsHeapMb}
              activeUtility={appsUtility}
              onUtilityChange={setAppsUtility}
              dockApps={profile.launcherLayout.dockApps}
              onTogglePinApp={handleTogglePinDockApp}
              onConnectSerialObd={connectSerialObd}
              onConnectBleObd={connectBleObd}
              onNavigate={(screen) => {
                if (screen !== 'apps') setAppsUtility('none');
                setActiveScreen(screen);
              }}
              onOpenControlCenter={() => setControlCenterOpen(true)}
              onOpenWidgets={() => setWidgetCustomizerOpen(true)}
            />
          )}

          {activeScreen === 'settings' && (
            <SettingsView
              settings={profile}
              isDark={isDark}
              nightReason={reason}
              network={network}
              canStatus={canStatus}
              pairedBtDevices={pairedBtDevices}
              savedCityName={weatherState.savedCityName}
              gpsActive={gps.available}
              activeCategory={settingsCategory}
              onCategoryChange={setSettingsCategory}
              onSearchCities={weatherState.searchCities}
              onSelectCity={weatherState.selectCity}
              onUseAutoLocation={weatherState.useAutoLocation}
              onRefreshWeather={weatherState.refreshWeather}
              onPairBluetooth={pairRealBluetoothDevice}
              onToggleBtDevice={handleToggleBtDevice}
              onConnectSerialObd={connectSerialObd}
              onConnectBleObd={connectBleObd}
              onConnectWsCan={connectWsCan}
              onDisconnectCan={disconnectCan}
              onUpdateSettings={updateProfile}
              onResetDefaults={resetDefaults}
              onOpenWidgetCustomizer={() => setWidgetCustomizerOpen(true)}
            />
          )}
        </main>

        <BottomDock
          activeScreen={activeScreen}
          activeUtility={appsUtility}
          dockApps={profile.launcherLayout.dockApps}
          dockIconOverrides={profile.launcherLayout.dockIconOverrides}
          volume={profile.audioSettings.volume}
          onDockAction={handleDockAction}
          onChangeDock={(
            nextApps: DockItemId[],
            nextOverrides?: Partial<Record<DockItemId, DockIconKey>>,
          ) =>
            updateProfile((p) => ({
              ...p,
              launcherLayout: {
                ...p.launcherLayout,
                dockApps: nextApps,
                ...(nextOverrides !== undefined ? { dockIconOverrides: nextOverrides } : {}),
              },
            }))
          }
          onConfigureQuickLaunch={(target) => {
            setSettingsCategory(target === 'media' ? 'media' : 'wx');
            setActiveScreen('settings');
          }}
          onBackHome={() => setActiveScreen('home')}
          onVolumeDelta={handleVolumeDelta}
        />

        {/* Quick Control Center */}
        <ControlCenterModal
          open={controlCenterOpen}
          onClose={() => setControlCenterOpen(false)}
          hardware={profile.hardwareModules}
          network={network}
          ramTotalGb={ramTotalGb}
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
          onReboot={() => {
            const bridge = window.MonoDriveBridge ?? window.AndroidBridge;
            bridge?.reboot?.();
            sendCanCommand('reboot');
            setRebooting(true);
            window.setTimeout(() => {
              window.location.reload();
            }, 900);
          }}
          onPowerOff={() => {
            const bridge = window.MonoDriveBridge ?? window.AndroidBridge;
            bridge?.shutdown?.();
            sendCanCommand('shutdown');
            setPowerOff(true);
          }}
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

        {/* Rebooting Overlay */}
        {rebooting && (
          <div className="absolute inset-0 z-50 bg-black text-white flex flex-col items-center justify-center gap-3">
            <div className="w-9 h-9 rounded-full border-2 border-zinc-700 border-t-[var(--accent-color)] animate-spin" />
            <span className="font-display text-sm tracking-wide text-zinc-300">
              Перезагрузка системы...
            </span>
          </div>
        )}

        {/* Powered Off Overlay */}
        {powerOff && (
          <button
            type="button"
            onClick={() => setPowerOff(false)}
            className="absolute inset-0 z-50 bg-black text-zinc-500 flex flex-col items-center justify-center gap-2 cursor-pointer"
          >
            <span className="text-sm font-medium text-zinc-400">Устройство выключено</span>
            <span className="text-xs text-zinc-600">Коснитесь экрана для включения</span>
          </button>
        )}
      </div>
    </div>
  );
}
