import React from 'react';
import { Activity, Bluetooth, Compass, Plane, Radio, Settings2, Signal, Wifi } from 'lucide-react';
import type {
  CanBusStatus,
  GpsReading,
  HardwareModules,
  NetworkLiveStatus,
  WidgetSize,
} from '../../types/launcher';
import { WidgetSizeButton } from './WidgetSizeButton';

interface ConnectivityWidgetProps {
  size: WidgetSize;
  hardware: HardwareModules;
  network: NetworkLiveStatus;
  gps: GpsReading;
  canStatus: CanBusStatus;
  onToggleModule: (
    key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'gpsEnabled'>,
  ) => void;
  onOpenWirelessSettings: () => void;
  onOpenVehicleCan: () => void;
  onCycleSize: () => void;
}

export const ConnectivityWidget: React.FC<ConnectivityWidgetProps> = ({
  size,
  hardware,
  network,
  gps,
  canStatus,
  onToggleModule,
  onOpenWirelessSettings,
  onOpenVehicleCan,
  onCycleSize,
}) => {
  const modules = [
    {
      key: 'bluetoothEnabled' as const,
      title: 'Bluetooth',
      detail: hardware.bluetoothEnabled && !hardware.airplaneMode
        ? hardware.bluetoothDevice || 'Адаптер готов'
        : 'Отключен',
      sub: 'Web Bluetooth / HFP',
      active: hardware.bluetoothEnabled && !hardware.airplaneMode,
      icon: <Bluetooth className={size === 'full' ? 'w-5 h-5' : 'w-4 h-4'} />,
      onClick: () => onToggleModule('bluetoothEnabled'),
    },
    {
      key: 'wifiEnabled' as const,
      title: 'Wi-Fi / Сеть',
      detail: hardware.airplaneMode
        ? 'Режим полета'
        : network.online
          ? hardware.wifiSsid || network.connectionType || 'В сети'
          : 'Нет сети',
      sub: network.downlinkMbps !== null ? `${network.downlinkMbps} Мбит/с` : 'Статус ОС',
      active: hardware.wifiEnabled && !hardware.airplaneMode && network.online,
      icon: <Wifi className={size === 'full' ? 'w-5 h-5' : 'w-4 h-4'} />,
      onClick: () => onToggleModule('wifiEnabled'),
    },
    {
      key: 'gsmEnabled' as const,
      title: 'Модем / Данные',
      detail: hardware.airplaneMode
        ? 'Откл.'
        : network.online
          ? network.effectiveType?.toUpperCase() || 'Онлайн'
          : 'Офлайн',
      sub: hardware.gsmOperator || 'Сетевой интерфейс ГУ',
      active: hardware.gsmEnabled && !hardware.airplaneMode && network.online,
      icon: <Signal className={size === 'full' ? 'w-5 h-5' : 'w-4 h-4'} />,
      onClick: () => onToggleModule('gsmEnabled'),
    },
    {
      key: 'can' as const,
      title: 'OBD-II / CAN',
      detail: canStatus.connected
        ? canStatus.adapterName || canStatus.protocol || 'Подключен'
        : 'Не подключен',
      sub: canStatus.protocol || 'Нажмите для настройки',
      active: canStatus.connected,
      icon: <Activity className={size === 'full' ? 'w-5 h-5' : 'w-4 h-4'} />,
      onClick: onOpenVehicleCan,
    },
  ];

  const gpsText = !hardware.gpsEnabled
    ? 'GPS: Выкл'
    : gps.available && gps.latitude !== null && gps.longitude !== null
      ? `GPS: ${gps.latitude.toFixed(3)}, ${gps.longitude.toFixed(3)}`
      : `GPS: ${gps.error || 'Поиск...'}`;

  return (
    <section
      className={`bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden ${
        size === 'full' ? 'p-4 sm:p-6' : 'p-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3
            className={`font-display font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
              size === 'full' ? 'text-xl' : 'text-sm sm:text-base'
            }`}
          >
            {size === 'compact' ? 'Связь' : 'Модули связи и CAN'}
          </h3>
          {size !== 'compact' && (
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              Bluetooth · Сеть · GPS · OBD-II / CAN
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
          {size !== 'compact' && (
            <button
              type="button"
              onClick={onOpenWirelessSettings}
              aria-label="Настроить беспроводные модули"
              className="min-w-[32px] min-h-[32px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* COMPACT (1/6): Minimal 2x2 icon + label + status dot */}
      {size === 'compact' && (
        <div className="grid grid-cols-2 gap-1.5 flex-1 min-h-0">
          {modules.map((mod) => (
            <button
              key={mod.key}
              type="button"
              onClick={mod.onClick}
              className={`rounded-xl border px-2.5 py-2 text-left flex flex-col justify-between car-transition cursor-pointer min-w-0 ${
                mod.active
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                {mod.icon}
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: mod.active ? 'var(--accent-color)' : 'rgba(161, 161, 170, 0.45)',
                  }}
                />
              </div>
              <div className="text-xs font-semibold truncate">{mod.title}</div>
            </button>
          ))}
        </div>
      )}

      {/* COLUMN (1/3): Vertical list with live detail + GPS footer */}
      {size === 'column' && (
        <>
          <div className="grid grid-cols-1 gap-2 flex-1 min-h-0">
            {modules.map((mod) => (
              <button
                key={mod.key}
                type="button"
                onClick={mod.onClick}
                className={`rounded-xl border px-3 py-2 text-left flex items-center justify-between gap-2 car-transition cursor-pointer min-w-0 ${
                  mod.active
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                    : 'bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{mod.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{mod.title}</div>
                    <div
                      className={`text-[11px] truncate ${
                        mod.active ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {mod.detail}
                    </div>
                  </div>
                </div>
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: mod.active ? 'var(--accent-color)' : 'rgba(161, 161, 170, 0.45)',
                  }}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 pt-1.5 border-t border-zinc-100 dark:border-zinc-700/80 shrink-0 gap-2">
            <button
              type="button"
              onClick={() => onToggleModule('gpsEnabled')}
              className="inline-flex items-center gap-1.5 min-h-[28px] cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-200 truncate"
            >
              <Compass className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{gpsText}</span>
            </button>
            <button
              type="button"
              onClick={onOpenWirelessSettings}
              className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:underline cursor-pointer shrink-0"
            >
              Настройки
            </button>
          </div>
        </>
      )}

      {/* FULL (6/6): Complete 4 module cards + detailed GPS, Hotspot & CAN diagnostics */}
      {size === 'full' && (
        <div className="flex-1 min-h-0 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 flex-1 min-h-0">
            {modules.map((mod) => (
              <button
                key={mod.key}
                type="button"
                onClick={mod.onClick}
                className={`p-4 rounded-2xl border text-left flex flex-col justify-between car-transition cursor-pointer min-w-0 ${
                  mod.active
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                    : 'bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  {mod.icon}
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: mod.active ? 'var(--accent-color)' : 'rgba(161, 161, 170, 0.45)',
                    }}
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="text-base font-semibold truncate">{mod.title}</div>
                  <div
                    className={`text-xs truncate ${
                      mod.active ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {mod.detail}
                  </div>
                  <div className="text-[11px] truncate opacity-70">{mod.sub}</div>
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onToggleModule('gpsEnabled')}
              className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-left flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                  GPS Приемник
                </div>
                <div className="font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 mt-1 truncate">
                  {gpsText}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                  {gps.accuracyM !== null ? `Точность ±${gps.accuracyM} м` : 'Нажмите для вкл/выкл'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onToggleModule('hotspotEnabled')}
              className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-left flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                  Точка доступа Wi-Fi
                </div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                  {hardware.hotspotEnabled && !hardware.airplaneMode ? 'Включена' : 'Выключена'}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {hardware.airplaneMode ? 'Отключено режимом полета' : 'Раздача интернета в салоне'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenWirelessSettings}
              className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-left flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Plane className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                  Параметры модулей
                </div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                  {hardware.airplaneMode ? 'Режим полета активен' : 'Штатный режим работы'}
                </div>
                <div className="text-[11px] text-[var(--accent-color)] font-medium">
                  Открыть настройки связи и CAN →
                </div>
              </div>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
