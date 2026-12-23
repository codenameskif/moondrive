import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  OctagonAlert,
  ShieldAlert,
} from 'lucide-react';
import type {
  VehicleHealthReport,
  VehicleHealthStatus,
} from '../utils/vehicleHealth';
import { t, useLang } from '../utils/i18n';

export function getHealthPalette(status: VehicleHealthStatus): {
  stroke: string;
  text: string;
  badge: string;
  dot: string;
  cardBorder: string;
} {
  switch (status) {
    case 'crit':
      return {
        stroke: '#e11d48',
        text: 'text-rose-600 dark:text-rose-400',
        badge: 'bg-rose-500/[0.14] text-rose-700 dark:text-rose-300',
        dot: 'bg-rose-500',
        cardBorder: 'border-rose-500/35',
      };
    case 'warn':
      return {
        stroke: '#d97706',
        text: 'text-amber-600 dark:text-amber-400',
        badge: 'bg-amber-500/[0.14] text-amber-700 dark:text-amber-300',
        dot: 'bg-amber-500',
        cardBorder: 'border-amber-500/35',
      };
    case 'ok':
      return {
        stroke: '#059669',
        text: 'text-emerald-600 dark:text-emerald-400',
        badge: 'bg-emerald-500/[0.14] text-emerald-700 dark:text-emerald-300',
        dot: 'bg-emerald-500',
        cardBorder: 'border-zinc-200 dark:border-zinc-700',
      };
    case 'no_data':
    default:
      return {
        stroke: '#71717a',
        text: 'text-zinc-500 dark:text-zinc-400',
        badge: 'bg-zinc-500/[0.12] text-zinc-600 dark:text-zinc-300',
        dot: 'bg-zinc-400',
        cardBorder: 'border-zinc-200 dark:border-zinc-700',
      };
  }
}

export const HealthScoreRing: React.FC<{
  score: number | null;
  status: VehicleHealthStatus;
  size?: number;
  strokeWidth?: number;
}> = ({ score, status, size = 76, strokeWidth = 7 }) => {
  const palette = getHealthPalette(status);
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score));
  const offset = circ - (pct / 100) * circ;

  return (
    <div
      className="relative shrink-0 inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-zinc-200 dark:text-zinc-700/80"
        />
        {score !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={palette.stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-mono-tabular font-bold ${
            size >= 110 ? 'text-3xl' : size >= 70 ? 'text-xl' : 'text-sm'
          } ${score === null ? 'text-zinc-400' : 'text-zinc-900 dark:text-zinc-50'}`}
        >
          {score === null ? '—' : score}
        </span>
        {size >= 70 && score !== null && (
          <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
            / 100
          </span>
        )}
      </div>
    </div>
  );
};

interface VehicleHealthCardProps {
  report: VehicleHealthReport;
  onOpenDtcTab?: () => void;
}

export const VehicleHealthCard: React.FC<VehicleHealthCardProps> = ({
  report,
  onOpenDtcTab,
}) => {
  useLang();
  const palette = getHealthPalette(report.status);
  const dtcCheck = report.checks.find((c) => c.id === 'dtc');
  const showDtcButton = Boolean(
    onOpenDtcTab && dtcCheck && (dtcCheck.status === 'warn' || dtcCheck.status === 'crit'),
  );

  const StatusIcon =
    report.status === 'crit'
      ? OctagonAlert
      : report.status === 'warn'
        ? AlertTriangle
        : report.status === 'ok'
          ? CheckCircle2
          : HeartPulse;

  return (
    <section
      aria-label={t('Здоровье авто')}
      className={`p-3.5 sm:p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border ${palette.cardBorder} space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <HealthScoreRing score={report.score} status={report.status} size={72} strokeWidth={6.5} />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                {t('Здоровье авто')}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 ${palette.badge}`}
              >
                <StatusIcon className="w-3 h-3 shrink-0" />
                {report.statusLabel}
              </span>
            </div>
            <div className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
              {report.headline}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {report.subline}
            </div>
          </div>
        </div>

        {showDtcButton && (
          <button
            type="button"
            onClick={onOpenDtcTab}
            className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer bg-rose-600 hover:bg-rose-700 text-white car-transition shrink-0"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {t('Открыть DTC')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {report.checks.map((check) => {
          const checkTone = getHealthPalette(check.status);
          return (
            <div
              key={check.id}
              className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200/80 dark:border-zinc-700/80 flex flex-col gap-0.5 min-w-0"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${checkTone.dot}`} />
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                    {check.label}
                  </span>
                </span>
                {check.sourceLabel && (
                  <span className="text-[9px] font-mono-tabular font-semibold text-zinc-400 shrink-0">
                    {check.sourceLabel}
                  </span>
                )}
              </div>
              <div className={`text-xs font-mono-tabular font-bold truncate ${check.status === 'no_data' ? 'text-zinc-400' : 'text-zinc-900 dark:text-zinc-100'}`}>
                {check.valueText}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                {check.detail}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
