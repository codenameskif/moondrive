import { precisionDiagnosticReport } from '../../../utils/precisionDiagnostics';
import { buildDtcHistoryReport, parkedVoltageReport, freezeHistoryReport } from '../../../utils/diagnosticHistory';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CURRENCY_OPTIONS } from '../../../data/settingsCatalog';
import type {
  BluetoothDevice,
  CanBusStatus,
  HardwareModules,
  LauncherSettings,
  NetworkLiveStatus,
  ObdAlertEvent,
  ObdDiagnosticsState,
  ObdThresholdKey,
  TpmsBridgeStatus,
} from '../../../types/launcher';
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
import { t, useLang } from '../../../utils/i18n';
import { getNativeBridge, subscribeNativeEvent } from '../../../utils/nativeBridge';
import { useTimedConfirm } from '../../../hooks/useTimedConfirm';
import { useGitHubUpdate, type UseGitHubUpdateResult } from '../../../hooks/useGitHubUpdate';
import { getOsmCacheStats, type OsmCacheStats } from '../../../utils/osmRoadData';
import { FirstAidKitPanel } from './FirstAidKitPanel';
import { MaintTab } from './secondary/MaintTab';
import { SafeTab } from './secondary/SafeTab';
import { SystemTab } from './secondary/SystemTab';
import { ConnectionsTab } from './secondary/ConnectionsTab';
import { BackupTab } from './secondary/BackupTab';
import { AboutApkTab } from './secondary/AboutApkTab';
import { AboutTab } from './secondary/AboutTab';
import type { MergedLogItem } from './secondary/types';

export interface SecondaryTabsProps {
  activeTab: 'maint' | 'kit' | 'safe' | 'system' | 'connections' | 'backup' | 'apk' | 'about';
  settings: LauncherSettings;
  network: NetworkLiveStatus;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents: ObdAlertEvent[];
  onOpenApkDiagnostics?: () => void;
  onOpenApkSubTab?: (sub: 'permissions' | 'diagnostics') => void;
  requestedApkSubTab?: { tab: 'permissions' | 'diagnostics'; nonce: number } | null;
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
  demoTripActive?: boolean;
  onToggleDemoTrip?: () => void;
  onOpenTelemetryModal: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  onClearObdEvents: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
  onTestDrivingMode: () => void;
  githubUpdate?: UseGitHubUpdateResult;
  androidApps?: InstalledAndroidApp[];
}

export const SettingsSecondaryTabs = React.memo<SecondaryTabsProps>(({
  activeTab,
  settings,
  network,
  canStatus,
  obdState,
  obdEvents,
  onOpenApkDiagnostics,
  onOpenApkSubTab,
  requestedApkSubTab,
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
  demoTripActive = false,
  onToggleDemoTrip,
  onOpenTelemetryModal,
  onConnectWsCan,
  onDisconnectCan,
  onClearObdEvents,
  onUpdateSettings,
  onResetDefaults,
  onTestDrivingMode,
  githubUpdate,
  androidApps = [],
}) => {
  const lang = useLang();
  const localGithubUpdate = useGitHubUpdate(false);
  const updater = githubUpdate ?? localGithubUpdate;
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
  const [apkSubTab, setApkSubTab] = useState<'permissions' | 'diagnostics'>('permissions');

  useEffect(() => {
    if (requestedApkSubTab) {
      setApkSubTab(requestedApkSubTab.tab);
    }
  }, [requestedApkSubTab]);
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
    const history = buildDtcHistoryReport();
    const voltage=parkedVoltageReport();
    const freeze=freezeHistoryReport();
    const precision=precisionDiagnosticReport();
    const report = buildFullReport() + (precision?'\n\n=== OBSERVED PER-TRIP OBD SAMPLES ===\n'+precision:'') + (freeze ? '\n\n=== FREEZE FRAME HISTORY ===\n'+freeze : '') + (history ? '\n\n=== DTC HISTORY ===\n'+history : '') + (voltage ? '\n\n=== PARKED VOLTAGE OBSERVATIONS (not SOH) ===\n'+voltage : '');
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
    return (
      <MaintTab
        settings={settings}
        maint={maint}
        currencySymbol={currencySymbol}
        hasTpmsData={hasTpmsData}
        logTitle={logTitle}
        setLogTitle={setLogTitle}
        logNote={logNote}
        setLogNote={setLogNote}
        backupMsg={backupMsg}
        maintPickerOpen={maintPickerOpen}
        setMaintPickerOpen={setMaintPickerOpen}
        editingSpeedOffset={editingSpeedOffset}
        setEditingSpeedOffset={setEditingSpeedOffset}
        confirmAction={confirmAction}
        setConfirmAction={setConfirmAction}
        importInputRef={importInputRef}
        exportSettingsJson={exportSettingsJson}
        handleImportJson={handleImportJson}
        onUpdateSettings={onUpdateSettings}
      />
    );
  }

  if (activeTab === 'kit') {
    return <FirstAidKitPanel settings={settings} onUpdateSettings={onUpdateSettings} />;
  }

  if (activeTab === 'safe') {
    return (
      <SafeTab
        settings={settings}
        safety={safety}
        obdEvents={obdEvents}
        headUnitPlatform={headUnitPlatform}
        editingThreshold={editingThreshold}
        setEditingThreshold={setEditingThreshold}
        confirmAction={confirmAction}
        setConfirmAction={setConfirmAction}
        osmCacheStats={osmCacheStats}
        onClearObdEvents={onClearObdEvents}
        onUpdateSettings={onUpdateSettings}
        onTestDrivingMode={onTestDrivingMode}
      />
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
      <SystemTab
        settings={settings}
        maint={maint}
        sys={sys}
        launcherStatus={launcherStatus}
        isNativeAndroid={isNativeAndroid}
        platformVendorBadge={platformVendorBadge}
        onRequestDefaultLauncher={onRequestDefaultLauncher}
        onUpdateSettings={onUpdateSettings}
        demoTripActive={demoTripActive}
        onToggleDemoTrip={onToggleDemoTrip}
      />
    );
  }

  if (activeTab === 'connections') {
    return (
      <ConnectionsTab
        settings={settings}
        sys={sys}
        network={network}
        canStatus={canStatus}
        savedBtDevices={savedBtDevices}
        androidPairedDevices={androidPairedDevices}
        connectedBtDevices={connectedBtDevices}
        capabilities={capabilities}
        isNativeAndroid={isNativeAndroid}
        headUnitPlatform={headUnitPlatform}
        hardwareFeedback={hardwareFeedback}
        platformVendorBadge={platformVendorBadge}
        wsUrlInput={wsUrlInput}
        setWsUrlInput={setWsUrlInput}
        obdWifiInput={obdWifiInput}
        setObdWifiInput={setObdWifiInput}
        savedBtInput={savedBtInput}
        setSavedBtInput={setSavedBtInput}
        btProbeMsg={btProbeMsg}
        confirmAction={confirmAction}
        setConfirmAction={setConfirmAction}
        handleRefreshAndroidBluetooth={handleRefreshAndroidBluetooth}
        handleBtConnectionClick={handleBtConnectionClick}
        onSaveBtDevice={onSaveBtDevice}
        onRemoveSavedBtDevice={onRemoveSavedBtDevice}
        onToggleHardware={onToggleHardware}
        onConnectSerialObd={onConnectSerialObd}
        onConnectBleObd={onConnectBleObd}
        onConnectWifiObd={onConnectWifiObd}
        tpmsStatus={tpmsStatus}
        onConnectBleTpms={onConnectBleTpms}
        onDisconnectBleTpms={onDisconnectBleTpms}
        onSetObdAutoReconnect={onSetObdAutoReconnect}
        onTriggerObdReconnect={onTriggerObdReconnect}
        onSetTpmsAutoReconnect={onSetTpmsAutoReconnect}
        onTriggerTpmsReconnect={onTriggerTpmsReconnect}
        onOpenDevicePairing={onOpenDevicePairing}
        onToggleDemoObd={onToggleDemoObd}
        demoTripActive={demoTripActive}
        onToggleDemoTrip={onToggleDemoTrip}
        onOpenTelemetryModal={onOpenTelemetryModal}
        onConnectWsCan={onConnectWsCan}
        onDisconnectCan={onDisconnectCan}
        androidApps={androidApps}
        onUpdateSettings={onUpdateSettings}
      />
    );
  }

  if (activeTab === 'backup') {
    return (
      <BackupTab
        sys={sys}
        backupMsg={backupMsg}
        autoBackupMeta={autoBackupMeta}
        diagNotice={diagNotice}
        confirmAction={confirmAction}
        setConfirmAction={setConfirmAction}
        importInputRef={importInputRef}
        appLogs={appLogs}
        systemEvents={systemEvents}
        totalIssueCount={totalIssueCount}
        setApkSubTab={setApkSubTab}
        handleDownloadDiagnosticLog={handleDownloadDiagnosticLog}
        handleCopyDiagnosticLog={handleCopyDiagnosticLog}
        handleShareDiagnosticLog={handleShareDiagnosticLog}
        exportSettingsJson={exportSettingsJson}
        handleImportJson={handleImportJson}
        handleRestoreAutoBackup={handleRestoreAutoBackup}
        onOpenApkDiagnostics={onOpenApkDiagnostics}
        onUpdateSettings={onUpdateSettings}
        onResetDefaults={onResetDefaults}
      />
    );
  }

  const about=(
      <AboutTab updatesOnly={activeTab==="apk"}
        lang={lang}
        platformVendorBadge={platformVendorBadge}
        settings={settings}
        deviceFeatures={deviceFeatures}
        launcherStatus={launcherStatus}
        headUnitPlatform={headUnitPlatform}
        permissionsState={permissionsState}
        isNativeAndroid={isNativeAndroid}
        totalIssueCount={totalIssueCount}
        updater={updater}
        onOpenCrashLogs={() => {
          if (onOpenApkSubTab) onOpenApkSubTab('diagnostics');
          else setApkSubTab('diagnostics');
        }}
        onOpenSystemPermissions={() => {
          if (onOpenApkSubTab) onOpenApkSubTab('permissions');
          else setApkSubTab('permissions');
        }}
        onOpenFirstRunWizard={onOpenFirstRunWizard}
        onUpdateSettings={onUpdateSettings}
      />
  );
  if(activeTab==="about") return about;
  return (<>
    <AboutApkTab
      platformVendorBadge={platformVendorBadge}
      settings={settings}
      capabilities={capabilities}
      deviceFeatures={deviceFeatures}
      systemEvents={systemEvents}
      anrTelemetry={anrTelemetry}
      permissionsState={permissionsState}
      permissionFeedback={permissionFeedback}
      isNativeAndroid={isNativeAndroid}
      headUnitPlatform={headUnitPlatform}
      apkNotice={apkNotice}
      setApkNotice={setApkNotice}
      diagNotice={diagNotice}
      huDiagNotice={huDiagNotice}
      anrEndpointInput={anrEndpointInput}
      setAnrEndpointInput={setAnrEndpointInput}
      anrNotice={anrNotice}
      anrUploading={anrUploading}
      sysLogFilter={sysLogFilter}
      setSysLogFilter={setSysLogFilter}
      apkSubTab={apkSubTab}
      setApkSubTab={setApkSubTab}
      confirmAction={confirmAction}
      setConfirmAction={setConfirmAction}
      appLogs={appLogs}
      unifiedBundlePreview={unifiedBundlePreview}
      totalIssueCount={totalIssueCount}
      mergedLogs={mergedLogs}
      handleExportUnifiedHuBundle={handleExportUnifiedHuBundle}
      handleShareUnifiedHuBundle={handleShareUnifiedHuBundle}
      handleDownloadDiagnosticLog={handleDownloadDiagnosticLog}
      handleCopyDiagnosticLog={handleCopyDiagnosticLog}
      handleShareDiagnosticLog={handleShareDiagnosticLog}
      handleClearAllLogs={handleClearAllLogs}
      handleExportAnr={handleExportAnr}
      handleShareAnr={handleShareAnr}
      handleSaveAnrEndpoint={handleSaveAnrEndpoint}
      handleUploadAnrNow={handleUploadAnrNow}
      handleClearAnr={handleClearAnr}
      onRefreshSystemDiagnostics={onRefreshSystemDiagnostics}
      onRecheckPermissions={onRecheckPermissions}
      onRequestPermission={onRequestPermission}
      onRequestAllRuntimePermissions={onRequestAllRuntimePermissions}
      onOpenPermissionSettings={onOpenPermissionSettings}
      onUpdateSettings={onUpdateSettings}
    />
    {about}</>
  );
});
