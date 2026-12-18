import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Car,
  CloudSun,
  Cpu,
  Info,
  Palette,
} from 'lucide-react';
import { evaluateTourniquetTimer, summarizeFirstAid } from '../../utils/firstAid';
import { useGitHubUpdate, type UseGitHubUpdateResult } from '../../hooks/useGitHubUpdate';
import type { SpeedVolumeStatus } from '../../utils/speedVolume';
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
  HeadUnitPlatformSnapshot,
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
import { SegmentedSwitch } from '../SegmentedSwitch';
import type { DevicePairingTab } from '../modals/DevicePairingModal';
import { SettingsPrimaryTabs } from './settings/SettingsPrimaryTabs';
import { SettingsSecondaryTabs } from './settings/SettingsSecondaryTabs';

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

export type SettingsTopTab = 'view' | 'wx' | 'maint' | 'system' | 'apk';

export function resolveSettingsTopTab(cat: SettingsCategory): SettingsTopTab {
  switch (cat) {
    case 'view':
    case 'bar':
      return 'view';
    case 'wx':
    case 'media':
      return 'wx';
    case 'maint':
    case 'kit':
    case 'safe':
      return 'maint';
    case 'system':
      return 'system';
    case 'apk':
      return 'apk';
  }
}

export function getSettingsTopCats(): { id: SettingsTopTab; label: string; icon: React.ReactNode }[] {
  return [
    { id: 'view', label: t('Экран и панель'), icon: <Palette className="w-4 h-4 shrink-0" /> },
    { id: 'wx', label: t('Навигация и медиа'), icon: <CloudSun className="w-4 h-4 shrink-0" /> },
    { id: 'maint', label: t('Авто и безопасность'), icon: <Car className="w-4 h-4 shrink-0" /> },
    { id: 'system', label: t('Подключения и ГУ'), icon: <Cpu className="w-4 h-4 shrink-0" /> },
    { id: 'apk', label: t('Система и обновления'), icon: <Info className="w-4 h-4 shrink-0" /> },
  ];
}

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
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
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
  onSetObdAutoReconnect?: (enabled: boolean) => void;
  onTriggerObdReconnect?: () => void;
  onSetTpmsAutoReconnect?: (enabled: boolean) => void;
  onTriggerTpmsReconnect?: () => void;
  onOpenDevicePairing?: (tab?: DevicePairingTab) => void;
  onOpenFirstRunWizard?: () => void;
  onToggleDemoObd: () => void;
  onOpenTelemetryModal: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  onClearObdEvents: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
  onTestDrivingMode: () => void;
  speedVolumeStatus?: SpeedVolumeStatus;
  githubUpdate?: UseGitHubUpdateResult;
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
  headUnitPlatform,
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
  onSetObdAutoReconnect,
  onTriggerObdReconnect,
  onSetTpmsAutoReconnect,
  onTriggerTpmsReconnect,
  onOpenDevicePairing,
  onOpenFirstRunWizard,
  onToggleDemoObd,
  onOpenTelemetryModal,
  onConnectWsCan,
  onDisconnectCan,
  onClearObdEvents,
  onUpdateSettings,
  onResetDefaults,
  onTestDrivingMode,
  speedVolumeStatus,
  githubUpdate: providedGithubUpdate,
}) => {
  const lang = useLang();
  const [internalTab, setInternalTab] = useState<SettingsCategory>('view');
  const activeTab = activeCategory ?? internalTab;
  const activeTopTab = resolveSettingsTopTab(activeTab);

  const setActiveTab = useCallback(
    (cat: SettingsCategory) => {
      if (onCategoryChange) onCategoryChange(cat);
      else setInternalTab(cat);
    },
    [onCategoryChange],
  );
  const handleOpenApkDiagnostics = useCallback(() => setActiveTab('apk'), [setActiveTab]);
  const detailScrollRef = useRef<HTMLElement | null>(null);

  const scrollDetailToTop = useCallback(() => {
    if (detailScrollRef.current) {
      detailScrollRef.current.scrollTop = 0;
    }
  }, []);

  React.useEffect(() => {
    scrollDetailToTop();
  }, [activeTab, scrollDetailToTop]);

  const kitSummary = useMemo(
    () => summarizeFirstAid(settings.firstAidSettings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.firstAidSettings, lang],
  );
  const localGithubUpdate = useGitHubUpdate(!providedGithubUpdate);
  const githubUpdate = providedGithubUpdate ?? localGithubUpdate;

  const dotColorFor = (id: SettingsTopTab) => {
    if (id === 'apk') {
      if (githubUpdate.hasUpdate) return 'bg-emerald-500';
      if (
        isNativeAndroid &&
        permissionsState?.summary &&
        permissionsState.summary.granted < permissionsState.summary.total
      ) {
        return 'bg-amber-500';
      }
      return null;
    }
    if (id !== 'maint') return null;
    const tEval = evaluateTourniquetTimer(settings.firstAidSettings?.tourniquetTimer);
    if (kitSummary.critCount > 0 || tEval.overLimit) return 'bg-red-500';
    if (kitSummary.warnCount > 0 || tEval.running) return 'bg-amber-500';
    return null;
  };

  const isPrimaryTab =
    activeTab === 'view' || activeTab === 'bar' || activeTab === 'wx' || activeTab === 'media';

  const topCats = useMemo(
    () => getSettingsTopCats(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const handleSelectTopTab = (topId: SettingsTopTab) => {
    if (topId === activeTopTab) return;
    setActiveTab(topId);
  };

  return (
    <div className="h-full p-2 overflow-hidden">
      <div className="h-full grid grid-cols-1 md:grid-cols-[minmax(200px,max-content)_1fr] gap-2">
        {/* Left Navigation Sidebar — 5 driving-safe top-level groups */}
        <aside className="md-card p-2 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto car-scroll shrink-0">
          {topCats.map((item, idx) => {
            const active = activeTopTab === item.id;
            const dotColor = dotColorFor(item.id);
            const showDivider = idx === 3;
            return (
              <React.Fragment key={item.id}>
                {showDivider && (
                  <div className="hidden md:block my-1 border-t border-zinc-200/70 dark:border-zinc-700/70" />
                )}
                <button
                  type="button"
                  onClick={() => handleSelectTopTab(item.id)}
                  className={`min-h-[48px] px-3.5 rounded-xl flex items-center gap-2.5 text-left text-xs sm:text-sm font-medium car-transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'md-dock-btn-active'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-[#333742]/80'
                  }`}
                >
                  {item.icon}
                  <span className="flex-1 truncate">{item.label}</span>
                  {dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />}
                </button>
              </React.Fragment>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <section
          ref={detailScrollRef}
          className="md-card p-5 sm:p-6 overflow-y-auto car-scroll space-y-5"
        >
          {activeTopTab === 'view' && (
            <SegmentedSwitch<'view' | 'bar'>
              value={activeTab === 'bar' ? 'bar' : 'view'}
              options={[
                { value: 'view', label: t('Внешний вид') },
                { value: 'bar', label: t('Строка состояния') },
              ]}
              onChange={(sub) => setActiveTab(sub)}
              fullWidth
              size="md"
              ariaLabel={t('Разделы экрана и панели')}
            />
          )}

          {activeTopTab === 'wx' && (
            <SegmentedSwitch<'wx' | 'media'>
              value={activeTab === 'media' ? 'media' : 'wx'}
              options={[
                { value: 'wx', label: t('Карта и погода') },
                { value: 'media', label: t('Музыка') },
              ]}
              onChange={(sub) => setActiveTab(sub)}
              fullWidth
              size="md"
              ariaLabel={t('Разделы навигации и медиа')}
            />
          )}

          {activeTopTab === 'maint' && (
            <SegmentedSwitch<'maint' | 'safe' | 'kit'>
              value={activeTab === 'safe' || activeTab === 'kit' ? activeTab : 'maint'}
              options={[
                { value: 'maint', label: t('Обслуживание') },
                { value: 'safe', label: t('Безопасность') },
                { value: 'kit', label: t('Аптечка и ЧС') },
              ]}
              onChange={(sub) => setActiveTab(sub)}
              fullWidth
              size="md"
              ariaLabel={t('Разделы авто и безопасности')}
            />
          )}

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
              speedVolumeStatus={speedVolumeStatus}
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
              headUnitPlatform={headUnitPlatform}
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
              onSetObdAutoReconnect={onSetObdAutoReconnect}
              onTriggerObdReconnect={onTriggerObdReconnect}
              onSetTpmsAutoReconnect={onSetTpmsAutoReconnect}
              onTriggerTpmsReconnect={onTriggerTpmsReconnect}
              onOpenDevicePairing={onOpenDevicePairing}
              onOpenFirstRunWizard={onOpenFirstRunWizard}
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
        </section>
      </div>
    </div>
  );
});
