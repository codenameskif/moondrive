import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Car,
  CloudSun,
  Cpu,
  HeartPulse,
  Info,
  Music,
  Palette,
  Shield,
} from 'lucide-react';
import { evaluateTourniquetTimer, summarizeFirstAid } from '../../utils/firstAid';
import { useGitHubUpdate } from '../../hooks/useGitHubUpdate';
import type { CitySearchResult, WeatherData } from '../../hooks/useWeather';
import type {
  BluetoothDevice,
  CanBusStatus,
  HardwareModules,
  LauncherSettings,
  NetworkLiveStatus,
  ObdAlertEvent,
  ObdDiagnosticsState,
  TpmsBridgeStatus,
} from '../../types/launcher';
import type {
  AnrTelemetrySnapshot,
  DeviceFeaturesSnapshot,
  HardwareActionFeedback,
  LauncherStatusSnapshot,
  NativeHardwareActionResult,
  NativeOperationResult,
  NativePermissionKey,
  NativePermissionRequestResult,
  NativePermissionsSnapshot,
  SystemCapabilities,
  SystemEventLogEntry,
} from '../../types/nativeBridge';
import { t, useLang } from '../../utils/i18n';

const SettingsPrimaryTabs = lazy(() =>
  import('./settings/SettingsPrimaryTabs').then((m) => ({ default: m.SettingsPrimaryTabs })),
);
const SettingsSecondaryTabs = lazy(() =>
  import('./settings/SettingsSecondaryTabs').then((m) => ({ default: m.SettingsSecondaryTabs })),
);

export type SettingsCategory =
  | 'view'
  | 'bar'
  | 'wx'
  | 'media'
  | 'maint'
  | 'kit'
  | 'safe'
  | 'system'
  | 'apk';

interface SettingsViewProps {
  settings: LauncherSettings;
  isDark: boolean;
  nightReason: string;
  network: NetworkLiveStatus;
  canStatus: CanBusStatus;
  obdState: ObdDiagnosticsState;
  obdEvents: ObdAlertEvent[];
  savedBtDevices: BluetoothDevice[];
  androidPairedDevices: BluetoothDevice[];
  connectedBtDevices: BluetoothDevice[];
  capabilities: SystemCapabilities;
  deviceFeatures: DeviceFeaturesSnapshot | null;
  launcherStatus: LauncherStatusSnapshot | null;
  systemEvents: SystemEventLogEntry[];
  anrTelemetry?: AnrTelemetrySnapshot | null;
  onClearSystemEvents: () => void;
  onClearAnrReports?: () => void;
  onRefreshSystemDiagnostics: () => void;
  onRequestDefaultLauncher: () => NativeOperationResult;
  permissionsState: NativePermissionsSnapshot | null;
  permissionFeedback?: string | null;
  onRecheckPermissions: () => NativePermissionsSnapshot | null;
  onRequestPermission: (key: NativePermissionKey | string) => NativePermissionRequestResult;
  onRequestAllRuntimePermissions: () => NativePermissionRequestResult;
  onOpenPermissionSettings: (key: NativePermissionKey | string) => boolean;
  isNativeAndroid: boolean;
  hardwareFeedback?: HardwareActionFeedback | null;
  savedCityName: string | null;
  weatherData: WeatherData | null;
  weatherLoading: boolean;
  gpsActive: boolean;
  hasTpmsData?: boolean;
  tpmsStatus?: TpmsBridgeStatus;
  activeCategory?: SettingsCategory;
  onCategoryChange?: (cat: SettingsCategory) => void;
  onSearchCities: (query: string) => Promise<CitySearchResult[]>;
  onSelectCity: (city: CitySearchResult) => void;
  onUseAutoLocation: () => void;
  onRefreshWeather: () => void;
  onRefreshBluetooth: () => BluetoothDevice[] | null;
  onConnectBtDevice: (idOrAddress: string, connect: boolean) => NativeHardwareActionResult;
  onSaveBtDevice: (name: string, type?: BluetoothDevice['type']) => void;
  onRemoveSavedBtDevice: (id: string) => void;
  onToggleHardware: (
    key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'>,
  ) => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onConnectWifiObd?: (addressOrPort?: string) => void;
  onConnectBleTpms?: () => void;
  onDisconnectBleTpms?: () => void;
  onToggleDemoObd: () => void;
  onOpenTelemetryModal: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  onClearObdEvents: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
  onTestDrivingMode: () => void;
}

function getSettingsCats(): { id: SettingsCategory; label: string; icon: React.ReactNode }[] {
  return [
    { id: 'view', label: t('Внешний вид'), icon: <Palette className="w-4 h-4 shrink-0" /> },
    { id: 'bar', label: t('Строка состояния'), icon: <Bell className="w-4 h-4 shrink-0" /> },
    { id: 'wx', label: t('Карта и погода'), icon: <CloudSun className="w-4 h-4 shrink-0" /> },
    { id: 'media', label: t('Музыка'), icon: <Music className="w-4 h-4 shrink-0" /> },
    { id: 'maint', label: t('Обслуживание'), icon: <Car className="w-4 h-4 shrink-0" /> },
    { id: 'kit', label: t('Аптечка и ЧС'), icon: <HeartPulse className="w-4 h-4 shrink-0" /> },
    { id: 'safe', label: t('Безопасность'), icon: <Shield className="w-4 h-4 shrink-0" /> },
    { id: 'system', label: t('Система'), icon: <Cpu className="w-4 h-4 shrink-0" /> },
    { id: 'apk', label: t('О программе'), icon: <Info className="w-4 h-4 shrink-0" /> },
  ];
}

export const SettingsView = React.memo<SettingsViewProps>(({
  settings,
  isDark,
  nightReason,
  network,
  canStatus,
  obdState,
  obdEvents,
  savedBtDevices,
  androidPairedDevices,
  connectedBtDevices,
  capabilities,
  deviceFeatures,
  launcherStatus,
  systemEvents,
  anrTelemetry,
  onClearSystemEvents,
  onClearAnrReports,
  onRefreshSystemDiagnostics,
  onRequestDefaultLauncher,
  permissionsState,
  permissionFeedback,
  onRecheckPermissions,
  onRequestPermission,
  onRequestAllRuntimePermissions,
  onOpenPermissionSettings,
  isNativeAndroid,
  hardwareFeedback,
  savedCityName,
  weatherData,
  weatherLoading,
  gpsActive,
  hasTpmsData,
  tpmsStatus,
  activeCategory,
  onCategoryChange,
  onSearchCities,
  onSelectCity,
  onUseAutoLocation,
  onRefreshWeather,
  onRefreshBluetooth,
  onConnectBtDevice,
  onSaveBtDevice,
  onRemoveSavedBtDevice,
  onToggleHardware,
  onConnectSerialObd,
  onConnectBleObd,
  onConnectWifiObd,
  onConnectBleTpms,
  onDisconnectBleTpms,
  onToggleDemoObd,
  onOpenTelemetryModal,
  onConnectWsCan,
  onDisconnectCan,
  onClearObdEvents,
  onUpdateSettings,
  onResetDefaults,
  onTestDrivingMode,
}) => {
  const lang = useLang();
  const [internalTab, setInternalTab] = useState<SettingsCategory>('view');
  const activeTab = activeCategory ?? internalTab;
  const setActiveTab = useCallback(
    (cat: SettingsCategory) => {
      if (onCategoryChange) onCategoryChange(cat);
      else setInternalTab(cat);
    },
    [onCategoryChange],
  );
  const handleOpenApkDiagnostics = useCallback(() => setActiveTab('apk'), [setActiveTab]);
  const detailScrollRef = useRef<HTMLElement | null>(null);

  const scrollDetailToTop = () => {
    if (detailScrollRef.current) {
      detailScrollRef.current.scrollTop = 0;
    }
  };

  useEffect(() => {
    scrollDetailToTop();
  }, [activeTab]);

  const kitSummary = useMemo(
    () => summarizeFirstAid(settings.firstAidSettings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.firstAidSettings, lang],
  );
  const githubUpdate = useGitHubUpdate(true);

  const kitDotColorFor = (id: SettingsCategory) => {
    if (id === 'apk') {
      return githubUpdate.hasUpdate ? 'bg-emerald-500' : null;
    }
    if (id !== 'kit') return null;
    const tEval = evaluateTourniquetTimer(settings.firstAidSettings?.tourniquetTimer);
    if (kitSummary.critCount > 0 || tEval.overLimit) return 'bg-red-500';
    if (kitSummary.warnCount > 0 || tEval.running) return 'bg-amber-500';
    return null;
  };

  const isPrimaryTab =
    activeTab === 'view' || activeTab === 'bar' || activeTab === 'wx' || activeTab === 'media';

  const settingsCats = useMemo(
    () => getSettingsCats(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  return (
    <div className="h-full p-2 overflow-hidden">
      <div className="h-full grid grid-cols-1 md:grid-cols-[230px_1fr] gap-2">
        {/* Left Navigation Sidebar */}
        <aside className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-2.5 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto car-scroll shrink-0">
          {settingsCats.map((item) => {
            const active = activeTab === item.id;
            const kitDotColor = kitDotColorFor(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-left text-xs sm:text-sm font-medium car-transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-[#333742]'
                }`}
              >
                {item.icon}
                <span className="flex-1 truncate">{item.label}</span>
                {kitDotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${kitDotColor}`} />}
              </button>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <section
          ref={detailScrollRef}
          className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-5 sm:p-6 overflow-y-auto car-scroll"
        >
          <Suspense
            fallback={
              <div className="h-full min-h-[160px] flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
                {t('Загрузка раздела…')}
              </div>
            }
          >
            {isPrimaryTab ? (
              <SettingsPrimaryTabs
                activeTab={activeTab}
                settings={settings}
                isDark={isDark}
                nightReason={nightReason}
                savedCityName={savedCityName}
                weatherData={weatherData}
                weatherLoading={weatherLoading}
                gpsActive={gpsActive}
                permissionsState={permissionsState}
                onRecheckPermissions={onRecheckPermissions}
                onSearchCities={onSearchCities}
                onSelectCity={onSelectCity}
                onUseAutoLocation={onUseAutoLocation}
                onRefreshWeather={onRefreshWeather}
                onUpdateSettings={onUpdateSettings}
                onScrollTop={scrollDetailToTop}
              />
            ) : (
              <SettingsSecondaryTabs
                activeTab={activeTab}
                settings={settings}
                network={network}
                canStatus={canStatus}
                obdState={obdState}
                obdEvents={obdEvents}
                onOpenApkDiagnostics={handleOpenApkDiagnostics}
                savedBtDevices={savedBtDevices}
                androidPairedDevices={androidPairedDevices}
                connectedBtDevices={connectedBtDevices}
                capabilities={capabilities}
                deviceFeatures={deviceFeatures}
                launcherStatus={launcherStatus}
                systemEvents={systemEvents}
                anrTelemetry={anrTelemetry}
                onClearSystemEvents={onClearSystemEvents}
                onClearAnrReports={onClearAnrReports}
                onRefreshSystemDiagnostics={onRefreshSystemDiagnostics}
                onRequestDefaultLauncher={onRequestDefaultLauncher}
                permissionsState={permissionsState}
                permissionFeedback={permissionFeedback}
                onRecheckPermissions={onRecheckPermissions}
                onRequestPermission={onRequestPermission}
                onRequestAllRuntimePermissions={onRequestAllRuntimePermissions}
                onOpenPermissionSettings={onOpenPermissionSettings}
                isNativeAndroid={isNativeAndroid}
                hardwareFeedback={hardwareFeedback}
                onRefreshBluetooth={onRefreshBluetooth}
                onConnectBtDevice={onConnectBtDevice}
                onSaveBtDevice={onSaveBtDevice}
                onRemoveSavedBtDevice={onRemoveSavedBtDevice}
                onToggleHardware={onToggleHardware}
                onConnectSerialObd={onConnectSerialObd}
                onConnectBleObd={onConnectBleObd}
                onConnectWifiObd={onConnectWifiObd}
                tpmsStatus={tpmsStatus}
                hasTpmsData={hasTpmsData}
                onConnectBleTpms={onConnectBleTpms}
                onDisconnectBleTpms={onDisconnectBleTpms}
                onToggleDemoObd={onToggleDemoObd}
                onOpenTelemetryModal={onOpenTelemetryModal}
                onConnectWsCan={onConnectWsCan}
                onDisconnectCan={onDisconnectCan}
                onClearObdEvents={onClearObdEvents}
                onUpdateSettings={onUpdateSettings}
                onResetDefaults={onResetDefaults}
                onTestDrivingMode={onTestDrivingMode}
                githubUpdate={githubUpdate}
              />
            )}
          </Suspense>
        </section>
      </div>
    </div>
  );
});
