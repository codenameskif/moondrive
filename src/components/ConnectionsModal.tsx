import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Bluetooth,
  BluetoothConnected,
  Compass,
  Cpu,
  ExternalLink,
  Gauge,
  Headphones,
  Info,
  Lock,
  MonitorOff,
  Moon,
  Plane,
  Power,
  Radio,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  Signal,
  Smartphone,
  Sun,
  Trash2,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AudioSettings,
  BluetoothDevice,
  CanBusStatus,
  GpsReading,
  HardwareModules,
  NetworkLiveStatus,
  ThemeMode,
} from '../types/launcher';
import type {
  HardwareActionFeedback,
  HeadUnitPlatformSnapshot,
  NativeBtScanStateSnapshot,
  NativeOperationResult,
  NativePermissionsSnapshot,
  NativeSystemSettingsSection,
  NativeWifiStateSnapshot,
  SystemCapabilities,
} from '../types/nativeBridge';
import { ToggleSlider } from './ToggleSlider';
import { getNativeBridge } from '../utils/nativeBridge';
import { ToggleTrack } from './ToggleSwitch';
import { t, useLang } from '../utils/i18n';

export type ConnectionsModalTab = 'bluetooth' | 'wifi' | 'vehicle' | 'system';

interface ConnectionsModalProps {
  open: boolean;
  initialTab?: ConnectionsModalTab;
  onClose: () => void;
  hardware: HardwareModules;
  network: NetworkLiveStatus;
  gps: GpsReading;
  canStatus: CanBusStatus;
  isNativeAndroid: boolean;
  capabilities: SystemCapabilities;
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  permissionsState?: NativePermissionsSnapshot | null;
  hardwareFeedback?: HardwareActionFeedback | null;
  btFeedback?: string | null;
  onClearBtFeedback?: () => void;
  onClearHardwareFeedback?: () => void;
  androidPairedDevices: BluetoothDevice[];
  connectedBtDevices: BluetoothDevice[];
  wifiState: NativeWifiStateSnapshot | null;
  btScanState: NativeBtScanStateSnapshot | null;
  onToggleHardware: (
    key: keyof Pick<
      HardwareModules,
      'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'
    >,
  ) => void;
  onRefreshBluetooth: () => BluetoothDevice[] | null;
  onConnectBtDevice: (idOrAddress: string, connect: boolean) => void;
  onScanBluetooth: () => NativeOperationResult;
  onStopBluetoothScan: () => NativeOperationResult;
  onPairBluetooth: (address: string) => NativeOperationResult;
  onUnpairBluetooth: (address: string) => NativeOperationResult;
  onRefreshWifi: () => NativeOperationResult | NativeWifiStateSnapshot | null;
  onScanWifi: () => NativeOperationResult;
  onRequestPermission: (key: string) => void;
  onOpenTelemetry: () => void;
  onDisconnectCan: () => void;
  audio: AudioSettings;
  themeMode: ThemeMode;
  isDark: boolean;
  ramTotalGb: number | null;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onDisplayOff: () => void;
  onOpenSettings: () => void;
  onOpenDevicePairing?: (tab?: 'bluetooth' | 'obd' | 'tpms') => void;
  onOpenPermissionSettings?: (key: string) => boolean;
  onReboot: () => void;
  onPowerOff: () => void;
}

interface QuickSliderRowProps {
  icon: React.ReactNode;
  value: number;
  min: number;
  max: number;
  ariaLabel: string;
  onChange: (nextVal: number) => void;
}

const QuickSliderRow: React.FC<QuickSliderRowProps> = ({
  icon,
  value,
  min,
  max,
  ariaLabel,
  onChange,
}) => {
  const clamped = Math.min(max, Math.max(min, value));

  return (
    <div className="flex items-center gap-2.5">
      <div className="w-20 h-10 shrink-0 flex items-center justify-start gap-2.5 pl-1 text-zinc-900 dark:text-zinc-100">
        {icon}
        <span className="font-mono-tabular text-base font-semibold">{clamped}</span>
      </div>

      <ToggleSlider
        value={clamped}
        min={min}
        max={max}
        ariaLabel={ariaLabel}
        onChange={onChange}
        size="md"
        className="flex-1"
      />
    </div>
  );
};

function renderBtIcon(type: string | undefined) {
  if (type === 'phone') return <Smartphone className="w-4 h-4 shrink-0" />;
  if (type === 'obd') return <Cpu className="w-4 h-4 shrink-0" />;
  if (type === 'tpms') return <Gauge className="w-4 h-4 shrink-0" />;
  return <Headphones className="w-4 h-4 shrink-0" />;
}

function getBtTypeLabel(type: string | undefined): string | null {
  if (type === 'tpms') return 'TPMS';
  if (type === 'obd') return 'OBD-II';
  if (type === 'phone') return t('Телефон');
  if (type === 'audio') return t('Аудио');
  return null;
}

function getPlatformVendorLabel(platform?: HeadUnitPlatformSnapshot | null): string {
  if (!platform) return 'Android';
  if (platform.platformVendor === 'fyt' || platform.fytMcuDetected) return 'FYT MCU';
  if (platform.platformVendor === 'topway' || platform.topwayBtDetected) return 'Topway';
  if (platform.platformVendor === 'mtc' || platform.mtcDetected) return 'MTC / HCT';
  return 'Android';
}

export const ConnectionsModal: React.FC<ConnectionsModalProps> = ({
  open,
  initialTab = 'bluetooth',
  onClose,
  hardware,
  network,
  gps,
  canStatus,
  isNativeAndroid,
  capabilities,
  headUnitPlatform,
  permissionsState,
  hardwareFeedback,
  btFeedback,
  onClearBtFeedback,
  onClearHardwareFeedback,
  androidPairedDevices,
  connectedBtDevices,
  wifiState,
  btScanState,
  onToggleHardware,
  onRefreshBluetooth,
  onConnectBtDevice,
  onScanBluetooth,
  onStopBluetoothScan,
  onPairBluetooth,
  onUnpairBluetooth,
  onRefreshWifi,
  onScanWifi,
  onRequestPermission,
  onOpenTelemetry,
  onDisconnectCan,
  audio,
  themeMode,
  isDark,
  ramTotalGb,
  onAudioChange,
  onThemeModeChange,
  onDisplayOff,
  onOpenSettings,
  onOpenDevicePairing,
  onOpenPermissionSettings,
  onReboot,
  onPowerOff,
}) => {
  useLang();
  const [activeTab, setActiveTab] = useState<ConnectionsModalTab>(initialTab);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [dismissedBannerMsg, setDismissedBannerMsg] = useState<string | null>(null);
  const [pendingPowerAction, setPendingPowerAction] = useState<'reboot' | 'shutdown' | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, open]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setLocalNotice(null);
    setDismissedBannerMsg(null);
    setPendingPowerAction(null);
    if (isNativeAndroid) {
      onRefreshBluetooth();
      onRefreshWifi();
    }
  }, [open, initialTab, isNativeAndroid, onRefreshBluetooth, onRefreshWifi]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingPowerAction(null);
        if (btScanState?.scanning) {
          onStopBluetoothScan();
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, btScanState?.scanning, onStopBluetoothScan, onClose]);

  const sortedPaired = useMemo(() => {
    return [...androidPairedDevices].sort((a, b) => Number(b.connected) - Number(a.connected));
  }, [androidPairedDevices]);

  if (!open) return null;

  const openNativePanelOrSettings = (section: NativeSystemSettingsSection) => {
    setDismissedBannerMsg(null);
    const bridge = getNativeBridge();
    if (!bridge?.openSystemSettings) {
      setLocalNotice(t('Системная панель Android доступна только внутри APK'));
      return;
    }
    const ok = bridge.openSystemSettings(section);
    if (!ok) {
      setLocalNotice(t('Не удалось открыть системную панель Android'));
    }
  };

  const handleClose = () => {
    setPendingPowerAction(null);
    if (btScanState?.scanning) {
      onStopBluetoothScan();
    }
    onClose();
  };

  const cycleThemeMode = () => {
    const next: ThemeMode =
      themeMode === 'auto-time' ? 'light' : themeMode === 'light' ? 'dark' : 'auto-time';
    onThemeModeChange(next);
  };

  const themeLabel =
    themeMode === 'auto-time' ? t('Авто тема') : themeMode === 'light' ? t('День') : t('Ночь');

  const handleToggleBt = () => {
    setDismissedBannerMsg(null);
    if (isNativeAndroid && !hardware.bluetoothEnabled && !capabilities.canToggleBluetooth) {
      openNativePanelOrSettings('bt_enable');
      return;
    }
    onToggleHardware('bluetoothEnabled');
  };

  const handleToggleWifi = () => {
    setDismissedBannerMsg(null);
    if (isNativeAndroid && !capabilities.canToggleWifi) {
      openNativePanelOrSettings('wifi');
      return;
    }
    onToggleHardware('wifiEnabled');
  };

  const handleScanBtClick = () => {
    setDismissedBannerMsg(null);
    if (btScanState?.scanning) {
      const res = onStopBluetoothScan();
      setLocalNotice(res.message || res.reason || t('Поиск остановлен'));
      return;
    }
    const res = onScanBluetooth();
    setLocalNotice(res.message || res.reason || null);
  };

  const handleScanWifiClick = () => {
    setDismissedBannerMsg(null);
    const res = onScanWifi();
    setLocalNotice(res.message || res.reason || null);
  };

  const wifiConnected = Boolean(wifiState?.connected ?? (hardware.wifiEnabled && network.online));
  const wifiSsid = wifiState?.ssid || hardware.wifiSsid || '';
  const freqBand =
    wifiState?.frequencyMhz && wifiState.frequencyMhz > 0
      ? wifiState.frequencyMhz >= 4900
        ? t('5 ГГц')
        : t('2.4 ГГц')
      : null;

  const rawBanner =
    localNotice ||
    btFeedback ||
    (hardwareFeedback && hardwareFeedback.outcome !== 'success' ? hardwareFeedback.message : null);
  const displayBanner = rawBanner && rawBanner !== dismissedBannerMsg ? rawBanner : null;

  return (
    <div
      className="absolute inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Центр подключений')}
        className="w-full max-w-2xl max-h-full md-card-lg shadow-lg flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Quick Hardware Switch Strip + Tab Selector */}
        <div className="px-4 sm:px-5 pt-3.5 sm:pt-4 pb-3 space-y-3 shrink-0 bg-zinc-50/70 dark:bg-[#333742]/40 border-b border-zinc-200/80 dark:border-zinc-700/80">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
              {t('Центр подключений')}
            </h2>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('Закрыть')}
              title={t('Закрыть')}
              className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#333742] hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 car-transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={hardware.bluetoothEnabled && !hardware.airplaneMode}
              onClick={handleToggleBt}
              className={`min-h-[56px] px-3 py-2 rounded-2xl border text-left flex items-center justify-between gap-2 car-transition cursor-pointer ${
                hardware.bluetoothEnabled && !hardware.airplaneMode
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-white dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Bluetooth className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Bluetooth</div>
                  <div className="text-[11px] opacity-75 truncate">
                    {hardware.bluetoothEnabled && !hardware.airplaneMode
                      ? connectedBtDevices[0]?.name || t('Активен')
                      : t('Отключён')}
                  </div>
                </div>
              </div>
              <ToggleTrack checked={hardware.bluetoothEnabled && !hardware.airplaneMode} size="sm" />
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={wifiConnected && !hardware.airplaneMode}
              onClick={handleToggleWifi}
              className={`min-h-[56px] px-3 py-2 rounded-2xl border text-left flex items-center justify-between gap-2 car-transition cursor-pointer ${
                wifiConnected && !hardware.airplaneMode
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-white dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {wifiConnected ? (
                  <Wifi className="w-4 h-4 shrink-0" />
                ) : (
                  <WifiOff className="w-4 h-4 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Wi-Fi</div>
                  <div className="text-[11px] opacity-75 truncate">
                    {hardware.airplaneMode
                      ? t('Режим полёта')
                      : wifiSsid || (hardware.wifiEnabled ? t('Поиск сети') : t('Отключён'))}
                  </div>
                </div>
              </div>
              <ToggleTrack checked={wifiConnected && !hardware.airplaneMode} size="sm" />
            </button>

            <button
              type="button"
              onClick={() =>
                isNativeAndroid
                  ? openNativePanelOrSettings('internet')
                  : onToggleHardware('gsmEnabled')
              }
              className={`min-h-[56px] px-3 py-2 rounded-2xl border text-left flex items-center gap-2.5 car-transition cursor-pointer ${
                network.online && hardware.gsmEnabled && !hardware.airplaneMode
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-white dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
              }`}
            >
              <Signal className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{t('Интернет')}</div>
                <div className="text-[11px] opacity-75 truncate">
                  {hardware.airplaneMode
                    ? t('Режим полёта')
                    : hardware.gsmOperator || network.effectiveType?.toUpperCase() || (network.online ? t('В сети') : t('Нет сети'))}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('vehicle')}
              className={`min-h-[56px] px-3 py-2 rounded-2xl border text-left flex items-center gap-2.5 car-transition cursor-pointer ${
                canStatus.connected
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-white dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">OBD-II / GPS</div>
                <div className="text-[11px] opacity-75 truncate">
                  {canStatus.connected
                    ? canStatus.adapterName || canStatus.protocol || t('Подключён')
                    : gps.available
                      ? t('GPS активен')
                      : t('Отключён')}
                </div>
              </div>
            </button>
          </div>

          {/* Segmented Tab Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-2xl bg-zinc-200/75 dark:bg-zinc-700/80">
            {[
              { id: 'bluetooth' as const, label: `Bluetooth (${sortedPaired.length})` },
              {
                id: 'wifi' as const,
                label: wifiState?.networks?.length
                  ? t('Wi-Fi и Сеть ({})', wifiState.networks.length)
                  : t('Wi-Fi и Сеть'),
              },
              { id: 'vehicle' as const, label: t('OBD-II и GPS') },
              { id: 'system' as const, label: t('Экран и Система') },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#2A2D36] text-zinc-900 dark:text-zinc-100 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Scrollable Body */}
        <div
          ref={bodyScrollRef}
          className="flex-1 min-h-0 overflow-y-auto car-scroll p-4 sm:p-5 space-y-4"
        >
          {displayBanner && (
            <div className="px-3.5 py-2 rounded-2xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-300 flex items-center justify-between gap-2">
              <span className="min-w-0">{displayBanner}</span>
              <button
                type="button"
                onClick={() => {
                  setLocalNotice(null);
                  setDismissedBannerMsg(displayBanner);
                  onClearBtFeedback?.();
                  onClearHardwareFeedback?.();
                }}
                className="min-w-[44px] min-h-[44px] -my-1.5 -mr-2 rounded-xl flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 shrink-0 cursor-pointer"
                aria-label={t('Скрыть уведомление')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB 1: BLUETOOTH */}
          {activeTab === 'bluetooth' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {hardware.bluetoothEnabled
                    ? t('Адаптер активен · спаренных: {}', sortedPaired.length)
                    : t('Включите Bluetooth для управления аудио (A2DP), звонками (HFP) и OBD')}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleScanBtClick}
                    disabled={!hardware.bluetoothEnabled}
                    className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {btScanState?.scanning ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        {t('Остановить поиск')}
                      </>
                    ) : (
                      <>
                        <Search className="w-3.5 h-3.5" />
                        {t('Найти устройства')}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRefreshBluetooth()}
                    className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t('Обновить')}
                  </button>
                  {onOpenDevicePairing && (
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        onOpenDevicePairing('bluetooth');
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Bluetooth className="w-3.5 h-3.5" />
                      {t('Мастер устройств (BT · OBD · TPMS)')}
                    </button>
                  )}
                  {isNativeAndroid && (
                    <button
                      type="button"
                      onClick={() => openNativePanelOrSettings('bluetooth')}
                      className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {t('Настройки BT ОС')}
                    </button>
                  )}
                </div>
              </div>

              {isNativeAndroid && capabilities.canAccessBluetooth === false && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
                  <span>{t('Для списка и поиска Bluetooth-устройств требуется разрешение Android')}</span>
                  <button
                    type="button"
                    onClick={() => onRequestPermission('bluetooth')}
                    className="min-h-[44px] px-3.5 rounded-xl bg-amber-500 text-white font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {t('Разрешить Bluetooth')}
                  </button>
                </div>
              )}

              {isNativeAndroid &&
                (headUnitPlatform?.fytMcuDetected ||
                  headUnitPlatform?.topwayBtDetected ||
                  headUnitPlatform?.mtcDetected ||
                  (headUnitPlatform?.btProfilesReady &&
                    (!headUnitPlatform.btProfilesReady.a2dpProxyReady ||
                      !headUnitPlatform.btProfilesReady.headsetProxyReady))) && (
                  <div className="p-3 rounded-2xl bg-zinc-100 dark:bg-[#333742]/80 border border-zinc-200 dark:border-zinc-700 flex items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-zinc-500 dark:text-zinc-400" />
                    <div className="min-w-0 space-y-1">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {headUnitPlatform?.fytMcuDetected ||
                        headUnitPlatform?.topwayBtDetected ||
                        headUnitPlatform?.mtcDetected
                          ? t('Обнаружен OEM-модуль ГУ: {}', getPlatformVendorLabel(headUnitPlatform))
                          : t('Статус профилей Android Bluetooth')}
                      </div>
                      <div className="text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {headUnitPlatform?.fytMcuDetected ||
                        headUnitPlatform?.topwayBtDetected ||
                        headUnitPlatform?.mtcDetected
                          ? t('На магнитолах OEM звонки и A2DP могут управляться отдельным Bluetooth-модулем MCU, а OBD-II / BLE работают напрямую через Android.')
                          : t('Ожидание системных профилей A2DP / HFP от Android Bluetooth.')}
                      </div>
                    </div>
                  </div>
                )}

              {/* Paired & Connected Devices */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Спаренные и подключённые ({})', sortedPaired.length)}
                </div>

                {sortedPaired.length > 0 ? (
                  <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-zinc-50/70 dark:bg-[#333742]/50">
                    {sortedPaired.map((dev) => {
                      const targetAddr = dev.address || dev.id;
                      const typeLabel = getBtTypeLabel(dev.type);
                      return (
                        <div
                          key={dev.id}
                          className="min-h-[64px] px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                dev.connected
                                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                                  : 'bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300'
                              }`}
                            >
                              {dev.connected ? (
                                <BluetoothConnected className="w-4 h-4" />
                              ) : (
                                renderBtIcon(dev.type)
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {dev.name}
                              </div>
                              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate font-mono-tabular">
                                <span>{dev.connected ? t('Подключено') : t('Спарено')}</span>
                                {typeLabel ? (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span>{typeLabel}</span>
                                  </>
                                ) : null}
                                {dev.profiles ? (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span>{dev.profiles}</span>
                                  </>
                                ) : null}
                                {dev.address ? (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span>{dev.address}</span>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onConnectBtDevice(targetAddr, !dev.connected)}
                              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                dev.connected
                                  ? 'bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-zinc-800 dark:text-zinc-200'
                                  : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                              }`}
                            >
                              {dev.connected ? t('Отключить') : t('Подключить')}
                            </button>
                            {isNativeAndroid && dev.address && (
                              <button
                                type="button"
                                onClick={() => onUnpairBluetooth(dev.address!)}
                                title={t('Удалить сопряжение')}
                                aria-label={t('Удалить пару {}', dev.name)}
                                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 hover:text-rose-600 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-4 py-5 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-left text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {isNativeAndroid
                      ? t('В Android нет спаренных Bluetooth-устройств. Нажмите «Найти устройства» для сопряжения.')
                      : t('Список спаренных Android Bluetooth-устройств доступен внутри APK.')}
                  </div>
                )}
              </div>

              {/* Nearby Discovered Bluetooth Devices */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  <span>
                    {t('Доступные рядом ({})', btScanState?.discovered?.length ?? 0)}
                  </span>
                  {btScanState?.scanning && (
                    <span className="text-[11px] font-normal text-zinc-600 dark:text-zinc-400">{t('Сканирование эфира...')}</span>
                  )}
                </div>

                {btScanState?.discovered && btScanState.discovered.length > 0 ? (
                  <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-white dark:bg-[#333742]/30">
                    {btScanState.discovered.map((dev) => {
                      const typeLabel = getBtTypeLabel(dev.type);
                      return (
                        <div
                          key={dev.address}
                          className="min-h-[60px] px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 shrink-0">
                              {renderBtIcon(dev.type)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {dev.name}
                              </div>
                              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono-tabular truncate">
                                <span>{dev.address}</span>
                                {typeLabel ? (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span>{typeLabel}</span>
                                  </>
                                ) : null}
                                {typeof dev.rssi === 'number' && dev.rssi > -150 ? (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span>{dev.rssi} dBm</span>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={dev.bonding}
                            onClick={() => onPairBluetooth(dev.address)}
                            className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 disabled:opacity-50 text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            {dev.bonding ? t('Сопряжение...') : t('Связать')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-4 py-4 rounded-2xl bg-zinc-50 dark:bg-[#333742]/50 border border-zinc-200 dark:border-zinc-700 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {btScanState?.scanning
                      ? t('Идёт поиск Bluetooth-устройств поблизости...')
                      : t('Нажмите «Найти устройства», чтобы обнаружить телефоны, наушники или OBD-адаптеры без выхода из лаунчера.')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: WI-FI & INTERNET */}
          {activeTab === 'wifi' && (
            <div className="space-y-4">
              {/* Current Wi-Fi Card + Floating Panel Triggers */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-zinc-600 dark:text-zinc-400">
                    {t('Текущее подключение Wi-Fi')}
                  </div>
                  <div className="text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {wifiConnected
                      ? wifiSsid || t('Wi-Fi подключён')
                      : hardware.wifiEnabled
                        ? t('Wi-Fi включён, сеть не выбрана')
                        : t('Wi-Fi выключен')}
                  </div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 font-mono-tabular">
                    <span>
                      {wifiState?.signalPercent ? t('Сигнал {}%', wifiState.signalPercent) : network.online ? t('Интернет доступен') : t('Офлайн')}
                    </span>
                    {freqBand && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{freqBand}</span>
                      </>
                    )}
                    {wifiState?.linkSpeedMbps ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{t('{} Мбит/с', wifiState.linkSpeedMbps)}</span>
                      </>
                    ) : null}
                    {wifiState?.ipAddress ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{wifiState.ipAddress}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleScanWifiClick}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t('Сканировать')}
                  </button>
                  {isNativeAndroid && (
                    <>
                      <button
                        type="button"
                        onClick={() => openNativePanelOrSettings('wifi')}
                        className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Wifi className="w-3.5 h-3.5" />
                        {wifiState?.panelAvailable ? t('Панель Wi-Fi ОС') : t('Настройки Wi-Fi')}
                      </button>
                      <button
                        type="button"
                        onClick={() => openNativePanelOrSettings('internet')}
                        className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Signal className="w-3.5 h-3.5" />
                        {wifiState?.panelAvailable ? t('Панель Интернета') : t('Сеть ОС')}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {isNativeAndroid && wifiState && !wifiState.locationPermissionGranted && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
                  <span>{t('Android скрывает список Wi-Fi сетей и имя SSID без разрешения на геолокацию')}</span>
                  <button
                    type="button"
                    onClick={() => onRequestPermission('location')}
                    className="min-h-[36px] px-3 rounded-xl bg-amber-500 text-white font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {t('Выдать геолокацию')}
                  </button>
                </div>
              )}

              {/* Scanned Wi-Fi Networks */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Сети Wi-Fi поблизости ({})', wifiState?.networks?.length ?? 0)}
                </div>
                {wifiState?.networks && wifiState.networks.length > 0 ? (
                  <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-white dark:bg-[#333742]/30">
                    {wifiState.networks.map((net) => (
                      <button
                        key={net.ssid}
                        type="button"
                        onClick={() => openNativePanelOrSettings('wifi')}
                        className="w-full min-h-[54px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-[#333742]/70 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Wifi className="w-4 h-4 text-zinc-700 dark:text-zinc-300 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {net.ssid}
                            </div>
                            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono-tabular truncate">
                              <span>{net.connected ? t('Подключено') : net.security || 'Wi-Fi'}</span>
                              {net.frequencyMhz ? (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>{net.frequencyMhz >= 4900 ? t('5 ГГц') : t('2.4 ГГц')}</span>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 text-xs font-mono-tabular text-zinc-600 dark:text-zinc-300 shrink-0">
                          {net.secured && <Lock className="w-3.5 h-3.5 opacity-65" />}
                          <span>{net.signalPercent}%</span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-4 rounded-2xl bg-zinc-50 dark:bg-[#333742]/50 border border-zinc-200 dark:border-zinc-700 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {isNativeAndroid
                      ? t('Нажмите «Сканировать» или откройте «Панель Wi-Fi ОС» для выбора и подключения к сети.')
                      : t('Список доступных сетей Wi-Fi отображается в Android APK.')}
                  </div>
                )}
              </div>

              {/* Quick Android Connectivity Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => openNativePanelOrSettings('hotspot')}
                  className="min-h-[56px] p-3 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Radio className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{t('Точка доступа Wi-Fi')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {hardware.hotspotEnabled ? t('Активна') : t('Открыть параметры')}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={hardware.airplaneMode}
                  onClick={() =>
                    isNativeAndroid
                      ? openNativePanelOrSettings('internet')
                      : onToggleHardware('airplaneMode')
                  }
                  className="min-h-[56px] p-3 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-left flex items-center justify-between gap-2.5 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Plane className="w-4 h-4 text-[var(--accent-color)] shrink-0" fill="currentColor" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{t('Режим полёта')}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {isNativeAndroid ? t('Панель сети ОС') : hardware.airplaneMode ? t('Авиарежим') : t('В эфире')}
                      </div>
                    </div>
                  </div>
                  <ToggleTrack checked={hardware.airplaneMode} size="sm" />
                </button>

                <button
                  type="button"
                  onClick={() => openNativePanelOrSettings('location')}
                  className="min-h-[56px] p-3 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Compass className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{t('Геолокация / GPS')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {gps.available ? t('Активен') : t('Настройки GPS ОС')}
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: OBD-II & VEHICLE MODULES */}
          {activeTab === 'vehicle' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-zinc-600 dark:text-zinc-400">
                    {t('Адаптер автомобиля OBD-II / CAN')}
                  </div>
                  <div className="text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {canStatus.connected
                      ? canStatus.adapterName || canStatus.protocol || t('ELM327 подключён')
                      : t('Адаптер не подключён')}
                  </div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 font-mono-tabular">
                    <span>{canStatus.protocol || 'USB · BLE · BT SPP'}</span>
                    {canStatus.baudRate ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{t('{} бод', canStatus.baudRate)}</span>
                      </>
                    ) : null}
                    {typeof canStatus.dtcCount === 'number' && canStatus.dtcCount > 0 ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>DTC: {canStatus.dtcCount}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onOpenTelemetry();
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {t('Открыть диагностику OBD-II')}
                  </button>
                  {onOpenDevicePairing && (
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        onOpenDevicePairing('obd');
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
                    >
                      {t('Мастер OBD · TPMS')}
                    </button>
                  )}
                  {canStatus.connected && (
                    <button
                      type="button"
                      onClick={onDisconnectCan}
                      className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                    >
                      {t('Отключить')}
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Спутниковая навигация GPS')}</div>
                  <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 font-mono-tabular">
                    {!hardware.gpsEnabled
                      ? t('Отключён')
                      : gps.available && gps.latitude !== null && gps.longitude !== null
                        ? `${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}`
                        : gps.error || t('Поиск спутников...')}
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                    {gps.accuracyM !== null
                      ? t('Точность ±{} м', gps.accuracyM)
                      : t('Нативное чтение Android LocationManager')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openNativePanelOrSettings('location')}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {t('Настройки GPS')}
                </button>
              </div>

              {isNativeAndroid && (
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      {t('Платформа ГУ и MCU')}
                    </div>
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 font-mono-tabular">
                      {getPlatformVendorLabel(headUnitPlatform)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700">
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('Чип / плата')}</div>
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
                        {headUnitPlatform?.platformChip || t('Стандартный Android')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700">
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('Сигнал габаритов (ILL)')}</div>
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                        {headUnitPlatform?.headlightsOn === true
                          ? t('Фары включены')
                          : headUnitPlatform?.headlightsOn === false
                            ? t('Фары выключены')
                            : t('Авто / не задан')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700">
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('Питание ACC')}</div>
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                        {headUnitPlatform?.accPowered === true
                          ? t('Активно')
                          : headUnitPlatform?.accPowered === false
                            ? t('Отключено')
                            : t('Отслеживается')}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: DISPLAY, VOLUME & SYSTEM */}
          {activeTab === 'system' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <QuickSliderRow
                  icon={<Volume2 className="w-5 h-5" />}
                  value={audio.volume}
                  min={0}
                  max={100}
                  ariaLabel={t('Громкость мультимедиа')}
                  onChange={(nextVal) => onAudioChange({ volume: nextVal })}
                />

                <QuickSliderRow
                  icon={<Sun className="w-5 h-5" fill="currentColor" />}
                  value={audio.brightness}
                  min={5}
                  max={100}
                  ariaLabel={t('Яркость экрана')}
                  onChange={(nextVal) => onAudioChange({ brightness: nextVal })}
                />

                {isNativeAndroid && !capabilities.canWriteSettings && (
                  <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <span>{t('Яркость работает в пределах окна приложения')}</span>
                    {onOpenPermissionSettings && (
                      <button
                        type="button"
                        onClick={() => onOpenPermissionSettings('write_settings')}
                        className="font-medium text-zinc-800 dark:text-zinc-200 underline underline-offset-2 cursor-pointer shrink-0"
                      >
                        {t('Разрешить системную')}
                      </button>
                    )}
                  </div>
                )}

                {isNativeAndroid && capabilities.batteryOptimizationIgnored === false && (
                  <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BatteryCharging className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {t('Фоновая работа без ограничений')}
                        </div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                          {t('Отключите экономию заряда, чтобы OBD и музыка не засыпали')}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenPermissionSettings?.('battery_optimization')) return;
                        openNativePanelOrSettings('battery_optimization');
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl bg-amber-500 text-white font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {t('Разрешить')}
                    </button>
                  </div>
                )}

                {isNativeAndroid &&
                  permissionsState?.summary &&
                  permissionsState.summary.granted < permissionsState.summary.total && (
                    <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <span>
                        {t(
                          'Права Android: {} из {}',
                          permissionsState.summary.granted,
                          permissionsState.summary.total,
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleClose();
                          onOpenSettings();
                        }}
                        className="font-medium text-zinc-800 dark:text-zinc-200 underline underline-offset-2 cursor-pointer shrink-0"
                      >
                        {t('Настроить права')}
                      </button>
                    </div>
                  )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onDisplayOff();
                  }}
                  className="min-h-[82px] p-2.5 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer"
                >
                  <MonitorOff className="w-5 h-5" />
                  <span className="text-[11px] font-medium truncate max-w-full">{t('Экран выкл.')}</span>
                </button>

                <button
                  type="button"
                  onClick={cycleThemeMode}
                  className={`min-h-[82px] p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer ${
                    isDark
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
                  }`}
                >
                  {isDark ? <Moon className="w-5 h-5" fill="currentColor" /> : <Sun className="w-5 h-5" fill="currentColor" />}
                  <span className="text-[11px] font-medium truncate max-w-full">{themeLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onOpenSettings();
                  }}
                  className="min-h-[82px] p-2.5 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer"
                >
                  <Settings className="w-5 h-5" />
                  <span className="text-[11px] font-medium truncate max-w-full">{t('Настройки')}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPendingPowerAction((prev) => (prev === 'reboot' ? null : 'reboot'))
                  }
                  className={`min-h-[82px] p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer ${
                    pendingPowerAction === 'reboot'
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  <RotateCw className="w-5 h-5" />
                  <span className="text-[11px] font-medium truncate max-w-full">{t('Перезагрузка')}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPendingPowerAction((prev) => (prev === 'shutdown' ? null : 'shutdown'))
                  }
                  className={`min-h-[82px] p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer col-span-2 sm:col-span-1 ${
                    pendingPowerAction === 'shutdown'
                      ? ''
                      : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
                  }`}
                  style={
                    pendingPowerAction === 'shutdown'
                      ? {
                          backgroundColor: 'var(--accent-color)',
                          color: 'var(--accent-contrast)',
                          borderColor: 'var(--accent-color)',
                        }
                      : undefined
                  }
                >
                  <Power
                    className={`w-5 h-5 ${
                      pendingPowerAction === 'shutdown' ? '' : 'text-[#D71921]'
                    }`}
                  />
                  <span
                    className={`text-[11px] font-medium truncate max-w-full ${
                      pendingPowerAction === 'shutdown'
                        ? ''
                        : 'text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {t('Выключение')}
                  </span>
                </button>
              </div>

              {pendingPowerAction && (
                <div className="p-3 rounded-2xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {pendingPowerAction === 'reboot'
                      ? t('Перезагрузить головное устройство?')
                      : t('Выключить головное устройство?')}
                  </span>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setPendingPowerAction(null)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const action = pendingPowerAction;
                        setPendingPowerAction(null);
                        handleClose();
                        if (action === 'reboot') {
                          onReboot();
                        } else {
                          onPowerOff();
                        }
                      }}
                      className="min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent-color)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      {pendingPowerAction === 'reboot' ? t('Перезагрузить') : t('Выключить')}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400 pt-1">
                <span>
                  {isDark ? t('Активная тема: Ночной режим') : t('Активная тема: Дневной режим')}
                </span>
                <span>
                  {ramTotalGb !== null
                    ? t('ОЗУ устройства: {} ГБ', ramTotalGb)
                    : t('ОЗУ устройства: Н/Д')}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
