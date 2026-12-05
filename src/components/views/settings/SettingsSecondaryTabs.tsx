import React, { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  Cable,
  Check,
  Copy,
  Download,
  FileText,
  Maximize2,
  Play,
  PlugZap,
  Plus,
  RotateCcw,
  Share2,
  Sliders,
  Square,
  Trash2,
  Upload,
  Usb,
  Volume2,
  Wifi,
} from 'lucide-react';
import { DEFAULT_OBD_THRESHOLDS } from '../../../data/defaults';
import {
  CURRENCY_OPTIONS,
  LANGUAGE_OPTIONS,
  MAINT_PRESETS,
  MONTHS_SHORT_RU,
  OBD_THRESHOLD_META,
  TIRE_COUNTRY_RULES,
} from '../../../data/settingsCatalog';
import type {
  AndroidTarget,
  BluetoothDevice,
  CanBusStatus,
  CurrencyCode,
  HardwareModules,
  LauncherSettings,
  NetworkLiveStatus,
  ObdAlertEvent,
  ObdDiagnosticsState,
  ObdThresholdKey,
  ResolutionPreset,
  TireCountryCode,
} from '../../../types/launcher';
import type {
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
} from '../../../types/nativeBridge';
import {
  buildDiagnosticFilename,
  buildDiagnosticReportText,
  clearAppErrorLog,
  copyDiagnosticText,
  exportDiagnosticReportFile,
  shareDiagnosticReport,
  useAppErrorLog,
} from '../../../utils/errorLog';
import { getNativeBridge, subscribeNativeEvent } from '../../../utils/nativeBridge';
import { NumericInput } from '../../NumericInput';
import { SegmentedSwitch } from '../../SegmentedSwitch';

export interface SecondaryTabsProps {
  activeTab: 'maint' | 'safe' | 'system' | 'apk';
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
  onClearSystemEvents: () => void;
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
  onRefreshBluetooth: () => BluetoothDevice[] | null;
  onConnectBtDevice: (idOrAddress: string, connect: boolean) => NativeHardwareActionResult;
  onSaveBtDevice: (name: string, type?: BluetoothDevice['type']) => void;
  onRemoveSavedBtDevice: (id: string) => void;
  onToggleHardware: (
    key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'>,
  ) => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onToggleDemoObd: () => void;
  onOpenTelemetryModal: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  onClearObdEvents: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
  onTestDrivingMode: () => void;
}

const ToggleCard: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
    <div className="min-w-0">
      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</div>
      {hint && <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{hint}</div>}
    </div>
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold shrink-0 cursor-pointer car-transition ${
        checked
          ? 'text-white'
          : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
      }`}
      style={
        checked
          ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
          : undefined
      }
    >
      {checked ? 'Вкл' : 'Выкл'}
    </button>
  </div>
);

function playAlertBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // AudioContext blocked or unsupported
  }
}

export const SettingsSecondaryTabs: React.FC<SecondaryTabsProps> = ({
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
  onClearSystemEvents,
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
  onRefreshBluetooth,
  onConnectBtDevice,
  onSaveBtDevice,
  onRemoveSavedBtDevice,
  onToggleHardware,
  onConnectSerialObd,
  onConnectBleObd,
  onToggleDemoObd,
  onOpenTelemetryModal,
  onConnectWsCan,
  onDisconnectCan,
  onClearObdEvents,
  onUpdateSettings,
  onResetDefaults,
  onTestDrivingMode,
}) => {
  const [logTitle, setLogTitle] = useState<string>('');
  const [logNote, setLogNote] = useState<string>('');
  const [editingThreshold, setEditingThreshold] = useState<ObdThresholdKey | null>(null);
  const [wsUrlInput, setWsUrlInput] = useState<string>(settings.canWsUrl);
  const [savedBtInput, setSavedBtInput] = useState<string>('');
  const [btProbeMsg, setBtProbeMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [apkNotice, setApkNotice] = useState<string | null>(null);
  const [diagNotice, setDiagNotice] = useState<string | null>(null);
  const [sysLogFilter, setSysLogFilter] = useState<'all' | 'issues' | 'app' | 'android'>('all');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const appLogs = useAppErrorLog();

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
  const currencySymbol =
    CURRENCY_OPTIONS.find((c) => c.code === maint.currency)?.symbol ?? '₽';

  const buildFullReport = () =>
    buildDiagnosticReportText({
      appLogs,
      systemEvents,
      settings,
      canStatus,
      obdState,
      obdEvents,
      deviceFeatures,
      capabilities,
      launcherStatus,
      permissionsState,
      isNativeAndroid,
    });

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
    setDiagNotice('Журналы ошибок и событий очищены');
  };

  const totalIssueCount =
    appLogs.filter((e) => e.level === 'error' || e.level === 'warn').length +
    systemEvents.filter((e) => e.status !== 'success' || e.level === 'error').length;

  const exportSettingsJson = () => {
    try {
      const payload = JSON.stringify(settings, null, 2);
      const res = exportDiagnosticReportFile(
        payload,
        `moondrive-backup-${new Date().toISOString().slice(0, 10)}.json`,
      );
      if (res.ok) {
        onUpdateSettings((p) => ({
          ...p,
          systemSettings: { ...p.systemSettings, lastBackupAt: Date.now() },
        }));
      }
      setBackupMsg(res.message);
    } catch {
      setBackupMsg('Не удалось экспортировать файл');
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<LauncherSettings>;
        onUpdateSettings((prev) => ({ ...prev, ...parsed }));
        setBackupMsg('Настройки восстановлены из копии');
      } catch {
        setBackupMsg('Некорректный JSON-файл копии');
      }
    };
    reader.readAsText(file);
  };

  const handleRefreshAndroidBluetooth = () => {
    const bridge = getNativeBridge();
    if (!bridge) {
      setBtProbeMsg(
        'В браузере/WebView без Kotlin-модуля системный Bluetooth недоступен. Списки спаренных и подключённых устройств поступают из Android Core.',
      );
      return;
    }
    const list = onRefreshBluetooth();
    if (list && list.length > 0) {
      const connectedCount = list.filter((d) => d.connected).length;
      setBtProbeMsg(`Спарено в Android: ${list.length}, подключено сейчас: ${connectedCount}`);
    } else {
      setBtProbeMsg('В Android нет спаренных Bluetooth-устройств. Откройте настройки BT Android.');
    }
  };

  const handleBtConnectionClick = (devName: string, idOrAddress: string, connect: boolean) => {
    const res = onConnectBtDevice(idOrAddress, connect);
    if (res.status === 'unavailable' || res.status === 'error') {
      setBtProbeMsg(res.reason || res.message || 'Управление подключением Bluetooth недоступно');
      return;
    }
    if (res.status === 'rejected') {
      setBtProbeMsg(res.reason || `Операция для ${devName} отклонена системой`);
      return;
    }
    setBtProbeMsg(
      res.message ||
        (connect
          ? `Запрос подключения к ${devName} отправлен — ожидание подтверждения от Android BT`
          : `Запрос отключения ${devName} отправлен — ожидание подтверждения от Android BT`),
    );
  };

  if (activeTab === 'maint') {
    const oilLeft = Math.max(0, maint.oilLastOdoKm + maint.oilIntervalKm - maint.currentOdoKm);
    const svcLeft = Math.max(0, maint.serviceLastOdoKm + maint.serviceIntervalKm - maint.currentOdoKm);
    const activeRule =
      TIRE_COUNTRY_RULES.find((r) => r.code === maint.tireCountry) ?? TIRE_COUNTRY_RULES[0];

    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Обслуживание
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Пробег, интервалы ТО, топливо, сезонная резина и журнал обслуживания
          </p>
        </div>

        {/* Модель авто и пробег / интервалы */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              Модель автомобиля (отображается на виджете)
            </span>
            <input
              type="text"
              maxLength={64}
              value={settings.vehicleName}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  vehicleName: e.target.value || 'Автомобиль',
                }))
              }
              className="w-full mt-1 bg-transparent text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">Текущий пробег (км)</span>
            <NumericInput
              min={0}
              max={2_000_000}
              fallback={0}
              integer
              value={maint.currentOdoKm}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    currentOdoKm: nextVal,
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">Интервал масла (км)</span>
            <NumericInput
              min={1000}
              max={50_000}
              fallback={8000}
              integer
              value={maint.oilIntervalKm}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    oilIntervalKm: nextVal,
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">Интервал ТО (км)</span>
            <NumericInput
              min={1000}
              max={100_000}
              fallback={15000}
              integer
              value={maint.serviceIntervalKm}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    serviceIntervalKm: nextVal,
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">Объём бака (литры)</span>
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

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              Цена топлива за 1 л ({currencySymbol})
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

        {/* Валюта расчётов */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Валюта расчётов</div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {CURRENCY_OPTIONS.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() =>
                  onUpdateSettings((p) => ({
                    ...p,
                    maintenanceSettings: {
                      ...p.maintenanceSettings,
                      currency: c.code as CurrencyCode,
                    },
                  }))
                }
                title={c.name}
                className={`min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer ${
                  maint.currency === c.code
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                    : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                {c.symbol}
              </button>
            ))}
          </div>
        </div>

        {/* Отметки замены масла и ТО */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: {
                  ...p.maintenanceSettings,
                  oilLastOdoKm: p.maintenanceSettings.currentOdoKm,
                  log: [
                    {
                      id: `log-${Date.now()}`,
                      title: 'Замена масла',
                      note: `Интервал ${p.maintenanceSettings.oilIntervalKm} км`,
                      odoKm: p.maintenanceSettings.currentOdoKm,
                      dateIso: new Date().toISOString(),
                    },
                    ...p.maintenanceSettings.log,
                  ],
                },
              }))
            }
            className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 text-left cursor-pointer"
          >
            <div className="text-sm font-semibold">Замену масла сделал</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Следующая через {oilLeft.toLocaleString('ru-RU')} км (было на{' '}
              {maint.oilLastOdoKm.toLocaleString('ru-RU')} км)
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: {
                  ...p.maintenanceSettings,
                  serviceLastOdoKm: p.maintenanceSettings.currentOdoKm,
                  log: [
                    {
                      id: `log-${Date.now()}`,
                      title: 'Плановое ТО',
                      note: `Интервал ${p.maintenanceSettings.serviceIntervalKm} км`,
                      odoKm: p.maintenanceSettings.currentOdoKm,
                      dateIso: new Date().toISOString(),
                    },
                    ...p.maintenanceSettings.log,
                  ],
                },
              }))
            }
            className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 text-left cursor-pointer"
          >
            <div className="text-sm font-semibold">Плановое ТО прошёл</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Следующее через {svcLeft.toLocaleString('ru-RU')} км (было на{' '}
              {maint.serviceLastOdoKm.toLocaleString('ru-RU')} км)
            </div>
          </button>
        </div>

        {/* Сезонная резина и TPMS */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="text-sm font-semibold">Сезонная резина</div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <div>
              <div className="text-sm font-medium">Установленная резина</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {maint.tireRuleMode === 'country'
                  ? activeRule.lawNote
                  : `Зима ${maint.winterStartDay} ${MONTHS_SHORT_RU[maint.winterStartMonth - 1]} – ${maint.summerStartDay} ${MONTHS_SHORT_RU[maint.summerStartMonth - 1]}`}
              </div>
            </div>
            <SegmentedSwitch<'winter' | 'summer'>
              value={maint.tireType}
              options={[
                { value: 'winter', label: 'Зимняя' },
                { value: 'summer', label: 'Летняя' },
              ]}
              onChange={(tireType) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: { ...p.maintenanceSettings, tireType },
                }))
              }
              size="sm"
              ariaLabel="Установленная резина"
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Настройка дат смены резины
              </div>
              <SegmentedSwitch<'country' | 'custom'>
                value={maint.tireRuleMode}
                options={[
                  { value: 'country', label: 'По закону страны' },
                  { value: 'custom', label: 'Своя дата' },
                ]}
                onChange={(tireRuleMode) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    maintenanceSettings: { ...p.maintenanceSettings, tireRuleMode },
                  }))
                }
                size="sm"
                ariaLabel="Настройка дат смены резины"
              />
            </div>

            {maint.tireRuleMode === 'country' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {TIRE_COUNTRY_RULES.map((rule) => (
                  <button
                    key={rule.code}
                    type="button"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        maintenanceSettings: {
                          ...p.maintenanceSettings,
                          tireCountry: rule.code as TireCountryCode,
                        },
                      }))
                    }
                    className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-medium cursor-pointer ${
                      maint.tireCountry === rule.code
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {rule.name}
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="font-semibold">Переход на зимнюю</div>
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
                      className="w-16 min-h-[34px] px-2 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono-tabular"
                    />
                    <select
                      value={maint.winterStartMonth}
                      onChange={(e) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          maintenanceSettings: {
                            ...p.maintenanceSettings,
                            winterStartMonth: Number(e.target.value),
                          },
                        }))
                      }
                      className="flex-1 min-h-[34px] px-2 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                    >
                      {MONTHS_SHORT_RU.map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="font-semibold">Переход на летнюю</div>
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
                      className="w-16 min-h-[34px] px-2 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono-tabular"
                    />
                    <select
                      value={maint.summerStartMonth}
                      onChange={(e) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          maintenanceSettings: {
                            ...p.maintenanceSettings,
                            summerStartMonth: Number(e.target.value),
                          },
                        }))
                      }
                      className="flex-1 min-h-[34px] px-2 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                    >
                      {MONTHS_SHORT_RU.map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          <ToggleCard
            label="Учитывать температуру по погоде"
            hint="Подскажет переобуться раньше при похолодании ≤ +5 °C или потеплении ≥ +10 °C"
            checked={maint.tireWeatherAware}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, tireWeatherAware: v },
              }))
            }
          />

          <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <span className="text-sm font-medium">Единицы давления в шинах (TPMS)</span>
            <SegmentedSwitch<'bar' | 'psi'>
              value={settings.vehicleSettings.tpmsUnit}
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
              ariaLabel="Единицы давления в шинах"
            />
          </div>
        </div>

        {/* Другое обслуживание */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div>
            <div className="text-sm font-semibold">Другое обслуживание</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Добавить обслуживание: фильтры, свечи, тормоза, ремень, ОСАГО...
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {MAINT_PRESETS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() =>
                  onUpdateSettings((p) => ({
                    ...p,
                    maintenanceSettings: {
                      ...p.maintenanceSettings,
                      customItems: [
                        ...p.maintenanceSettings.customItems,
                        {
                          id: `maint-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          title: preset.title,
                          mode: preset.intervalKm > 0 ? 'both' : 'time',
                          intervalKm: preset.intervalKm,
                          lastOdoKm: p.maintenanceSettings.currentOdoKm,
                          intervalDays: preset.intervalDays,
                          lastDateIso: new Date().toISOString(),
                        },
                      ],
                    },
                  }))
                }
                className="min-h-[36px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-zinc-400"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                {preset.title}
              </button>
            ))}
          </div>
          {maint.customItems.length > 0 && (
            <div className="space-y-2">
              {maint.customItems.map((item) => (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold">{item.title}</div>
                    <div className="text-zinc-500 dark:text-zinc-400">
                      {item.intervalKm > 0 ? `Каждые ${item.intervalKm.toLocaleString('ru-RU')} км` : `${item.intervalDays} дн.`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        maintenanceSettings: {
                          ...p.maintenanceSettings,
                          customItems: p.maintenanceSettings.customItems.filter((x) => x.id !== item.id),
                        },
                      }))
                    }
                    className="w-8 h-8 rounded-lg grid place-items-center text-zinc-400 hover:text-[var(--accent-color)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* На главном экране */}
        <div className="space-y-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="text-sm font-semibold">На главном экране</div>
          <ToggleCard
            label="Обслуживание на главном экране"
            hint="В верхнем виджете показываются 2 ближайших по срочности параметра (масло, ТО, резина, другое)."
            checked={maint.showOnHome}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, showOnHome: v },
              }))
            }
          />
        </div>

        {/* Журнал обслуживания + Экспорт/Импорт */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="text-sm font-semibold">Журнал обслуживания</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={logTitle}
              onChange={(e) => setLogTitle(e.target.value)}
              placeholder="Работа (напр. Замена свечей и фильтров)"
              className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none"
            />
            <input
              type="text"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              placeholder="Масло/детали/стоимость (необяз.)"
              className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none"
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
            Добавить запись (на {maint.currentOdoKm.toLocaleString('ru-RU')} км)
          </button>

          {maint.log.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto car-scroll">
              {maint.log.map((entry) => (
                <div
                  key={entry.id}
                  className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold">{entry.title}</div>
                    <div className="text-zinc-500 dark:text-zinc-400">
                      {new Date(entry.dateIso).toLocaleDateString('ru-RU')} ·{' '}
                      {entry.odoKm.toLocaleString('ru-RU')} км
                      {entry.note ? ` · ${entry.note}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Удалить запись"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        maintenanceSettings: {
                          ...p.maintenanceSettings,
                          log: p.maintenanceSettings.log.filter((x) => x.id !== entry.id),
                        },
                      }))
                    }
                    className="w-8 h-8 rounded-lg grid place-items-center text-zinc-400 hover:text-[var(--accent-color)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Резервная копия настроек и истории ТО</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Сохраните JSON-файл при смене устройства или браузера
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportSettingsJson}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Экспорт
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Импорт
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

  if (activeTab === 'safe') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Безопасность
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Режим вождения, оповещения о скорости и пороговые сигналы OBD
          </p>
        </div>

        <ToggleCard
          label="Автоматический режим вождения"
          hint="Упрощает интерфейс и скрывает сложные разделы на скорости"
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
            Порог включения по скорости
          </div>
          <SegmentedSwitch<20 | 30 | 40>
            value={safety.drivingSpeedThreshold}
            options={([20, 30, 40] as const).map((kmh) => ({
              value: kmh,
              label: `${kmh} км/ч`,
            }))}
            onChange={(drivingSpeedThreshold) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, drivingSpeedThreshold },
              }))
            }
            size="sm"
            ariaLabel="Порог включения по скорости"
          />
        </div>

        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-100/80 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Проверка режима вождения
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Откроет экран движения; для выхода удерживайте «Снять блок» 1.5 с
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
            Проверить
          </button>
        </div>

        <ToggleCard
          label="Оповещение о превышении скорости"
          hint={`Звуковой сигнал (beep) при превышении ${safety.speedLimitKmh} км/ч в режиме вождения`}
          checked={safety.speedLimitAlert}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              safetySettings: { ...p.safetySettings, speedLimitAlert: v },
            }))
          }
        />

        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">Порог скорости для оповещения</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                При превышении этого значения в режиме вождения звучит сигнал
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
                className="w-20 min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono-tabular text-xs font-semibold text-center"
              />
              <span className="text-xs text-zinc-500">км/ч</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">Быстрый выбор порога</span>
            <SegmentedSwitch<number>
              value={safety.speedLimitKmh}
              options={[50, 60, 65, 70].map((val) => ({
                value: val,
                label: `${val} км/ч`,
              }))}
              onChange={(speedLimitKmh) =>
                onUpdateSettings((p) => ({
                  ...p,
                  safetySettings: { ...p.safetySettings, speedLimitKmh },
                }))
              }
              size="sm"
              ariaLabel="Быстрый выбор порога скорости"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Проверить громкость и тон сигнала (beep)
            </span>
            <button
              type="button"
              onClick={playAlertBeep}
              className="min-h-[36px] px-3.5 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Проверить сигнал
            </button>
          </div>
        </div>

        <ToggleCard
          label="Автоматическое управление фарами"
          checked={settings.vehicleSettings.autoHeadlights}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              vehicleSettings: { ...p.vehicleSettings, autoHeadlights: v },
            }))
          }
        />

        {/* Пороги показателей OBD */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <ToggleCard
            label="Оповещать о показателях"
            hint="Уведомления, цветовое выделение и запись событий при выходе параметров OBD за пороги"
            checked={safety.obdAlertsEnabled}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, obdAlertsEnabled: v },
              }))
            }
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Когда каждый показатель подаёт сигнал
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings((p) => ({
                  ...p,
                  safetySettings: {
                    ...p.safetySettings,
                    obdThresholds: DEFAULT_OBD_THRESHOLDS,
                  },
                }))
              }
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Сбросить все
            </button>
          </div>

          <div className="space-y-2">
            {OBD_THRESHOLD_META.map((item) => {
              const cfg = safety.obdThresholds[item.key];
              const isEditing = editingThreshold === item.key;
              return (
                <div
                  key={item.key}
                  className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => setEditingThreshold(isEditing ? null : item.key)}
                    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">{item.label}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {item.hint}
                      </div>
                    </div>
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--accent-color)] shrink-0">
                      {cfg.warn} / {cfg.crit} {item.unit}
                    </span>
                  </button>

                  {isEditing && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs">
                      <label className="space-y-1">
                        <span className="text-zinc-500">Предупреждение ({item.unit})</span>
                        <NumericInput
                          min={item.min}
                          max={item.max}
                          fallback={cfg.warn}
                          value={cfg.warn}
                          onChange={(nextVal) =>
                            onUpdateSettings((p) => ({
                              ...p,
                              safetySettings: {
                                ...p.safetySettings,
                                obdThresholds: {
                                  ...p.safetySettings.obdThresholds,
                                  [item.key]: {
                                    ...p.safetySettings.obdThresholds[item.key],
                                    warn: nextVal,
                                  },
                                },
                              },
                            }))
                          }
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono-tabular"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-zinc-500">Критично ({item.unit})</span>
                        <NumericInput
                          min={item.min}
                          max={item.max}
                          fallback={cfg.crit}
                          value={cfg.crit}
                          onChange={(nextVal) =>
                            onUpdateSettings((p) => ({
                              ...p,
                              safetySettings: {
                                ...p.safetySettings,
                                obdThresholds: {
                                  ...p.safetySettings.obdThresholds,
                                  [item.key]: {
                                    ...p.safetySettings.obdThresholds[item.key],
                                    crit: nextVal,
                                  },
                                },
                              },
                            }))
                          }
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono-tabular"
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Журнал событий */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Журнал событий ({obdEvents.length})</span>
            <button
              type="button"
              onClick={onClearObdEvents}
              disabled={obdEvents.length === 0}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 cursor-pointer"
            >
              Очистить
            </button>
          </div>
          {obdEvents.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {safety.obdAlertsEnabled
                ? 'Отклонений параметров OBD пока не зафиксировано.'
                : 'Запись событий приостановлена — включите «Оповещать о показателях».'}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto car-scroll">
              {obdEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-lg bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-2 text-xs"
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
                    {new Date(ev.at).toLocaleTimeString('ru-RU', {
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

  if (activeTab === 'system') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Система
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Язык, беспроводные модули, шина OBD-II / CAN, сетка ГУ и резервное копирование
          </p>
        </div>

        {/* Язык */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Язык</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {LANGUAGE_OPTIONS.map((opt) => {
              const supported = opt.code === 'auto' || opt.code === 'ru';
              const active = sys.language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  disabled={!supported}
                  onClick={() =>
                    supported &&
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, language: opt.code },
                    }))
                  }
                  className={`min-h-[44px] px-3 rounded-xl border flex items-center justify-between gap-2 text-xs text-left ${
                    !supported
                      ? 'bg-zinc-50/50 dark:bg-zinc-900/50 border-zinc-100 dark:border-zinc-800/50 text-zinc-400 cursor-not-allowed'
                      : active
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white cursor-pointer'
                      : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 cursor-pointer'
                  }`}
                >
                  <span className="font-medium truncate">{opt.label}</span>
                  {!supported ? (
                    <span className="text-[10px] opacity-70 shrink-0">Скоро</span>
                  ) : active ? (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Беспроводные модули и шина OBD-II / CAN */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Wifi className="w-4 h-4 text-[var(--accent-color)]" />
              <span>Сеть системы и Wi-Fi</span>
            </div>
            <button
              type="button"
              onClick={() => onToggleHardware('wifiEnabled')}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                settings.hardwareModules.wifiEnabled
                  ? 'text-white'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
              }`}
              style={
                settings.hardwareModules.wifiEnabled
                  ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                  : undefined
              }
            >
              {isNativeAndroid && !capabilities.canToggleWifi
                ? 'Настройки Wi-Fi ОС'
                : settings.hardwareModules.wifiEnabled
                  ? 'Wi-Fi Вкл'
                  : 'Wi-Fi Выкл'}
            </button>
          </div>
          {isNativeAndroid && !capabilities.canToggleWifi && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
              В Android 10+ переключение Wi-Fi выполняется через системную панель или с привилегиями системного приложения.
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
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-zinc-500 dark:text-zinc-400">Текущий статус сети ОС</div>
              <div className="font-mono-tabular font-semibold text-sm mt-1">
                {network.online ? 'В сети' : 'Нет подключения'}
                {network.effectiveType ? ` (${network.effectiveType.toUpperCase()})` : ''}
                {network.downlinkMbps !== null ? ` · ${network.downlinkMbps} Мбит/с` : ''}
              </div>
            </div>
            <label className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 block">
              <span className="text-zinc-500 dark:text-zinc-400 block">Имя сети (SSID)</span>
              <input
                type="text"
                maxLength={48}
                placeholder="Определяется системой или вручную"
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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Bluetooth className="w-4 h-4 text-[var(--accent-color)]" />
              <span>Bluetooth: разделение состояний</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshAndroidBluetooth}
                className="min-h-[36px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium cursor-pointer"
              >
                Обновить из Android
              </button>
              {isNativeAndroid && (
                <button
                  type="button"
                  onClick={() => getNativeBridge()?.openSystemSettings?.('bluetooth')}
                  className="min-h-[36px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium cursor-pointer"
                >
                  Настройки BT ОС
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleHardware('bluetoothEnabled')}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  settings.hardwareModules.bluetoothEnabled
                    ? 'text-white'
                    : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                }`}
                style={
                  settings.hardwareModules.bluetoothEnabled
                    ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                    : undefined
                }
              >
                {isNativeAndroid && !capabilities.canToggleBluetooth
                  ? 'Панель BT ОС'
                  : settings.hardwareModules.bluetoothEnabled
                    ? 'BT Вкл'
                    : 'BT Выкл'}
              </button>
            </div>
          </div>
          {btProbeMsg && (
            <div className="text-xs text-zinc-500 bg-zinc-50 dark:bg-zinc-900 p-2.5 rounded-xl">
              {btProbeMsg}
            </div>
          )}

          {/* 1. Фактически подключённые устройства (только из Kotlin Bridge) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Подключённые сейчас ({connectedBtDevices.length})
            </div>
            {connectedBtDevices.length > 0 ? (
              connectedBtDevices.map((dev) => (
                <div
                  key={dev.id}
                  className="min-h-[46px] px-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {dev.name}
                    </div>
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                      Подключено по Android BT {dev.address ? `· ${dev.address}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleBtConnectionClick(dev.name, dev.address || dev.id, false)}
                    className="min-h-[32px] px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer shrink-0"
                  >
                    Отключить
                  </button>
                </div>
              ))
            ) : (
              <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                Нет фактически подключённых Bluetooth-устройств
              </div>
            )}
          </div>

          {/* 2. Спаренные в Android ОС (bonded devices) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Спаренные в Android ({androidPairedDevices.filter((d) => !d.connected).length})
            </div>
            {androidPairedDevices.filter((d) => !d.connected).length > 0 ? (
              androidPairedDevices
                .filter((d) => !d.connected)
                .map((dev) => (
                  <div
                    key={dev.id}
                    className="min-h-[46px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{dev.name}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Спарено в Android {dev.address ? `· ${dev.address}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleBtConnectionClick(dev.name, dev.address || dev.id, true)}
                      className="min-h-[32px] px-3 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold cursor-pointer shrink-0"
                    >
                      Подключить
                    </button>
                  </div>
                ))
            ) : (
              <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                {isNativeAndroid
                  ? 'Ожидаются данные BluetoothAdapter.bondedDevices из Kotlin'
                  : 'Список спаренных устройств доступен только внутри Android APK'}
              </div>
            )}
          </div>

          {/* 3. Локально сохранённые профили (не отражают статус подключения) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Сохранённые профили ({savedBtDevices.length})
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={40}
                placeholder="Добавить профиль (напр. ELM327 или Телефон)"
                value={savedBtInput}
                onChange={(e) => setSavedBtInput(e.target.value)}
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = savedBtInput.trim();
                  if (!trimmed) return;
                  onSaveBtDevice(trimmed);
                  setSavedBtInput('');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Сохранить</span>
              </button>
            </div>
            {savedBtDevices.length > 0 && (
              <div className="space-y-1.5">
                {savedBtDevices.map((dev) => (
                  <div
                    key={dev.id}
                    className="min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{dev.name}</div>
                      <div className="text-[11px] text-zinc-400">
                        Сохранённый профиль · не подключён
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveSavedBtDevice(dev.id)}
                      aria-label={`Удалить профиль ${dev.name}`}
                      className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* OBD-II / CAN */}
          <div className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Cable className="w-4 h-4 text-[var(--accent-color)]" />
                <span>Подключение к OBD-II / CAN-шине</span>
              </div>
              <span
                className={`text-xs font-mono-tabular font-semibold ${
                  canStatus.connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'
                }`}
              >
                {canStatus.connected
                  ? `${canStatus.adapterName ?? 'Подключено'} · ${canStatus.protocol ?? 'CAN'}`
                  : 'Шина не подключена'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleDemoObd}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  canStatus.source === 'demo-emu'
                    ? 'text-white'
                    : 'bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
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
                {canStatus.source === 'demo-emu' ? 'Выкл. демо' : 'Демо OBD-II'}
              </button>
              <button
                type="button"
                onClick={onConnectSerialObd}
                className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Usb className="w-3.5 h-3.5" />
                OBD-II USB (ELM327)
              </button>
              <button
                type="button"
                onClick={onConnectBleObd}
                className="min-h-[38px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Bluetooth className="w-3.5 h-3.5" />
                {isNativeAndroid ? 'OBD-II BT / BLE (ELM327)' : 'OBD-II BLE (ELM327)'}
              </button>
              <button
                type="button"
                onClick={onOpenTelemetryModal}
                className="min-h-[38px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Консоль OBD-II
              </button>
              {canStatus.connected && (
                <button
                  type="button"
                  onClick={onDisconnectCan}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-[var(--accent-color)] cursor-pointer"
                >
                  Отключить
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={wsUrlInput}
                onChange={(e) => setWsUrlInput(e.target.value)}
                placeholder="ws://127.0.0.1:8765"
                className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono-tabular text-xs focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = wsUrlInput.trim() || 'ws://127.0.0.1:8765';
                  onUpdateSettings((p) => ({ ...p, canWsUrl: trimmed }));
                  onConnectWsCan(trimmed);
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PlugZap className="w-3.5 h-3.5" />
                CAN WebSocket
              </button>
            </div>
          </div>
        </div>

        {/* Разрешение ГУ, Android, виджеты */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Профиль разрешения (масштаб сетки)
            </div>
            <SegmentedSwitch<ResolutionPreset>
              value={settings.launcherLayout.resolutionPreset}
              options={[
                { id: 'auto', label: 'Авто (100%)' },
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
              ariaLabel="Профиль разрешения"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Целевая версия Android
            </div>
            <SegmentedSwitch<AndroidTarget>
              value={settings.launcherLayout.androidTarget}
              options={[
                { value: 'android-6', label: 'Android 6.0 (2 ГБ ОЗУ)' },
                { value: 'android-7+', label: 'Android 7.1+ (2–4 ГБ ОЗУ)' },
              ]}
              onChange={(androidTarget) =>
                onUpdateSettings((p) => ({
                  ...p,
                  launcherLayout: { ...p.launcherLayout, androidTarget },
                }))
              }
              size="sm"
              ariaLabel="Целевой Android"
            />
          </div>
        </div>

        {/* Резервная копия */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="text-sm font-semibold">Резервная копия</div>
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Сохранить копию</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Настройки, обслуживание, пробег и история автомобиля в одном файле.
              </div>
            </div>
            <button
              type="button"
              onClick={exportSettingsJson}
              className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Сохранить
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Восстановить из копии</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Восстановите всё после сброса экрана или перенесите на другой экран
              </div>
            </div>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Выбрать файл
            </button>
          </div>

          <ToggleCard
            label="Автоматическая копия"
            hint={
              sys.lastBackupAt
                ? `При каждом изменении копия обновляется на устройстве · сохранено ${new Date(
                    sys.lastBackupAt,
                  ).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
                : 'При каждом изменении копия обновляется на устройстве'
            }
            checked={sys.autoBackup}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                systemSettings: { ...p.systemSettings, autoBackup: v },
              }))
            }
          />
          {backupMsg && <div className="text-xs text-zinc-500 dark:text-zinc-400">{backupMsg}</div>}
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>

        {/* Диагностика и выгрузка лога ошибок */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold">Логи и отчёт об ошибках</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Сохраните файл диагностики (ошибки JS/React, Android Core и OBD-II), чтобы приложить в чат для разбора.
              </div>
            </div>
            {totalIssueCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-mono-tabular font-semibold">
                Ошибок: {totalIssueCount}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadDiagnosticLog}
              className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать лог (.txt)
            </button>
            <button
              type="button"
              onClick={() => void handleShareDiagnosticLog()}
              className="min-h-[38px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Поделиться
            </button>
            <button
              type="button"
              onClick={() => void handleCopyDiagnosticLog()}
              className="min-h-[38px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Копировать
            </button>
            {onOpenApkDiagnostics && (
              <button
                type="button"
                onClick={onOpenApkDiagnostics}
                className="min-h-[38px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Открыть журнал ({appLogs.length + systemEvents.length})
              </button>
            )}
          </div>
          {diagNotice && (
            <div className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 break-all">
              {diagNotice}
            </div>
          )}
        </div>

        {/* При включении */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="text-sm font-semibold">При включении</div>
          <button
            type="button"
            onClick={() => onRequestDefaultLauncher()}
            className="w-full p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-medium">Лаунчер по умолчанию (HOME)</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {launcherStatus?.isDefaultLauncher
                  ? 'MoonDrive сейчас назначен главным экраном устройства'
                  : launcherStatus?.currentHomeLabel
                    ? `Текущий главный экран: ${launcherStatus.currentHomeLabel}`
                    : 'Тот, что появляется при включении и при нажатии «Домой»'}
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
                  ? 'Активен'
                  : 'Назначить'
                : 'Только Android APK'}
            </span>
          </button>

          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[42px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Сбросить локальные настройки
          </button>
        </div>
      </div>
    );
  }

  // activeTab === 'apk' — О программе
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          О программе
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Сведения о версии, обновления и системные настройки головного устройства
        </p>
      </div>

      <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-base font-bold">MoonDrive</span>
          <span className="px-2.5 py-0.5 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular">
            {getNativeBridge() ? 'Android APK' : 'Веб / PWA'}
          </span>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Автомобильный лаунчер с OBD-II телеметрией, навигацией и аудиоплеером
        </p>
      </div>

      <div className="space-y-2.5">
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium">Обновление с GitHub</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Проверка актуальной сборки и обновления интерфейса
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[38px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
          >
            Обновить веб-приложение
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">Главный экран Android (HOME Launcher)</span>
                {isNativeAndroid && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      launcherStatus?.isDefaultLauncher
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {launcherStatus?.isDefaultLauncher ? 'MoonDrive по умолчанию' : 'Не назначен'}
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {isNativeAndroid
                  ? launcherStatus?.isDefaultLauncher
                    ? 'Кнопка «Домой» и автозапуск оболочки закреплены за MoonDrive'
                    : `Текущий лаунчер: ${launcherStatus?.currentHomeLabel || launcherStatus?.currentHomePackage || 'не определён'}`
                  : 'Назначение системным HOME-лаунчером доступно только внутри Android APK'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const res = onRequestDefaultLauncher();
                setApkNotice(res.message || res.reason || `Статус: ${res.status}`);
              }}
              className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer shrink-0"
            >
              {launcherStatus?.isDefaultLauncher ? 'Проверить / сменить' : 'Назначить главным'}
            </button>
          </div>
          {apkNotice && (
            <div className="text-xs rounded-xl px-3 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
              {apkNotice}
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">Разрешения Android (PermissionManager)</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {isNativeAndroid && permissionsState?.summary
                  ? `Выдано ${permissionsState.summary.granted} из ${permissionsState.summary.total} · повторная проверка при возврате из настроек`
                  : 'Единое управление runtime и специальными разрешениями Android'}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onRecheckPermissions()}
                className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Проверить
              </button>
              <button
                type="button"
                onClick={() => onRequestAllRuntimePermissions()}
                className="min-h-[36px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
              >
                Запросить runtime
              </button>
            </div>
          </div>

          {permissionFeedback && (
            <div className="text-xs rounded-xl px-3 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
              {permissionFeedback}
            </div>
          )}

          {isNativeAndroid && permissionsState?.permissions ? (
            <div className="space-y-2">
              {permissionsState.permissions.map((perm) => {
                const statusBadge = perm.granted
                  ? 'Выдано'
                  : perm.permanentlyDenied
                    ? 'Отклонено навсегда'
                    : perm.kind === 'special'
                      ? 'Нужны настройки ОС'
                      : 'Не выдано';
                return (
                  <div
                    key={perm.key}
                    className="p-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5"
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
                        className="min-h-[34px] px-3 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        {perm.requiresSystemSettings ? 'Открыть настройки' : 'Запросить'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold">Глобальная яркость (WRITE_SETTINGS)</div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {isNativeAndroid
                    ? capabilities.canWriteSettings || capabilities.canSetBrightness
                      ? 'Разрешение выдано — яркость экрана управляется через Settings.System'
                      : 'Разрешение не выдано — сейчас используется программное затемнение'
                    : 'Доступно только внутри собранного Android APK'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenPermissionSettings('write_settings')}
                className="min-h-[36px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer"
              >
                {capabilities.canWriteSettings || capabilities.canSetBrightness
                  ? 'Разрешение активно'
                  : 'Выдать WRITE_SETTINGS'}
              </button>
            </div>
          )}
        </div>

        {/* Проверка доступности функций на конкретном устройстве */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">Диагностика функций устройства</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {deviceFeatures
                  ? `${deviceFeatures.manufacturer} ${deviceFeatures.model} · Android ${deviceFeatures.androidRelease} (SDK ${deviceFeatures.sdkInt})`
                  : 'Аппаратные и системные возможности проверяются через Android Core'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRefreshSystemDiagnostics()}
              className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Обновить
            </button>
          </div>

          {deviceFeatures ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                {
                  label: 'Wi-Fi / прямое вкл.',
                  ok: deviceFeatures.wifiHardware,
                  detail: deviceFeatures.wifiDirectToggle ? 'Прямое API' : 'Через панель ОС',
                },
                {
                  label: 'Bluetooth / BLE',
                  ok: deviceFeatures.bluetoothHardware,
                  detail: deviceFeatures.bleHardware ? 'Classic + BLE' : 'Без BLE',
                },
                {
                  label: 'GPS-модуль',
                  ok: deviceFeatures.gpsHardware,
                  detail:
                    deviceFeatures.gpsProviders.length > 0
                      ? deviceFeatures.gpsProviders.join(', ')
                      : 'Провайдеры не найдены',
                },
                {
                  label: 'Датчик освещённости (LUX)',
                  ok: deviceFeatures.lightSensor,
                  detail: deviceFeatures.lightSensor ? 'Доступен' : 'Отсутствует на плате',
                },
                {
                  label: 'USB Host (OTG)',
                  ok: deviceFeatures.usbHostOtg,
                  detail: deviceFeatures.usbHostOtg ? 'ELM327 USB / CAN' : 'Нет USB Host',
                },
                {
                  label: 'Системная громкость',
                  ok: !deviceFeatures.audioVolumeFixed,
                  detail: deviceFeatures.audioVolumeFixed
                    ? 'Фиксированная (MCU)'
                    : 'AudioManager STREAM_MUSIC',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="p-2.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2"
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
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {item.ok ? 'Есть' : 'Нет'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {isNativeAndroid
                ? 'Нажмите «Обновить» для опроса модулей устройства'
                : 'Веб-режим: аппаратная проверка Android недоступна'}
            </div>
          )}
        </div>

        {/* Единый журнал ошибок и системных событий */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">
                Чтение ошибок и системный лог ({appLogs.length + systemEvents.length})
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                JS/React: {appLogs.length} · Android Core: {systemEvents.length} · Ошибок: {totalIssueCount}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadDiagnosticLog}
                className="min-h-[34px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать (.txt)
              </button>
              <button
                type="button"
                onClick={() => void handleShareDiagnosticLog()}
                className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                Отправить
              </button>
              <button
                type="button"
                onClick={() => void handleCopyDiagnosticLog()}
                className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Копировать
              </button>
              <button
                type="button"
                onClick={handleClearAllLogs}
                disabled={appLogs.length === 0 && systemEvents.length === 0}
                className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-rose-600 dark:text-rose-400 disabled:opacity-40 cursor-pointer"
              >
                Очистить
              </button>
            </div>
          </div>

          <SegmentedSwitch<'all' | 'issues' | 'app' | 'android'>
            value={sysLogFilter}
            options={[
              { value: 'all', label: `Все (${appLogs.length + systemEvents.length})` },
              { value: 'issues', label: `Ошибки (${totalIssueCount})` },
              { value: 'app', label: `JS / React (${appLogs.length})` },
              { value: 'android', label: `Android (${systemEvents.length})` },
            ]}
            onChange={setSysLogFilter}
            size="sm"
            ariaLabel="Фильтр журнала ошибок"
          />

          {diagNotice && (
            <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 break-all">
              {diagNotice}
            </div>
          )}

          {(() => {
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

            const merged: MergedLogItem[] = [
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
                badgeTone: (
                  ev.status === 'success' && ev.level !== 'error'
                    ? 'ok'
                    : ev.status === 'unavailable' || ev.level === 'warn'
                      ? 'warn'
                      : 'err'
                ) as 'ok' | 'warn' | 'err',
                meta: `Android/${ev.category} · ${ev.code}`,
                message: ev.message,
              })),
            ].sort((a, b) => b.timestamp - a.timestamp);

            const visibleEvents = merged.filter((item) => {
              if (sysLogFilter === 'issues') return item.badgeTone !== 'ok';
              if (sysLogFilter === 'app') return item.origin === 'app';
              if (sysLogFilter === 'android') return item.origin === 'android';
              return true;
            });

            if (visibleEvents.length === 0) {
              return (
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {sysLogFilter === 'issues'
                    ? 'Ошибок и сбоев пока не зафиксировано.'
                    : 'Журнал пока пуст.'}
                </div>
              );
            }

            return (
              <div className="space-y-1.5 max-h-72 overflow-y-auto car-scroll">
                {visibleEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1 text-xs"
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
                        {new Date(ev.timestamp).toLocaleTimeString('ru-RU', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                    {ev.stack && (
                      <pre className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900 rounded-lg p-2 max-h-24 overflow-auto whitespace-pre-wrap break-all">
                        {ev.stack}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>

        <button
          type="button"
          onClick={() => {
            const bridge = getNativeBridge();
            if (bridge?.openSystemSettings) {
              bridge.openSystemSettings('main');
            } else {
              setApkNotice('Доступно только внутри собранного Android APK');
            }
          }}
          className="w-full p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div>
            <div className="text-sm font-medium">Системные настройки Android</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Быстрый переход в Wi-Fi, Bluetooth и параметры головного устройства.
            </div>
          </div>
          <Sliders className="w-4 h-4 text-zinc-400 shrink-0" />
        </button>

        {apkNotice && (
          <div className="text-xs text-zinc-500 dark:text-zinc-400 px-1">{apkNotice}</div>
        )}
      </div>
    </div>
  );
};
