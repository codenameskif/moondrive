import React from 'react';
import { Bluetooth, Compass, Radio, Settings2, Signal, Wifi } from 'lucide-react';
import type { HardwareModules } from '../../types/launcher';

interface ConnectivityWidgetProps {
  hardware: HardwareModules;
  onToggleModule: (
    key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'gpsEnabled'>,
  ) => void;
  onOpenWirelessSettings: () => void;
}

export const ConnectivityWidget: React.FC<ConnectivityWidgetProps> = ({
  hardware,
  onToggleModule,
  onOpenWirelessSettings,
}) => {
  const modules = [
    {
      key: 'bluetoothEnabled' as const,
      title: 'Bluetooth',
      detail: hardware.bluetoothEnabled && !hardware.airplaneMode ? hardware.bluetoothDevice : 'Отключен',
      active: hardware.bluetoothEnabled && !hardware.airplaneMode,
      icon: <Bluetooth className="w-4 h-4" />,
    },
    {
      key: 'wifiEnabled' as const,
      title: 'Wi-Fi',
      detail: hardware.wifiEnabled && !hardware.airplaneMode ? hardware.wifiSsid : 'Отключен',
      active: hardware.wifiEnabled && !hardware.airplaneMode,
      icon: <Wifi className="w-4 h-4" />,
    },
    {
      key: 'gsmEnabled' as const,
      title: 'GSM / 4G',
      detail: hardware.gsmEnabled && !hardware.airplaneMode ? `${hardware.gsmOperator} · Активен` : 'Нет сети',
      active: hardware.gsmEnabled && !hardware.airplaneMode,
      icon: <Signal className="w-4 h-4" />,
    },
    {
      key: 'hotspotEnabled' as const,
      title: 'Точка Wi-Fi',
      detail: hardware.hotspotEnabled && !hardware.airplaneMode ? 'Раздача активна' : 'Выкл',
      active: hardware.hotspotEnabled && !hardware.airplaneMode,
      icon: <Radio className="w-4 h-4" />,
    },
  ];

  return (
    <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3 flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            Модули связи
          </h3>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            Bluetooth · Wi-Fi · GSM модем
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenWirelessSettings}
          aria-label="Настроить беспроводные модули"
          className="min-w-[34px] min-h-[34px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
        >
          <Settings2 className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 flex-1 min-h-0">
        {modules.map((mod) => (
          <button
            key={mod.key}
            type="button"
            onClick={() => onToggleModule(mod.key)}
            className={`min-h-[48px] p-2 rounded-xl border text-left flex flex-col justify-between car-transition cursor-pointer min-w-0 ${
              mod.active
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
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
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{mod.title}</div>
              <div
                className={`text-[10px] truncate ${
                  mod.active ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {mod.detail}
              </div>
            </div>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 pt-1 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
        <button
          type="button"
          onClick={() => onToggleModule('gpsEnabled')}
          className="inline-flex items-center gap-1.5 min-h-[28px] cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-200"
        >
          <Compass className="w-3.5 h-3.5" />
          <span>GPS: {hardware.gpsEnabled ? 'Активен' : 'Выкл'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenWirelessSettings}
          className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:underline cursor-pointer"
        >
          Список сетей
        </button>
      </div>
    </section>
  );
};
