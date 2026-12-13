import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  BluetoothSearching,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Settings,
  ShieldAlert,
  Signal,
  Square,
  X,
} from 'lucide-react';
import type { NativeObdBleScanDevice, NativeObdBleScanState } from '../../types/nativeBridge';
import { sortNativeBleObdDevices } from '../../utils/obdBleWeb';
import { t, useLang } from '../../utils/i18n';

interface BleObdPickerModalProps {
  open: boolean;
  scanState: NativeObdBleScanState;
  connectingAddress: string | null;
  errorMessage: string | null;
  onClose: () => void;
  onRescan: () => void;
  onStopScan: () => void;
  onSelectDevice: (device: NativeObdBleScanDevice) => void;
  onRequestPermission?: () => void;
  onOpenBluetoothSettings?: () => void;
}

function isNamedBleDevice(device: NativeObdBleScanDevice): boolean {
  const name = device.name?.trim() ?? '';
  if (!name) return false;
  return name.toUpperCase() !== device.address.trim().toUpperCase();
}

export const BleObdPickerModal: React.FC<BleObdPickerModalProps> = ({
  open,
  scanState,
  connectingAddress,
  errorMessage,
  onClose,
  onRescan,
  onStopScan,
  onSelectDevice,
  onRequestPermission,
  onOpenBluetoothSettings,
}) => {
  useLang();
  const [showUnnamed, setShowUnnamed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const sortedDevices = useMemo(
    () => sortNativeBleObdDevices(scanState.devices ?? []),
    [scanState.devices],
  );

  const visibleDevices = useMemo(() => {
    if (showUnnamed) return sortedDevices;
    const filtered = sortedDevices.filter((d) => isNamedBleDevice(d) || d.obdLikely || d.bonded);
    return filtered.length > 0 ? filtered : sortedDevices;
  }, [showUnnamed, sortedDevices]);

  const hiddenUnnamedCount = useMemo(() => {
    if (showUnnamed) return 0;
    const namedOrObd = sortedDevices.filter((d) => isNamedBleDevice(d) || d.obdLikely || d.bonded);
    if (namedOrObd.length === 0) return 0;
    return sortedDevices.length - namedOrObd.length;
  }, [showUnnamed, sortedDevices]);

  if (!open) return null;

  const isBusy = Boolean(connectingAddress);
  const needsPermission = scanState.permissionGranted === false;
  const btDisabled = scanState.btEnabled === false;
  const combinedError = errorMessage || scanState.error || null;

  return (
    <div
      className="absolute inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ble-obd-picker-title"
    >
      <div
        className="w-full max-w-lg max-h-full flex flex-col rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
              {scanState.scanning ? (
                <BluetoothSearching className="w-5 h-5 animate-pulse" />
              ) : (
                <Bluetooth className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 id="ble-obd-picker-title" className="text-base sm:text-lg font-bold tracking-tight truncate">
                {t('Выбор BLE-адаптера OBD-II')}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {scanState.scanning
                  ? t('Идёт поиск Bluetooth Low Energy устройств…')
                  : t('Нажмите на ваш сканер ELM327 (сопряжение не требуется)')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть')}
            title={t('Закрыть')}
            className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 car-transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {scanState.scanning ? (
              <button
                type="button"
                onClick={onStopScan}
                disabled={isBusy}
                className="min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold flex items-center gap-2 disabled:opacity-50 car-transition cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                {t('Остановить')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRescan}
                disabled={isBusy}
                className="min-h-[44px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50 car-transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                {t('Искать снова')}
              </button>
            )}

            {hiddenUnnamedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowUnnamed(true)}
                className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent hover:bg-zinc-100 dark:hover:bg-[#333742] text-xs font-medium text-zinc-600 dark:text-zinc-300 car-transition cursor-pointer"
              >
                {t('Показать безымянные ({})', hiddenUnnamedCount)}
              </button>
            )}
            {showUnnamed && (
              <button
                type="button"
                onClick={() => setShowUnnamed(false)}
                className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-zinc-700 dark:text-zinc-200 car-transition cursor-pointer"
              >
                {t('Скрыть безымянные')}
              </button>
            )}
          </div>

          <span className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
            {t('Найдено: {}', visibleDevices.length)}
          </span>
        </div>

        {/* Permission / Bluetooth off / Connection Error Banner */}
        {(needsPermission || btDisabled || combinedError) && (
          <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex flex-col gap-2 shrink-0">
            <div className="flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
              {needsPermission ? (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              )}
              <span className="leading-relaxed">
                {combinedError ||
                  (btDisabled
                    ? t('Bluetooth выключен — включите Bluetooth на устройстве')
                    : t('Нужно разрешение Bluetooth для поиска BLE-сканера'))}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {needsPermission && onRequestPermission && (
                <button
                  type="button"
                  onClick={onRequestPermission}
                  className="min-h-[40px] px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Выдать разрешение')}
                </button>
              )}
              {btDisabled && onOpenBluetoothSettings && (
                <button
                  type="button"
                  onClick={onOpenBluetoothSettings}
                  className="min-h-[40px] px-3 rounded-lg border border-amber-500/40 bg-transparent hover:bg-amber-500/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  {t('Настройки Bluetooth')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Device List */}
        <div className="mt-3 flex-1 min-h-0 overflow-y-auto car-scroll space-y-2 pr-0.5">
          {visibleDevices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              {scanState.scanning
                ? t('Сканирование эфира BLE… Убедитесь, что зажигание включено и сканер вставлен в разъём OBD-II.')
                : t('BLE-устройства не найдены. Нажмите «Искать снова» и поднесите телефон ближе к адаптеру.')}
            </div>
          ) : (
            visibleDevices.map((dev) => {
              const isConnectingThis = connectingAddress === dev.address;
              const isClassicOnly = dev.recommendedTransport === 'bt-spp';
              const displayName = isNamedBleDevice(dev) ? dev.name : t('Безымянное устройство BLE');
              return (
                <button
                  key={dev.address}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onSelectDevice(dev)}
                  className={`w-full min-h-[56px] rounded-xl border p-3 text-left flex items-center justify-between gap-3 car-transition cursor-pointer disabled:opacity-60 ${
                    dev.obdLikely
                      ? 'border-sky-500/40 bg-sky-500/8 hover:bg-sky-500/15'
                      : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]/70 hover:bg-zinc-100 dark:hover:bg-[#333742]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm truncate">{displayName}</span>
                      {dev.obdLikely && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-600 dark:text-sky-300 text-[10px] font-bold uppercase tracking-wider">
                          {t('OBD-II')}
                        </span>
                      )}
                      {dev.bonded && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          {t('Спарено')}
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 text-[10px] font-mono-tabular">
                        {isClassicOnly ? 'BT SPP' : 'BLE'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                      {dev.address}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {typeof dev.rssi === 'number' && Number.isFinite(dev.rssi) && dev.rssi > -120 && (
                      <div className="flex items-center gap-1 text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
                        <Signal className="w-3.5 h-3.5" />
                        <span>{dev.rssi} dBm</span>
                      </div>
                    )}
                    {isConnectingThis ? (
                      <Loader2 className="w-5 h-5 text-sky-500 animate-spin" />
                    ) : (
                      <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                        {t('Подключить')}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
