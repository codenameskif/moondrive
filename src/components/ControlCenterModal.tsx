import React, { useState } from 'react';
import {
  Bluetooth,
  MonitorOff,
  Moon,
  Plane,
  Radio,
  Settings,
  Signal,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import type { AudioSettings, HardwareModules, ThemeMode } from '../types/launcher';

interface ControlCenterModalProps {
  open: boolean;
  onClose: () => void;
  hardware: HardwareModules;
  audio: AudioSettings;
  themeMode: ThemeMode;
  isDark: boolean;
  currentLux: number;
  onToggleHardware: (key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'>) => void;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onDisplayOff: () => void;
  onOpenSettings: () => void;
}

export const ControlCenterModal: React.FC<ControlCenterModalProps> = ({
  open,
  onClose,
  hardware,
  audio,
  themeMode,
  isDark,
  currentLux,
  onToggleHardware,
  onAudioChange,
  onThemeModeChange,
  onDisplayOff,
  onOpenSettings,
}) => {
  const [cleanupResult, setCleanupResult] = useState<string | null>(null);

  if (!open) return null;

  const handleRamCleanup = () => {
    setCleanupResult('Освобождено 340 МБ ОЗУ · Запущено в легком режиме');
    window.setTimeout(() => setCleanupResult(null), 2600);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-3 sm:p-6 pt-14"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Центр управления модулями
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Быстрый доступ к связи, яркости и питанию дисплея
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть центр управления"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5 Module Toggles (DUDU Control Center style) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            {
              key: 'airplaneMode' as const,
              label: 'В самолете',
              active: hardware.airplaneMode,
              icon: <Plane className="w-5 h-5" />,
            },
            {
              key: 'wifiEnabled' as const,
              label: hardware.wifiEnabled ? hardware.wifiSsid : 'Wi-Fi',
              active: hardware.wifiEnabled && !hardware.airplaneMode,
              icon: <Wifi className="w-5 h-5" />,
            },
            {
              key: 'hotspotEnabled' as const,
              label: 'Точка доступа',
              active: hardware.hotspotEnabled && !hardware.airplaneMode,
              icon: <Radio className="w-5 h-5" />,
            },
            {
              key: 'gsmEnabled' as const,
              label: hardware.gsmEnabled ? hardware.gsmOperator : '4G Модуль',
              active: hardware.gsmEnabled && !hardware.airplaneMode,
              icon: <Signal className="w-5 h-5" />,
            },
            {
              key: 'bluetoothEnabled' as const,
              label: hardware.bluetoothEnabled ? 'Bluetooth вкл' : 'Bluetooth',
              active: hardware.bluetoothEnabled && !hardware.airplaneMode,
              icon: <Bluetooth className="w-5 h-5" />,
            },
          ].map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={() => onToggleHardware(tile.key)}
              className={`min-h-[76px] p-3 rounded-xl border flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer ${
                tile.active
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              {tile.icon}
              <span className="text-xs font-medium truncate max-w-full">{tile.label}</span>
            </button>
          ))}
        </div>

        {/* Thick Touch Sliders: Volume & Brightness */}
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-24 shrink-0 flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <Volume2 className="w-4 h-4" />
              <span className="font-mono-tabular">{audio.volume}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={audio.volume}
              onChange={(e) => onAudioChange({ volume: Number(e.target.value) })}
              aria-label="Громкость мультимедиа"
              className="flex-1 h-10 accent-[var(--accent-color)] cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="w-24 shrink-0 flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <Sun className="w-4 h-4" />
              <span className="font-mono-tabular">{audio.brightness}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              value={audio.brightness}
              onChange={(e) => onAudioChange({ brightness: Number(e.target.value) })}
              aria-label="Яркость экрана"
              className="flex-1 h-10 accent-[var(--accent-color)] cursor-pointer"
            />
          </div>
        </div>

        {/* Day / Night Mode Segmented Switcher + System Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
            {[
              { id: 'auto-sensor' as const, label: `Датчик (${currentLux} lx)` },
              { id: 'auto-time' as const, label: 'По времени' },
              { id: 'light' as const, label: 'День' },
              { id: 'dark' as const, label: 'Ночь' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onThemeModeChange(m.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium car-transition cursor-pointer whitespace-nowrap ${
                  themeMode === m.id
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRamCleanup}
              className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              Очистить ОЗУ
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onDisplayOff();
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <MonitorOff className="w-4 h-4" />
              Экран выкл.
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#D71921] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              <Settings className="w-4 h-4" />
              Настройки
            </button>
          </div>
        </div>

        {cleanupResult && (
          <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
            <Sparkles className="w-4 h-4" />
            <span>{cleanupResult}</span>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            {isDark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            Активная тема: {isDark ? 'Ночной режим' : 'Дневной режим'}
          </span>
          <span>ОЗУ: ~1.1 ГБ / 2–4 ГБ совместимо</span>
        </div>
      </div>
    </div>
  );
};
