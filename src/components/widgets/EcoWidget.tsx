import React, { useId, useMemo } from 'react';
import { Leaf, RotateCcw } from 'lucide-react';
import type {
  EcoScoreSummary,
  HomeWidgetStyle,
  ObdDiagnosticsState,
  SpeedUnitMode,
  WidgetSize,
} from '../../types/launcher';
import { getEcoStyleLabel } from '../../utils/longTripAssistant';
import { convertSpeedValue, speedUnitLabel } from '../../utils/units';
import { t, useLang } from '../../utils/i18n';
import { WidgetSizeButton } from './WidgetSizeButton';

interface EcoWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  ecoSummary?: EcoScoreSummary;
  rpm: number | null;
  obdConnected: boolean;
  obdState?: ObdDiagnosticsState;
  speedKmh: number | null;
  speedUnit: SpeedUnitMode;
  reduceMotion?: boolean;
  onResetEco?: () => void;
  onOpenDetails?: () => void;
  onCycleSize: () => void;
}

const DEFAULT_ECO_SUMMARY: EcoScoreSummary = {
  score: 100,
  style: 'smooth',
  harshAccelCount: 0,
  harshBrakeCount: 0,
  highRpmCount: 0,
  overspeedCount: 0,
  accelSmoothPct: 100,
  brakeSmoothPct: 100,
  currentAccelMs2: null,
  peakAccelMs2: 0,
  peakBrakeMs2: 0,
  scoreHistory: [100, 100],
  sampleCount: 0,
  mode: 'idle',
  tip: '',
};

interface EcoTone {
  labelColor: string;
  badgeBg: string;
  accentHex: string;
  glowPrimary: string;
  glowSecondary: string;
}

function getEcoTone(summary: EcoScoreSummary): EcoTone {
  if (summary.sampleCount <= 0) {
    return {
      labelColor: 'text-zinc-500 dark:text-slate-400',
      badgeBg: 'bg-zinc-500/12 dark:bg-slate-400/14 ring-1 ring-zinc-400/15',
      accentHex: '#64748B',
      glowPrimary: 'rgba(148, 163, 184, 0.14)',
      glowSecondary: 'rgba(148, 163, 184, 0.06)',
    };
  }
  if (summary.style === 'smooth') {
    return {
      labelColor: 'text-emerald-600 dark:text-emerald-400',
      badgeBg: 'bg-emerald-500/15 dark:bg-emerald-500/18 ring-1 ring-emerald-500/20',
      accentHex: '#10B981',
      glowPrimary: 'rgba(34, 197, 94, 0.24)',
      glowSecondary: 'rgba(16, 185, 129, 0.10)',
    };
  }
  if (summary.style === 'moderate') {
    return {
      labelColor: 'text-sky-600 dark:text-sky-400',
      badgeBg: 'bg-sky-500/15 dark:bg-sky-500/18 ring-1 ring-sky-500/20',
      accentHex: '#3B82F6',
      glowPrimary: 'rgba(59, 130, 246, 0.24)',
      glowSecondary: 'rgba(14, 165, 233, 0.10)',
    };
  }
  return {
    labelColor: 'text-red-600 dark:text-red-400',
    badgeBg: 'bg-red-500/15 dark:bg-red-500/18 ring-1 ring-red-500/20',
    accentHex: '#EF4444',
    glowPrimary: 'rgba(239, 68, 68, 0.25)',
    glowSecondary: 'rgba(220, 38, 38, 0.11)',
  };
}

function getSmoothBarClass(pct: number): string {
  if (pct >= 80) return 'bg-emerald-500';
  if (pct >= 55) return 'bg-sky-500';
  return 'bg-red-500';
}

function buildSparklinePaths(values: number[]): { line: string; area: string } {
  const safe = values.length >= 2 ? values : [values[0] ?? 100, values[0] ?? 100];
  const width = 320;
  const height = 24;
  const minVal = Math.max(0, Math.min(...safe, 65) - 6);
  const maxVal = Math.min(100, Math.max(...safe, 100));
  const span = Math.max(10, maxVal - minVal);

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

export const EcoWidget = React.memo<EcoWidgetProps>(({
  size,
  widgetStyle = 'compact',
  ecoSummary,
  rpm,
  obdConnected,
  obdState,
  speedKmh,
  speedUnit,
  reduceMotion = false,
  onResetEco,
  onOpenDetails,
  onCycleSize,
}) => {
  useLang();
  const gradId = useId();
  const isColumn = size === 'column' || size === 'full';
  const isExpandedStyle = widgetStyle === 'expanded';

  const summary = ecoSummary ?? DEFAULT_ECO_SUMMARY;
  const hasSamples = summary.sampleCount > 0;
  const clampedScore = Math.max(0, Math.min(100, Math.round(summary.score)));
  const tone = getEcoTone(summary);
  const styleLabel = hasSamples ? getEcoStyleLabel(summary.style) : t('Ожидание');
  const tipText =
    summary.tip ||
    t('Начните движение — оценка плавности рассчитывается автоматически');

  const spark = useMemo(
    () => buildSparklinePaths(summary.scoreHistory),
    [summary.scoreHistory],
  );

  const thr = obdState?.values.thr ?? null;
  const load = obdState?.values.load ?? null;
  const cons = obdState?.values.cons ?? null;
  const showObdRow = obdConnected || rpm !== null || thr !== null || load !== null;

  const currentDyn = summary.currentAccelMs2;
  const dynPhaseLabel =
    currentDyn === null || Math.abs(currentDyn) < 0.25
      ? t('Накат')
      : currentDyn > 0
        ? t('Разгон')
        : t('Торможение');

  const speedConverted = convertSpeedValue(speedKmh, speedUnit);
  const peakAccelStr =
    summary.peakAccelMs2 > 0 ? `+${summary.peakAccelMs2.toFixed(1)}` : '0.0';
  const peakBrakeStr =
    summary.peakBrakeMs2 < 0 ? `−${Math.abs(summary.peakBrakeMs2).toFixed(1)}` : '0.0';

  return (
    <section
      aria-label={t('Эко-рейтинг')}
      className={`h-full md-card overflow-hidden flex flex-col relative ${
        isColumn
          ? isExpandedStyle
            ? 'p-4 gap-3'
            : 'p-3.5 gap-2.5'
          : isExpandedStyle
            ? 'px-4 pt-3 pb-3.5 gap-2'
            : 'px-3.5 pt-2.5 pb-2.5 gap-1.5'
      }`}
    >
      {/* Ambient radial glow tinted red (bad) / blue (norm) / green (good) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${
          reduceMotion ? '' : 'transition-opacity duration-500'
        }`}
        style={{
          background: `radial-gradient(92% 110% at 18% 48%, ${tone.glowPrimary} 0%, transparent 66%), radial-gradient(65% 75% at 92% 8%, ${tone.glowSecondary} 0%, transparent 68%)`,
        }}
      />

      {/* Header: Title + colored style label + Reset + Size */}
      <div className="relative z-10 flex items-center justify-between gap-2 shrink-0 min-h-[22px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-zinc-900 dark:text-slate-100 truncate">
            {t('Эко-рейтинг')}
          </span>
          <span className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${tone.labelColor}`}>
            {styleLabel}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onResetEco && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onResetEco();
              }}
              title={t('Сбросить эко-рейтинг')}
              aria-label={t('Сбросить эко-рейтинг')}
              className="w-6 h-6 rounded-lg flex items-center justify-center text-zinc-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-white car-transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>
      </div>

      {/* Main clickable body */}
      <button
        type="button"
        onClick={onOpenDetails}
        disabled={!onOpenDetails}
        className={`relative z-10 flex-1 min-h-0 w-full flex flex-col justify-between text-left ${
          onOpenDetails ? 'cursor-pointer hover:opacity-95' : 'cursor-default'
        } ${isColumn ? 'gap-3' : 'gap-1.5'}`}
      >
        {/* Hero score row */}
        <div
          className={`flex items-center min-w-0 ${
            isColumn
              ? 'flex-1 flex-col justify-center text-center gap-2.5'
              : 'flex-1 justify-between gap-3'
          }`}
        >
          {isColumn ? (
            <>
              <div
                className={`w-14 h-14 rounded-full flex items-center justify-center shrink-0 ${tone.badgeBg} ${tone.labelColor}`}
              >
                <Leaf className="w-7 h-7" strokeWidth={2} />
              </div>
              <div className="flex items-baseline justify-center gap-1.5">
                <span className="font-mono-tabular font-bold text-6xl leading-none tracking-tight text-zinc-900 dark:text-white">
                  {clampedScore}
                </span>
                <span className="font-mono-tabular text-sm font-medium text-zinc-500 dark:text-slate-400">
                  / 100
                </span>
              </div>
              <p className="text-xs leading-snug text-zinc-600 dark:text-slate-300/90 max-w-[260px] line-clamp-2">
                {tipText}
              </p>
              <svg
                viewBox="0 0 320 24"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="w-full h-5 overflow-visible"
              >
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={tone.accentHex} stopOpacity="0.28" />
                    <stop offset="100%" stopColor={tone.accentHex} stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={spark.area} fill={`url(#${gradId})`} />
                <path
                  d={spark.line}
                  fill="none"
                  stroke={tone.accentHex}
                  strokeOpacity="0.9"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </>
          ) : (
            <div className="flex items-center gap-3.5 min-w-0 w-full">
              <div className="flex items-center gap-1.5 shrink-0">
                <Leaf
                  className={`w-4 h-4 shrink-0 ${tone.labelColor}`}
                  strokeWidth={2.1}
                />
                <span
                  className={`font-mono-tabular font-bold leading-none tracking-tight text-zinc-900 dark:text-white ${
                    isExpandedStyle ? 'text-5xl' : 'text-[48px]'
                  }`}
                >
                  {clampedScore}
                </span>
              </div>
              <div className="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
                <div className="flex items-center justify-between gap-2 text-[11px] leading-[1.28] text-zinc-700 dark:text-slate-200">
                  <span className="truncate">{t('Разгон')}</span>
                  <span className="font-mono-tabular font-semibold shrink-0">{summary.accelSmoothPct}%</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] leading-[1.28] text-zinc-700 dark:text-slate-200">
                  <span className="truncate">{t('Торможение')}</span>
                  <span className="font-mono-tabular font-semibold shrink-0">{summary.brakeSmoothPct}%</span>
                </div>
                <div className="text-[10.5px] leading-[1.28] text-zinc-500 dark:text-slate-300/85 line-clamp-2 mt-0.5">
                  {tipText}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Column-only 2x2 metric tiles inspired by Eco dashboard */}
        {isColumn && (
          <div className="grid grid-cols-2 gap-2 shrink-0">
            <div className="rounded-xl bg-black/5 dark:bg-white/5 px-2.5 py-2 min-w-0">
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[10px] leading-tight text-zinc-500 dark:text-slate-400 truncate">
                  {t('Разгон')}
                </span>
                <span className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-white shrink-0">
                  {summary.accelSmoothPct}%
                </span>
              </div>
              <div className="h-1 w-full rounded-full bg-zinc-900/10 dark:bg-white/12 overflow-hidden mt-1.5">
                <div
                  className={`h-full rounded-full ${getSmoothBarClass(summary.accelSmoothPct)} ${
                    reduceMotion ? '' : 'transition-all duration-300'
                  }`}
                  style={{ width: `${Math.max(4, summary.accelSmoothPct)}%` }}
                />
              </div>
              <div className="text-[9px] font-mono-tabular text-zinc-500 dark:text-slate-400 truncate mt-1">
                {t('Резких: {} · пик {} м/с²', summary.harshAccelCount, peakAccelStr)}
              </div>
            </div>

            <div className="rounded-xl bg-black/5 dark:bg-white/5 px-2.5 py-2 min-w-0">
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[10px] leading-tight text-zinc-500 dark:text-slate-400 truncate">
                  {t('Торможение')}
                </span>
                <span className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-white shrink-0">
                  {summary.brakeSmoothPct}%
                </span>
              </div>
              <div className="h-1 w-full rounded-full bg-zinc-900/10 dark:bg-white/12 overflow-hidden mt-1.5">
                <div
                  className={`h-full rounded-full ${getSmoothBarClass(summary.brakeSmoothPct)} ${
                    reduceMotion ? '' : 'transition-all duration-300'
                  }`}
                  style={{ width: `${Math.max(4, summary.brakeSmoothPct)}%` }}
                />
              </div>
              <div className="text-[9px] font-mono-tabular text-zinc-500 dark:text-slate-400 truncate mt-1">
                {t('Резких: {} · пик {} м/с²', summary.harshBrakeCount, peakBrakeStr)}
              </div>
            </div>

            <div className="rounded-xl bg-black/5 dark:bg-white/5 px-2.5 py-2 min-w-0">
              {showObdRow ? (
                <>
                  <div className="text-[10px] leading-tight text-zinc-500 dark:text-slate-400 truncate">
                    {t('Обороты · дроссель')}
                  </div>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-white">
                      {rpm !== null && Number.isFinite(rpm) ? Math.round(rpm) : '—'}
                    </span>
                    <span className="text-[10px] text-zinc-500 dark:text-slate-400">
                      {t('об/мин')}
                    </span>
                  </div>
                  <div className="text-[9px] font-mono-tabular text-zinc-500 dark:text-slate-400 truncate mt-0.5">
                    {t(
                      'Дроссель: {} · Нагр.: {}',
                      thr !== null && Number.isFinite(thr) ? `${Math.round(thr)}%` : '—',
                      load !== null && Number.isFinite(load) ? `${Math.round(load)}%` : '—',
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[10px] leading-tight text-zinc-500 dark:text-slate-400 truncate">
                    {t('Датчик · скорость')}
                  </div>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-white">
                      {speedConverted !== null ? Math.round(speedConverted) : '—'}
                    </span>
                    <span className="text-[10px] text-zinc-500 dark:text-slate-400">
                      {speedUnitLabel(speedUnit)}
                    </span>
                  </div>
                  <div className="text-[9px] font-mono-tabular text-zinc-500 dark:text-slate-400 truncate mt-0.5">
                    {t('Режим GPS · превышений: {}', summary.overspeedCount)}
                  </div>
                </>
              )}
            </div>

            <div className="rounded-xl bg-black/5 dark:bg-white/5 px-2.5 py-2 min-w-0">
              <div className="text-[10px] leading-tight text-zinc-500 dark:text-slate-400 truncate">
                {t('Динамика ({})', dynPhaseLabel)}
              </div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-white">
                  {formatAccelSigned(currentDyn)}
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-slate-400">
                  {t('м/с²')}
                </span>
              </div>
              <div className="text-[9px] font-mono-tabular text-zinc-500 dark:text-slate-400 truncate mt-0.5">
                {cons !== null && Number.isFinite(cons)
                  ? t('Расход: {} л/100', cons.toFixed(1))
                  : t('Выс. об/мин: {} · прев.: {}', summary.highRpmCount, summary.overspeedCount)}
              </div>
            </div>
          </div>
        )}

        {/* 0 — Red / Blue / Green spectrum bar — 100 */}
        <div className="flex items-center gap-2 shrink-0 min-w-0 pb-0.5">
          <span className="text-[11px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
            0
          </span>
          <div className="relative flex-1 h-1.5 rounded-full eco-spectrum-bar min-w-[40px]">
            <span
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white ring-2 ring-zinc-900/80 dark:ring-[#11151d] shadow-sm ${
                reduceMotion ? '' : 'transition-all duration-300'
              }`}
              style={{ left: `${clampedScore}%` }}
            />
          </div>
          <span className="text-[11px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
            100
          </span>
        </div>
      </button>
    </section>
  );
});
