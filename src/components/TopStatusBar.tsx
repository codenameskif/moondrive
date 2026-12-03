import React from 'react';
import {
  Bluetooth,
  Moon,
  Plane,
  Signal,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { CarTelemetry, HardwareModules, ThemeMode } from '../types/launcher';

interface TopStatusBarProps {
  now: Date;
  telemetry: CarTelemetry;
  hardware: HardwareModules;
  isDark: boolean;
  themeMode: ThemeMode;
  currentLux: number;
  onOpenControlCenter: () => void;
  onQuickToggleNight: () => void;
}

const RoadIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4 19L8 5" />
    <path d="M16 5l4 14" />
    <path d="M12 8v2" />
    <path d="M12 13v2" />
    <path d="M12 18v1" />
  </svg>
);

const CarBatteryIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M6 7V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2" />
    <path d="M14 7V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2" />
    <rect x="2" y="7" width="20" height="13" rx="2" />
    <path d="M6 13h4" />
    <path d="M14 13h4" />
    <path d="M16 11v4" />
  </svg>
);

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  now,
  telemetry,
  hardware,
  isDark,
  themeMode,
  currentLux,
  onOpenControlCenter,
  onQuickToggleNight,
}) => {
  const timeStr = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

  return (
    <header className="h-10 shrink-0 px-3 flex items-center justify-between gap-3 bg-white/95 dark:bg-[#141417]/95 border-b border-zinc-200 dark:border-zinc-800 select-none z-20">
      {/* Left: Odometer (road) & 12V (car-battery) */}
      <div className="flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-400 font-mono-tabular whitespace-nowrap min-w-0">
        <span className="inline-flex items-center gap-1.5">
          <RoadIcon className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
          <span>{telemetry.odometerKm.toLocaleString('ru-RU')} км</span>
        </span>
        <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
          ·
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CarBatteryIcon className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
          <span>{telemetry.voltage12v.toFixed(1)} В</span>
        </span>
      </div>

      {/* Right: Hardware Modules, Day/Night Toggle, Clock */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenControlCenter}
          aria-label="Открыть панель модулей связи"
          className="h-8 px-2 rounded-lg flex items-center gap-2 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer"
        >
          {hardware.airplaneMode ? (
            <Plane className="w-4 h-4 text-[var(--accent-color)]" />
          ) : (
            <>
              <span className="inline-flex items-center gap-1 text-xs font-mono-tabular">
                <Signal
                  className={`w-3.5 h-3.5 ${
                    hardware.gsmEnabled ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-400 dark:text-zinc-600'
                  }`}
                />
                <span className="hidden md:inline text-[11px]">
                  {hardware.gsmEnabled ? hardware.gsmOperator : 'Нет SIM'}
                </span>
              </span>

              {hardware.wifiEnabled ? (
                <Wifi className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
              ) : (
                <WifiOff className="w-4 h-4 text-zinc-400 dark:text-zinc-600" />
              )}

              <Bluetooth
                className={`w-4 h-4 ${
                  hardware.bluetoothEnabled ? 'text-[var(--accent-color)]' : 'text-zinc-400 dark:text-zinc-600'
                }`}
              />
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onQuickToggleNight}
          title={isDark ? 'Переключить на дневной режим' : 'Переключить на ночной режим'}
          aria-label="Переключить тему День / Ночь"
          className="h-8 px-2 rounded-lg flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer whitespace-nowrap"
        >
          {isDark ? <Moon className="w-4 h-4 text-[var(--accent-color)]" /> : <Sun className="w-4 h-4" />}
          <span className="hidden lg:inline font-mono-tabular">
            {themeMode === 'auto-sensor' ? `${currentLux} lx` : `${telemetry.outsideTempC}°C`}
          </span>
        </button>

        <span className="font-mono-tabular text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 pl-1.5 border-l border-zinc-200 dark:border-zinc-800">
          {timeStr}
        </span>
      </div>
    </header>
  );
};
