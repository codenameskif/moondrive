import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Navigation,
  ParkingSquare,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type {
  GpsReading,
  HomeWidgetStyle,
  OsmRoadMatch,
  WidgetSize,
} from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { saveActiveRouteDestination } from '../../utils/mapNavigation';
import {
  clearParkingSpot,
  computeParkingTimerStatus,
  formatParkingDistanceToSpot,
  formatParkingDuration,
  formatParkingPresetLabel,
  loadParkingSpot,
  PARKING_DURATION_PRESETS_MIN,
  type ParkingSpot,
  saveParkingSpot,
} from '../../utils/parking';
import { WidgetSizeButton } from './WidgetSizeButton';

export interface ParkingWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  gps: GpsReading;
  osmRoadInfo?: OsmRoadMatch;
  onOpenMaps?: () => void;
  onCycleSize: () => void;
}

export const ParkingWidget = React.memo<ParkingWidgetProps>(({
  size,
  widgetStyle = 'compact',
  gps,
  osmRoadInfo,
  onOpenMaps,
  onCycleSize,
}) => {
  useLang();
  const [spot, setSpot] = useState<ParkingSpot | null>(() => loadParkingSpot());
  const [tickNow, setTickNow] = useState<number>(() => Date.now());
  const [draftDurationMin, setDraftDurationMin] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const isFull = size === 'full';
  const isColumn = size === 'column';
  const isExpandedStyle = !isFull && !isColumn && widgetStyle === 'expanded';

  useEffect(() => {
    if (!spot) return;
    setTickNow(Date.now());
    const id = window.setInterval(() => {
      setTickNow(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [spot]);

  useEffect(() => {
    if (!confirmClear) return;
    const id = window.setTimeout(() => setConfirmClear(false), 3500);
    return () => window.clearTimeout(id);
  }, [confirmClear]);

  const timer = useMemo(
    () => (spot ? computeParkingTimerStatus(spot, tickNow) : null),
    [spot, tickNow],
  );

  const distanceLabel = useMemo(
    () =>
      spot && gps.available
        ? formatParkingDistanceToSpot(spot, gps.latitude, gps.longitude)
        : null,
    [spot, gps.available, gps.latitude, gps.longitude],
  );

  const hasCoords = Boolean(spot && spot.lat !== null && spot.lng !== null);
  const streetHint = osmRoadInfo?.streetName?.trim() || null;

  const handleSaveSpot = (paidMinutes: number | null = draftDurationMin) => {
    const next: ParkingSpot = {
      parkedAt: Date.now(),
      note: '',
      paidMinutes,
      lat: gps.available && gps.latitude !== null ? gps.latitude : null,
      lng: gps.available && gps.longitude !== null ? gps.longitude : null,
      streetLabel: streetHint,
    };
    saveParkingSpot(next);
    setSpot(next);
    setTickNow(next.parkedAt);
    setConfirmClear(false);
  };

  const handleAdjustPaidMinutes = (deltaMin: number) => {
    if (!spot) return;
    const current = spot.paidMinutes ?? 0;
    const nextMinutes = Math.max(0, Math.min(24 * 60, current + deltaMin));
    const updated: ParkingSpot = {
      ...spot,
      paidMinutes: nextMinutes >= 5 ? nextMinutes : null,
    };
    saveParkingSpot(updated);
    setSpot(updated);
  };

  const handleSetPaidMinutes = (minutes: number | null) => {
    if (!spot) {
      setDraftDurationMin((prev) => (prev === minutes ? null : minutes));
      return;
    }
    const updated: ParkingSpot = { ...spot, paidMinutes: minutes };
    saveParkingSpot(updated);
    setSpot(updated);
  };

  const handleClearSpot = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    clearParkingSpot();
    setSpot(null);
    setConfirmClear(false);
  };

  const handleNavigateToCar = () => {
    if (!spot) return;
    if (spot.lat !== null && spot.lng !== null) {
      saveActiveRouteDestination({
        name: t('Припаркованное авто'),
        address: spot.note || spot.streetLabel || undefined,
        lat: spot.lat,
        lng: spot.lng,
      });
    }
    onOpenMaps?.();
  };

  const statusTone = timer?.isExpired
    ? {
        badge: 'bg-rose-500/[0.15] text-rose-700 dark:text-rose-300',
        text: 'text-rose-600 dark:text-rose-400',
        bar: 'bg-rose-500',
      }
    : timer?.isWarning
      ? {
          badge: 'bg-amber-500/[0.15] text-amber-700 dark:text-amber-300',
          text: 'text-amber-600 dark:text-amber-400',
          bar: 'bg-amber-500',
        }
      : {
          badge: 'bg-sky-500/[0.14] text-sky-700 dark:text-sky-300',
          text: 'text-sky-600 dark:text-sky-400',
          bar: 'bg-emerald-500',
        };

  const parkedTimeLabel = spot
    ? new Date(spot.parkedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const timerMainValue = timer
    ? timer.remainingMs !== null
      ? timer.isExpired
        ? `+${formatParkingDuration(Math.abs(timer.remainingMs))}`
        : formatParkingDuration(timer.remainingMs)
      : formatParkingDuration(timer.elapsedMs)
    : '00:00';

  const timerStatusLabel = timer
    ? timer.remainingMs !== null
      ? timer.isExpired
        ? t('Время вышло')
        : timer.isWarning
          ? t('Скоро истечёт')
          : t('Осталось')
      : null
    : t('Свободно');

  return (
    <section
      aria-label={t('Парковка')}
      className={`h-full md-card overflow-hidden flex flex-col select-none min-h-[144px] md:min-h-0 ${
        isFull
          ? 'p-5 sm:p-6 gap-4'
          : isColumn
            ? 'p-3.5 sm:p-4 gap-3'
            : isExpandedStyle
              ? 'p-3.5 lg:p-4 gap-2.5'
              : 'p-3 lg:p-3.5 gap-2'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`shrink-0 flex items-center justify-center rounded-xl ${
              spot ? statusTone.badge : 'bg-sky-500/[0.14] text-sky-600 dark:text-sky-400'
            } ${isFull ? 'w-10 h-10' : 'w-8 h-8'}`}
          >
            <ParkingSquare className={isFull ? 'w-5 h-5' : 'w-4 h-4'} />
          </span>
          <div className="min-w-0 flex items-center gap-2">
            <span
              className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
                isFull ? 'text-lg sm:text-xl' : 'text-xs sm:text-sm'
              }`}
            >
              {t('Парковка')}
            </span>
            {spot && timerStatusLabel && (isFull || isColumn) && (
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${statusTone.badge}`}>
                {timerStatusLabel}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {spot && parkedTimeLabel && (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0"
            >
              <Clock className="w-3 h-3 shrink-0" />
              {parkedTimeLabel}
            </span>
          )}
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>
      </div>

      {/* Empty state: Ready to start paid parking timer */}
      {!spot && (
        <div className={`flex-1 min-h-0 flex flex-col ${isFull ? 'justify-center max-w-xl w-full mx-auto gap-5' : 'justify-between gap-2'}`}>
          <div
            className={`font-semibold text-zinc-900 dark:text-zinc-100 leading-snug ${
              isFull ? 'text-2xl sm:text-3xl text-center' : 'text-sm sm:text-base'
            }`}
          >
            {t('Платная стоянка')}
          </div>

          {(isFull || isColumn || isExpandedStyle) && (
            <div
              className={isFull ? 'grid grid-cols-5 gap-2' : 'flex flex-wrap items-center gap-2'}
              data-widget-longpress-ignore="true"
            >
              {PARKING_DURATION_PRESETS_MIN.map((min) => {
                const active = draftDurationMin === min;
                return (
                  <button
                    key={min}
                    type="button"
                    onClick={() => handleSetPaidMinutes(min)}
                    className={`font-semibold cursor-pointer car-transition active:scale-[0.98] rounded-xl whitespace-nowrap ${
                      isFull
                        ? 'min-h-[52px] px-2 text-sm sm:text-base'
                        : 'min-h-[42px] px-3 text-xs'
                    } ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {formatParkingPresetLabel(min)}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            data-widget-longpress-ignore="true"
            onClick={() => handleSaveSpot()}
            className={`w-full rounded-xl font-semibold inline-flex items-center justify-center gap-2 cursor-pointer car-transition active:scale-[0.98] shrink-0 ${
              isFull ? 'min-h-[52px] text-base px-5' : 'min-h-[42px] text-xs px-3.5'
            }`}
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            <Play className={`${isFull ? 'w-5 h-5' : 'w-4 h-4'} shrink-0 fill-current`} />
            {t('Запустить таймер')}
          </button>
        </div>
      )}

      {/* Parked state */}
      {spot && timer && (
        <div
          className={`flex-1 min-h-0 flex flex-col ${
            isFull ? 'justify-center max-w-xl w-full mx-auto gap-5' : 'justify-between gap-2'
          }`}
        >
          {/* Timer block */}
          <div
            className={`flex items-center gap-3 min-w-0 ${
              distanceLabel ? 'justify-between' : 'justify-center'
            } ${isFull ? 'py-2' : 'flex-1'}`}
          >
            <div className={`min-w-0 ${distanceLabel ? '' : 'text-center w-full'}`}>
              <div
                data-testid="parking-timer-value"
                className={`font-mono-tabular font-bold leading-none tracking-tight ${
                  timer.isExpired || timer.isWarning ? statusTone.text : 'text-zinc-900 dark:text-zinc-50'
                } ${
                  isFull
                    ? distanceLabel
                      ? 'text-[clamp(4rem,10vw,8rem)]'
                      : 'text-[clamp(4.75rem,13vw,9.5rem)]'
                    : isColumn || isExpandedStyle
                      ? 'text-[clamp(2.75rem,6vw,4.25rem)]'
                      : 'text-[40px] sm:text-[44px]'
                }`}
              >
                {timerMainValue}
              </div>
            </div>

            {distanceLabel && (
              <div className="text-right shrink-0">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('До авто')}</div>
                <div className={`font-mono-tabular font-bold text-zinc-900 dark:text-zinc-100 ${isFull ? 'text-xl' : 'text-sm'}`}>
                  {distanceLabel}
                </div>
              </div>
            )}
          </div>

          {/* Paid countdown progress bar */}
          {timer.progressPct !== null && (
            <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-white/[0.1] overflow-hidden shrink-0">
              <div
                className={`h-full rounded-full transition-[width] duration-500 ${statusTone.bar}`}
                style={{ width: `${timer.progressPct}%` }}
              />
            </div>
          )}

          {/* Duration adjuster chips in column/full view */}
          {(isFull || isColumn) && (
            <div
              className={isFull ? 'grid grid-cols-6 gap-2' : 'flex flex-wrap items-center gap-2'}
              data-widget-longpress-ignore="true"
            >
              {PARKING_DURATION_PRESETS_MIN.map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => handleSetPaidMinutes(min)}
                  className={`rounded-xl font-semibold cursor-pointer car-transition active:scale-[0.98] whitespace-nowrap ${
                    isFull
                      ? 'min-h-[52px] px-1 text-sm sm:text-base'
                      : 'min-h-[40px] px-3 text-xs'
                  } ${
                    spot.paidMinutes === min
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-white/[0.1]'
                  }`}
                >
                  {formatParkingPresetLabel(min)}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleAdjustPaidMinutes(30)}
                className={`rounded-xl bg-zinc-100 dark:bg-white/[0.06] font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-white/[0.1] inline-flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] whitespace-nowrap ${
                  isFull
                    ? 'min-h-[52px] px-1 text-sm sm:text-base'
                    : 'min-h-[40px] px-3 text-xs'
                }`}
              >
                <Plus className={isFull ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
                <span>{t('30 мин')}</span>
              </button>
            </div>
          )}

          {/* Action bar */}
          <div className="flex items-center gap-2 shrink-0" data-widget-longpress-ignore="true">
            {onOpenMaps && hasCoords && (
              <button
                type="button"
                onClick={handleNavigateToCar}
                className={`flex-1 rounded-xl font-semibold inline-flex items-center justify-center gap-2 cursor-pointer car-transition active:scale-[0.98] ${
                  isFull ? 'min-h-[52px] text-base px-5' : 'min-h-[38px] text-xs px-3'
                }`}
                style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
              >
                <Navigation className={isFull ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
                <span className="truncate">{t('К машине')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClearSpot}
              className={`rounded-xl font-semibold inline-flex items-center justify-center gap-2 cursor-pointer car-transition active:scale-[0.98] ${
                onOpenMaps && hasCoords ? 'shrink-0 px-4' : 'flex-1 px-5'
              } ${isFull ? 'min-h-[52px] text-base' : 'min-h-[38px] text-xs'} ${
                confirmClear
                  ? 'bg-rose-600 text-white'
                  : 'bg-zinc-100 dark:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-white/[0.12]'
              }`}
            >
              <RotateCcw className={isFull ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
              <span className="truncate">{confirmClear ? t('Точно?') : t('Выехал')}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
});
