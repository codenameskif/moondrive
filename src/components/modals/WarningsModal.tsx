import React, { useEffect } from 'react';
import {
  AlertTriangle,
  BatteryWarning,
  CheckCircle2,
  ChevronRight,
  CloudLightning,
  CloudOff,
  CloudRain,
  Fuel,
  Gauge,
  HeartPulse,
  ListTodo,
  MapPin,
  Moon,
  Navigation,
  Snowflake,
  Sun,
  Thermometer,
  Trash2,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import type { OsmNearbyPoi, OsmPoiKind } from '../../types/launcher';
import type { DetectedProblem, ProblemActionTarget } from '../../utils/driverBriefing';
import { formatPoiDistance } from '../../utils/osmPoiSearch';
import { getAppLocale, t, useLang } from '../../utils/i18n';
import { useTimedConfirm } from '../../hooks/useTimedConfirm';

interface WarningsModalProps {
  open: boolean;
  problems: DetectedProblem[];
  hasObdEvents: boolean;
  nearbyPoiEnabled?: boolean;
  fuelPois?: OsmNearbyPoi[];
  repairPois?: OsmNearbyPoi[];
  restPois?: OsmNearbyPoi[];
  poiLoading?: boolean;
  hasGpsFix?: boolean;
  navigatorLabel?: string;
  onNavigateToPoi?: (poi: OsmNearbyPoi) => void;
  onSearchNavigatorPoi?: (kind: OsmPoiKind) => void;
  onMarkRested?: () => void;
  onSnoozeFatigue?: () => void;
  onClose: () => void;
  onAction: (target: ProblemActionTarget, opts?: { telemetryTab?: 'live' | 'dtc' }) => void;
  onClearObdEvents: () => void;
}

function renderProblemIcon(icon: DetectedProblem['icon'], level: 'crit' | 'warn') {
  const colorClass = level === 'crit' ? 'text-red-500' : 'text-amber-500';
  const cls = `w-5 h-5 shrink-0 ${colorClass}`;
  switch (icon) {
    case 'alert':
      return <AlertTriangle className={cls} />;
    case 'battery':
      return <BatteryWarning className={cls} />;
    case 'thermometer':
      return <Thermometer className={cls} />;
    case 'fuel':
      return <Fuel className={cls} />;
    case 'gauge':
      return <Gauge className={cls} />;
    case 'wrench':
      return <Wrench className={cls} />;
    case 'snowflake':
      return <Snowflake className={cls} />;
    case 'rain':
      return <CloudRain className={cls} />;
    case 'lightning':
      return <CloudLightning className={cls} />;
    case 'wind':
      return <Wind className={cls} />;
    case 'cloud-off':
      return <CloudOff className={cls} />;
    case 'sun':
      return <Sun className={cls} />;
    case 'moon':
      return <Moon className={cls} />;
    case 'list-todo':
      return <ListTodo className={cls} />;
    case 'heart-pulse':
      return <HeartPulse className={cls} />;
    case 'check':
    default:
      return <CheckCircle2 className={cls} />;
  }
}

export const WarningsModal: React.FC<WarningsModalProps> = ({
  open,
  problems,
  hasObdEvents,
  nearbyPoiEnabled = true,
  fuelPois = [],
  repairPois = [],
  restPois = [],
  poiLoading = false,
  hasGpsFix = false,
  navigatorLabel = '',
  onNavigateToPoi,
  onSearchNavigatorPoi,
  onMarkRested,
  onSnoozeFatigue,
  onClose,
  onAction,
  onClearObdEvents,
}) => {
  useLang();
  const [confirmClear, setConfirmClear] = useTimedConfirm<boolean>();

  useEffect(() => {
    if (!open) {
      setConfirmClear(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, setConfirmClear]);

  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="warnings-modal-title"
    >
      <div
        className="w-full max-w-md max-h-full flex flex-col rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 id="warnings-modal-title" className="text-lg font-bold tracking-tight truncate">
              {t('Предупреждения')}
            </h2>
            {problems.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-mono-tabular font-semibold bg-zinc-100 dark:bg-[#333742] text-zinc-700 dark:text-zinc-200 shrink-0">
                {problems.length}
              </span>
            )}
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

        {problems.length === 0 ? (
          <p
            className={`mt-2 text-sm text-zinc-500 dark:text-zinc-400 ${
              hasObdEvents ? 'mb-4' : 'mb-1'
            }`}
          >
            {t('Предупреждений нет')}
          </p>
        ) : (
          <div
            className={`mt-3 flex-1 min-h-0 overflow-y-auto car-scroll space-y-2 pr-0.5 ${
              hasObdEvents ? 'mb-4' : ''
            }`}
          >
            {problems.map((problem) => {
              const isCrit = problem.level === 'crit';
              const isClickable = Boolean(problem.actionTarget);
              const baseTone = isCrit
                ? isClickable
                  ? 'bg-red-500/8 hover:bg-red-500/14 border-red-500/30 hover:border-red-500/45'
                  : 'bg-red-500/8 border-red-500/30'
                : isClickable
                  ? 'bg-amber-500/8 hover:bg-amber-500/14 border-amber-500/25 hover:border-amber-500/40'
                  : 'bg-amber-500/8 border-amber-500/25';

              const content = (
                <>
                  <div className="mt-0.5">{renderProblemIcon(problem.icon, problem.level)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        {problem.category}
                      </span>
                      {problem.timestamp && (
                        <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
                          {new Date(problem.timestamp).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-snug mt-0.5">
                      {problem.title}
                    </div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-300 leading-snug mt-0.5">
                      {problem.detail}
                    </div>
                    {problem.highlights && problem.highlights.length > 0 && (
                      <ul className="mt-1.5 pt-1.5 border-t border-zinc-200/70 dark:border-zinc-700/60 space-y-1">
                        {problem.highlights.map((item, idx) => (
                          <li
                            key={`${problem.id}-h-${idx}`}
                            className="text-[11px] leading-snug text-zinc-700 dark:text-zinc-300"
                          >
                            {item}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {isClickable && (
                    <ChevronRight className="w-4 h-4 shrink-0 self-center text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 car-transition" />
                  )}
                </>
              );

              const actionText = problem.actionLabel
                ? t('Открыть: {}', problem.actionLabel)
                : '';

              const matchedPois =
                nearbyPoiEnabled && problem.poiKind
                  ? problem.poiKind === 'fuel'
                    ? fuelPois
                    : problem.poiKind === 'repair'
                      ? repairPois
                      : restPois
                  : [];
              const hasFatigueControls =
                problem.id === 'driver-fatigue' && Boolean(onMarkRested || onSnoozeFatigue);
              const hasExtraRow =
                (nearbyPoiEnabled && Boolean(problem.poiKind) && Boolean(onNavigateToPoi || onSearchNavigatorPoi)) ||
                hasFatigueControls;

              if (hasExtraRow) {
                const poiHeading =
                  problem.poiKind === 'fuel'
                    ? t('Ближайшие АЗС')
                    : problem.poiKind === 'repair'
                      ? t('Ближайшие СТО')
                      : t('Ближайшие места отдыха');
                const searchFallbackLabel =
                  problem.poiKind === 'fuel'
                    ? t('Найти АЗС в навигаторе')
                    : problem.poiKind === 'repair'
                      ? t('Найти СТО в навигаторе')
                      : t('Найти место отдыха');

                return (
                  <div
                    key={problem.id}
                    className={`rounded-xl border p-3 space-y-2.5 ${
                      isCrit
                        ? 'bg-red-500/8 border-red-500/30'
                        : 'bg-amber-500/8 border-amber-500/25'
                    }`}
                  >
                    {isClickable ? (
                      <button
                        type="button"
                        onClick={() =>
                          onAction(problem.actionTarget!, { telemetryTab: problem.telemetryTab })
                        }
                        title={actionText || undefined}
                        aria-label={actionText ? `${problem.title} — ${actionText}` : problem.title}
                        className="group w-full text-left flex items-start gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)] rounded-lg"
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="flex items-start gap-3">{content}</div>
                    )}

                    {hasFatigueControls && (
                      <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-700/60 flex flex-wrap items-center gap-2">
                        {onMarkRested && (
                          <button
                            type="button"
                            onClick={() => {
                              onMarkRested();
                              onClose();
                            }}
                            className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-600 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
                          >
                            {t('Я отдохнул')}
                          </button>
                        )}
                        {onSnoozeFatigue && (
                          <button
                            type="button"
                            onClick={() => {
                              onSnoozeFatigue();
                              onClose();
                            }}
                            className="min-h-[38px] px-3 rounded-lg bg-white/70 dark:bg-[#333742]/70 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
                          >
                            {t('Отложить на 15 мин')}
                          </button>
                        )}
                      </div>
                    )}

                    {nearbyPoiEnabled && problem.poiKind && (
                      <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-700/60 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                          <span>{poiHeading}</span>
                          {navigatorLabel && <span>{navigatorLabel}</span>}
                        </div>

                        {matchedPois.length > 0 && onNavigateToPoi ? (
                          <div className="space-y-1">
                            {matchedPois.slice(0, 3).map((poi) => (
                              <button
                                key={poi.id}
                                type="button"
                                onClick={() => onNavigateToPoi(poi)}
                                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-[#22252D]/90 border border-zinc-200/80 dark:border-zinc-700 hover:border-[var(--accent-color)] flex items-center justify-between gap-2 text-left cursor-pointer car-transition"
                              >
                                <span className="inline-flex items-center gap-2 min-w-0">
                                  <MapPin className="w-3.5 h-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                    {poi.name}
                                  </span>
                                  {poi.is24h && (
                                    <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                                      24/7
                                    </span>
                                  )}
                                </span>
                                <span className="font-mono-tabular text-xs font-bold text-zinc-700 dark:text-zinc-200 shrink-0 inline-flex items-center gap-1">
                                  <span>{formatPoiDistance(poi.distanceM)}</span>
                                  <Navigation className="w-3 h-3 opacity-75" />
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {poiLoading
                                ? t('Поиск ближайших точек по GPS...')
                                : hasGpsFix
                                  ? t('Точки OSM поблизости не найдены')
                                  : t('Ожидание GPS-координат')}
                            </span>
                            {onSearchNavigatorPoi && (
                              <button
                                type="button"
                                onClick={() => onSearchNavigatorPoi(problem.poiKind!)}
                                className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-600 text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                <span>{searchFallbackLabel}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              return isClickable ? (
                <button
                  key={problem.id}
                  type="button"
                  onClick={() =>
                    onAction(problem.actionTarget!, { telemetryTab: problem.telemetryTab })
                  }
                  title={actionText || undefined}
                  aria-label={actionText ? `${problem.title} — ${actionText}` : problem.title}
                  className={`group w-full text-left rounded-xl border p-3 flex items-start gap-3 car-transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)] ${baseTone}`}
                >
                  {content}
                </button>
              ) : (
                <div
                  key={problem.id}
                  className={`rounded-xl border p-3 flex items-start gap-3 ${baseTone}`}
                >
                  {content}
                </div>
              );
            })}
          </div>
        )}

        {hasObdEvents &&
          (confirmClear ? (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                {t('Очистить журнал событий OBD-II?')}
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setConfirmClear(null)}
                  className="h-11 px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-[#333742] text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  {t('Отмена')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(null);
                    onClearObdEvents();
                  }}
                  className="h-11 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Очистить')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                title={t('Очистить журнал событий OBD-II')}
                className="h-11 px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-600 bg-zinc-100/70 dark:bg-[#333742]/70 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 car-transition cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('Очистить')}</span>
              </button>
            </div>
          ))}
      </div>
    </div>
  );
};
