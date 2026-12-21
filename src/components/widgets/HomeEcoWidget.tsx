import React, { useId, useMemo } from 'react';
import { Leaf } from 'lucide-react';
import type {
  EcoScoreSummary,
  ObdDiagnosticsState,
  SpeedUnitMode,
} from '../../types/launcher';
import { convertSpeedValue, speedUnitLabel } from '../../utils/units';
import { t, useLang } from '../../utils/i18n';

interface HomeEcoWidgetProps {
  ecoSummary: EcoScoreSummary;
  rpm: number | null;
  obdConnected: boolean;
  obdState?: ObdDiagnosticsState;
  speedKmh: number | null;
  speedUnit: SpeedUnitMode;
  reduceMotion?: boolean;
  onOpenDetails?: () => void;
}

function buildSparklinePaths(values: number[]): { line: string; area: string } {
  const safe = values.length >= 2 ? values : [values[0] ?? 100, values[0] ?? 100];
  const width = 320;
  const height = 14;
  const minVal = Math.max(0, Math.min(...safe, 75) - 6);
  const maxVal = Math.min(100, Math.max(...safe, 100));
  const span = Math.max(8, maxVal - minVal);

  const pts = safe.map((v, i) => {
    const x = (i / (safe.length - 1)) * width;
    const norm = Math.max(0, Math.min(1, (v - minVal) / span));
    const y = height - 2 - norm * (height - 4);
    return [x, y] as const;
  });

  const line = pts
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  return { line, area };
}

function formatAccelSigned(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '0.0';
  const rounded = Math.round(val * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0.0';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(1)}`;
}

export const HomeEcoWidget = React.memo<HomeEcoWidgetProps>(({
  ecoSummary,
  rpm,
  obdConnected,
  obdState,
  speedKmh,
  speedUnit,
  reduceMotion = false,
  onOpenDetails,
}) => {
  useLang();
  const gradId = useId();
  const hasSamples = ecoSummary.sampleCount > 0;

  const tone = !hasSamples
    ? {
        text: 'text-zinc-700/75 dark:text-white/65',
        accent: '#64748B',
      }
    : ecoSummary.style === 'smooth'
      ? {
          text: 'text-emerald-600 dark:text-emerald-400',
          accent: '#10B981',
        }
      : ecoSummary.style === 'moderate'
        ? {
            text: 'text-amber-600 dark:text-amber-400',
            accent: '#F59E0B',
          }
        : {
            text: 'text-red-600 dark:text-red-400',
            accent: '#EF4444',
          };

  const accelToneBar =
    ecoSummary.accelSmoothPct >= 80
      ? 'bg-emerald-500'
      : ecoSummary.accelSmoothPct >= 55
        ? 'bg-amber-500'
        : 'bg-red-500';
  const brakeToneBar =
    ecoSummary.brakeSmoothPct >= 80
      ? 'bg-emerald-500'
      : ecoSummary.brakeSmoothPct >= 55
        ? 'bg-amber-500'
        : 'bg-red-500';

  const spark = useMemo(() => buildSparklinePaths(ecoSummary.scoreHistory), [ecoSummary.scoreHistory]);

  const thr = obdState?.values.thr ?? null;
  const load = obdState?.values.load ?? null;
  const cons = obdState?.values.cons ?? null;
  const showObdRow = obdConnected || rpm !== null || thr !== null || load !== null;

  const currentDyn = ecoSummary.currentAccelMs2;
  const dynPhaseLabel =
    currentDyn === null || Math.abs(currentDyn) < 0.25
      ? t('Накат')
      : currentDyn > 0
        ? t('Разгон')
        : t('Торможение');

  const speedConverted = convertSpeedValue(speedKmh, speedUnit);
  const peakAccelStr =
    ecoSummary.peakAccelMs2 > 0 ? `+${ecoSummary.peakAccelMs2.toFixed(1)}` : '0.0';
  const peakBrakeStr =
    ecoSummary.peakBrakeMs2 < 0 ? `−${Math.abs(ecoSummary.peakBrakeMs2).toFixed(1)}` : '0.0';

  return (
    <section
      aria-label={t('Эко-рейтинг')}
      className="w-full max-w-[355px] select-none bg-transparent border-0 shadow-none px-0.5 py-0"
    >
      {/* Primary Score + Advice + Subtle Trend Wave (borderless button to Road Checklist) */}
      <button
        type="button"
        onClick={onOpenDetails}
        disabled={!onOpenDetails}
        className={`w-full text-left pt-0.5 pb-0.5 focus:outline-none ${
          onOpenDetails ? 'cursor-pointer hover:opacity-90' : 'cursor-default'
        } ${reduceMotion ? '' : 'car-transition'}`}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-baseline gap-1 shrink-0">
            <Leaf className={`w-3.5 h-3.5 self-center ${tone.text}`} strokeWidth={2.1} />
            <span className="font-mono-tabular text-2xl sm:text-[26px] font-bold leading-none tracking-tight text-zinc-900/95 dark:text-white/95">
              {ecoSummary.score}
            </span>
            <span className="font-mono-tabular text-[11px] text-zinc-500 dark:text-white/45">
              / 100
            </span>
          </div>
          <p className="text-[11px] font-medium leading-tight text-zinc-700/85 dark:text-white/80 text-right line-clamp-2 min-w-0">
            {ecoSummary.tip}
          </p>
        </div>

        {/* Delicate floating sparkline */}
        <svg
          viewBox="0 0 320 14"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="w-full h-2.5 mt-0.5 overflow-visible"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tone.accent} stopOpacity="0.22" />
              <stop offset="100%" stopColor={tone.accent} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={spark.area} fill={`url(#${gradId})`} />
          <path
            d={spark.line}
            fill="none"
            stroke={tone.accent}
            strokeOpacity="0.85"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* 2x2 Unboxed Telemetry Grid */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-1">
        {/* Acceleration */}
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-1.5">
            <span className="text-[11px] leading-tight text-zinc-600 dark:text-white/60 truncate">
              {t('Разгон')}
            </span>
            <span className="font-mono-tabular text-xs font-bold text-zinc-900/90 dark:text-white/90 shrink-0">
              {ecoSummary.accelSmoothPct}%
            </span>
          </div>
          <div className="h-[2.5px] w-full rounded-full bg-zinc-900/10 dark:bg-white/12 overflow-hidden mt-0.5">
            <div
              className={`h-full rounded-full ${accelToneBar} ${
                reduceMotion ? '' : 'transition-all duration-300'
              }`}
              style={{ width: `${Math.max(4, ecoSummary.accelSmoothPct)}%` }}
            />
          </div>
          <div className="text-[10px] leading-tight font-mono-tabular text-zinc-500 dark:text-white/50 truncate mt-0.5">
            {t('Резких: {} · пик {} м/с²', ecoSummary.harshAccelCount, peakAccelStr)}
          </div>
        </div>

        {/* Braking */}
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-1.5">
            <span className="text-[11px] leading-tight text-zinc-600 dark:text-white/60 truncate">
              {t('Торможение')}
            </span>
            <span className="font-mono-tabular text-xs font-bold text-zinc-900/90 dark:text-white/90 shrink-0">
              {ecoSummary.brakeSmoothPct}%
            </span>
          </div>
          <div className="h-[2.5px] w-full rounded-full bg-zinc-900/10 dark:bg-white/12 overflow-hidden mt-0.5">
            <div
              className={`h-full rounded-full ${brakeToneBar} ${
                reduceMotion ? '' : 'transition-all duration-300'
              }`}
              style={{ width: `${Math.max(4, ecoSummary.brakeSmoothPct)}%` }}
            />
          </div>
          <div className="text-[10px] leading-tight font-mono-tabular text-zinc-500 dark:text-white/50 truncate mt-0.5">
            {t('Резких: {} · пик {} м/с²', ecoSummary.harshBrakeCount, peakBrakeStr)}
          </div>
        </div>

        {/* RPM · Throttle (or GPS fallback) */}
        <div className="min-w-0">
          {showObdRow ? (
            <>
              <div className="text-[11px] leading-tight text-zinc-600 dark:text-white/60 truncate">
                {t('Обороты · дроссель')}
              </div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="font-mono-tabular text-sm font-bold leading-tight text-zinc-900/90 dark:text-white/90">
                  {rpm !== null && Number.isFinite(rpm) ? Math.round(rpm) : '—'}
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-white/50">
                  {t('об/мин')}
                </span>
              </div>
              <div className="text-[10px] leading-tight font-mono-tabular text-zinc-500 dark:text-white/50 truncate mt-0.5">
                {t(
                  'Дроссель: {} · Нагр.: {}',
                  thr !== null && Number.isFinite(thr) ? `${Math.round(thr)}%` : '—',
                  load !== null && Number.isFinite(load) ? `${Math.round(load)}%` : '—',
                )}
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] leading-tight text-zinc-600 dark:text-white/60 truncate">
                {t('Датчик · скорость')}
              </div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="font-mono-tabular text-sm font-bold leading-tight text-zinc-900/90 dark:text-white/90">
                  {speedConverted !== null ? Math.round(speedConverted) : '—'}
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-white/50">
                  {speedUnitLabel(speedUnit)}
                </span>
              </div>
              <div className="text-[10px] leading-tight font-mono-tabular text-zinc-500 dark:text-white/50 truncate mt-0.5">
                {t('Режим GPS · превышений: {}', ecoSummary.overspeedCount)}
              </div>
            </>
          )}
        </div>

        {/* Live Dynamics & Consumption */}
        <div className="min-w-0">
          <div className="text-[11px] leading-tight text-zinc-600 dark:text-white/60 truncate">
            {t('Динамика ({})', dynPhaseLabel)}
          </div>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="font-mono-tabular text-sm font-bold leading-tight text-zinc-900/90 dark:text-white/90">
              {formatAccelSigned(currentDyn)}
            </span>
            <span className="text-[10px] text-zinc-500 dark:text-white/50">
              {t('м/с²')}
            </span>
          </div>
          <div className="text-[10px] leading-tight font-mono-tabular text-zinc-500 dark:text-white/50 truncate mt-0.5">
            {cons !== null && Number.isFinite(cons)
              ? t('Расход: {} л/100', cons.toFixed(1))
              : t('Выс. об/мин: {} · прев.: {}', ecoSummary.highRpmCount, ecoSummary.overspeedCount)}
          </div>
        </div>
      </div>
    </section>
  );
});
