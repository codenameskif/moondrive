import React from 'react';
import { CloudSun, Compass, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../../types/launcher';

interface ClockWeatherWidgetProps {
  now: Date;
  outsideTempC: number;
  isDark: boolean;
  themeMode: ThemeMode;
  currentLux: number;
  showMapTile: boolean;
  onQuickToggleNight: () => void;
}

export const ClockWeatherWidget: React.FC<ClockWeatherWidgetProps> = ({
  now,
  outsideTempC,
  isDark,
  themeMode,
  currentLux,
  showMapTile,
  onQuickToggleNight,
}) => {
  const timeStr = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const secStr = now.toLocaleTimeString('ru-RU', { second: '2-digit' }).slice(-2);
  const dateStr = now.toLocaleDateString('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });

  return (
    <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3 flex flex-col justify-between gap-2 h-full min-h-0 relative overflow-hidden">
      {/* Subtle Nothing-style dot matrix accent corner */}
      <div className="flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1">
            <span className="font-mono-tabular text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              {timeStr}
            </span>
            <span
              className="font-mono-tabular text-xs font-semibold"
              style={{ color: 'var(--accent-color)' }}
            >
              :{secStr}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 capitalize truncate">
            {dateStr}
          </p>
        </div>

        <button
          type="button"
          onClick={onQuickToggleNight}
          title="Переключить дневной/ночной режим"
          className="min-w-[38px] min-h-[38px] px-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer shrink-0"
        >
          {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          <span className="hidden sm:inline">{isDark ? 'Ночь' : 'День'}</span>
        </button>
      </div>

      {/* Weather + Light Sensor Row */}
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-2.5 flex items-center gap-2.5 min-w-0">
          <CloudSun className="w-5 h-5 text-[var(--accent-color)] shrink-0" />
          <div className="min-w-0">
            <div className="font-mono-tabular text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {outsideTempC}°C
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">Облачно · Сухо</div>
          </div>
        </div>

        <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-2.5 flex flex-col justify-center min-w-0">
          <div className="font-mono-tabular text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {currentLux} lx
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            {themeMode === 'auto-sensor'
              ? 'Авто по датчику'
              : themeMode === 'auto-time'
                ? 'Авто по времени'
                : 'Ручной режим'}
          </div>
        </div>
      </div>

      {showMapTile && (
        <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-[var(--accent-color)]" />
            Курс: СВ 42° · Спутники: 14
          </span>
          <span className="font-mono-tabular">GPS 3D</span>
        </div>
      )}
    </section>
  );
};
