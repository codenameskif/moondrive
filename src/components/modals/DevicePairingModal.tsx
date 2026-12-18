import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Bluetooth,
  BluetoothConnected,
  BluetoothSearching,
  Cpu,
  ExternalLink,
  Gauge,
  Headphones,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Square,
  Trash2,
  Usb,
  Wifi,
  X,
} from 'lucide-react';
import type {
  BluetoothDevice,
  CanBusStatus,
  CarTelemetry,
  TpmsBridgeStatus,
  TpmsUnit,
} from '../../types/launcher';
import type {
  NativeBtScanStateSnapshot,
  NativeObdBleScanDevice,
  NativeObdBleScanState,
  NativeOperationResult,
  NativeTpmsScanState,
} from '../../types/nativeBridge';
import { sortNativeBleObdDevices } from '../../utils/obdBleWeb';
import { formatTpmsValue, tpmsUnitShort } from '../../utils/tpms';
import { t, useLang } from '../../utils/i18n';
import { SegmentedSwitch } from '../SegmentedSwitch';
import { ToggleSwitch } from '../ToggleSwitch';

export type DevicePairingTab = 'bluetooth' | 'obd' | 'tpms';

interface DevicePairingModalProps {
  open: boolean;
  initialTab?: DevicePairingTab;
  onClose: () => void;
  isNativeAndroid: boolean;
  bluetoothEnabled: boolean;
  canAccessBluetooth?: boolean;
  androidPairedDevices: BluetoothDevice[];
  savedBtDevices: BluetoothDevice[];
  btScanState: NativeBtScanStateSnapshot | null;
  btFeedback?: string | null;
  onRefreshBluetooth: () => void;
  onScanBluetooth: () => NativeOperationResult;
  onStopBluetoothScan: () => NativeOperationResult;
  onPairBluetooth: (address: string) => NativeOperationResult;
  onUnpairBluetooth: (address: string) => NativeOperationResult;
  onConnectBtDevice: (idOrAddress: string, connect: boolean) => void;
  onSaveBtDevice?: (name: string, type?: BluetoothDevice['type']) => void;
  onRemoveSavedBtDevice?: (id: string) => void;
  onRequestPermission: (key: string) => void;
  onOpenBtSettings?: () => void;
  canStatus: CanBusStatus;
  obdAutoReconnect: boolean;
  onSetObdAutoReconnect: (enabled: boolean) => void;
  onTriggerObdReconnect: () => void;
  bleScanState: NativeObdBleScanState;
  onStartObdBleScan: () => void;
  onStopObdBleScan: () => void;
  onSelectObdBleDevice: (device: NativeObdBleScanDevice) => Promise<void> | void;
  onConnectBleObdWeb: () => void;
  onConnectSerialObd: () => void;
  onConnectWifiObd: (addr?: string) => void;
  onConnectWsCan: (url: string) => void;
  onToggleDemoObd: () => void;
  onDisconnectCan: () => void;
  obdWifiAddress: string;
  canWsUrl: string;
  tpmsStatus: TpmsBridgeStatus;
  tpmsScanState: NativeTpmsScanState;
  tpmsAutoReconnect: boolean;
  telemetry: CarTelemetry;
  tpmsUnit: TpmsUnit;
  onSetTpmsAutoReconnect: (enabled: boolean) => void;
  onTriggerTpmsReconnect: () => void;
  onStartTpmsScan: () => void;
  onStopTpmsScan: () => void;
  onConnectTpmsDevice: (address: string) => Promise<{ ok: boolean; error?: string }>;
  onConnectBleTpmsWeb: () => void;
  onDisconnectBleTpms: () => void;
}

function renderBtIcon(type?: string) {
  if (type === 'phone') return <Smartphone className="w-4 h-4 shrink-0" />;
  if (type === 'obd') return <Cpu className="w-4 h-4 shrink-0" />;
  if (type === 'tpms') return <Gauge className="w-4 h-4 shrink-0" />;
  return <Headphones className="w-4 h-4 shrink-0" />;
}

function getBtTypeText(type?: string): string | null {
  if (type === 'tpms') return 'TPMS';
  if (type === 'obd') return 'OBD-II';
  if (type === 'phone') return t('Телефон');
  if (type === 'audio') return t('Аудио');
  return null;
}

export const DevicePairingModal: React.FC<DevicePairingModalProps> = ({
  open,
  initialTab = 'bluetooth',
  onClose,
  isNativeAndroid,
  bluetoothEnabled,
  canAccessBluetooth,
  androidPairedDevices,
  savedBtDevices,
  btScanState,
  btFeedback,
  onRefreshBluetooth,
  onScanBluetooth,
  onStopBluetoothScan,
  onPairBluetooth,
  onUnpairBluetooth,
  onConnectBtDevice,
  onSaveBtDevice,
  onRemoveSavedBtDevice,
  onRequestPermission,
  onOpenBtSettings,
  canStatus,
  obdAutoReconnect,
  onSetObdAutoReconnect,
  onTriggerObdReconnect,
  bleScanState,
  onStartObdBleScan,
  onStopObdBleScan,
  onSelectObdBleDevice,
  onConnectBleObdWeb,
  onConnectSerialObd,
  onConnectWifiObd,
  onConnectWsCan,
  onToggleDemoObd,
  onDisconnectCan,
  obdWifiAddress,
  canWsUrl,
  tpmsStatus,
  tpmsScanState,
  tpmsAutoReconnect,
  telemetry,
  tpmsUnit,
  onSetTpmsAutoReconnect,
  onTriggerTpmsReconnect,
  onStartTpmsScan,
  onStopTpmsScan,
  onConnectTpmsDevice,
  onConnectBleTpmsWeb,
  onDisconnectBleTpms,
}) => {
  useLang();
  const [activeTab, setActiveTab] = useState<DevicePairingTab>(initialTab);
  const [notice, setNotice] = useState<string | null>(null);
  const [connectingObdAddr, setConnectingObdAddr] = useState<string | null>(null);
  const [connectingTpmsAddr, setConnectingTpmsAddr] = useState<string | null>(null);
  const [wifiInput, setWifiInput] = useState(obdWifiAddress || '192.168.0.10:35000');
  const [wsInput, setWsInput] = useState(canWsUrl || 'ws://127.0.0.1:8765');
  const [newProfileName, setNewProfileName] = useState('');

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setNotice(null);
    setConnectingObdAddr(null);
    setConnectingTpmsAddr(null);
    setWifiInput(obdWifiAddress || '192.168.0.10:35000');
    setWsInput(canWsUrl || 'ws://127.0.0.1:8765');
    if (isNativeAndroid) {
      onRefreshBluetooth();
    }
  }, [open, initialTab, isNativeAndroid, obdWifiAddress, canWsUrl, onRefreshBluetooth]);

  useEffect(() => {
    if (!open) return;
    const stopAllScans = () => {
      if (btScanState?.scanning) onStopBluetoothScan();
      if (bleScanState.scanning) onStopObdBleScan();
      if (tpmsScanState.scanning) onStopTpmsScan();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopAllScans();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    btScanState?.scanning,
    bleScanState.scanning,
    tpmsScanState.scanning,
    onStopBluetoothScan,
    onStopObdBleScan,
    onStopTpmsScan,
    onClose,
  ]);

  const sortedPairedBt = useMemo(
    () => [...androidPairedDevices].sort((a, b) => Number(b.connected) - Number(a.connected)),
    [androidPairedDevices],
  );

  const sortedObdDevices = useMemo(
    () => sortNativeBleObdDevices(bleScanState.devices ?? []),
    [bleScanState.devices],
  );

  const tpmsDevices = tpmsScanState.devices ?? [];

  if (!open) return null;

  const handleClose = () => {
    if (btScanState?.scanning) onStopBluetoothScan();
    if (bleScanState.scanning) onStopObdBleScan();
    if (tpmsScanState.scanning) onStopTpmsScan();
    onClose();
  };

  const handleToggleBtScan = () => {
    setNotice(null);
    if (btScanState?.scanning) {
      const res = onStopBluetoothScan();
      setNotice(res.message || res.reason || t('Поиск Bluetooth остановлен'));
    } else {
      const res = onScanBluetooth();
      if (res.message || res.reason) setNotice(res.message || res.reason || null);
    }
  };

  const handleConnectObdDevice = async (dev: NativeObdBleScanDevice) => {
    setNotice(null);
    setConnectingObdAddr(dev.address);
    try {
      await onSelectObdBleDevice(dev);
    } finally {
      setConnectingObdAddr(null);
    }
  };

  const handleConnectTpms = async (address: string) => {
    setNotice(null);
    setConnectingTpmsAddr(address);
    try {
      const res = await onConnectTpmsDevice(address);
      if (!res.ok && res.error) {
        setNotice(res.error);
      }
    } finally {
      setConnectingTpmsAddr(null);
    }
  };

  const bannerText = notice || btFeedback || null;

  return (
    <div
      className="absolute inset-0 z-[55] bg-black/75 flex items-center justify-center p-2.5 sm:p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('Мастер подключения устройств')}
    >
      <div
        className="w-full max-w-2xl max-h-full md-card-lg shadow-2xl flex flex-col overflow-hidden text-zinc-900 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Segmented Switch */}
        <div className="px-4 sm:px-5 pt-3.5 sm:pt-4 pb-3 space-y-3 shrink-0 bg-zinc-50/80 dark:bg-[#333742]/45 border-b border-zinc-200 dark:border-zinc-700/80">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 flex items-center justify-center shrink-0">
                <BluetoothSearching className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-bold tracking-tight truncate">
                  {t('Мастер подключения устройств')}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  {t('Поиск, сопряжение и автопереподключение BT, OBD-II и BLE TPMS')}
                </p>
              </div>
            </div>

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

          <SegmentedSwitch<DevicePairingTab>
            value={activeTab}
            onChange={(next) => {
              setNotice(null);
              setActiveTab(next);
            }}
            size="sm"
            className="w-full"
            ariaLabel={t('Тип устройства')}
            options={[
              { value: 'bluetooth', label: `Bluetooth (${sortedPairedBt.length})` },
              { value: 'obd', label: canStatus.connected ? t('OBD-II · Активен') : 'OBD-II' },
              { value: 'tpms', label: tpmsStatus.connected ? t('TPMS · Активен') : 'BLE TPMS' },
            ]}
          />
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto car-scroll p-4 sm:p-5 space-y-4">
          {bannerText && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-300 flex items-center justify-between gap-2">
              <span className="min-w-0 leading-relaxed">{bannerText}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label={t('Скрыть уведомление')}
                className="min-w-[44px] min-h-[44px] -my-1.5 -mr-2 rounded-xl flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB 1: BLUETOOTH */}
          {activeTab === 'bluetooth' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isNativeAndroid && !bluetoothEnabled}
                    onClick={handleToggleBtScan}
                    className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 disabled:opacity-45 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    {btScanState?.scanning ? (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>{t('Остановить поиск')}</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>{t('Найти устройства')}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onRefreshBluetooth}
                    className="min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{t('Обновить')}</span>
                  </button>
                  {isNativeAndroid && onOpenBtSettings && (
                    <button
                      type="button"
                      onClick={onOpenBtSettings}
                      className="min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{t('Настройки BT ОС')}</span>
                    </button>
                  )}
                </div>
              </div>

              {isNativeAndroid && canAccessBluetooth === false && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
                  <span>{t('Для поиска и сопряжения Bluetooth нужно разрешение Android')}</span>
                  <button
                    type="button"
                    onClick={() => onRequestPermission('bluetooth')}
                    className="min-h-[44px] px-3.5 rounded-xl bg-amber-500 text-white font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {t('Разрешить')}
                  </button>
                </div>
              )}

              {/* Nearby Discovered Bluetooth */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Доступные рядом ({})', btScanState?.discovered?.length ?? 0)}
                </div>
                {btScanState?.discovered && btScanState.discovered.length > 0 ? (
                  <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-white dark:bg-[#333742]/35">
                    {btScanState.discovered.map((dev) => {
                      const typeLabel = getBtTypeText(dev.type);
                      return (
                        <div
                          key={dev.address}
                          className="min-h-[60px] px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
                              {renderBtIcon(dev.type)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {dev.name || dev.address}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular truncate">
                                <span>{dev.address}</span>
                                {typeLabel ? ` · ${typeLabel}` : ''}
                                {typeof dev.rssi === 'number' && dev.rssi > -150 ? ` · ${dev.rssi} dBm` : ''}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={dev.bonding}
                            onClick={() => onPairBluetooth(dev.address)}
                            className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 disabled:opacity-50 text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            {dev.bonding ? t('Сопряжение...') : t('Связать')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-4 py-4 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400">
                    {btScanState?.scanning
                      ? t('Поиск Bluetooth-устройств поблизости...')
                      : t('Нажмите «Найти устройства» для поиска телефонов, гарнитур и адаптеров OBD-II.')}
                  </div>
                )}
              </div>

              {/* Paired Bluetooth Devices */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Спаренные устройства ({})', sortedPairedBt.length)}
                </div>
                {sortedPairedBt.length > 0 ? (
                  <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-zinc-50/80 dark:bg-[#333742]/50">
                    {sortedPairedBt.map((dev) => {
                      const targetAddr = dev.address || dev.id;
                      const typeLabel = getBtTypeText(dev.type);
                      return (
                        <div
                          key={dev.id}
                          className="min-h-[62px] px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                dev.connected
                                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                                  : 'bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300'
                              }`}
                            >
                              {dev.connected ? <BluetoothConnected className="w-4 h-4" /> : renderBtIcon(dev.type)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {dev.name}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular truncate">
                                <span>{dev.connected ? t('Подключено') : t('Спарено')}</span>
                                {typeLabel ? ` · ${typeLabel}` : ''}
                                {dev.profiles ? ` · ${dev.profiles}` : ''}
                                {dev.address ? ` · ${dev.address}` : ''}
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
                                aria-label={t('Удалить пару {}', dev.name)}
                                title={t('Удалить сопряжение')}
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
                  <div className="px-4 py-4 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400">
                    {isNativeAndroid
                      ? t('Нет спаренных устройств Android Bluetooth.')
                      : t('Системное сопряжение Bluetooth выполняется внутри Android APK.')}
                  </div>
                )}

                {/* Web Fallback Saved Profiles */}
                {!isNativeAndroid && onSaveBtDevice && (
                  <div className="pt-2 space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newProfileName}
                        onChange={(e) => setNewProfileName(e.target.value)}
                        placeholder={t('Имя профиля (напр. ELM327 или iPhone)')}
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newProfileName.trim()) return;
                          onSaveBtDevice(newProfileName, 'audio');
                          setNewProfileName('');
                        }}
                        className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{t('Добавить')}</span>
                      </button>
                    </div>
                    {savedBtDevices.map((dev) => (
                      <div
                        key={dev.id}
                        className="min-h-[52px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]/50 flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-semibold truncate">{dev.name}</span>
                        {onRemoveSavedBtDevice && (
                          <button
                            type="button"
                            onClick={() => onRemoveSavedBtDevice(dev.id)}
                            aria-label={t('Удалить')}
                            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: OBD-II ADAPTERS */}
          {activeTab === 'obd' && (
            <div className="space-y-4">
              {/* Current OBD Status Card */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Статус адаптера OBD-II')}
                    </div>
                    <div className="text-base font-bold truncate">
                      {canStatus.connected
                        ? canStatus.adapterName || canStatus.protocol || t('ELM327 подключён')
                        : canStatus.reconnecting
                          ? t('Переподключение (попытка #{})...', canStatus.reconnectAttempt ?? 1)
                          : t('Адаптер не подключён')}
                    </div>
                    <div className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                      {canStatus.protocol || canStatus.lastAddress || 'BLE · BT SPP · USB · Wi-Fi'}
                      {canStatus.error ? ` · ${canStatus.error}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isNativeAndroid && !canStatus.connected && canStatus.lastAddress && (
                      <button
                        type="button"
                        onClick={onTriggerObdReconnect}
                        className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>{t('Переподключить')}</span>
                      </button>
                    )}
                    {canStatus.connected && (
                      <button
                        type="button"
                        onClick={onDisconnectCan}
                        className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-700 text-xs font-semibold text-rose-600 dark:text-rose-400 cursor-pointer whitespace-nowrap"
                      >
                        {t('Отключить')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-700/80 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">{t('Автопереподключение OBD-II')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {t('Фоновый реконнект при обрыве, старте приложения и выходе MCU из сна')}
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={obdAutoReconnect}
                    onChange={onSetObdAutoReconnect}
                    ariaLabel={t('Автопереподключение OBD-II')}
                  />
                </div>
              </div>

              {/* Transport Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {isNativeAndroid ? (
                  <button
                    type="button"
                    onClick={() => (bleScanState.scanning ? onStopObdBleScan() : onStartObdBleScan())}
                    className="min-h-[48px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    {bleScanState.scanning ? (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>{t('Стоп поиска OBD')}</span>
                      </>
                    ) : (
                      <>
                        <Bluetooth className="w-4 h-4" />
                        <span>{t('Найти BLE / BT OBD')}</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onConnectBleObdWeb}
                    className="min-h-[48px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Bluetooth className="w-4 h-4" />
                    <span>{t('BLE OBD (браузер)')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onConnectSerialObd}
                  className="min-h-[48px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Usb className="w-4 h-4" />
                  <span>{t('USB ELM327')}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleDemoObd}
                  className="min-h-[48px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  <span>{canStatus.source === 'demo-emu' ? t('Стоп Демо') : t('Демо ELM327')}</span>
                </button>
              </div>

              {/* Wi-Fi TCP or WebSocket Gateway */}
              {isNativeAndroid ? (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={wifiInput}
                    onChange={(e) => setWifiInput(e.target.value)}
                    placeholder="192.168.0.10:35000"
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={() => onConnectWifiObd(wifiInput)}
                    className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Wifi className="w-4 h-4" />
                    <span>{t('Подкл. Wi-Fi ELM327')}</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={wsInput}
                    onChange={(e) => setWsInput(e.target.value)}
                    placeholder="ws://127.0.0.1:8765"
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={() => onConnectWsCan(wsInput)}
                    className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Activity className="w-4 h-4" />
                    <span>{t('Подкл. CAN WebSocket')}</span>
                  </button>
                </div>
              )}

              {/* Native Scanned BLE / SPP OBD Adapters */}
              {isNativeAndroid && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                    {t('Найденные адаптеры OBD-II ({})', sortedObdDevices.length)}
                  </div>
                  {bleScanState.error && (
                    <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{bleScanState.error}</span>
                    </div>
                  )}
                  {sortedObdDevices.length > 0 ? (
                    <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-white dark:bg-[#333742]/35">
                      {sortedObdDevices.map((dev) => {
                        const busyThis = connectingObdAddr === dev.address;
                        return (
                          <button
                            key={dev.address}
                            type="button"
                            disabled={Boolean(connectingObdAddr)}
                            onClick={() => void handleConnectObdDevice(dev)}
                            className="w-full min-h-[60px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-[#333742]/70 cursor-pointer disabled:opacity-60"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">
                                {dev.name || t('ELM327 / BLE адаптер')}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                                <span>{dev.address}</span>
                                <span> · {dev.recommendedTransport === 'bt-spp' ? 'BT SPP' : 'BLE'}</span>
                                {dev.obdLikely ? ` · OBD-II` : ''}
                                {dev.bonded ? <> · {t('Спарено')}</> : null}
                                {typeof dev.rssi === 'number' && dev.rssi > -150 ? ` · ${dev.rssi} dBm` : ''}
                              </div>
                            </div>
                            {busyThis ? (
                              <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-color)] shrink-0" />
                            ) : (
                              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 shrink-0">
                                {t('Подключить')}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-4 py-4 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400">
                      {bleScanState.scanning
                        ? t('Поиск BLE / SPP адаптеров ELM327...')
                        : t('Нажмите «Найти BLE / BT OBD», чтобы выбрать адаптер ELM327 и запомнить его для автоподключения.')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BLE TPMS SENSORS */}
          {activeTab === 'tpms' && (
            <div className="space-y-4">
              {/* Current TPMS Status Card */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Датчики давления в шинах (BLE TPMS)')}
                    </div>
                    <div className="text-base font-bold truncate">
                      {tpmsStatus.connected
                        ? tpmsStatus.deviceName || t('BLE TPMS подключён')
                        : tpmsStatus.reconnecting
                          ? t('Переподключение TPMS (попытка #{})...', tpmsStatus.reconnectAttempt ?? 1)
                          : t('Датчики не подключены')}
                    </div>
                    <div className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                      {tpmsStatus.lastAddress || t('Нативный BLE сканер и фоновый приёмник')}
                      {tpmsStatus.error ? ` · ${tpmsStatus.error}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isNativeAndroid && !tpmsStatus.connected && tpmsStatus.lastAddress && (
                      <button
                        type="button"
                        onClick={onTriggerTpmsReconnect}
                        className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>{t('Переподключить')}</span>
                      </button>
                    )}
                    {tpmsStatus.connected && (
                      <button
                        type="button"
                        onClick={onDisconnectBleTpms}
                        className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-700 text-xs font-semibold text-rose-600 dark:text-rose-400 cursor-pointer whitespace-nowrap"
                      >
                        {t('Отключить')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Live 4-Tire Readout Strip */}
                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-zinc-200/80 dark:border-zinc-700/80">
                  {(['fl', 'fr', 'rl', 'rr'] as const).map((corner) => {
                    const labels = { fl: t('ПЛ'), fr: t('ПП'), rl: t('ЗЛ'), rr: t('ЗП') };
                    const val = telemetry.tiresBar[corner];
                    return (
                      <div
                        key={corner}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-center"
                      >
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{labels[corner]}</div>
                        <div className="font-mono-tabular text-sm font-bold mt-0.5">
                          {formatTpmsValue(val.bar, tpmsUnit)} {tpmsUnitShort(tpmsUnit)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-700/80 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">{t('Автопереподключение BLE TPMS')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {t('Сохраняет адрес приёмника TPMS и восстанавливает связь после сна ГУ')}
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={tpmsAutoReconnect}
                    onChange={onSetTpmsAutoReconnect}
                    ariaLabel={t('Автопереподключение BLE TPMS')}
                  />
                </div>
              </div>

              {/* Scan / Connect Action */}
              <div className="flex flex-wrap items-center gap-2">
                {isNativeAndroid ? (
                  <button
                    type="button"
                    onClick={() => (tpmsScanState.scanning ? onStopTpmsScan() : onStartTpmsScan())}
                    className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    {tpmsScanState.scanning ? (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>{t('Остановить поиск TPMS')}</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>{t('Найти датчики BLE TPMS')}</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onConnectBleTpmsWeb}
                    className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Bluetooth className="w-4 h-4" />
                    <span>{t('Подключить BLE TPMS (браузер)')}</span>
                  </button>
                )}
              </div>

              {isNativeAndroid && tpmsScanState.error && (
                <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{tpmsScanState.error}</span>
                </div>
              )}

              {isNativeAndroid && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                    {t('Найденные BLE TPMS ({})', tpmsDevices.length)}
                  </div>
                  {tpmsDevices.length > 0 ? (
                    <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-white dark:bg-[#333742]/35">
                      {tpmsDevices.map((dev) => {
                        const busyThis = connectingTpmsAddr === dev.address;
                        return (
                          <button
                            key={dev.address}
                            type="button"
                            disabled={Boolean(connectingTpmsAddr)}
                            onClick={() => void handleConnectTpms(dev.address)}
                            className="w-full min-h-[60px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-[#333742]/70 cursor-pointer disabled:opacity-60"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">
                                {dev.name || t('Датчик BLE TPMS')}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                                <span>{dev.address}</span>
                                {dev.tpmsLikely ? ' · TPMS' : ''}
                                {dev.bonded ? <> · {t('Спарено')}</> : null}
                                {typeof dev.rssi === 'number' && dev.rssi > -150 ? ` · ${dev.rssi} dBm` : ''}
                              </div>
                            </div>
                            {busyThis ? (
                              <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-color)] shrink-0" />
                            ) : (
                              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 shrink-0">
                                {t('Подключить')}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-4 py-4 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400">
                      {tpmsScanState.scanning
                        ? t('Поиск BLE TPMS поблизости...')
                        : t('Нажмите «Найти датчики BLE TPMS» рядом с приёмником или колёсными датчиками.')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
