import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import {
  ArchiveSolid,
  CarSolid,
  CloudSunSolid,
  CpuSolid,
  HandSolid,
  InfoSolid,
  MusicNoteSolid,
  PaletteSolid,
  PanelTopSolid,
  SlidersSolid,
  WifiSolid,
  ZapSolid,
} from '../icons/SolidIcons';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import { useTimedConfirm } from '../../hooks/useTimedConfirm';
import { filterSettingsSearch, type SettingsSearchItem } from '../../utils/settingsSearchIndex';
import { evaluateTourniquetTimer, summarizeFirstAid } from '../../utils/firstAid';
import { evaluateMaintenanceMileageReminders } from '../../utils/maintenance';
import { useGitHubUpdate, type UseGitHubUpdateResult } from '../../hooks/useGitHubUpdate';
import type { DuckingReason, DuckingState } from '../../utils/audioDucking';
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
  InstalledAndroidApp,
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
import { AutomationTab } from './settings/AutomationTab';
import { GesturesTab } from './settings/GesturesTab';
import { SettingsPrimaryTabs } from './settings/SettingsPrimaryTabs';
import { SettingsSecondaryTabs } from './settings/SettingsSecondaryTabs';

export type SettingsCategory =
  | 'view'
  | 'bar'
  | 'wx'
  | 'media'
  | 'gestures'
  | 'automation'
  | 'maint'
  | 'kit'
  | 'safe'
  | 'system'
  | 'connections'
  | 'backup'
  | 'apk'
  | 'about';

export type SettingsTopTab =
  | 'view'
  | 'bar'
  | 'wx'
  | 'media'
  | 'gestures'
  | 'automation'
  | 'maint'
  | 'system'
  | 'connections'
  | 'backup'
  | 'apk'
  | 'about';

export function resolveSettingsTopTab(cat: SettingsCategory): SettingsTopTab {
  switch (cat) {
    case 'view':
      return 'view';
    case 'bar':
      return 'bar';
    case 'wx':
      return 'wx';
    case 'media':
      return 'media';
    case 'gestures':
      return 'gestures';
    case 'automation':
      return 'automation';
    case 'maint':
    case 'kit':
    case 'safe':
      return 'maint';
    case 'system':
      return 'system';
    case 'connections':
      return 'connections';
    case 'backup':
      return 'backup';
    case 'apk':
      return 'apk';
    case 'about':
      return 'about';
  }
}

export type SettingsSidebarGroup = 'interface' | 'control' | 'system';

export function getSettingsTopCats(): {
  id: SettingsTopTab;
  group: SettingsSidebarGroup;
  label: string;
  icon: React.ReactNode;
}[] {
  return [
    { id: 'view', group: 'interface', label: t('Экран'), icon: <PaletteSolid className="w-4 h-4 shrink-0" /> },
    { id: 'bar', group: 'interface', label: t('Строка состояния'), icon: <PanelTopSolid className="w-4 h-4 shrink-0" /> },
    { id: 'wx', group: 'interface', label: t('Карта и погода'), icon: <CloudSunSolid className="w-4 h-4 shrink-0" /> },
    { id: 'media', group: 'interface', label: t('Музыка'), icon: <MusicNoteSolid className="w-4 h-4 shrink-0" /> },
    { id: 'gestures', group: 'control', label: t('Жесты'), icon: <HandSolid className="w-4 h-4 shrink-0" /> },
    { id: 'automation', group: 'control', label: t('Сценарии'), icon: <ZapSolid className="w-4 h-4 shrink-0" /> },
    { id: 'maint', group: 'control', label: t('Авто и безопасность'), icon: <CarSolid className="w-4 h-4 shrink-0" /> },
    { id: 'system', group: 'system', label: t('Основное'), icon: <SlidersSolid className="w-4 h-4 shrink-0" /> },
    { id: 'connections', group: 'system', label: t('Связь и авто'), icon: <WifiSolid className="w-4 h-4 shrink-0" /> },
    { id: 'backup', group: 'system', label: t('Копия и сброс'), icon: <ArchiveSolid className="w-4 h-4 shrink-0" /> },
    { id: 'apk', group: 'system', label: t('Система и обновления'), icon: <CpuSolid className="w-4 h-4 shrink-0" /> },
    { id: 'about', group: 'system', label: t('О программе'), icon: <InfoSolid className="w-4 h-4 shrink-0" /> },
  ];
}

function getSettingsGroupLabel(group: SettingsSidebarGroup): string {
  switch (group) {
    case 'interface':
      return t('Интерфейс');
    case 'control':
      return t('Управление');
    case 'system':
      return t('Система');
  }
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
  demoTripActive?: boolean;
  onToggleDemoTrip?: () => void;
  onOpenTelemetryModal: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  onClearObdEvents: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
  onTestDrivingMode: () => void;
  onPreviewGreeting?: () => void;
  speedVolumeStatus?: SpeedVolumeStatus;
  duckingState?: DuckingState;
  onTestDucking?: (reason: Exclude<DuckingReason, null>) => void;
  onStopDuckingTest?: () => void;
  duckingTestReason?: DuckingReason;
  androidApps?: InstalledAndroidApp[];
  githubUpdate?: UseGitHubUpdateResult;
  onRunAutomationRule?: (ruleId: string) => void;
  automationLastTriggered?: Record<string, number>;
  driveFocusActive?: boolean;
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
  demoTripActive = false,
  onToggleDemoTrip,
  onOpenTelemetryModal,
  onConnectWsCan,
  onDisconnectCan,
  onClearObdEvents,
  onUpdateSettings,
  onResetDefaults,
  onTestDrivingMode,
  onPreviewGreeting,
  speedVolumeStatus,
  duckingState,
  onTestDucking,
  onStopDuckingTest,
  duckingTestReason,
  androidApps,
  githubUpdate: providedGithubUpdate,
  onRunAutomationRule,
  automationLastTriggered,
  driveFocusActive,
}) => {
  const lang = useLang();
  const [internalTab, setInternalTab] = useState<SettingsCategory>('view');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSearchIdx, setActiveSearchIdx] = useState<number>(0);
  const [pendingScrollText, setPendingScrollText] = useState<string | null>(null);
  const [confirmResetSection, setConfirmResetSection] = useTimedConfirm<SettingsCategory>();
  const activeTab = activeCategory ?? internalTab;
  const activeTopTab = resolveSettingsTopTab(activeTab);

  const canResetActiveSection =
    activeTab === 'view' ||
    activeTab === 'bar' ||
    activeTab === 'wx' ||
    activeTab === 'media' ||
    activeTab === 'gestures' ||
    activeTab === 'automation' ||
    activeTab === 'safe' ||
    activeTab === 'maint' ||
    activeTab === 'kit' ||
    activeTab === 'system';

  const handleResetActiveSection = useCallback(() => {
    if (confirmResetSection !== activeTab) {
      setConfirmResetSection(activeTab);
      return;
    }
    setConfirmResetSection(null);
    onUpdateSettings((p) => {
      switch (activeTab) {
        case 'view':
          return {
            ...p,
            carBrandLogo: DEFAULT_SETTINGS.carBrandLogo,
            themeSettings: { ...DEFAULT_SETTINGS.themeSettings },
            launcherLayout: {
              ...p.launcherLayout,
              homePreset: DEFAULT_SETTINGS.launcherLayout.homePreset,
              homeWidgetStyle: DEFAULT_SETTINGS.launcherLayout.homeWidgetStyle,
              resolutionPreset: DEFAULT_SETTINGS.launcherLayout.resolutionPreset,
            },
          };
        case 'bar':
          return {
            ...p,
            statusBarSettings: {
              ...DEFAULT_SETTINGS.statusBarSettings,
              iconOrder: [...DEFAULT_SETTINGS.statusBarSettings.iconOrder],
              hiddenIcons: [...DEFAULT_SETTINGS.statusBarSettings.hiddenIcons],
            },
          };
        case 'wx':
          return {
            ...p,
            mapWeatherSettings: { ...DEFAULT_SETTINGS.mapWeatherSettings },
          };
        case 'media':
          return {
            ...p,
            audioSettings: {
              ...DEFAULT_SETTINGS.audioSettings,
              eqBands: [...DEFAULT_SETTINGS.audioSettings.eqBands] as [number, number, number, number, number],
            },
            mediaSettings: { ...DEFAULT_SETTINGS.mediaSettings },
          };
        case 'gestures':
          return {
            ...p,
            swipeGestures: DEFAULT_SETTINGS.swipeGestures
              ? { ...DEFAULT_SETTINGS.swipeGestures }
              : undefined,
            audioSettings: {
              ...p.audioSettings,
              swipeGesturesEnabled: DEFAULT_SETTINGS.swipeGestures?.enabled ?? true,
            },
          };
        case 'safe':
          return {
            ...p,
            safetySettings: {
              ...DEFAULT_SETTINGS.safetySettings,
              obdThresholds: { ...DEFAULT_SETTINGS.safetySettings.obdThresholds },
            },
          };
        case 'automation':
          return {
            ...p,
            automationSettings: {
              enabled: true,
              rules: (DEFAULT_SETTINGS.automationSettings?.rules ?? []).map((r) => ({
                ...r,
                actions: r.actions.map((a) => ({ ...a })),
              })),
            },
          };
        case 'maint':
          return {
            ...p,
            maintenanceSettings: {
              ...DEFAULT_SETTINGS.maintenanceSettings,
              currentOdoKm: p.maintenanceSettings.currentOdoKm,
              customItems: [...p.maintenanceSettings.customItems],
              log: [...p.maintenanceSettings.log],
            },
          };
        case 'kit':
          return {
            ...p,
            firstAidSettings: {
              ...DEFAULT_SETTINGS.firstAidSettings,
              kitItems: [...p.firstAidSettings.kitItems],
              gearItems: [...p.firstAidSettings.gearItems],
            },
          };
        case 'system':
          return {
            ...p,
            systemSettings: { ...DEFAULT_SETTINGS.systemSettings },
            launcherLayout: {
              ...p.launcherLayout,
              resolutionPreset: DEFAULT_SETTINGS.launcherLayout.resolutionPreset,
            },
          };
        default:
          return p;
      }
    });
  }, [activeTab, confirmResetSection, onUpdateSettings, setConfirmResetSection]);

  const setActiveTab = useCallback(
    (cat: SettingsCategory) => {
      if (onCategoryChange) onCategoryChange(cat);
      else setInternalTab(cat);
    },
    [onCategoryChange],
  );
  const [requestedApkSubTab, setRequestedApkSubTab] = useState<{
    tab: 'permissions' | 'diagnostics';
    nonce: number;
  } | null>(null);
  const handleOpenApkSubTab = useCallback(
    (sub: 'permissions' | 'diagnostics') => {
      setRequestedApkSubTab({ tab: sub, nonce: Date.now() });
      setActiveTab('apk');
    },
    [setActiveTab],
  );
  const handleOpenApkDiagnostics = useCallback(
    () => handleOpenApkSubTab('diagnostics'),
    [handleOpenApkSubTab],
  );
  const detailScrollRef = useRef<HTMLElement | null>(null);

  const scrollDetailToTop = useCallback(() => {
    if (detailScrollRef.current) {
      detailScrollRef.current.scrollTop = 0;
    }
  }, []);

  const highlightTimerRef = useRef<number | null>(null);
  const highlightedElRef = useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (highlightedElRef.current) {
        highlightedElRef.current.classList.remove('md-settings-jump-highlight');
      }
    };
  }, []);

  React.useEffect(() => {
    if (!pendingScrollText) {
      scrollDetailToTop();
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const container = detailScrollRef.current;
      if (!container) return;
      const needle = pendingScrollText.toLowerCase();
      const candidates = container.querySelectorAll('h2, h3, label, div, span');
      for (const el of Array.from(candidates)) {
        const text = el.textContent?.trim().toLowerCase() ?? '';
        if (text && (text === needle || text.startsWith(needle))) {
          const htmlEl = el as HTMLElement;
          if (typeof htmlEl.scrollIntoView === 'function') {
            htmlEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
          if (highlightedElRef.current) {
            highlightedElRef.current.classList.remove('md-settings-jump-highlight');
          }
          const targetBlock = (htmlEl.closest('div, section, button') as HTMLElement | null) ?? htmlEl;
          targetBlock.classList.add('md-settings-jump-highlight');
          highlightedElRef.current = targetBlock;
          if (highlightTimerRef.current !== null) {
            window.clearTimeout(highlightTimerRef.current);
          }
          highlightTimerRef.current = window.setTimeout(() => {
            targetBlock.classList.remove('md-settings-jump-highlight');
            if (highlightedElRef.current === targetBlock) {
              highlightedElRef.current = null;
            }
            highlightTimerRef.current = null;
          }, 1550);
          break;
        }
      }
      setPendingScrollText(null);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTab, pendingScrollText, scrollDetailToTop]);

  const kitSummary = useMemo(
    () => summarizeFirstAid(settings.firstAidSettings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.firstAidSettings, lang],
  );
  const mileageReminders = useMemo(
    () =>
      evaluateMaintenanceMileageReminders({
        odoKm: settings.maintenanceSettings.currentOdoKm,
        maintenanceSettings: settings.maintenanceSettings,
        distanceUnit: settings.vehicleSettings.distanceUnit,
        speedUnit: settings.vehicleSettings.speedUnit,
        language: lang,
      }),
    [
      settings.maintenanceSettings,
      settings.vehicleSettings.distanceUnit,
      settings.vehicleSettings.speedUnit,
      lang,
    ],
  );
  const localGithubUpdate = useGitHubUpdate(
    !providedGithubUpdate && settings.systemSettings.autoCheckUpdates !== false,
    settings,
  );
  const githubUpdate = providedGithubUpdate ?? localGithubUpdate;

  const dotColorFor = (id: SettingsTopTab) => {
    if (id === 'about') {
      return githubUpdate.hasUpdate ? 'bg-emerald-500' : null;
    }
    if (id === 'apk') {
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
    const hasMileageCrit = mileageReminders.some((m) => m.level === 'crit');
    const hasMileageWarn = mileageReminders.some((m) => m.level === 'warn');
    if (kitSummary.critCount > 0 || tEval.overLimit || hasMileageCrit) return 'bg-red-500';
    if (kitSummary.warnCount > 0 || tEval.running || hasMileageWarn) return 'bg-amber-500';
    return null;
  };

  const isPrimaryTab =
    activeTab === 'view' || activeTab === 'bar' || activeTab === 'wx' || activeTab === 'media';

  const topCats = useMemo(
    () => getSettingsTopCats(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const handleSelectTopTab = useCallback(
    (topId: SettingsTopTab) => {
      if (searchQuery) {
        setSearchQuery('');
        setActiveSearchIdx(0);
      }
      if (topId === activeTopTab) return;
      setActiveTab(topId);
    },
    [activeTopTab, searchQuery, setActiveTab],
  );

  const trimmedQuery = searchQuery.trim();
  const searchResults = useMemo(
    () => {
      void lang;
      return trimmedQuery ? filterSettingsSearch(trimmedQuery) : [];
    },
    [trimmedQuery, lang],
  );

  const handleSelectSearchResult = useCallback(
    (item: SettingsSearchItem) => {
      setSearchQuery('');
      setActiveSearchIdx(0);
      setPendingScrollText(t(item.titleKey));
      setActiveTab(item.category);
    },
    [setActiveTab],
  );

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape' && searchQuery) {
        e.preventDefault();
        setSearchQuery('');
        setActiveSearchIdx(0);
        return;
      }
      if (!trimmedQuery || searchResults.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveSearchIdx((prev) => (prev + 1) % searchResults.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveSearchIdx((prev) => (prev - 1 + searchResults.length) % searchResults.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const picked = searchResults[Math.min(activeSearchIdx, searchResults.length - 1)];
        if (picked) handleSelectSearchResult(picked);
      }
    },
    [activeSearchIdx, handleSelectSearchResult, searchQuery, searchResults, trimmedQuery],
  );

  return (
    <div className="vision-settings h-full p-2 flex flex-col overflow-hidden">
      <h1 className="vision-screen-title">{t('Настройки')}</h1>
      <div className="vision-settings-layout flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(208px,max-content)_1fr] gap-2">
        {/* Left Navigation Sidebar — 3 grouped sections across 12 driving-safe categories */}
        <aside className="vision-settings-nav md-card p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto car-scroll shrink-0">
          {topCats.map((item, idx) => {
            const active = activeTopTab === item.id;
            const dotColor = dotColorFor(item.id);
            const prevGroup = idx > 0 ? topCats[idx - 1].group : null;
            const isGroupStart = prevGroup !== item.group;
            return (
              <React.Fragment key={item.id}>
                {isGroupStart && (
                  <>
                    {idx > 0 && (
                      <div className="my-1.5 md:my-2 md:border-t border-l md:border-l-0 border-zinc-200/70 dark:border-zinc-700/70 shrink-0" />
                    )}
                    <div
                      aria-hidden="true"
                      className="hidden md:block px-3 pt-0.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500 select-none"
                    >
                      {getSettingsGroupLabel(item.group)}
                    </div>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => handleSelectTopTab(item.id)}
                  aria-pressed={active}
                  className={`min-h-[46px] px-3.5 rounded-xl flex items-center gap-2.5 text-left text-xs sm:text-sm font-medium car-transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'md-dock-btn-active'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {item.icon}
                  <span className="flex-1 min-w-0 truncate">{item.label}</span>
                  {dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />}
                </button>
              </React.Fragment>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <section
          ref={detailScrollRef}
          className="vision-settings-content md-card p-5 sm:p-6 min-h-0 overflow-y-auto car-scroll space-y-5"
        >
          {/* Global Settings Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveSearchIdx(0);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={t('Поиск по настройкам…')}
              aria-label={t('Поиск по настройкам')}
              className="w-full h-11 pl-10 pr-20 rounded-xl bg-zinc-100/80 dark:bg-[#222222] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:bg-zinc-100 dark:focus:bg-[#282828] [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:appearance-none [&::-ms-clear]:hidden"
            />
            {trimmedQuery.length > 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none text-[11px] font-mono-tabular font-semibold text-zinc-400 dark:text-zinc-500 absolute right-10 top-1/2 -translate-y-1/2"
              >
                {searchResults.length}
              </span>
            )}
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveSearchIdx(0);
                }}
                aria-label={t('Очистить поиск')}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {trimmedQuery ? (
            <div className="space-y-2.5" role="region" aria-label={t('Результаты поиска')}>
              {searchResults.length > 0 ? (
                searchResults.map((item, idx) => {
                  const isHighlighted = idx === Math.min(activeSearchIdx, searchResults.length - 1);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectSearchResult(item)}
                      onMouseEnter={() => setActiveSearchIdx(idx)}
                      className={`w-full min-h-[56px] px-5 py-4 rounded-xl text-left flex items-center justify-between gap-4 cursor-pointer car-transition ${
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-[#2A2F38]'
                          : 'bg-zinc-50 dark:bg-[#222222] hover:bg-zinc-100 dark:hover:bg-[#282828]'
                      }`}
                    >
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {t(item.titleKey)}
                      </span>
                      <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 shrink-0">
                        {t(item.categoryLabelKey)}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="p-6 rounded-xl bg-zinc-50 dark:bg-[#222222] text-center text-sm text-zinc-500 dark:text-zinc-400">
                  {t('Ничего не найдено по запросу «{}»', trimmedQuery)}
                </div>
              )}
            </div>
          ) : (
            <>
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

          <div
            key={`${activeTopTab}:${isPrimaryTab ? '' : activeTab}`}
            className="space-y-5 md-subpanel-spring-in"
          >
          {activeTab === 'gestures' ? (
            <GesturesTab
              settings={settings}
              onUpdateSettings={onUpdateSettings}
            />
          ) : activeTab === 'automation' ? (
            <AutomationTab
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              onRunRuleNow={onRunAutomationRule}
              lastTriggeredMap={automationLastTriggered}
              driveFocusActive={driveFocusActive}
            />
          ) : isPrimaryTab ? (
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
              duckingState={duckingState}
              onTestDucking={onTestDucking}
              onStopDuckingTest={onStopDuckingTest}
              duckingTestReason={duckingTestReason}
              onPreviewGreeting={onPreviewGreeting}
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
              onOpenApkSubTab={handleOpenApkSubTab}
              requestedApkSubTab={requestedApkSubTab}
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
              demoTripActive={demoTripActive}
              onToggleDemoTrip={onToggleDemoTrip}
              onOpenTelemetryModal={onOpenTelemetryModal}
              onConnectWsCan={onConnectWsCan}
              onDisconnectCan={onDisconnectCan}
              onClearObdEvents={onClearObdEvents}
              onUpdateSettings={onUpdateSettings}
              onResetDefaults={onResetDefaults}
              onTestDrivingMode={onTestDrivingMode}
              githubUpdate={githubUpdate}
              androidApps={androidApps}
            />
          )}
          {canResetActiveSection && (
            <div className="pt-4 border-t border-zinc-200/70 dark:border-zinc-700/60 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('Вернуть настройки только этого раздела к значениям по умолчанию')}
              </span>
              <div className="flex items-center gap-2 ml-auto">
                {confirmResetSection === activeTab && (
                  <button
                    type="button"
                    onClick={() => setConfirmResetSection(null)}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    {t('Отмена')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetActiveSection}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer car-transition ${
                    confirmResetSection === activeTab
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.12] text-zinc-700 dark:text-zinc-200'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {confirmResetSection === activeTab
                      ? t('Подтвердить сброс')
                      : t('Сбросить раздел')}
                  </span>
                </button>
              </div>
            </div>
          )}
          </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
});
