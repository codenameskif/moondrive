import React from 'react';
import { Gauge, RotateCcw } from 'lucide-react';
import type { CarTelemetry } from '../../types/launcher';

interface SpeedTripWidgetProps {
  telemetry: CarTelemetry;
  onToggleDriveSim: () => void;
  onResetTrip: () => void;
}

export const SpeedTripWidget: React.FC<SpeedTripWidgetProps> = ({
  telemetry,
  onToggleDriveSim,
  onResetTrip,
}) => {
  const isDriving = telemetry.gear === 'D' && telemetry.speedKmh > 0;

  return (
    <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3 flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Gauge className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
          <h3 className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            Поездка
          </h3>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleDriveSim}
            className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-medium car-transition cursor-pointer whitespace-nowrap ${
              isDriving
                ? 'text-white'
                : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800'
            }`}
            style={
              isDriving
                ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                : undefined
            }
          >
            {isDriving ? 'Симуляция D' : 'Стоянка P'}
          </button>
          <button
            type="button"
            onClick={onResetTrip}
            title="Сбросить счетчик поездки"
            aria-label="Сбросить счетчик поездки"
            className="min-w-[32px] min-h-[32px] rounded-xl flex items-center justify-center bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Big Tabular Speedometer */}
      <div className="flex items-baseline justify-between">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono-tabular text-3xl sm:text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            {telemetry.speedKmh}
          </span>
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">км/ч</span>
        </div>

        <div className="text-right">
          <div className="font-mono-tabular text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {telemetry.batterySoc}% SOC
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Запас ~{Math.round(telemetry.batterySoc * 4.2)} км
          </div>
        </div>
      </div>

      {/* Trip Metrics */}
      <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
        <div>
          <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Дистанция</div>
          <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {telemetry.tripKm.toFixed(1)} км
          </div>
        </div>
        <div>
          <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Средняя</div>
          <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {telemetry.avgSpeedKmh} км/ч
          </div>
        </div>
        <div>
          <div className="text-[10px] text-zinc-500 dark:text-zinc-400">В пути</div>
          <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {telemetry.driveMinutes} мин
          </div>
        </div>
      </div>
    </section>
  );
};
