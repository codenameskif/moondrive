import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BatteryCharging,
  Bluetooth,
  Cable,
  CheckCircle2,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Gauge,
  Info,
  Loader2,
  Maximize2,
  Minus,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
  Upload,
  Usb,
  Volume2,
  Wifi,
} from 'lucide-react';
import { DEFAULT_OBD_THRESHOLDS, DEFAULT_SETTINGS } from '../../../data/defaults';
import {
  CURRENCY_OPTIONS,
  LANGUAGE_OPTIONS,
  MONTHS_SHORT_RU,
  OBD_THRESHOLD_META,
  TIRE_COUNTRY_RULES,
} from '../../../data/settingsCatalog';
import type {
  BluetoothDevice,
  CanBusStatus,
  CurrencyCode,
  DistanceUnitMode,
  FatigueIntervalMinutes,
  HardwareModules,
  LanguageCode,
  LauncherSettings,
  NetworkLiveStatus,
  ObdAlertEvent,
  ObdDiagnosticsState,
  ObdThresholdKey,
  OsmSpeedToleranceKmh,
  ResolutionPreset,
  SpeedUnitMode,
  TireCountryCode,
  TouchSoundStyle,
  TpmsBridgeStatus,
} from '../../../types/launcher';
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
} from '../../../types/nativeBridge';
import {
  buildDiagnosticFilename,
  buildDiagnosticReportText,
  clearAppErrorLog,
  collectLiveHeadUnitDiagnosticBundle,
  copyDiagnosticText,
  exportAnrReport,
  exportDiagnosticReportFile,
  exportUnifiedHeadUnitBundle,
  getSystemEventTone,
  isSystemEventIssue,
  isValidHttpsTelemetryUrl,
  resolveHeadUnitVendorLabel,
  shareAnrReport,
  shareDiagnosticReport,
  shareUnifiedHeadUnitBundle,
  uploadAnrTelemetry,
  useAppErrorLog,
} from '../../../utils/errorLog';
import {
  applyBackupBundle,
  BACKUP_RESTORED_EVENT,
  buildBackupPayload,
  getAutoBackupMeta,
  parseBackupPayload,
  restoreFromAutoBackup,
  type AutoBackupMetadata,
} from '../../../utils/backup';
import { getAppLocale, t, useLang } from '../../../utils/i18n';
import { getNativeBridge, subscribeNativeEvent } from '../../../utils/nativeBridge';
import {
  convertDistanceValue,
  distanceUnitLabel,
  formatDistanceValue,
  toCanonicalKm,
} from '../../../utils/units';
import {
  evaluateMaintenanceMileageReminders,
  markMaintenanceMileageDone,
} from '../../../utils/maintenance';
import { MaintenancePickerModal } from '../../modals/MaintenancePickerModal';
import { CustomSelect } from '../../CustomSelect';
import { NumericInput } from '../../NumericInput';
import { SegmentedSwitch } from '../../SegmentedSwitch';
import { ToggleSwitch, ToggleTrack } from '../../ToggleSwitch';
import { useTimedConfirm } from '../../../hooks/useTimedConfirm';
import { useGitHubUpdate, type UseGitHubUpdateResult } from '../../../hooks/useGitHubUpdate';
import {
  GITHUB_OWNER,
  GITHUB_RELEASES_PAGE_URL,
  GITHUB_REPO,
  evaluateReleaseTrust,
  formatBytesRu,
  formatCheckedTimeRu,
  formatReleaseDateRu,
  parseReleaseNotesLines,
} from '../../../utils/githubUpdater';
import {
  clearOsmTileCache,
  getOsmCacheStats,
  type OsmCacheStats,
} from '../../../utils/osmRoadData';
import {
  playFatigueReminderBeep,
  playHazardAlertBeep,
  playSpeedLimitBeep,
  playUiClickSound,
} from '../../../utils/soundAlert';
import { FirstAidKitPanel } from './FirstAidKitPanel';

export interface SecondaryTabsProps {
  activeTab: 'maint' | 'kit' | 'safe' | 'system' | 'connections' | 'backup' | 'apk';
  settings: LauncherSettings;
  network: NetworkLiveStatus;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents: ObdAlertEvent[];
  onOpenApkDiagnostics?: () => void;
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
  tpmsStatus?: TpmsBridgeStatus;
  hasTpmsData?: boolean;
  onConnectBleTpms?: () => void;
  onDisconnectBleTpms?: () => void;
  onSetObdAutoReconnect?: (enabled: boolean) => void;
  onTriggerObdReconnect?: () => void;
  onSetTpmsAutoReconnect?: (enabled: boolean) => void;
  onTriggerTpmsReconnect?: () => void;
  onOpenDevicePairing?: (tab?: 'bluetooth' | 'obd' | 'tpms') => void;
  onOpenFirstRunWizard?: () => void;
  onToggleDemoObd: () => void;
  onOpenTelemetryModal: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  onClearObdEvents: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
  onTestDrivingMode: () => void;
  githubUpdate?: UseGitHubUpdateResult;
}

const ToggleCard: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  grouped?: boolean;
}> = ({ label, hint, checked, onChange, grouped = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={`w-full min-h-[56px] flex items-center justify-between gap-4 text-left cursor-pointer car-transition ${
      grouped
        ? 'py-3.5 px-1 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]'
        : 'p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70'
    }`}
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</div>
      {hint && <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{hint}</div>}
    </div>
    <ToggleTrack checked={checked} />
  </button>
);

export const SettingsSecondaryTabs = React.memo<SecondaryTabsProps>(({
  activeTab,
  settings,
  network,
  canStatus,
  obdState,
  obdEvents,
  onOpenApkDiagnostics,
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
  onRefreshBluetooth,
  onConnectBtDevice,
  onSaveBtDevice,
  onRemoveSavedBtDevice,
  onToggleHardware,
  onConnectSerialObd,
  onConnectBleObd,
  onConnectWifiObd,
  tpmsStatus,
  hasTpmsData = false,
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
  githubUpdate,
}) => {
  const lang = useLang();
  const localGithubUpdate = useGitHubUpdate(false);
  const updater = githubUpdate ?? localGithubUpdate;
  const [notesExpanded, setNotesExpanded] = useState<boolean>(false);
  const [logTitle, setLogTitle] = useState<string>('');
  const [logNote, setLogNote] = useState<string>('');
  const [editingThreshold, setEditingThreshold] = useState<ObdThresholdKey | null>(null);
  const [wsUrlInput, setWsUrlInput] = useState<string>(settings.canWsUrl);
  const [obdWifiInput, setObdWifiInput] = useState<string>(
    settings.obdWifiAddress ?? '192.168.0.10:35000',
  );
  const [savedBtInput, setSavedBtInput] = useState<string>('');
  const [btProbeMsg, setBtProbeMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [autoBackupMeta, setAutoBackupMeta] = useState<AutoBackupMetadata>(() =>
    getAutoBackupMeta(),
  );
  const [apkNotice, setApkNotice] = useState<string | null>(null);
  const [diagNotice, setDiagNotice] = useState<string | null>(null);
  const [huDiagNotice, setHuDiagNotice] = useState<string | null>(null);
  const [anrEndpointInput, setAnrEndpointInput] = useState<string>(
    settings.systemSettings.anrTelemetryEndpoint ?? '',
  );
  const [anrNotice, setAnrNotice] = useState<string | null>(null);
  const [anrUploading, setAnrUploading] = useState<boolean>(false);
  const [sysLogFilter, setSysLogFilter] = useState<'all' | 'issues' | 'app' | 'android'>('all');
  const [apkSubTab, setApkSubTab] = useState<'overview' | 'permissions' | 'diagnostics'>('overview');
  const [maintPickerOpen, setMaintPickerOpen] = useState<boolean>(false);
  const [editingSpeedOffset, setEditingSpeedOffset] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useTimedConfirm<string>();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const appLogs = useAppErrorLog();
  const [osmCacheStats, setOsmCacheStats] = useState<OsmCacheStats>(() => getOsmCacheStats());

  useEffect(() => {
    const syncOsmStats = () => setOsmCacheStats(getOsmCacheStats());
    window.addEventListener('moondrive:osm-cache-updated', syncOsmStats);
    return () => window.removeEventListener('moondrive:osm-cache-updated', syncOsmStats);
  }, []);

  useEffect(() => {
    setAutoBackupMeta(getAutoBackupMeta());
  }, [settings.systemSettings.lastBackupAt, settings.systemSettings.autoBackup]);

  useEffect(() => {
    setObdWifiInput(settings.obdWifiAddress ?? '192.168.0.10:35000');
  }, [settings.obdWifiAddress]);

  useEffect(() => {
    setAnrEndpointInput(settings.systemSettings.anrTelemetryEndpoint ?? '');
  }, [settings.systemSettings.anrTelemetryEndpoint]);

  useEffect(() => {
    const onBackupRestored = () => {
      setAutoBackupMeta(getAutoBackupMeta());
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
  }, []);

  useEffect(() => {
    return subscribeNativeEvent('operation', (ev: Event) => {
      const detail = (ev as CustomEvent<NativeOperationResult>).detail;
      if (!detail || typeof detail !== 'object') return;
      const op = detail.operation ?? '';
      const msg = detail.message || detail.reason;
      if (!msg) return;
      if (op.startsWith('connectBluetoothDevice') || op.startsWith('disconnectBluetoothDevice')) {
        setBtProbeMsg(msg);
      } else if (op === 'requestDefaultLauncher') {
        setApkNotice(msg);
      }
    });
  }, []);

  const maint = settings.maintenanceSettings;
  const safety = settings.safetySettings;
  const sys = settings.systemSettings;
  const currencySymbol = t(
    CURRENCY_OPTIONS.find((c) => c.code === maint.currency)?.symbol ?? '₸',
  );

  const buildFullReport = () =>
    buildDiagnosticReportText({
      appLogs,
      systemEvents,
      anrTelemetry,
      settings,
      canStatus,
      obdState,
      obdEvents,
      deviceFeatures,
      capabilities,
      launcherStatus,
      permissionsState,
      headUnitPlatform,
      isNativeAndroid,
    });

  const unifiedBundlePreview = useMemo(() => {
    if (activeTab !== 'apk' || apkSubTab !== 'diagnostics') return null;
    return collectLiveHeadUnitDiagnosticBundle({
      appLogs,
      systemEvents,
      anrTelemetry,
      settings,
      canStatus,
      obdState,
      obdEvents,
      deviceFeatures,
      capabilities,
      launcherStatus,
      permissionsState,
      headUnitPlatform,
      isNativeAndroid,
    });
  }, [
    activeTab,
    apkSubTab,
    appLogs,
    systemEvents,
    anrTelemetry,
    settings,
    canStatus,
    obdState,
    obdEvents,
    deviceFeatures,
    capabilities,
    launcherStatus,
    permissionsState,
    headUnitPlatform,
    isNativeAndroid,
  ]);

  const handleExportUnifiedHuBundle = (format: 'txt' | 'json') => {
    onRefreshSystemDiagnostics();
    const res = exportUnifiedHeadUnitBundle(
      {
        appLogs,
        systemEvents,
        anrTelemetry,
        settings,
        canStatus,
        obdState,
        obdEvents,
        deviceFeatures,
        capabilities,
        launcherStatus,
        permissionsState,
        headUnitPlatform,
        isNativeAndroid,
      },
      format,
    );
    setHuDiagNotice(res.message);
  };

  const handleShareUnifiedHuBundle = async (format: 'txt' | 'json' = 'txt') => {
    onRefreshSystemDiagnostics();
    const res = await shareUnifiedHeadUnitBundle(
      {
        appLogs,
        systemEvents,
        anrTelemetry,
        settings,
        canStatus,
        obdState,
        obdEvents,
        deviceFeatures,
        capabilities,
        launcherStatus,
        permissionsState,
        headUnitPlatform,
        isNativeAndroid,
      },
      format,
    );
    setHuDiagNotice(res.message);
  };

  const handleDownloadDiagnosticLog = () => {
    const report = buildFullReport();
    const res = exportDiagnosticReportFile(report, buildDiagnosticFilename('txt'));
    setDiagNotice(res.message);
  };

  const handleCopyDiagnosticLog = async () => {
    const report = buildFullReport();
    const res = await copyDiagnosticText(report);
    setDiagNotice(res.message);
  };

  const handleShareDiagnosticLog = async () => {
    const report = buildFullReport();
    const res = await shareDiagnosticReport(
      'MoonDrive Diagnostic Log',
      report,
      buildDiagnosticFilename('txt'),
    );
    setDiagNotice(res.message);
  };

  const handleClearAllLogs = () => {
    clearAppErrorLog();
    onClearSystemEvents();
    setDiagNotice(t('Журналы ошибок и событий очищены'));
  };

  const anrInput = {
    anrTelemetry,
    systemEvents,
    appLogs,
    deviceFeatures,
    isNativeAndroid,
  };

  const handleExportAnr = (format: 'json' | 'txt') => {
    const res = exportAnrReport(anrInput, format);
    setAnrNotice(res.message);
  };

  const handleShareAnr = async (format: 'json' | 'txt') => {
    const res = await shareAnrReport(anrInput, format);
    setAnrNotice(res.message);
  };

  const handleSaveAnrEndpoint = () => {
    const trimmed = anrEndpointInput.trim();
    if (trimmed && !isValidHttpsTelemetryUrl(trimmed)) {
      setAnrNotice(t('Укажите корректный HTTPS URL endpoint'));
      return;
    }
    onUpdateSettings((p) => ({
      ...p,
      systemSettings: {
        ...p.systemSettings,
        anrTelemetryEndpoint: trimmed,
        ...(trimmed ? {} : { anrAutoUpload: false }),
      },
    }));
    setAnrNotice(
      trimmed
        ? t('Endpoint телеметрии ANR сохранён')
        : t('Endpoint телеметрии ANR очищен'),
    );
  };

  const handleUploadAnrNow = async () => {
    const target = anrEndpointInput.trim() || (settings.systemSettings.anrTelemetryEndpoint ?? '').trim();
    if (!isValidHttpsTelemetryUrl(target)) {
      setAnrNotice(t('Укажите корректный HTTPS URL endpoint'));
      return;
    }
    if (target !== (settings.systemSettings.anrTelemetryEndpoint ?? '')) {
      onUpdateSettings((p) => ({
        ...p,
        systemSettings: { ...p.systemSettings, anrTelemetryEndpoint: target },
      }));
    }
    setAnrUploading(true);
    try {
      const res = await uploadAnrTelemetry(target, anrInput);
      setAnrNotice(res.message);
      onRefreshSystemDiagnostics();
    } finally {
      setAnrUploading(false);
    }
  };

  const handleClearAnr = () => {
    onClearAnrReports?.();
    setAnrNotice(t('История отчётов ANRWatchdog очищена'));
  };

  const totalIssueCount = useMemo(
    () =>
      appLogs.filter((e) => e.level === 'error' || e.level === 'warn').length +
      systemEvents.filter((e) => isSystemEventIssue(e)).length,
    [appLogs, systemEvents],
  );

  type MergedLogItem = {
    id: string;
    timestamp: number;
    origin: 'app' | 'android';
    badge: string;
    badgeTone: 'ok' | 'warn' | 'err';
    meta: string;
    message: string;
    stack?: string;
    count?: number;
  };

  const mergedLogs = useMemo<MergedLogItem[]>(() => {
    if (activeTab !== 'apk') return [];
    return [
      ...appLogs.map((entry) => ({
        id: entry.id,
        timestamp: entry.timestamp,
        origin: 'app' as const,
        badge: entry.level,
        badgeTone: (
          entry.level === 'error' ? 'err' : entry.level === 'warn' ? 'warn' : 'ok'
        ) as 'ok' | 'warn' | 'err',
        meta: `JS/${entry.source} · ${entry.code}${entry.location ? ` · ${entry.location}` : ''}`,
        message: entry.message,
        stack: entry.stack || entry.componentStack,
        count: entry.count,
      })),
      ...systemEvents.map((ev) => ({
        id: ev.id,
        timestamp: ev.timestamp,
        origin: 'android' as const,
        badge: ev.status,
        badgeTone: getSystemEventTone(ev),
        meta: `Android/${ev.category} · ${ev.code}`,
        message: ev.message,
        stack: typeof ev.details?.stack === 'string' ? ev.details.stack : undefined,
      })),
    ].sort((a, b) => b.timestamp - a.timestamp);
  }, [activeTab, appLogs, systemEvents]);

  const exportSettingsJson = () => {
    try {
      const exportedAt = Date.now();
      const bundle = buildBackupPayload(settings, undefined, exportedAt);
      const payload = JSON.stringify(bundle, null, 2);
      const res = exportDiagnosticReportFile(
        payload,
        `moondrive-backup-${new Date(exportedAt).toISOString().slice(0, 10)}.json`,
      );
      if (res.ok) {
        onUpdateSettings((p) => ({
          ...p,
          systemSettings: { ...p.systemSettings, lastBackupAt: exportedAt },
        }));
        setAutoBackupMeta(getAutoBackupMeta());
      }
      setBackupMsg(res.message);
    } catch {
      setBackupMsg(t('Не удалось экспортировать файл'));
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseBackupPayload(String(reader.result ?? ''));
      if (!parsed.ok) {
        setBackupMsg(parsed.error);
        return;
      }
      applyBackupBundle(parsed, onUpdateSettings);
      setAutoBackupMeta(getAutoBackupMeta());
      setBackupMsg(
        parsed.hasExtras
          ? t('Полная резервная копия восстановлена (настройки, ТО, контакты, радио, BT и чек-лист)')
          : t('Настройки восстановлены из копии (формат v1)'),
      );
    };
    reader.onerror = () => {
      setBackupMsg(t('Не удалось прочитать файл резервной копии'));
    };
    reader.readAsText(file);
  };

  const handleRestoreAutoBackup = () => {
    const res = restoreFromAutoBackup(onUpdateSettings);
    if (!res.ok) {
      setBackupMsg(res.error);
      return;
    }
    setAutoBackupMeta(getAutoBackupMeta());
    setBackupMsg(t('Данные восстановлены из автоматической копии устройства'));
  };

  const handleRefreshAndroidBluetooth = () => {
    const bridge = getNativeBridge();
    if (!bridge) {
      setBtProbeMsg(
        t('В браузере/WebView без Kotlin-модуля системный Bluetooth недоступен. Списки спаренных и подключённых устройств поступают из Android Core.'),
      );
      return;
    }
    const list = onRefreshBluetooth();
    if (list && list.length > 0) {
      const connectedCount = list.filter((d) => d.connected).length;
      setBtProbeMsg(t('Спарено в Android: {}, подключено сейчас: {}', list.length, connectedCount));
    } else {
      setBtProbeMsg(t('В Android нет спаренных Bluetooth-устройств. Откройте настройки BT Android.'));
    }
  };

  const handleBtConnectionClick = (devName: string, idOrAddress: string, connect: boolean) => {
    const res = onConnectBtDevice(idOrAddress, connect);
    if (res.status === 'unavailable' || res.status === 'error') {
      setBtProbeMsg(res.reason || res.message || t('Управление подключением Bluetooth недоступно'));
      return;
    }
    if (res.status === 'rejected') {
      setBtProbeMsg(res.reason || t('Операция для {} отклонена системой', devName));
      return;
    }
    setBtProbeMsg(
      res.message ||
        (connect
          ? t('Запрос подключения к {} отправлен — ожидание подтверждения от Android BT', devName)
          : t('Запрос отключения {} отправлен — ожидание подтверждения от Android BT', devName)),
    );
  };

  if (activeTab === 'maint') {
    const activeRule =
      TIRE_COUNTRY_RULES.find((r) => r.code === maint.tireCountry) ?? TIRE_COUNTRY_RULES[0];
    const vSet = settings.vehicleSettings;
    const lang = settings.systemSettings.language;
    const distLabel = distanceUnitLabel(vSet.distanceUnit, vSet.speedUnit, lang);
    const displayOdo = Math.round(
      convertDistanceValue(maint.currentOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayOilLastOdo = Math.round(
      convertDistanceValue(maint.oilLastOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayServiceLastOdo = Math.round(
      convertDistanceValue(maint.serviceLastOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayOilInterval = Math.round(
      convertDistanceValue(maint.oilIntervalKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayServiceInterval = Math.round(
      convertDistanceValue(maint.serviceIntervalKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const oilLeftKm = maint.oilLastOdoKm + maint.oilIntervalKm - maint.currentOdoKm;
    const serviceLeftKm = maint.serviceLastOdoKm + maint.serviceIntervalKm - maint.currentOdoKm;
    const minIntervalDisplay = Math.max(
      500,
      Math.round(convertDistanceValue(1000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 1000),
    );
    const maxOdoDisplay = Math.round(
      convertDistanceValue(2_000_000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 2_000_000,
    );
    const maxOilDisplay = Math.round(
      convertDistanceValue(50_000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 50_000,
    );
    const maxServiceDisplay = Math.round(
      convertDistanceValue(100_000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 100_000,
    );

    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Обслуживание')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Компас и TPMS на главном экране, пробег, интервалы ТО, единицы измерения, топливо, сезонная резина и журнал обслуживания')}
          </p>
        </div>

        {/* Виджеты главного экрана */}
        <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
          <ToggleCard
            grouped
            label={t('Компас на главном экране')}
            hint={t('Всегда показывает стороны света и курс в левом верхнем углу')}
            checked={settings.launcherLayout.showHomeCompass}
            onChange={(showHomeCompass) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeCompass },
              }))
            }
          />
          <ToggleCard
            grouped
            label={t('Давление в шинах (TPMS)')}
            hint={
              hasTpmsData
                ? t('Данные TPMS поступают — виджет отображается на главном экране')
                : t('Отображается автоматически на главном экране, когда поступают данные из OBD-II или Bluetooth')
            }
            checked={settings.launcherLayout.showHomeTpms}
            onChange={(showHomeTpms) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeTpms },
              }))
            }
          />
          <ToggleCard
            grouped
            label={t('Обслуживание на главном экране')}
            hint={t('В верхнем виджете показывается ближайший по срочности параметр (масло, ТО, резина, другое).')}
            checked={maint.showOnHome}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, showOnHome: v },
              }))
            }
          />
          <ToggleCard
            grouped
            label={t('Автопробег и напоминания по ТО')}
            hint={t('Автоматически обновляет одометр по данным OBD-II или пройденной дистанции и отслеживает сроки по пробегу')}
            checked={maint.autoSyncOdometer ?? false}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, autoSyncOdometer: v },
              }))
            }
          />
        </div>

        {/* Автоматические напоминания по пробегу */}
        {(() => {
          const reminders = evaluateMaintenanceMileageReminders({
            odoKm: maint.currentOdoKm,
            maintenanceSettings: maint,
            distanceUnit: vSet.distanceUnit,
            speedUnit: vSet.speedUnit,
            language: lang,
          });
          return (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                  {t('Напоминания по пробегу')}
                </div>
                <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
                  {t('Одометр: {}', formatDistanceValue(maint.currentOdoKm, vSet.distanceUnit, vSet.speedUnit, lang))}
                </div>
              </div>
              <div className="space-y-2">
                {reminders.map((item) => {
                  const pctBar = Math.min(100, Math.max(0, item.progressPct));
                  const barColor =
                    item.level === 'crit'
                      ? 'bg-red-500'
                      : item.level === 'warn'
                        ? 'bg-amber-500'
                        : item.level === 'info'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500';
                  const textTone =
                    item.level === 'crit'
                      ? 'text-red-500'
                      : item.level === 'warn'
                        ? 'text-amber-500'
                        : 'text-zinc-500 dark:text-zinc-400';
                  return (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg bg-white/80 dark:bg-[#2A2D36]/80 border border-zinc-200/80 dark:border-zinc-700/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {item.title}
                          </div>
                          <div className={`text-[11px] font-mono-tabular ${textTone}`}>
                            {item.detail} · {t('на {}', formatDistanceValue(item.dueOdoKm, vSet.distanceUnit, vSet.speedUnit, lang))}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings((p) => ({
                              ...p,
                              maintenanceSettings: markMaintenanceMileageDone(
                                p.maintenanceSettings,
                                {
                                  kind: item.kind,
                                  customItemId: item.customItemId,
                                  title: item.title,
                                },
                                p.maintenanceSettings.currentOdoKm,
                              ),
                            }))
                          }
                          className="min-h-[32px] px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-700/80 hover:bg-zinc-200 dark:hover:bg-zinc-600 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 shrink-0 cursor-pointer car-transition"
                        >
                          {t('Выполнено')}
                        </button>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${pctBar}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Модель авто и пробег / интервалы */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Модель автомобиля (отображается на виджете)')}
            </span>
            <input
              type="text"
              maxLength={64}
              placeholder={t('Автомобиль')}
              value={settings.vehicleName}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  vehicleName: e.target.value,
                }))
              }
              onBlur={() => {
                const trimmed = settings.vehicleName.trim();
                const next = trimmed || DEFAULT_SETTINGS.vehicleName;
                if (next !== settings.vehicleName) {
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleName: next,
                  }));
                }
              }}
              className="w-full mt-1 bg-transparent text-sm font-semibold focus:outline-none placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Текущий пробег ({})', distLabel)}
            </span>
            <NumericInput
              min={0}
              max={maxOdoDisplay}
              fallback={0}
              integer
              value={displayOdo}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    currentOdoKm: toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{t('Последняя замена масла ({})', distLabel)}</span>
              <span
                className={`font-mono-tabular text-[11px] font-medium ${
                  oilLeftKm <= 0
                    ? 'text-red-500'
                    : oilLeftKm <= 500
                      ? 'text-amber-500'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {oilLeftKm <= 0
                  ? t('просрочено {}', formatDistanceValue(Math.abs(oilLeftKm), vSet.distanceUnit, vSet.speedUnit, lang))
                  : t('осталось {}', formatDistanceValue(oilLeftKm, vSet.distanceUnit, vSet.speedUnit, lang))}
              </span>
            </span>
            <NumericInput
              min={0}
              max={maxOdoDisplay}
              fallback={0}
              integer
              value={displayOilLastOdo}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    oilLastOdoKm: toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Интервал масла ({})', distLabel)}
            </span>
            <NumericInput
              min={minIntervalDisplay}
              max={maxOilDisplay}
              fallback={Math.round(convertDistanceValue(8000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 8000)}
              integer
              value={displayOilInterval}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    oilIntervalKm: Math.max(
                      1000,
                      toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                    ),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{t('Последнее ТО ({})', distLabel)}</span>
              <span
                className={`font-mono-tabular text-[11px] font-medium ${
                  serviceLeftKm <= 0
                    ? 'text-red-500'
                    : serviceLeftKm <= 700
                      ? 'text-amber-500'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {serviceLeftKm <= 0
                  ? t('просрочено {}', formatDistanceValue(Math.abs(serviceLeftKm), vSet.distanceUnit, vSet.speedUnit, lang))
                  : t('осталось {}', formatDistanceValue(serviceLeftKm, vSet.distanceUnit, vSet.speedUnit, lang))}
              </span>
            </span>
            <NumericInput
              min={0}
              max={maxOdoDisplay}
              fallback={0}
              integer
              value={displayServiceLastOdo}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    serviceLastOdoKm: toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Интервал ТО ({})', distLabel)}
            </span>
            <NumericInput
              min={minIntervalDisplay}
              max={maxServiceDisplay}
              fallback={Math.round(convertDistanceValue(15000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 15000)}
              integer
              value={displayServiceInterval}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    serviceIntervalKm: Math.max(
                      1000,
                      toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                    ),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">{t('Объём бака (литры)')}</span>
            <NumericInput
              min={10}
              max={200}
              fallback={55}
              integer
              value={maint.tankLiters}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    tankLiters: nextVal,
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Цена топлива за 1 л ({})', currencySymbol)}
            </span>
            <NumericInput
              min={0}
              max={10_000}
              fallback={0}
              value={maint.fuelPrice}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    fuelPrice: nextVal,
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>
        </div>

        {/* Единицы измерения */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-sm font-semibold">{t('Единицы измерения')}</div>

          <div className="rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-200 dark:divide-zinc-700/80 overflow-hidden">
            {/* Скорость */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{t('Скорость')}</div>
              </div>
              <SegmentedSwitch<SpeedUnitMode>
                value={vSet.speedUnit}
                options={[
                  { value: 'auto', label: t('Авто') },
                  { value: 'kmh', label: 'km/h' },
                  { value: 'mph', label: 'mph' },
                ]}
                onChange={(speedUnit) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleSettings: { ...p.vehicleSettings, speedUnit },
                  }))
                }
                size="sm"
                className="font-mono-tabular"
                ariaLabel={t('Единицы скорости')}
              />
            </div>

            {/* Обслуживание */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t('Обслуживание')}
                </div>
              </div>
              <SegmentedSwitch<DistanceUnitMode>
                value={vSet.distanceUnit}
                options={[
                  { value: 'same', label: t('Как у скорости') },
                  { value: 'km', label: 'km' },
                  { value: 'mi', label: 'mi' },
                ]}
                onChange={(distanceUnit) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleSettings: { ...p.vehicleSettings, distanceUnit },
                  }))
                }
                size="sm"
                className="font-mono-tabular"
                ariaLabel={t('Единицы пробега и обслуживания')}
              />
            </div>

            {/* Единицы давления в шинах (TPMS) */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t('Единицы давления в шинах (TPMS)')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('Давление в шинах на виджете и в диагностике')}
                </div>
              </div>
              <SegmentedSwitch<'bar' | 'psi'>
                value={vSet.tpmsUnit}
                options={[
                  { value: 'bar', label: 'BAR' },
                  { value: 'psi', label: 'PSI' },
                ]}
                onChange={(tpmsUnit) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleSettings: { ...p.vehicleSettings, tpmsUnit },
                  }))
                }
                size="sm"
                className="font-mono-tabular"
                ariaLabel={t('Единицы давления в шинах')}
              />
            </div>

            {/* Корректировка спидометра */}
            <div className="p-3.5 space-y-3">
              <button
                type="button"
                aria-expanded={editingSpeedOffset}
                onClick={() => setEditingSpeedOffset((prev) => !prev)}
                className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('Корректировка спидометра')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t('Прибавляет или вычитает из скорости GPS, чтобы она совпадала с приборной панелью автомобиля')}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-mono-tabular font-semibold text-zinc-500 dark:text-zinc-300">
                    {vSet.gpsSpeedOffsetKmh === 0
                      ? t('Нет')
                      : t(
                          '{} км/ч',
                          vSet.gpsSpeedOffsetKmh > 0
                            ? `+${vSet.gpsSpeedOffsetKmh}`
                            : vSet.gpsSpeedOffsetKmh,
                        )}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-zinc-400 car-transition ${
                      editingSpeedOffset ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              {editingSpeedOffset && (
                <div className="pt-2.5 border-t border-zinc-200/70 dark:border-zinc-700/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={t('Уменьшить корректировку')}
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          vehicleSettings: {
                            ...p.vehicleSettings,
                            gpsSpeedOffsetKmh: Math.max(-30, p.vehicleSettings.gpsSpeedOffsetKmh - 1),
                          },
                        }))
                      }
                      className="w-9 h-9 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 grid place-items-center text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <NumericInput
                      min={-30}
                      max={30}
                      fallback={0}
                      integer
                      value={vSet.gpsSpeedOffsetKmh}
                      onChange={(nextVal) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          vehicleSettings: {
                            ...p.vehicleSettings,
                            gpsSpeedOffsetKmh: nextVal,
                          },
                        }))
                      }
                      className="w-16 min-h-[36px] px-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold text-center focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={t('Увеличить корректировку')}
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          vehicleSettings: {
                            ...p.vehicleSettings,
                            gpsSpeedOffsetKmh: Math.min(30, p.vehicleSettings.gpsSpeedOffsetKmh + 1),
                          },
                        }))
                      }
                      className="w-9 h-9 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 grid place-items-center text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 ml-1">{t('км/ч')}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {([-5, -2, 0, 2, 5, 10] as const).map((preset) => {
                      const active = vSet.gpsSpeedOffsetKmh === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            onUpdateSettings((p) => ({
                              ...p,
                              vehicleSettings: {
                                ...p.vehicleSettings,
                                gpsSpeedOffsetKmh: preset,
                              },
                            }))
                          }
                          className={`min-h-[32px] px-2.5 rounded-lg text-xs font-mono-tabular font-semibold border cursor-pointer car-transition ${
                            active
                              ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                              : 'bg-white dark:bg-[#22252D] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                          }`}
                        >
                          {preset === 0 ? '0' : preset > 0 ? `+${preset}` : preset}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Сезонная резина */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-sm font-semibold">{t('Сезонная резина')}</div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
            <div>
              <div className="text-sm font-medium">{t('Установленная резина')}</div>
            </div>
            <SegmentedSwitch<'winter' | 'summer'>
              value={maint.tireType}
              options={[
                { value: 'winter', label: t('Зимняя') },
                { value: 'summer', label: t('Летняя') },
              ]}
              onChange={(tireType) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: { ...p.maintenanceSettings, tireType },
                }))
              }
              size="sm"
              ariaLabel={t('Установленная резина')}
            />
          </div>

          {/* Настройка дат смены резины */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">{t('Настройка дат смены резины')}</div>
                {maint.tireRuleMode === 'country' && (
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t('По закону страны: {}', t(activeRule.name))}
                  </div>
                )}
              </div>
              <SegmentedSwitch<'country' | 'custom'>
                value={maint.tireRuleMode}
                options={[
                  { value: 'country', label: t('По закону страны') },
                  { value: 'custom', label: t('Своя дата') },
                ]}
                onChange={(tireRuleMode) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    maintenanceSettings: { ...p.maintenanceSettings, tireRuleMode },
                  }))
                }
                size="sm"
                ariaLabel={t('Настройка дат смены резины')}
              />
            </div>

            {maint.tireRuleMode === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                <div className="p-3 rounded-xl bg-white/70 dark:bg-[#22252D]/60 border border-zinc-200/80 dark:border-zinc-700/80 space-y-2">
                  <div className="font-semibold">{t('Переход на зимнюю')}</div>
                  <div className="flex items-center gap-2">
                    <NumericInput
                      min={1}
                      max={31}
                      fallback={1}
                      integer
                      value={maint.winterStartDay}
                      onChange={(nextVal) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          maintenanceSettings: {
                            ...p.maintenanceSettings,
                            winterStartDay: nextVal,
                          },
                        }))
                      }
                      className="w-16 min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                    />
                    <div className="flex-1 min-w-0">
                      <CustomSelect<number>
                        size="sm"
                        value={maint.winterStartMonth}
                        ariaLabel={t('Месяц перехода на зимнюю резину')}
                        options={MONTHS_SHORT_RU.map((m, idx) => ({
                          value: idx + 1,
                          label: t(m),
                        }))}
                        onChange={(winterStartMonth) =>
                          onUpdateSettings((p) => ({
                            ...p,
                            maintenanceSettings: {
                              ...p.maintenanceSettings,
                              winterStartMonth,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/70 dark:bg-[#22252D]/60 border border-zinc-200/80 dark:border-zinc-700/80 space-y-2">
                  <div className="font-semibold">{t('Переход на летнюю')}</div>
                  <div className="flex items-center gap-2">
                    <NumericInput
                      min={1}
                      max={31}
                      fallback={1}
                      integer
                      value={maint.summerStartDay}
                      onChange={(nextVal) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          maintenanceSettings: {
                            ...p.maintenanceSettings,
                            summerStartDay: nextVal,
                          },
                        }))
                      }
                      className="w-16 min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                    />
                    <div className="flex-1 min-w-0">
                      <CustomSelect<number>
                        size="sm"
                        value={maint.summerStartMonth}
                        ariaLabel={t('Месяц перехода на летнюю резину')}
                        options={MONTHS_SHORT_RU.map((m, idx) => ({
                          value: idx + 1,
                          label: t(m),
                        }))}
                        onChange={(summerStartMonth) =>
                          onUpdateSettings((p) => ({
                            ...p,
                            maintenanceSettings: {
                              ...p.maintenanceSettings,
                              summerStartMonth,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <ToggleCard
            label={t('Учитывать температуру по погоде')}
            hint={t('Подскажет переобуться раньше при похолодании ≤ +5 °C или потеплении ≥ +10 °C')}
            checked={maint.tireWeatherAware}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, tireWeatherAware: v },
              }))
            }
          />
        </div>

        {/* Другое обслуживание */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div>
            <div className="text-sm font-semibold">{t('Другое обслуживание')}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Добавить обслуживание: масло, ТО, фильтры, свечи, тормоза, страховка...')}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {t('Отслеживаемые пункты')}
              {maint.customItems.length > 0 && (
                <span className="ml-2 text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
                  ({maint.customItems.length})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMaintPickerOpen(true)}
              className="min-h-[38px] px-4 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer car-transition"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
              {t('Выбрать из списка')}
            </button>
          </div>
          <MaintenancePickerModal
            open={maintPickerOpen}
            currentOdoKm={maint.currentOdoKm}
            customItems={maint.customItems}
            distanceUnit={vSet.distanceUnit}
            speedUnit={vSet.speedUnit}
            language={lang}
            onClose={() => setMaintPickerOpen(false)}
            onUpdateSettings={onUpdateSettings}
          />
          {maint.customItems.length > 0 && (
            <div className="space-y-2">
              {maint.customItems.map((item) => {
                const useKm = item.mode !== 'time' && item.intervalKm > 0;
                const useDays = item.mode !== 'mileage' && item.intervalDays > 0;
                const kmLeft = useKm ? item.lastOdoKm + item.intervalKm - maint.currentOdoKm : null;
                const lastMs = Date.parse(item.lastDateIso || '');
                const elapsedDays = Number.isFinite(lastMs)
                  ? Math.max(0, (Date.now() - lastMs) / 86_400_000)
                  : 0;
                const daysLeft = useDays ? Math.round(item.intervalDays - elapsedDays) : null;
                const displayItemLastOdo = Math.round(
                  convertDistanceValue(item.lastOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
                );
                const displayItemInterval = Math.round(
                  convertDistanceValue(item.intervalKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
                );
                const dateVal =
                  typeof item.lastDateIso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.lastDateIso)
                    ? item.lastDateIso.slice(0, 10)
                    : new Date().toISOString().slice(0, 10);

                const statusText =
                  kmLeft !== null
                    ? kmLeft <= 0
                      ? t('просрочено {}', formatDistanceValue(Math.abs(kmLeft), vSet.distanceUnit, vSet.speedUnit, lang))
                      : t('осталось {}', formatDistanceValue(kmLeft, vSet.distanceUnit, vSet.speedUnit, lang))
                    : daysLeft !== null
                      ? daysLeft <= 0
                        ? t('просрочено {} дн.', Math.abs(daysLeft))
                        : t('осталось {} дн.', daysLeft)
                      : null;

                const isCrit =
                  (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0);
                const isWarn =
                  !isCrit &&
                  ((kmLeft !== null && kmLeft <= 500) || (daysLeft !== null && daysLeft <= 14));

                const updateCustomItem = (patch: Partial<typeof item>) => {
                  onUpdateSettings((p) => ({
                    ...p,
                    maintenanceSettings: {
                      ...p.maintenanceSettings,
                      customItems: p.maintenanceSettings.customItems.map((x) =>
                        x.id === item.id ? { ...x, ...patch } : x,
                      ),
                    },
                  }));
                };

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                          {t(item.title)}
                        </span>
                        {statusText && (
                          <span
                            className={`font-mono-tabular text-[11px] font-medium ${
                              isCrit
                                ? 'text-red-500'
                                : isWarn
                                  ? 'text-amber-500'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            · {statusText}
                          </span>
                        )}
                      </div>
                      {confirmAction === `del-custom:${item.id}` ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmAction(null);
                              onUpdateSettings((p) => ({
                                ...p,
                                maintenanceSettings: {
                                  ...p.maintenanceSettings,
                                  customItems: p.maintenanceSettings.customItems.filter(
                                    (x) => x.id !== item.id,
                                  ),
                                },
                              }));
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            {t('Удалить')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                          >
                            {t('Отмена')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmAction(`del-custom:${item.id}`)}
                          aria-label={t('Удалить {}', t(item.title))}
                          className="w-9 h-9 rounded-lg grid place-items-center text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div
                      className={`grid gap-2 ${
                        useKm && useDays
                          ? 'grid-cols-2 sm:grid-cols-3'
                          : 'grid-cols-2'
                      }`}
                    >
                      {useKm && (
                        <>
                          <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                              {t('Меняли на ({})', distLabel)}
                            </span>
                            <NumericInput
                              min={0}
                              max={maxOdoDisplay}
                              fallback={0}
                              integer
                              value={displayItemLastOdo}
                              onChange={(nextVal) =>
                                updateCustomItem({
                                  lastOdoKm: toCanonicalKm(
                                    nextVal,
                                    vSet.distanceUnit,
                                    vSet.speedUnit,
                                    lang,
                                  ),
                                })
                              }
                              className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                            />
                          </label>

                          <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                              {t('Интервал ({})', distLabel)}
                            </span>
                            <NumericInput
                              min={Math.max(100, Math.round(minIntervalDisplay / 2))}
                              max={maxServiceDisplay}
                              fallback={10000}
                              integer
                              value={displayItemInterval}
                              onChange={(nextVal) =>
                                updateCustomItem({
                                  intervalKm: Math.max(
                                    100,
                                    toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                                  ),
                                })
                              }
                              className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                            />
                          </label>
                        </>
                      )}

                      {useDays && !useKm && (
                        <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                            {t('Интервал (дн.)')}
                          </span>
                          <NumericInput
                            min={1}
                            max={3650}
                            fallback={365}
                            integer
                            value={item.intervalDays}
                            onChange={(nextVal) =>
                              updateCustomItem({ intervalDays: Math.max(1, nextVal) })
                            }
                            className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          />
                        </label>
                      )}

                      {useDays && (
                        <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                            {t('Дата замены')}
                          </span>
                          <input
                            type="date"
                            value={dateVal}
                            onChange={(e) => {
                              if (!e.target.value) return;
                              updateCustomItem({
                                lastDateIso: new Date(`${e.target.value}T12:00:00`).toISOString(),
                              });
                            }}
                            className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Журнал обслуживания + Экспорт/Импорт */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-sm font-semibold">{t('Журнал обслуживания')}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={logTitle}
              onChange={(e) => setLogTitle(e.target.value)}
              placeholder={t('Работа (напр. Замена свечей и фильтров)')}
              className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
            />
            <input
              type="text"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              placeholder={t('Масло/детали/стоимость (необяз.)')}
              className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!logTitle.trim()) return;
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: {
                  ...p.maintenanceSettings,
                  log: [
                    {
                      id: `log-${Date.now()}`,
                      title: logTitle.trim(),
                      note: logNote.trim(),
                      odoKm: p.maintenanceSettings.currentOdoKm,
                      dateIso: new Date().toISOString(),
                    },
                    ...p.maintenanceSettings.log,
                  ],
                },
              }));
              setLogTitle('');
              setLogNote('');
            }}
            className="min-h-[40px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Добавить запись (на {})', formatDistanceValue(maint.currentOdoKm, vSet.distanceUnit, vSet.speedUnit, lang))}
          </button>

          {maint.log.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto car-scroll">
              {maint.log.map((entry) => (
                <div
                  key={entry.id}
                  className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold">{entry.title}</div>
                    <div className="text-zinc-500 dark:text-zinc-400">
                      {new Date(entry.dateIso).toLocaleDateString(getAppLocale(lang))} ·{' '}
                      {formatDistanceValue(entry.odoKm, vSet.distanceUnit, vSet.speedUnit, lang)}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </div>
                  </div>
                  {confirmAction === `del-maint-log:${entry.id}` ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmAction(null);
                          onUpdateSettings((p) => ({
                            ...p,
                            maintenanceSettings: {
                              ...p.maintenanceSettings,
                              log: p.maintenanceSettings.log.filter((x) => x.id !== entry.id),
                            },
                          }));
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {t('Удалить')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                      >
                        {t('Отмена')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={t('Удалить запись')}
                      onClick={() => setConfirmAction(`del-maint-log:${entry.id}`)}
                      className="w-9 h-9 rounded-lg grid place-items-center text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">{t('Резервная копия настроек и истории ТО')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('Сохраните JSON-файл при смене устройства или браузера')}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportSettingsJson}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('Экспорт')}
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {t('Импорт')}
              </button>
            </div>
          </div>
          {backupMsg && <div className="text-xs text-zinc-500 dark:text-zinc-400">{backupMsg}</div>}
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
      </div>
    );
  }

  if (activeTab === 'kit') {
    return <FirstAidKitPanel settings={settings} onUpdateSettings={onUpdateSettings} />;
  }

  if (activeTab === 'safe') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Безопасность')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Режим вождения, оповещения о скорости и пороговые сигналы OBD')}
          </p>
        </div>

        <ToggleCard
          label={t('Автоматический режим вождения')}
          hint={t('Упрощает интерфейс и скрывает сложные разделы на скорости')}
          checked={safety.autoDrivingMode}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              safetySettings: { ...p.safetySettings, autoDrivingMode: v },
            }))
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Порог включения по скорости')}
          </div>
          <SegmentedSwitch<20 | 30 | 40>
            value={safety.drivingSpeedThreshold}
            options={([20, 30, 40] as const).map((kmh) => ({
              value: kmh,
              label: t('{} км/ч', kmh),
            }))}
            onChange={(drivingSpeedThreshold) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, drivingSpeedThreshold },
              }))
            }
            size="sm"
            ariaLabel={t('Порог включения по скорости')}
          />
        </div>

        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('Проверка режима вождения')}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t('Откроет экран движения; для выхода удерживайте «Снять блок» 1.5 с')}
            </div>
          </div>
          <button
            type="button"
            onClick={onTestDrivingMode}
            className="min-h-[40px] px-5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer car-transition"
            style={{
              backgroundColor: 'var(--accent-color)',
              color: 'var(--accent-contrast)',
            }}
          >
            {t('Проверить')}
          </button>
        </div>

        <ToggleCard
          label={t('Оповещение о превышении скорости')}
          checked={safety.speedLimitAlert}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              safetySettings: { ...p.safetySettings, speedLimitAlert: v },
            }))
          }
        />

        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">{t('Порог скорости для оповещения')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('При превышении этого значения в режиме вождения звучит сигнал')}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <NumericInput
                min={20}
                max={240}
                fallback={60}
                integer
                value={safety.speedLimitKmh}
                onChange={(nextVal) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    safetySettings: {
                      ...p.safetySettings,
                      speedLimitKmh: nextVal,
                    },
                  }))
                }
                className="w-20 min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold text-center"
              />
              <span className="text-xs text-zinc-500">{t('км/ч')}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">{t('Быстрый выбор порога')}</span>
            <SegmentedSwitch<number>
              value={safety.speedLimitKmh}
              options={[50, 60, 65, 70].map((val) => ({
                value: val,
                label: t('{} км/ч', val),
              }))}
              onChange={(speedLimitKmh) =>
                onUpdateSettings((p) => ({
                  ...p,
                  safetySettings: { ...p.safetySettings, speedLimitKmh },
                }))
              }
              size="sm"
              ariaLabel={t('Быстрый выбор порога скорости')}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Проверить громкость и тон сигнала (beep)')}
            </span>
            <button
              type="button"
              onClick={playSpeedLimitBeep}
              className="min-h-[36px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              {t('Проверить сигнал')}
            </button>
          </div>
        </div>

        {/* Дорожные знаки, улицы и камеры (OpenStreetMap Overpass) */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Дорожные знаки и камеры (OSM)')}
          </div>

          <ToggleCard
            label={t('Лимиты скорости, улицы и камеры по GPS')}
            hint={t('В фоне загружает компактные дорожные тайлы OpenStreetMap с локальным кэшем')}
            checked={safety.osmRoadAssistEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, osmRoadAssistEnabled: v },
              }))
            }
          />

          <div
            className={`space-y-3 car-transition ${
              (safety.osmRoadAssistEnabled ?? true)
                ? ''
                : 'opacity-50 pointer-events-none select-none'
            }`}
            aria-disabled={!(safety.osmRoadAssistEnabled ?? true)}
          >
            <ToggleCard
              label={t('Автопорог скорости по знаку дороги')}
              hint={t('При наличии maxspeed на дороге использует его вместо фиксированного порога')}
              checked={safety.osmUseRoadLimit ?? true}
              onChange={(v) =>
                onUpdateSettings((p) => ({
                  ...p,
                  safetySettings: { ...p.safetySettings, osmUseRoadLimit: v },
                }))
              }
            />

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">{t('Допуск к ограничению')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Предупреждать о превышении сверх дорожного знака')}
                </div>
              </div>
              <SegmentedSwitch<OsmSpeedToleranceKmh>
                value={safety.osmSpeedToleranceKmh ?? 10}
                options={([0, 5, 10, 15, 20] as OsmSpeedToleranceKmh[]).map((val) => ({
                  value: val,
                  label: `+${val}`,
                }))}
                onChange={(osmSpeedToleranceKmh) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    safetySettings: { ...p.safetySettings, osmSpeedToleranceKmh },
                  }))
                }
                size="sm"
                ariaLabel={t('Допуск к ограничению скорости')}
              />
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t('Камеры, переезды и тоннели')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Предупреждение с дистанцией и коротким звуковым сигналом')}
                  </div>
                </div>
                <ToggleSwitch
                  checked={safety.osmHazardAlertsEnabled ?? true}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      safetySettings: { ...p.safetySettings, osmHazardAlertsEnabled: v },
                    }))
                  }
                  ariaLabel={t('Предупреждать о камерах, переездах и тоннелях')}
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {t('Звуковой сигнал приближения')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Короткий сигнал при приближении к камере, переезду или тоннелю')}
                  </div>
                </div>
                <ToggleSwitch
                  checked={safety.osmHazardSoundEnabled ?? true}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      safetySettings: { ...p.safetySettings, osmHazardSoundEnabled: v },
                    }))
                  }
                  ariaLabel={t('Звуковой сигнал при приближении к камере или переезду')}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t(
                    'Локальный кэш дорог: {} зон (~{} КБ)',
                    osmCacheStats.tileCount,
                    osmCacheStats.approxKb,
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={playHazardAlertBeep}
                    className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    {t('Тон радара')}
                  </button>
                  <button
                    type="button"
                    disabled={osmCacheStats.tileCount === 0}
                    onClick={clearOsmTileCache}
                    className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('Очистить')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Помощник дальней поездки */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Помощник дальней поездки')}
          </div>

          <ToggleCard
            label={t('Оценка плавности вождения (Eco-score)')}
            hint={t('Анализирует ускорения, торможения и обороты (OBD или только GPS)')}
            checked={safety.ecoScoreEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, ecoScoreEnabled: v },
              }))
            }
          />

          <ToggleCard
            label={t('Показывать Эко-рейтинг на главном экране')}
            hint={t('Прозрачный виджет в верхней зоне главного экрана без фона и рамки')}
            checked={settings.launcherLayout.showHomeEco}
            onChange={(showHomeEco) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeEco },
              }))
            }
          />

          <ToggleCard
            label={t('Таймер усталости с напоминанием об отдыхе')}
            hint={t(
              'Считает непрерывное время за рулём, не сбрасывается на светофорах и обнуляется после 15 мин стоянки',
            )}
            checked={safety.fatigueAlertEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, fatigueAlertEnabled: v },
              }))
            }
          />

          <div
            className={`space-y-3 car-transition ${
              (safety.fatigueAlertEnabled ?? true)
                ? ''
                : 'opacity-50 pointer-events-none select-none'
            }`}
            aria-disabled={!(safety.fatigueAlertEnabled ?? true)}
          >
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">{t('Интервал до отдыха')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Через сколько непрерывного движения предложить остановку')}
                </div>
              </div>
              <SegmentedSwitch<FatigueIntervalMinutes>
                value={safety.fatigueIntervalMinutes ?? 120}
                options={[
                  { value: 90, label: t('1.5 ч') },
                  { value: 120, label: t('2 ч') },
                  { value: 180, label: t('3 ч') },
                ]}
                onChange={(fatigueIntervalMinutes) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    safetySettings: { ...p.safetySettings, fatigueIntervalMinutes },
                  }))
                }
                size="sm"
                ariaLabel={t('Интервал таймера усталости')}
              />
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{t('Сокращать интервал ночью')}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('С 23:00 до 05:00 или в тёмной теме напоминает об отдыхе раньше')}
                  </div>
                </div>
                <ToggleSwitch
                  checked={safety.fatigueNightShorten ?? true}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      safetySettings: { ...p.safetySettings, fatigueNightShorten: v },
                    }))
                  }
                  ariaLabel={t('Сокращать интервал отдыха ночью')}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Мягкий двухтоновый сигнал напоминания об отдыхе')}
                </span>
                <button
                  type="button"
                  onClick={playFatigueReminderBeep}
                  className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  {t('Тон отдыха')}
                </button>
              </div>
            </div>
          </div>

          <ToggleCard
            label={t('Подбирать ближайшие АЗС, СТО и отдых')}
            hint={t(
              'При низком топливе, ошибке ЭБУ/TPMS или усталости показывает ближайшие точки OpenStreetMap',
            )}
            checked={safety.nearbyPoiAssistEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, nearbyPoiAssistEnabled: v },
              }))
            }
          />
        </div>

        {/* Пороги показателей OBD */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <ToggleCard
            label={t('Оповещать о показателях')}
            hint={t('Уведомления, цветовое выделение и запись событий при выходе параметров OBD за пороги')}
            checked={safety.obdAlertsEnabled}
            onChange={(v) => {
              if (!v) setEditingThreshold(null);
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, obdAlertsEnabled: v },
              }));
            }}
          />

          <div
            className={`space-y-3 car-transition ${
              safety.obdAlertsEnabled ? '' : 'opacity-50 pointer-events-none select-none'
            }`}
            aria-disabled={!safety.obdAlertsEnabled}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t('Когда каждый показатель подаёт сигнал')}
              </span>
              {confirmAction === 'reset-thresholds' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!safety.obdAlertsEnabled}
                    onClick={() => {
                      setConfirmAction(null);
                      onUpdateSettings((p) => ({
                        ...p,
                        safetySettings: {
                          ...p.safetySettings,
                          obdThresholds: DEFAULT_OBD_THRESHOLDS,
                        },
                      }));
                    }}
                    className="min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    {t('Подтвердить')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                  >
                    {t('Отмена')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!safety.obdAlertsEnabled}
                  onClick={() => setConfirmAction('reset-thresholds')}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('Сбросить все')}
                </button>
              )}
            </div>

            <div className="space-y-2">
              {OBD_THRESHOLD_META.map((item) => {
                const cfg = safety.obdThresholds[item.key];
                const isActive = safety.obdAlertsEnabled && cfg.enabled;
                const isEditing = isActive && editingThreshold === item.key;
                const summaryText =
                  item.key === 'voltage'
                    ? `${cfg.lowCrit ?? 11.8} / ${cfg.lowWarn ?? 12.6} · ${cfg.warn} / ${cfg.crit} ${item.unit}`
                    : item.key === 'stft' || item.key === 'ltft'
                      ? `±${cfg.warn} / ±${cfg.crit} ${item.unit}`
                      : `${cfg.warn} / ${cfg.crit} ${item.unit}`;
                const updateThreshold = (patch: Partial<typeof cfg>) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    safetySettings: {
                      ...p.safetySettings,
                      obdThresholds: {
                        ...p.safetySettings.obdThresholds,
                        [item.key]: {
                          ...p.safetySettings.obdThresholds[item.key],
                          ...patch,
                        },
                      },
                    },
                  }));

                return (
                  <div
                    key={item.key}
                    className={`p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2 car-transition ${
                      !safety.obdAlertsEnabled || cfg.enabled ? '' : 'opacity-60'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={!isActive}
                        onClick={() => setEditingThreshold(isEditing ? null : item.key)}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-2 text-left ${
                          isActive ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">{t(item.label)}</div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {t(item.hint)}
                          </div>
                        </div>
                        <span
                          className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                            isActive
                              ? 'text-[var(--accent-color)]'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {summaryText}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        disabled={!safety.obdAlertsEnabled}
                        aria-checked={cfg.enabled}
                        aria-label={t('Оповещение: {}', t(item.label))}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!safety.obdAlertsEnabled) return;
                          const nextEnabled = !cfg.enabled;
                          if (!nextEnabled && editingThreshold === item.key) {
                            setEditingThreshold(null);
                          }
                          updateThreshold({ enabled: nextEnabled });
                        }}
                        className={`shrink-0 ${
                          safety.obdAlertsEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      >
                        <ToggleTrack checked={cfg.enabled} />
                      </button>
                    </div>

                    {isEditing && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-700 text-xs">
                        {item.key === 'voltage' && (
                          <>
                            <label className="space-y-1">
                              <span className="text-zinc-500">{t('Низкое предупреждение ({})', item.unit)}</span>
                              <NumericInput
                                min={item.min}
                                max={item.max}
                                fallback={cfg.lowWarn ?? 12.6}
                                value={cfg.lowWarn ?? 12.6}
                                onChange={(nextVal) => updateThreshold({ lowWarn: nextVal })}
                                className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-zinc-500">{t('Критически низкое ({})', item.unit)}</span>
                              <NumericInput
                                min={item.min}
                                max={item.max}
                                fallback={cfg.lowCrit ?? 11.8}
                                value={cfg.lowCrit ?? 11.8}
                                onChange={(nextVal) => updateThreshold({ lowCrit: nextVal })}
                                className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                              />
                            </label>
                          </>
                        )}
                        <label className="space-y-1">
                          <span className="text-zinc-500">
                            {item.key === 'voltage'
                              ? t('Высокое предупреждение ({})', item.unit)
                              : item.key === 'fuel'
                                ? t('Предупреждение, ниже ({})', item.unit)
                                : item.key === 'stft' || item.key === 'ltft'
                                  ? t('Предупреждение (±{})', item.unit)
                                  : t('Предупреждение ({})', item.unit)}
                          </span>
                          <NumericInput
                            min={item.min}
                            max={item.max}
                            fallback={cfg.warn}
                            value={cfg.warn}
                            onChange={(nextVal) => updateThreshold({ warn: nextVal })}
                            className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-zinc-500">
                            {item.key === 'voltage'
                              ? t('Критически высокое ({})', item.unit)
                              : item.key === 'fuel'
                                ? t('Критично, ниже ({})', item.unit)
                                : item.key === 'stft' || item.key === 'ltft'
                                  ? t('Критично (±{})', item.unit)
                                  : t('Критично ({})', item.unit)}
                          </span>
                          <NumericInput
                            min={item.min}
                            max={item.max}
                            fallback={cfg.crit}
                            value={cfg.crit}
                            onChange={(nextVal) => updateThreshold({ crit: nextVal })}
                            className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Журнал событий */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">{t('Журнал событий ({})', obdEvents.length)}</span>
            {confirmAction === 'clear-obd-events' && obdEvents.length > 0 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmAction(null);
                    onClearObdEvents();
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Очистить')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                >
                  {t('Отмена')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('clear-obd-events')}
                disabled={obdEvents.length === 0}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                {t('Очистить')}
              </button>
            )}
          </div>
          {obdEvents.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {safety.obdAlertsEnabled
                ? t('Отклонений параметров OBD пока не зафиксировано.')
                : t('Запись событий приостановлена — включите «Оповещать о показателях».')}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto car-scroll">
              {obdEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-lg bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div
                      className={`font-semibold ${
                        ev.severity === 'crit'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {ev.title}
                    </div>
                    <div className="text-zinc-500 dark:text-zinc-400 truncate">{ev.detail}</div>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-zinc-400 shrink-0">
                    {new Date(ev.at).toLocaleTimeString(getAppLocale(), {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const platformVendorBadge = headUnitPlatform
    ? headUnitPlatform.platformVendor === 'fyt' || headUnitPlatform.fytMcuDetected
      ? 'FYT MCU'
      : headUnitPlatform.platformVendor === 'topway' || headUnitPlatform.topwayBtDetected
        ? 'Topway'
        : headUnitPlatform.platformVendor === 'mtc' || headUnitPlatform.mtcDetected
          ? 'MTC / HCT'
          : 'Android'
    : 'Android';

  if (activeTab === 'system') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Основное')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Регион, язык, масштаб интерфейса и главный экран')}
          </p>
        </div>

        <div className="space-y-5">
            {/* Страна, валюта и язык */}
            <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
              <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="sys-country-select"
                  className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {t('Страна')}
                </label>
                <div className="min-w-[210px] sm:min-w-[240px]">
                  <CustomSelect<TireCountryCode>
                    id="sys-country-select"
                    value={maint.tireCountry}
                    ariaLabel={t('Страна')}
                    minMenuWidth={270}
                    options={TIRE_COUNTRY_RULES.map((rule) => ({
                      value: rule.code,
                      label: t(rule.name),
                      meta: rule.defaultCurrency,
                    }))}
                    onChange={(tireCountry) => {
                      const matchedRule = TIRE_COUNTRY_RULES.find((r) => r.code === tireCountry);
                      onUpdateSettings((p) => ({
                        ...p,
                        maintenanceSettings: {
                          ...p.maintenanceSettings,
                          tireCountry,
                          ...(matchedRule ? { currency: matchedRule.defaultCurrency } : {}),
                        },
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="sys-currency-select"
                  className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {t('Валюта расчётов')}
                </label>
                <div className="min-w-[210px] sm:min-w-[240px]">
                  <CustomSelect<CurrencyCode>
                    id="sys-currency-select"
                    value={maint.currency}
                    ariaLabel={t('Валюта расчётов')}
                    minMenuWidth={250}
                    options={CURRENCY_OPTIONS.map((c) => ({
                      value: c.code,
                      prefix: t(c.symbol),
                      label: t(c.name),
                      meta: c.code,
                    }))}
                    onChange={(currency) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        maintenanceSettings: {
                          ...p.maintenanceSettings,
                          currency,
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="sys-language-select"
                  className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {t('Язык')}
                </label>
                <div className="min-w-[210px] sm:min-w-[240px]">
                  <CustomSelect<LanguageCode>
                    id="sys-language-select"
                    value={sys.language}
                    ariaLabel={t('Язык')}
                    minMenuWidth={250}
                    options={LANGUAGE_OPTIONS.map((opt) => {
                      const supported =
                        opt.code === 'auto' || opt.code === 'ru' || opt.code === 'en' || opt.code === 'kk';
                      return {
                        value: opt.code,
                        label: opt.code === 'auto' ? t(opt.label) : opt.label,
                        meta: supported ? undefined : t('Скоро'),
                        disabled: !supported,
                      };
                    })}
                    onChange={(language) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        systemSettings: { ...p.systemSettings, language },
                      }))
                    }
                  />
                </div>
              </div>

              <div data-no-global-click-sound="true">
                <ToggleCard
                  grouped
                  label={t('Звук нажатия кнопок')}
                  hint={t('Короткий отклик при нажатии на кнопки и переключатели')}
                  checked={sys.touchSoundsEnabled !== false}
                  onChange={(v) => {
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, touchSoundsEnabled: v },
                    }));
                    if (v) playUiClickSound(sys.touchSoundStyle ?? 'ios', true);
                  }}
                />

                {sys.touchSoundsEnabled !== false && (
                  <div className="py-3.5 px-1 border-t border-zinc-200/80 dark:border-zinc-700/80 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t('Вариант звука')}
                    </div>
                    <SegmentedSwitch<TouchSoundStyle>
                      value={sys.touchSoundStyle ?? 'ios'}
                      options={[
                        { value: 'ios', label: 'iOS' },
                        { value: 'soft', label: t('Мягкий') },
                        { value: 'click', label: t('Механика') },
                        { value: 'glass', label: t('Стекло') },
                        { value: 'wood', label: t('Дерево') },
                      ]}
                      onChange={(touchSoundStyle) => {
                        onUpdateSettings((p) => ({
                          ...p,
                          systemSettings: { ...p.systemSettings, touchSoundStyle },
                        }));
                        playUiClickSound(touchSoundStyle, true);
                      }}
                      size="sm"
                      ariaLabel={t('Вариант звука')}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Масштаб сетки ГУ */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {t('Профиль разрешения (масштаб сетки)')}
                </div>
                <SegmentedSwitch<ResolutionPreset>
                  value={settings.launcherLayout.resolutionPreset}
                  options={[
                    { id: 'auto', label: t('Авто (100%)') },
                    { id: '1024x600', label: '1024 × 600' },
                    { id: '1280x720', label: '1280 × 720 HD' },
                    { id: '2000x1200', label: '2000 × 1200 2K' },
                  ].map((res) => ({
                    value: res.id as ResolutionPreset,
                    label: res.label,
                  }))}
                  onChange={(resolutionPreset) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      launcherLayout: { ...p.launcherLayout, resolutionPreset },
                    }))
                  }
                  size="sm"
                  className="font-mono-tabular"
                  ariaLabel={t('Профиль разрешения')}
                />
              </div>
            </div>

            {/* Главный экран при включении */}
            <div className="space-y-2.5 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="text-sm font-semibold">{t('При включении')}</div>
              <button
                type="button"
                onClick={() => onRequestDefaultLauncher()}
                className="w-full min-h-[56px] p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div>
                  <div className="text-sm font-medium">{t('Лаунчер по умолчанию (HOME)')}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {launcherStatus?.isDefaultLauncher
                      ? t('MoonDrive сейчас назначен главным экраном устройства')
                      : launcherStatus?.currentHomeLabel
                        ? t('Текущий главный экран: {}', launcherStatus.currentHomeLabel)
                        : t('Тот, что появляется при включении и при нажатии «Домой»')}
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold shrink-0 ${
                    launcherStatus?.isDefaultLauncher
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {isNativeAndroid
                    ? launcherStatus?.isDefaultLauncher
                      ? t('Активен')
                      : t('Назначить')
                    : t('Только Android APK')}
                </span>
              </button>
            </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'connections') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Связь и авто')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Wi-Fi, Bluetooth, OBD-II, TPMS и параметры ГУ')}
          </p>
        </div>

        <div className="space-y-5">
            {/* Wi-Fi */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Wifi className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Сеть системы и Wi-Fi')}</span>
                </div>
                {isNativeAndroid && !capabilities.canToggleWifi ? (
                  <button
                    type="button"
                    onClick={() => onToggleHardware('wifiEnabled')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    {t('Настройки Wi-Fi ОС')}
                  </button>
                ) : (
                  <ToggleSwitch
                    checked={settings.hardwareModules.wifiEnabled}
                    onChange={() => onToggleHardware('wifiEnabled')}
                    ariaLabel={t('Переключить Wi-Fi')}
                  />
                )}
              </div>
              {isNativeAndroid && !capabilities.canToggleWifi && (
                <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                  {t('В Android 10+ переключение Wi-Fi выполняется через системную панель или с привилегиями системного приложения.')}
                </div>
              )}
              {hardwareFeedback && hardwareFeedback.outcome !== 'success' && (
                <div
                  className={`text-xs rounded-xl px-3 py-2 border ${
                    hardwareFeedback.outcome === 'unavailable'
                      ? 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {hardwareFeedback.message}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
                  <div className="text-zinc-500 dark:text-zinc-400">{t('Текущий статус сети ОС')}</div>
                  <div className="font-mono-tabular font-semibold text-sm mt-1">
                    {network.online ? t('В сети') : t('Нет подключения')}
                    {network.effectiveType ? ` (${network.effectiveType.toUpperCase()})` : ''}
                    {network.downlinkMbps !== null && (
                      <>
                        {' · '}
                        {t('{} Мбит/с', network.downlinkMbps)}
                      </>
                    )}
                  </div>
                </div>
                <label className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
                  <span className="text-zinc-500 dark:text-zinc-400 block">{t('Имя сети (SSID)')}</span>
                  <input
                    type="text"
                    maxLength={48}
                    placeholder={t('Определяется системой или вручную')}
                    value={settings.hardwareModules.wifiSsid}
                    onChange={(e) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        hardwareModules: { ...p.hardwareModules, wifiSsid: e.target.value },
                      }))
                    }
                    className="w-full mt-1 bg-transparent text-sm font-semibold focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Bluetooth */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Bluetooth className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Bluetooth-устройства')}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenDevicePairing && (
                    <button
                      type="button"
                      onClick={() => onOpenDevicePairing('bluetooth')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {t('Мастер BT / OBD / TPMS')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRefreshAndroidBluetooth}
                    className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                  >
                    {t('Обновить из Android')}
                  </button>
                  {isNativeAndroid && (
                    <button
                      type="button"
                      onClick={() => getNativeBridge()?.openSystemSettings?.('bluetooth')}
                      className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                    >
                      {t('Настройки BT ОС')}
                    </button>
                  )}
                  {isNativeAndroid && !capabilities.canToggleBluetooth ? (
                    <button
                      type="button"
                      onClick={() => onToggleHardware('bluetoothEnabled')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                    >
                      {t('Панель BT ОС')}
                    </button>
                  ) : (
                    <ToggleSwitch
                      checked={settings.hardwareModules.bluetoothEnabled}
                      onChange={() => onToggleHardware('bluetoothEnabled')}
                      ariaLabel={t('Переключить Bluetooth')}
                    />
                  )}
                </div>
              </div>

              {isNativeAndroid && (
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {t('Состояние ГУ и MCU')}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-zinc-600 dark:text-zinc-300">
                      {platformVendorBadge}
                      {headUnitPlatform?.mcuSource ? ` · ${headUnitPlatform.mcuSource}` : ''}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300 font-mono-tabular">
                    {headUnitPlatform?.sleepState === 'sleeping'
                      ? t('Сон (ACC выкл.)')
                      : headUnitPlatform?.sleepState === 'shutting_down'
                        ? t('Выключение')
                        : t('Активно (ACC)')}
                    {' · '}
                    {headUnitPlatform?.reverseGear ? t('Задний ход (R)') : t('Передний / P')}
                    {' · '}
                    {headUnitPlatform?.headlightsOn === true
                      ? t('Габариты/фары вкл.')
                      : headUnitPlatform?.headlightsOn === false
                        ? t('Фары выкл.')
                        : t('Свет: авто')}
                  </div>
                </div>
              )}

              {isNativeAndroid &&
                (headUnitPlatform?.fytMcuDetected ||
                  headUnitPlatform?.topwayBtDetected ||
                  headUnitPlatform?.mtcDetected) && (
                  <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-start gap-2.5 text-xs">
                    <Info className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {t('Обнаружен OEM-модуль ГУ: {}', platformVendorBadge)}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {t('На магнитолах OEM звонки и A2DP могут управляться отдельным Bluetooth-модулем MCU, а OBD-II / BLE работают напрямую через Android.')}
                      </div>
                    </div>
                  </div>
                )}

              {btProbeMsg && (
                <div className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-[#333742] p-2.5 rounded-xl">
                  {btProbeMsg}
                </div>
              )}

              {/* 1. Подключённые */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Подключённые сейчас ({})', connectedBtDevices.length)}
                </div>
                {connectedBtDevices.length > 0 ? (
                  connectedBtDevices.map((dev) => (
                    <div
                      key={dev.id}
                      className="min-h-[52px] px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {dev.name}
                        </div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          {t('Подключено по Android BT')} {dev.address ? `· ${dev.address}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBtConnectionClick(dev.name, dev.address || dev.id, false)}
                        className="min-h-[40px] px-3.5 rounded-lg bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer shrink-0"
                      >
                        {t('Отключить')}
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Нет фактически подключённых Bluetooth-устройств')}
                  </div>
                )}
              </div>

              {/* 2. Спаренные в Android */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Спаренные в Android ({})', androidPairedDevices.filter((d) => !d.connected).length)}
                </div>
                {androidPairedDevices.filter((d) => !d.connected).length > 0 ? (
                  androidPairedDevices
                    .filter((d) => !d.connected)
                    .map((dev) => (
                      <div
                        key={dev.id}
                        className="min-h-[52px] px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{dev.name}</div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {t('Спарено в Android')} {dev.address ? `· ${dev.address}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleBtConnectionClick(dev.name, dev.address || dev.id, true)}
                          className="min-h-[40px] px-3.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold cursor-pointer shrink-0"
                        >
                          {t('Подключить')}
                        </button>
                      </div>
                    ))
                ) : (
                  <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400">
                    {isNativeAndroid
                      ? t('Нет спаренных устройств в Android')
                      : t('Список спаренных устройств доступен только внутри Android APK')}
                  </div>
                )}
              </div>

              {/* 3. Быстрые заметки профилей */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Сохранённые профили ({})', savedBtDevices.length)}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={40}
                    placeholder={t('Добавить профиль (напр. ELM327 или Телефон)')}
                    value={savedBtInput}
                    onChange={(e) => setSavedBtInput(e.target.value)}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = savedBtInput.trim();
                      if (!trimmed) return;
                      onSaveBtDevice(trimmed);
                      setSavedBtInput('');
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('Сохранить')}</span>
                  </button>
                </div>
                {savedBtDevices.length > 0 && (
                  <div className="space-y-1.5">
                    {savedBtDevices.map((dev) => (
                      <div
                        key={dev.id}
                        className="min-h-[48px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{dev.name}</div>
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            {t('Сохранённый профиль · не подключён')}
                          </div>
                        </div>
                        {confirmAction === `del-bt:${dev.id}` ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmAction(null);
                                onRemoveSavedBtDevice(dev.id);
                              }}
                              className="min-h-[38px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {t('Удалить')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction(null)}
                              className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                            >
                              {t('Отмена')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmAction(`del-bt:${dev.id}`)}
                            aria-label={t('Удалить профиль {}', dev.name)}
                            className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-500 hover:text-red-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* OBD-II / CAN / TPMS */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Cable className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Подключение к OBD-II / CAN-шине')}</span>
                </div>
                <span
                  className={`text-xs font-mono-tabular font-bold ${
                    canStatus.connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {canStatus.connected
                    ? [canStatus.adapterName ?? t('Подключено'), canStatus.protocol ?? 'CAN'].join(' · ')
                    : t('Шина не подключена')}
                </span>
              </div>
              {!canStatus.connected && canStatus.error && (
                <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {canStatus.error}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleDemoObd}
                  className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    canStatus.source === 'demo-emu'
                      ? 'text-white'
                      : 'bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100'
                  }`}
                  style={
                    canStatus.source === 'demo-emu'
                      ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                      : undefined
                  }
                >
                  {canStatus.source === 'demo-emu' ? (
                    <Square className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  {canStatus.source === 'demo-emu' ? t('Остановить демо') : t('Демо OBD-II')}
                </button>
                <button
                  type="button"
                  onClick={onConnectSerialObd}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Usb className="w-3.5 h-3.5" />
                  OBD-II USB (ELM327)
                </button>
                <button
                  type="button"
                  onClick={onConnectBleObd}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {isNativeAndroid ? 'OBD-II BT / BLE (ELM327)' : 'OBD-II BLE (ELM327)'}
                </button>
                <button
                  type="button"
                  onClick={onOpenTelemetryModal}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  {t('Консоль OBD-II')}
                </button>
                {canStatus.connected && (
                  <button
                    type="button"
                    onClick={onDisconnectCan}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-[var(--accent-color)] cursor-pointer"
                  >
                    {t('Отключить')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={wsUrlInput}
                  onChange={(e) => setWsUrlInput(e.target.value)}
                  placeholder="ws://127.0.0.1:8765"
                  className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = wsUrlInput.trim() || 'ws://127.0.0.1:8765';
                    onUpdateSettings((p) => ({ ...p, canWsUrl: trimmed }));
                    onConnectWsCan(trimmed);
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PlugZap className="w-3.5 h-3.5" />
                  CAN WebSocket
                </button>
              </div>
              {onConnectWifiObd && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={obdWifiInput}
                    onChange={(e) => setObdWifiInput(e.target.value)}
                    placeholder="192.168.0.10:35000"
                    aria-label={t('Адрес Wi-Fi ELM327 (host:port)')}
                    className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = obdWifiInput.trim() || '192.168.0.10:35000';
                      onUpdateSettings((p) => ({ ...p, obdWifiAddress: trimmed }));
                      onConnectWifiObd(trimmed);
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    OBD-II Wi-Fi (ELM327)
                  </button>
                </div>
              )}
              {(onConnectBleTpms || tpmsStatus) && (
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-700/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <Gauge className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                      <span>{t('Bluetooth TPMS (датчики шин)')}</span>
                    </div>
                    <div
                      className={`text-[11px] ${
                        tpmsStatus?.error
                          ? 'text-rose-600 dark:text-rose-400 font-medium'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {tpmsStatus?.error
                        ? tpmsStatus.error
                        : tpmsStatus?.connected
                          ? tpmsStatus.source === 'ble-tpms' || tpmsStatus.source === 'android-bt-tpms'
                            ? t('Подключено: {}', tpmsStatus.deviceName || 'Bluetooth TPMS')
                            : t('Данные TPMS поступают через OBD-II / CAN')
                          : t('Прямое подключение BLE TPMS-приёмника или датчиков шин')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {onOpenDevicePairing && (
                      <button
                        type="button"
                        onClick={() => onOpenDevicePairing('tpms')}
                        className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {t('Мастер TPMS')}
                      </button>
                    )}
                    {onConnectBleTpms && (
                      <button
                        type="button"
                        onClick={onConnectBleTpms}
                        className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Bluetooth className="w-3.5 h-3.5" />
                        {t('BLE TPMS (шины)')}
                      </button>
                    )}
                    {tpmsStatus?.connected &&
                      (tpmsStatus.source === 'ble-tpms' || tpmsStatus.source === 'android-bt-tpms') &&
                      onDisconnectBleTpms && (
                        <button
                          type="button"
                          onClick={onDisconnectBleTpms}
                          className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-[var(--accent-color)] cursor-pointer whitespace-nowrap"
                        >
                          {t('Отключить TPMS')}
                        </button>
                      )}
                  </div>
                </div>
              )}

              {/* Фоновое автопереподключение OBD-II и BLE TPMS */}
              <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-700/80 space-y-2.5">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold">{t('Автопереподключение OBD-II')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {canStatus.reconnecting
                        ? t('Восстановление связи с адаптером OBD-II...')
                        : t('Переподключает последний адаптер после сна ГУ и потери связи')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isNativeAndroid && !canStatus.connected && canStatus.lastAddress && onTriggerObdReconnect && (
                      <button
                        type="button"
                        onClick={onTriggerObdReconnect}
                        className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer"
                      >
                        {t('Повторить')}
                      </button>
                    )}
                    <ToggleSwitch
                      checked={sys.obdAutoReconnect !== false}
                      onChange={(v) => {
                        onUpdateSettings((p) => ({
                          ...p,
                          systemSettings: { ...p.systemSettings, obdAutoReconnect: v },
                        }));
                        onSetObdAutoReconnect?.(v);
                      }}
                      ariaLabel={t('Автопереподключение OBD-II')}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold">{t('Автопереподключение BLE TPMS')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {tpmsStatus?.reconnecting
                        ? t('Повторное подключение к датчикам шин...')
                        : t('Автоматически восстанавливает приёмник давления в шинах')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isNativeAndroid && !tpmsStatus?.connected && tpmsStatus?.lastAddress && onTriggerTpmsReconnect && (
                      <button
                        type="button"
                        onClick={onTriggerTpmsReconnect}
                        className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer"
                      >
                        {t('Повторить')}
                      </button>
                    )}
                    <ToggleSwitch
                      checked={sys.tpmsAutoReconnect !== false}
                      onChange={(v) => {
                        onUpdateSettings((p) => ({
                          ...p,
                          systemSettings: { ...p.systemSettings, tpmsAutoReconnect: v },
                        }));
                        onSetTpmsAutoReconnect?.(v);
                      }}
                      ariaLabel={t('Автопереподключение BLE TPMS')}
                    />
                  </div>
                </div>
              </div>
            </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'backup') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Копия и сброс')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Резервная копия, диагностика ошибок и сброс настроек')}
          </p>
        </div>

        <div className="space-y-5">
            {/* Резервная копия */}
            <div className="space-y-3">
              <div className="text-sm font-semibold">{t('Резервная копия')}</div>
              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
                <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{t('Сохранить копию')}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Все настройки, ТО, пробег, аптечка, напоминания, контакты, FM, Bluetooth, погода и чек-лист.')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={exportSettingsJson}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('Сохранить')}
                  </button>
                </div>

                <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{t('Восстановить из копии')}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Восстановите всё после сброса экрана или перенесите на другой экран')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {t('Выбрать файл')}
                  </button>
                </div>

                <ToggleCard
                  grouped
                  label={t('Автоматическая копия')}
                  hint={
                    autoBackupMeta.exists && autoBackupMeta.savedAt
                      ? t(
                          'Локальный снимок на устройстве · {} · {}',
                          new Date(autoBackupMeta.savedAt).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                          }),
                          formatBytesRu(autoBackupMeta.sizeBytes),
                        )
                      : sys.lastBackupAt
                        ? t(
                            'При каждом изменении копия обновляется на устройстве · сохранено {}',
                            new Date(sys.lastBackupAt).toLocaleTimeString(getAppLocale(), {
                              hour: '2-digit',
                              minute: '2-digit',
                            }),
                          )
                        : t('При каждом изменении копия обновляется на устройстве')
                  }
                  checked={sys.autoBackup}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, autoBackup: v },
                    }))
                  }
                />

                {autoBackupMeta.exists && (
                  <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{t('Восстановить автокопию')}</div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {autoBackupMeta.savedAt
                          ? t(
                              'Снимок от {} · {}',
                              new Date(autoBackupMeta.savedAt).toLocaleString(getAppLocale(), {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              }),
                              formatBytesRu(autoBackupMeta.sizeBytes),
                            )
                          : t('Локальная копия готова к восстановлению')}
                      </div>
                    </div>
                    {confirmAction === 'restore-auto-backup' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmAction(null);
                            handleRestoreAutoBackup();
                          }}
                          className="min-h-[40px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                        >
                          {t('Подтвердить')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer"
                        >
                          {t('Отмена')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmAction('restore-auto-backup')}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {t('Восстановить')}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {backupMsg && <div className="text-xs text-zinc-500 dark:text-zinc-400">{backupMsg}</div>}
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>

            {/* Логи и диагностика */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{t('Логи и отчёт об ошибках')}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Сохраните файл диагностики (ошибки JS/React, Android Core и OBD-II), чтобы приложить в чат для разбора.')}
                  </div>
                </div>
                {totalIssueCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-mono-tabular font-semibold">
                    {t('Ошибок: {}', totalIssueCount)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadDiagnosticLog}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('Скачать лог (.txt)')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareDiagnosticLog()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {t('Поделиться')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnosticLog()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {t('Копировать')}
                </button>
                {onOpenApkDiagnostics && (
                  <button
                    type="button"
                    onClick={() => {
                      setApkSubTab('diagnostics');
                      onOpenApkDiagnostics();
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {t('Открыть журнал ({})', appLogs.length + systemEvents.length)}
                  </button>
                )}
              </div>
              {diagNotice && (
                <div className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 break-all">
                  {diagNotice}
                </div>
              )}
            </div>

            {/* Сброс настроек */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="text-sm font-semibold">{t('Сброс настроек')}</div>
              {confirmAction === 'reset-defaults' ? (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('Сбросить все локальные настройки лаунчера, ТО и интерфейса к заводским?')}
                  </div>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmAction(null);
                        onResetDefaults();
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('Сбросить всё')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('reset-defaults')}
                  className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  {t('Сбросить локальные настройки')}
                </button>
              )}
            </div>
        </div>
      </div>
    );
  }

  // activeTab === 'apk' — О программе
  const permSummary = permissionsState?.summary;
  const permPercent = permSummary && permSummary.total > 0
    ? Math.round((permSummary.granted / permSummary.total) * 100)
    : 0;
  const drivingPerms = (permissionsState?.permissions ?? []).filter((p) => p.group !== 'system');
  const systemPerms = (permissionsState?.permissions ?? []).filter((p) => p.group === 'system');

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('О программе')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Сведения о версии, обновления и системные настройки головного устройства')}
          </p>
        </div>

        {/* Head Unit Readiness Summary Card */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Cpu className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {deviceFeatures
                    ? `${deviceFeatures.manufacturer} ${deviceFeatures.model} · Android ${deviceFeatures.androidRelease}`
                    : t('Головное устройство')}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono-tabular">
                  {platformVendorBadge}
                  {headUnitPlatform?.platformChip ? ` · ${headUnitPlatform.platformChip}` : ''}
                  {isNativeAndroid && (
                    <>
                      {' · '}
                      <span
                        className={
                          launcherStatus?.isDefaultLauncher
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                        }
                      >
                        {launcherStatus?.isDefaultLauncher ? t('HOME активен') : t('HOME не назначен')}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isNativeAndroid && permSummary && (
            <div className="space-y-1.5 pt-1 border-t border-zinc-200/70 dark:border-zinc-700/70">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                  {t('Готовность разрешений: {} из {}', permSummary.granted, permSummary.total)}
                </span>
                {permSummary.granted < permSummary.total && apkSubTab !== 'permissions' ? (
                  <button
                    type="button"
                    onClick={() => setApkSubTab('permissions')}
                    className="font-semibold text-[var(--accent-color)] hover:underline cursor-pointer"
                  >
                    {t('Настроить права')}
                  </button>
                ) : (
                  <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                    {permPercent}%
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    permSummary.granted >= permSummary.total
                      ? 'bg-emerald-500'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${permPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <SegmentedSwitch<'overview' | 'permissions' | 'diagnostics'>
          value={apkSubTab}
          options={[
            { value: 'overview', label: t('Статус и обновления') },
            {
              value: 'permissions',
              label: permSummary && permSummary.granted < permSummary.total
                ? t('Права Android ({}/{})', permSummary.granted, permSummary.total)
                : t('Права Android'),
            },
            { value: 'diagnostics', label: t('Диагностика') },
          ]}
          onChange={setApkSubTab}
          fullWidth
          size="md"
          ariaLabel={t('Разделы о программе')}
        />
      </div>

      {apkSubTab === 'overview' && (
        <div className="space-y-4">
          {(() => {
            const release = updater.latestRelease;
            const notesLines = release
              ? parseReleaseNotesLines(release.body, {
                  lang,
                  stripInstallFooter: isNativeAndroid,
                })
              : [];
            const visibleNotes = notesExpanded ? notesLines : notesLines.slice(0, 4);
            const trust = evaluateReleaseTrust(release);
            const shortDigest = trust.sha256Hex;
            const nativeState = updater.nativeUpdateState;
            const nativeStatus = nativeState?.status ?? 'idle';
            const isDownloading =
              nativeStatus === 'downloading' || nativeStatus === 'verifying';
            const isReadyApk =
              nativeStatus === 'ready' && Boolean(nativeState?.hasReadyApk);
            const needsInstallPerm = nativeStatus === 'needs_permission';
            const nativeProgress = Math.max(0, Math.min(100, nativeState?.progress ?? 0));
            const sourceLabel =
              release?.source === 'release-manifest' || release?.source === 'github-raw'
                ? 'update.json'
                : release?.source === 'jsdelivr'
                  ? 'jsDelivr CDN'
                  : 'GitHub API';

            return (
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{t('Обновление с GitHub')}</span>
                      {updater.status === 'update-available' && release && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                          {t('Доступна v{}', release.version)}
                        </span>
                      )}
                      {updater.isVersionSkipped && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                          {t('Пропущена')}
                        </span>
                      )}
                      {updater.status === 'up-to-date' && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          {t('Актуально')}
                        </span>
                      )}
                      {updater.status === 'checking' && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                          {t('Проверка…')}
                        </span>
                      )}
                      {updater.status === 'error' && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          {t('Ошибка')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {GITHUB_OWNER}/{GITHUB_REPO}
                      {release && (
                        <>
                          {' · '}
                          {sourceLabel}
                        </>
                      )}
                      {updater.checkedAt && (
                        <>
                          {' · '}
                          {t('Проверено: {}', formatCheckedTimeRu(updater.checkedAt))}
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={updater.isChecking}
                    onClick={() => void updater.checkForUpdates(true)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${updater.isChecking ? 'animate-spin' : ''}`} />
                    {updater.isChecking ? t('Проверка…') : t('Проверить')}
                  </button>
                </div>

                {updater.error && (
                  <div className="rounded-xl px-3 py-2.5 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
                    <span>{updater.error}</span>
                    <a
                      href={GITHUB_RELEASES_PAGE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline underline-offset-2 inline-flex items-center gap-1 shrink-0"
                    >
                      {t('Релизы GitHub')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {release && (
                  <div
                    className={`p-3 rounded-xl border space-y-2.5 ${
                      updater.hasUpdate
                        ? 'bg-emerald-500/[0.08] border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'bg-white dark:bg-[#22252D] border-zinc-200 dark:border-zinc-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {updater.hasUpdate ? t('Новая версия: {}', release.name) : t('Последний релиз: {}', release.name)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-mono-tabular text-zinc-600 dark:text-zinc-300">
                          {release.tagName}
                        </span>
                        {release.prerelease && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-semibold">
                            Pre-release
                          </span>
                        )}
                        {trust.tagStatus === 'verified' ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            {t('Тег подписан')}
                          </span>
                        ) : trust.tagStatus === 'unsigned' || trust.tagStatus === 'unverified' ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 text-[10px] font-semibold inline-flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" />
                            {t('Тег не подписан')}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 text-[10px] font-medium">
                            {t('Подпись тега не проверена')}
                          </span>
                        )}
                        {nativeState?.signatureMatch === true && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            {t('Подпись APK OK')}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {formatReleaseDateRu(release.publishedAt)}
                      </span>
                    </div>

                    {release.apkAsset && (
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono-tabular">
                          APK: {release.apkAsset.name} ({formatBytesRu(release.apkAsset.size)})
                        </span>
                        {shortDigest ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              title={`SHA-256: ${shortDigest}`}
                              className={`font-mono-tabular ${
                                trust.pinStatus === 'matched'
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : trust.pinStatus === 'mismatch'
                                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                    : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              SHA-256: {shortDigest.slice(0, 8)}…{shortDigest.slice(-8)}
                              {trust.pinStatus === 'matched' ? ' · Pin OK' : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                void copyDiagnosticText(shortDigest).then(() => {
                                  setApkNotice(t('SHA-256 скопирован в буфер обмена'));
                                });
                              }}
                              title={t('Скопировать SHA-256')}
                              aria-label={t('Скопировать SHA-256')}
                              className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">
                            {t('SHA-256 не указан')}
                          </span>
                        )}
                      </div>
                    )}

                    {trust.pinStatus === 'mismatch' && (
                      <div className="rounded-xl px-3 py-2 bg-rose-500/15 border border-rose-500/35 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>
                          {t('SHA-256 релиза не совпадает с ожидаемым отпечатком — прямая загрузка APK заблокирована.')}
                        </span>
                      </div>
                    )}

                    {visibleNotes.length > 0 && (
                      <div className="space-y-1 pt-0.5">
                        <ul className="space-y-0.5 text-xs text-zinc-600 dark:text-zinc-300 list-disc pl-4">
                          {visibleNotes.map((line, idx) => (
                            <li key={idx} className="break-words">
                              {line}
                            </li>
                          ))}
                        </ul>
                        {notesLines.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setNotesExpanded((prev) => !prev)}
                            className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            {notesExpanded
                              ? t('Свернуть описание')
                              : t('Показать ещё ({})', notesLines.length - 4)}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Native OTA Download Progress / Permission / Errors */}
                    {updater.canNativeSelfUpdate &&
                      (isDownloading || needsInstallPerm || nativeStatus === 'error') && (
                        <div className="rounded-xl p-2.5 bg-zinc-100/80 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 space-y-1.5">
                          {isDownloading && (
                            <>
                              <div className="flex items-center justify-between gap-2 text-xs font-medium">
                                <span className="inline-flex items-center gap-1.5">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                                  {nativeStatus === 'verifying'
                                    ? t('Проверка SHA-256 и подписи APK…')
                                    : t('Загрузка обновления… {}%', nativeProgress)}
                                </span>
                                {nativeState && (nativeState.downloadedBytes ?? 0) > 0 && (
                                  <span className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                                    {formatBytesRu(nativeState.downloadedBytes ?? 0)}
                                    {nativeState.totalBytes && nativeState.totalBytes > 0
                                      ? ` / ${formatBytesRu(nativeState.totalBytes)}`
                                      : ''}
                                  </span>
                                )}
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                                  style={{
                                    width: `${nativeStatus === 'verifying' ? 100 : nativeProgress}%`,
                                  }}
                                />
                              </div>
                            </>
                          )}
                          {needsInstallPerm && (
                            <div className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4 shrink-0" />
                              <span>
                                {t('APK скачан и проверен. Разрешите установку пакетов для MoonDrive в настройках Android.')}
                              </span>
                            </div>
                          )}
                          {nativeStatus === 'error' && nativeState?.error && (
                            <div className="text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0" />
                              <span>{nativeState.error}</span>
                            </div>
                          )}
                        </div>
                      )}

                    {updater.nativeUpdateActionMsg && !isDownloading && (
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                        {updater.nativeUpdateActionMsg}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {release.apkAsset && trust.downloadAllowed && updater.canNativeSelfUpdate ? (
                        isDownloading ? (
                          <button
                            type="button"
                            onClick={updater.cancelNativeDownload}
                            className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {t('Отменить')}
                          </button>
                        ) : needsInstallPerm ? (
                          <button
                            type="button"
                            onClick={updater.openInstallPermission}
                            className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            {t('Разрешить установку')}
                          </button>
                        ) : isReadyApk ? (
                          <button
                            type="button"
                            onClick={updater.installReadyApk}
                            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {t('Установить сейчас')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void updater.startNativeUpdate()}
                            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              updater.hasUpdate
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            {updater.hasUpdate
                              ? t('Скачать и установить APK')
                              : t('Переустановить APK')}
                            {release.apkAsset.size > 0
                              ? ` (${formatBytesRu(release.apkAsset.size)})`
                              : ''}
                          </button>
                        )
                      ) : (
                        release.apkAsset &&
                        trust.downloadAllowed && (
                          <a
                            href={release.apkAsset.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                              updater.hasUpdate
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            {updater.hasUpdate ? t('Скачать обновление APK') : t('Скачать APK')}
                            {release.apkAsset.size > 0
                              ? ` (${formatBytesRu(release.apkAsset.size)})`
                              : ''}
                          </a>
                        )
                      )}

                      {updater.hasUpdate && (
                        updater.isVersionSkipped ? (
                          <button
                            type="button"
                            onClick={updater.clearSkippedVersion}
                            className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                          >
                            {t('Сбросить пропуск')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updater.skipVersion(release.version)}
                            className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                          >
                            {t('Пропустить версию')}
                          </button>
                        )
                      )}

                      <a
                        href={release.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {t('Страница релиза')}
                      </a>

                      {!isNativeAndroid && (
                        <button
                          type="button"
                          onClick={() => window.location.reload()}
                          className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {t('Перезагрузить веб')}
                        </button>
                      )}
                    </div>

                    {updater.hasUpdate && isNativeAndroid && !updater.canNativeSelfUpdate && (
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t('После загрузки откройте скачанный APK в шторке уведомлений или «Загрузках» Android для установки поверх текущей сборки.')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{t('Главный экран Android (HOME Launcher)')}</span>
                  {isNativeAndroid && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                        launcherStatus?.isDefaultLauncher
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {launcherStatus?.isDefaultLauncher ? t('MoonDrive по умолчанию') : t('Не назначен')}
                    </span>
                  )}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {isNativeAndroid
                    ? launcherStatus?.isDefaultLauncher
                      ? t('Кнопка «Домой» и автозапуск оболочки закреплены за MoonDrive')
                      : t('Текущий лаунчер: {}', launcherStatus?.currentHomeLabel || launcherStatus?.currentHomePackage || t('не определён'))
                    : t('Назначение системным HOME-лаунчером доступно только внутри Android APK')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const res = onRequestDefaultLauncher();
                  setApkNotice(res.message || res.reason || t('Статус: {}', res.status));
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer shrink-0"
              >
                {launcherStatus?.isDefaultLauncher ? t('Проверить / сменить') : t('Назначить главным')}
              </button>
            </div>
          </div>

          {onOpenFirstRunWizard && (
            <button
              type="button"
              onClick={onOpenFirstRunWizard}
              className="w-full min-h-[56px] p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium">{t('Мастер настройки (3 шага)')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('Повторно пройти настройку разрешений, автозапуска HOME и устройств авто')}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const bridge = getNativeBridge();
              if (bridge?.openSystemSettings) {
                bridge.openSystemSettings('main');
              } else {
                setApkNotice(t('Доступно только внутри собранного Android APK'));
              }
            }}
            className="w-full min-h-[56px] p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-medium">{t('Системные настройки Android')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {t('Быстрый переход в Wi-Fi, Bluetooth и параметры головного устройства.')}
              </div>
            </div>
            <Sliders className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        </div>
      )}

      {apkSubTab === 'permissions' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{t('Разрешения Android')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {isNativeAndroid && permSummary
                    ? t('Выдано {} из {} · повторная проверка при возврате из настроек', permSummary.granted, permSummary.total)
                    : t('Управление доступом к GPS, Bluetooth, звонкам и системным функциям')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRecheckPermissions()}
                  className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Проверить')}
                </button>
                <button
                  type="button"
                  onClick={() => onRequestAllRuntimePermissions()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                >
                  {t('Выдать все основные')}
                </button>
              </div>
            </div>

            {permissionFeedback && (
              <div className="text-xs rounded-xl px-3 py-2 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
                {permissionFeedback}
              </div>
            )}

            {isNativeAndroid && permissionsState?.permissions ? (
              <div className="space-y-4">
                {drivingPerms.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      {t('Для вождения и связи')}
                    </div>
                    <div className="space-y-2">
                      {drivingPerms.map((perm) => {
                        const statusBadge = perm.granted
                          ? t('Разрешено')
                          : perm.permanentlyDenied
                            ? t('Отключено в ОС')
                            : perm.kind === 'special'
                              ? t('Нужны настройки')
                              : t('Не выдано');
                        return (
                          <div
                            key={perm.key}
                            className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {perm.label}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                    perm.granted
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : perm.permanentlyDenied
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {statusBadge}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                {perm.description}
                              </div>
                            </div>

                            {!perm.granted && (
                              <button
                                type="button"
                                onClick={() =>
                                  perm.requiresSystemSettings
                                    ? onOpenPermissionSettings(
                                        perm.permanentlyDenied ? 'app_settings' : perm.key,
                                      )
                                    : onRequestPermission(perm.key)
                                }
                                className="min-h-[40px] px-3.5 rounded-lg bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold shrink-0 cursor-pointer"
                              >
                                {perm.requiresSystemSettings ? t('Открыть настройки') : t('Запросить')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {systemPerms.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      {t('Системные права ОС')}
                    </div>
                    <div className="space-y-2">
                      {systemPerms.map((perm) => {
                        const statusBadge = perm.granted
                          ? t('Разрешено')
                          : perm.permanentlyDenied
                            ? t('Отключено в ОС')
                            : perm.kind === 'special'
                              ? t('Нужны настройки')
                              : t('Не выдано');
                        return (
                          <div
                            key={perm.key}
                            className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {perm.label}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                    perm.granted
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : perm.permanentlyDenied
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {statusBadge}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                {perm.description}
                              </div>
                            </div>

                            {!perm.granted && (
                              <button
                                type="button"
                                onClick={() =>
                                  perm.requiresSystemSettings
                                    ? onOpenPermissionSettings(
                                        perm.permanentlyDenied ? 'app_settings' : perm.key,
                                      )
                                    : onRequestPermission(perm.key)
                                }
                                className="min-h-[40px] px-3.5 rounded-lg bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold shrink-0 cursor-pointer"
                              >
                                {perm.requiresSystemSettings ? t('Открыть настройки') : t('Запросить')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold">{t('Системная яркость экрана')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {isNativeAndroid
                        ? capabilities.canWriteSettings || capabilities.canSetBrightness
                          ? t('Разрешение выдано — яркость экрана управляется на уровне системы')
                          : t('Разрешение не выдано — сейчас используется программное затемнение')
                        : t('Доступно только внутри собранного Android APK')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPermissionSettings('write_settings')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer"
                  >
                    {capabilities.canWriteSettings || capabilities.canSetBrightness
                      ? t('Разрешено')
                      : t('Открыть настройки')}
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BatteryCharging className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">{t('Фоновая работа без ограничений')}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {isNativeAndroid
                          ? capabilities.batteryOptimizationIgnored
                            ? t('Экономия заряда отключена — OBD и фоновые службы работают стабильно')
                            : t('Отключите экономию заряда, чтобы OBD и музыка не засыпали')
                          : t('Доступно только внутри собранного Android APK')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPermissionSettings('battery_optimization')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer"
                  >
                    {capabilities.batteryOptimizationIgnored ? t('Разрешено') : t('Разрешить')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {apkSubTab === 'diagnostics' && (
        <div className="space-y-4">
          {/* Совместимость ГУ (FYT / Teyes / TS10 / Topway) и единый экспорт */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t('Совместимость ГУ (FYT / Teyes / TS10 / Topway)')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono-tabular">
                  {resolveHeadUnitVendorLabel(headUnitPlatform)}
                  {headUnitPlatform?.platformChip ? ` · ${headUnitPlatform.platformChip}` : ''}
                  {' · '}
                  {t(
                    'ANR: {} · Мост: {} · Ошибок: {}',
                    unifiedBundlePreview?.anrStallsCount ??
                      anrTelemetry?.persistedCount ??
                      anrTelemetry?.totalStalls ??
                      0,
                    unifiedBundlePreview?.systemEventsCount ?? systemEvents.length,
                    unifiedBundlePreview?.issueCount ?? totalIssueCount,
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRefreshSystemDiagnostics()}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('Обновить')}
              </button>
            </div>

            {unifiedBundlePreview && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {unifiedBundlePreview.compatChecks.map((chk) => (
                  <div
                    key={chk.key}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {chk.label}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {chk.detail}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                        chk.status === 'ok'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : chk.status === 'warn'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {chk.status === 'ok'
                        ? t('Готово')
                        : chk.status === 'warn'
                          ? t('Проверить')
                          : t('Инфо')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => handleExportUnifiedHuBundle('txt')}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--accent-color)] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('Экспорт лога ГУ (1 клик)')}
              </button>
              <button
                type="button"
                onClick={() => handleExportUnifiedHuBundle('json')}
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {t('JSON (.json)')}
              </button>
              <button
                type="button"
                onClick={() => void handleShareUnifiedHuBundle('txt')}
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t('Отправить')}
              </button>
            </div>

            {huDiagNotice && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 break-all">
                {huDiagNotice}
              </div>
            )}
          </div>

          {/* Диагностика функций устройства */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{t('Диагностика функций устройства')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {deviceFeatures
                    ? `${deviceFeatures.manufacturer} ${deviceFeatures.model} · Android ${deviceFeatures.androidRelease} (SDK ${deviceFeatures.sdkInt})`
                    : t('Аппаратные и системные возможности проверяются через Android Core')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRefreshSystemDiagnostics()}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('Обновить')}
              </button>
            </div>

            {deviceFeatures ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  {
                    label: t('Платформа ГУ и MCU'),
                    ok: true,
                    detail: headUnitPlatform?.platformChip
                      ? `${platformVendorBadge} · ${headUnitPlatform.platformChip}`
                      : platformVendorBadge,
                  },
                  {
                    label: t('Wi-Fi / прямое вкл.'),
                    ok: deviceFeatures.wifiHardware,
                    detail: deviceFeatures.wifiDirectToggle ? t('Прямое API') : t('Через панель ОС'),
                  },
                  {
                    label: 'Bluetooth / BLE',
                    ok: deviceFeatures.bluetoothHardware,
                    detail: deviceFeatures.bleHardware ? 'Classic + BLE' : t('Без BLE'),
                  },
                  {
                    label: t('GPS-модуль'),
                    ok: deviceFeatures.gpsHardware,
                    detail:
                      deviceFeatures.gpsProviders.length > 0
                        ? deviceFeatures.gpsProviders.join(', ')
                        : t('Провайдеры не найдены'),
                  },
                  {
                    label: t('Датчик освещённости (LUX)'),
                    ok: deviceFeatures.lightSensor,
                    detail: deviceFeatures.lightSensor ? t('Доступен') : t('Отсутствует на плате'),
                  },
                  {
                    label: 'USB Host (OTG)',
                    ok: deviceFeatures.usbHostOtg,
                    detail: deviceFeatures.usbHostOtg ? 'ELM327 USB / CAN' : t('Нет USB Host'),
                  },
                  {
                    label: t('Системная громкость'),
                    ok: !deviceFeatures.audioVolumeFixed,
                    detail: deviceFeatures.audioVolumeFixed
                      ? t('Фиксированная (MCU)')
                      : 'AudioManager STREAM_MUSIC',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{item.label}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {item.detail}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                        item.ok
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {item.ok ? t('Есть') : t('Нет')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {isNativeAndroid
                  ? t('Нажмите «Обновить» для опроса модулей устройства')
                  : t('Веб-режим: аппаратная проверка Android недоступна')}
              </div>
            )}
          </div>

          {/* Единый журнал ошибок и системных событий */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">
                  {t('Чтение ошибок и системный лог ({})', appLogs.length + systemEvents.length)}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('JS/React: {} · Android Core: {} · Ошибок: {}', appLogs.length, systemEvents.length, totalIssueCount)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadDiagnosticLog}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('Скачать (.txt)')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareDiagnosticLog()}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {t('Отправить')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnosticLog()}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {t('Копировать')}
                </button>
                {confirmAction === 'clear-all-logs' &&
                (appLogs.length > 0 || systemEvents.length > 0) ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmAction(null);
                        handleClearAllLogs();
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('Подтвердить')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmAction('clear-all-logs')}
                    disabled={appLogs.length === 0 && systemEvents.length === 0}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-rose-600 dark:text-rose-400 disabled:opacity-40 cursor-pointer"
                  >
                    {t('Очистить')}
                  </button>
                )}
              </div>
            </div>

            <SegmentedSwitch<'all' | 'issues' | 'app' | 'android'>
              value={sysLogFilter}
              options={[
                { value: 'all', label: t('Все ({})', appLogs.length + systemEvents.length) },
                { value: 'issues', label: t('Ошибки ({})', totalIssueCount) },
                { value: 'app', label: `JS / React (${appLogs.length})` },
                { value: 'android', label: `Android (${systemEvents.length})` },
              ]}
              onChange={setSysLogFilter}
              size="sm"
              ariaLabel={t('Фильтр журнала ошибок')}
            />

            {diagNotice && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 break-all">
                {diagNotice}
              </div>
            )}

            {(() => {
              const visibleEvents = mergedLogs.filter((item) => {
                if (sysLogFilter === 'issues') return item.badgeTone !== 'ok';
                if (sysLogFilter === 'app') return item.origin === 'app';
                if (sysLogFilter === 'android') return item.origin === 'android';
                return true;
              });

              if (visibleEvents.length === 0) {
                return (
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {sysLogFilter === 'issues'
                      ? t('Ошибок и сбоев пока не зафиксировано.')
                      : t('Журнал пока пуст.')}
                  </div>
                );
              }

              return (
                <div className="space-y-1.5 max-h-72 overflow-y-auto car-scroll">
                  {visibleEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 space-y-1 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold ${
                                ev.badgeTone === 'ok'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : ev.badgeTone === 'warn'
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {ev.badge}
                            </span>
                            <span className="font-mono-tabular text-[10px] text-zinc-400 break-all">
                              {ev.meta}
                              {ev.count && ev.count > 1 ? ` · ×${ev.count}` : ''}
                            </span>
                          </div>
                          <div className="text-zinc-800 dark:text-zinc-200 break-words">
                            {ev.message}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-[10px] text-zinc-400 shrink-0">
                          {new Date(ev.timestamp).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                      {ev.stack && (
                        <pre className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#333742] rounded-lg p-2 max-h-24 overflow-auto whitespace-pre-wrap break-all">
                          {ev.stack}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Телеметрия ANRWatchdog */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{t('Телеметрия ANRWatchdog')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {anrTelemetry
                    ? t(
                        'Порог: {} мс · Зависаний в сессии: {} · Макс.: {} мс · Сохранено: {}',
                        anrTelemetry.thresholdMs,
                        anrTelemetry.totalStalls,
                        anrTelemetry.maxStallMs,
                        anrTelemetry.persistedCount,
                      )
                    : isNativeAndroid
                      ? t('Watchdog отслеживает зависания UI-потока и сохраняет stack trace на диск')
                      : t('Веб-режим: нативный ANRWatchdog работает в Android APK (доступен экспорт событий)')}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  anrTelemetry?.active
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {anrTelemetry?.active ? t('Активен') : isNativeAndroid ? t('Пауза') : t('Веб-режим')}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportAnr('json')}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('Скачать ANR (.json)')}
              </button>
              <button
                type="button"
                onClick={() => handleExportAnr('txt')}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {t('Скачать ANR (.txt)')}
              </button>
              <button
                type="button"
                onClick={() => void handleShareAnr('json')}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t('Отправить файл')}
              </button>
              {confirmAction === 'clear-anr-reports' && (anrTelemetry?.persistedCount ?? 0) > 0 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmAction(null);
                      handleClearAnr();
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('Подтвердить')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer"
                  >
                    {t('Отмена')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('clear-anr-reports')}
                  disabled={(anrTelemetry?.persistedCount ?? 0) === 0}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-rose-600 dark:text-rose-400 disabled:opacity-40 cursor-pointer"
                >
                  {t('Очистить ANR')}
                </button>
              )}
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
              <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                {t('Свой HTTPS endpoint для отправки отчётов ANR')}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={anrEndpointInput}
                  onChange={(e) => setAnrEndpointInput(e.target.value)}
                  onBlur={handleSaveAnrEndpoint}
                  placeholder="https://telemetry.example.com/api/anr"
                  className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
                />
                <button
                  type="button"
                  onClick={handleSaveAnrEndpoint}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer"
                >
                  {t('Сохранить')}
                </button>
                <button
                  type="button"
                  disabled={anrUploading || !anrEndpointInput.trim()}
                  onClick={() => void handleUploadAnrNow()}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {anrUploading ? t('Отправка…') : t('Отправить на endpoint')}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Автоотправка при обнаружении нового зависания (если задан HTTPS endpoint)')}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.systemSettings.anrAutoUpload)}
                  disabled={!isValidHttpsTelemetryUrl(anrEndpointInput)}
                  onClick={() =>
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: {
                        ...p.systemSettings,
                        anrAutoUpload: !p.systemSettings.anrAutoUpload,
                      },
                    }))
                  }
                  className="disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <ToggleTrack checked={Boolean(settings.systemSettings.anrAutoUpload)} />
                </button>
              </div>

              {anrTelemetry?.lastUploadMessage && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t('Последняя отправка: {}', anrTelemetry.lastUploadMessage)}
                </div>
              )}
            </div>

            {anrNotice && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 break-all">
                {anrNotice}
              </div>
            )}

            {anrTelemetry && anrTelemetry.reports.length > 0 && (
              <div className="space-y-1.5 max-h-56 overflow-y-auto car-scroll">
                {anrTelemetry.reports.slice(0, 10).map((rep) => (
                  <div
                    key={rep.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular font-semibold text-rose-600 dark:text-rose-400">
                        {t('Зависание {} мс', rep.stallMs)}
                        {rep.topFrame ? ` · ${rep.topFrame}` : ''}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-zinc-400 shrink-0">
                        {new Date(rep.timestamp).toLocaleString(getAppLocale())}
                      </span>
                    </div>
                    {rep.stack && (
                      <pre className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#333742] rounded-lg p-2 max-h-24 overflow-auto whitespace-pre-wrap break-all">
                        {rep.stack}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {apkNotice && (
        <div className="text-xs rounded-xl px-3 py-2 bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
          {apkNotice}
        </div>
      )}
    </div>
  );
});
