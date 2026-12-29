import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Play, RotateCcw } from 'lucide-react';
import type { WidgetSize } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import {
  clearParkingSpot,
  computeParkingTimerStatus,
  formatParkingDuration,
  formatParkingPresetLabel,
  loadParkingSpot,
  PARKING_CHANGED_EVENT,
  type ParkingSpot,
  saveParkingSpot,
} from '../../utils/parking';
import { WidgetSizeButton } from './WidgetSizeButton';

const TAXI_TIMER_PRESETS_MIN = [10, 15, 30, 60] as const;

interface TaxiParkingTimerCardProps {
  size: WidgetSize;
  onCycleSize: () => void;
  onOpenParking?: () => void;
}

export const TaxiParkingTimerCard = React.memo<TaxiParkingTimerCardProps>(
  ({ size, onCycleSize, onOpenParking }) => {
    useLang();
    const [spot, setSpot] = useState<ParkingSpot | null>(() => loadParkingSpot());
    const [tickNow, setTickNow] = useState<number>(() => Date.now());

    // Keep synced when parking timer is changed elsewhere (e.g. ParkingWidget)
    useEffect(() => {
      const sync = () => {
        setSpot(loadParkingSpot());
        setTickNow(Date.now());
      };
      window.addEventListener(PARKING_CHANGED_EVENT, sync);
      window.addEventListener('storage', sync);
      return () => {
        window.removeEventListener(PARKING_CHANGED_EVENT, sync);
        window.removeEventListener('storage', sync);
      };
    }, []);

    useEffect(() => {
      if (!spot) return;
      setTickNow(Date.now());
      const id = window.setInterval(() => setTickNow(Date.now()), 1000);
      return () => window.clearInterval(id);
    }, [spot]);

    const timer = useMemo(
      () => (spot ? computeParkingTimerStatus(spot, tickNow) : null),
      [spot, tickNow],
    );

    const isExpired = Boolean(timer?.isExpired);
    const isShortWarning = Boolean(
      timer &&
        !timer.isExpired &&
        timer.remainingMs !== null &&
        timer.totalMs !== null &&
        timer.remainingMs <= Math.min(2 * 60_000, timer.totalMs * 0.25),
    );

    const displayTime = timer
      ? timer.remainingMs !== null
        ? timer.isExpired
          ? `+${formatParkingDuration(Math.abs(timer.remainingMs))}`
          : formatParkingDuration(timer.remainingMs)
        : formatParkingDuration(timer.elapsedMs)
      : '00:00';

    const valueColorClass = isExpired
      ? 'text-rose-600 dark:text-rose-400'
      : isShortWarning
        ? 'text-amber-600 dark:text-amber-400'
        : spot
          ? 'text-zinc-900 dark:text-white'
          : 'text-zinc-400 dark:text-zinc-500';

    const progressBarClass = isExpired
      ? 'bg-rose-500'
      : isShortWarning
        ? 'bg-amber-500'
        : 'bg-[var(--accent-color)]';

    const handleStart = (paidMinutes: number | null) => {
      const next: ParkingSpot = {
        parkedAt: Date.now(),
        note: '',
        paidMinutes,
        lat: null,
        lng: null,
        streetLabel: null,
      };
      saveParkingSpot(next);
      setSpot(next);
      setTickNow(next.parkedAt);
    };

    const handlePresetClick = (minutes: number) => {
      if (!spot) {
        handleStart(minutes);
        return;
      }
      // Restart countdown with the tapped preset, or switch to stopwatch if same preset tapped again
      const nextMinutes = spot.paidMinutes === minutes ? null : minutes;
      const updated: ParkingSpot = {
        ...spot,
        parkedAt: nextMinutes !== null ? Date.now() : spot.parkedAt,
        paidMinutes: nextMinutes,
      };
      saveParkingSpot(updated);
      setSpot(updated);
      setTickNow(Date.now());
    };

    const handleReset = () => {
      clearParkingSpot();
      setSpot(null);
    };

    const handleCardClick = (e: React.MouseEvent<HTMLElement>) => {
      if (!onOpenParking) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button, a, input, select, textarea, [role="button"], [role="slider"], [data-widget-edit-control="true"]',
        )
      ) {
        return;
      }
      if (typeof window !== 'undefined' && window.getSelection?.()?.toString()) return;
      onOpenParking();
    };

    const hasCountdownProgress =
      timer?.progressPct !== null && timer?.progressPct !== undefined;
    const progressWidthPct = hasCountdownProgress
      ? isExpired
        ? 100
        : Math.max(0, Math.min(100, 100 - timer.progressPct!))
      : 0;

    return (
      <section
        data-taxi-timer-card="true"
        onClick={handleCardClick}
        className={`md-card relative shrink-0 p-3.5 flex flex-col gap-2 overflow-hidden ${
          onOpenParking ? 'cursor-pointer' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 min-w-0">
            <Clock
              className={`w-3.5 h-3.5 shrink-0 ${
                isExpired
                  ? 'text-rose-500'
                  : isShortWarning
                    ? 'text-amber-500'
                    : 'text-[var(--accent-color)]'
              }`}
            />
            <span className="truncate">{t('Парковка')}</span>
          </div>
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>

        <div className="flex items-center justify-between gap-2 min-w-0">
          <span
            className={`font-mono-tabular text-3xl sm:text-[2.15rem] font-bold leading-none tracking-tight truncate ${valueColorClass}`}
          >
            {displayTime}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {spot ? (
              <button
                type="button"
                onClick={handleReset}
                title={t('Сбросить таймер')}
                aria-label={t('Сбросить таймер')}
                className="w-10 h-10 rounded-full flex items-center justify-center bg-zinc-100 hover:bg-zinc-200 text-zinc-700 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-zinc-200 cursor-pointer active:scale-95 car-transition"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleStart(null)}
                title={t('Запустить таймер')}
                aria-label={t('Запустить таймер')}
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer active:scale-95 car-transition shadow-sm"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
              </button>
            )}
          </div>
        </div>

        <div className="h-1.5 w-full rounded-full bg-zinc-200/60 dark:bg-white/[0.06] overflow-hidden">
          {hasCountdownProgress && (
            <div
              className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${progressBarClass}`}
              style={{ width: `${progressWidthPct}%` }}
            />
          )}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {TAXI_TIMER_PRESETS_MIN.map((min) => {
            const active = spot?.paidMinutes === min;
            return (
              <button
                key={min}
                type="button"
                onClick={() => handlePresetClick(min)}
                className={`h-7 rounded-lg font-mono-tabular text-[11px] font-bold cursor-pointer active:scale-95 car-transition ${
                  active
                    ? 'bg-[var(--accent-color)] text-[var(--accent-contrast)]'
                    : 'bg-zinc-100/90 text-zinc-700 hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:text-zinc-300 dark:hover:bg-white/[0.12]'
                }`}
              >
                {formatParkingPresetLabel(min)}
              </button>
            );
          })}
        </div>
      </section>
    );
  },
);
