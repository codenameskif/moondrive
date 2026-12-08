import React from 'react';
import { AlertTriangle, Bluetooth } from 'lucide-react';
import type { CarTelemetry, TpmsBridgeStatus, TpmsUnit } from '../../types/launcher';
import {
  formatTpmsValue,
  getTireSeverity,
  getWorstTireSeverity,
  tpmsUnitShort,
  type TireCornerKey,
  type TireSeverity,
} from '../../utils/tpms';

interface HomeTpmsWidgetProps {
  telemetry: CarTelemetry;
  tpmsUnit: TpmsUnit;
  tpmsStatus?: TpmsBridgeStatus;
  onOpenDetails?: () => void;
}

const VALUE_COLOR: Record<TireSeverity, string> = {
  normal: 'text-zinc-900/90 dark:text-white/90',
  warn: 'text-amber-600 dark:text-amber-400',
  crit: 'text-rose-600 dark:text-rose-400',
};

const TIRE_FILL: Record<TireSeverity, string> = {
  normal: 'currentColor',
  warn: '#f59e0b',
  crit: '#f43f5e',
};

export const HomeTpmsWidget: React.FC<HomeTpmsWidgetProps> = ({
  telemetry,
  tpmsUnit,
  tpmsStatus,
  onOpenDetails,
}) => {
  const { fl, fr, rl, rr } = telemetry.tiresBar;
  const unit = tpmsUnitShort(tpmsUnit);
  const worst = getWorstTireSeverity(telemetry);
  const isBluetooth =
    tpmsStatus?.source === 'ble-tpms' || tpmsStatus?.source === 'android-bt-tpms';

  const sevMap: Record<TireCornerKey, TireSeverity> = {
    fl: getTireSeverity(fl.bar),
    fr: getTireSeverity(fr.bar),
    rl: getTireSeverity(rl.bar),
    rr: getTireSeverity(rr.bar),
  };

  const renderCorner = (label: string, bar: number | null, sev: TireSeverity) => (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
      <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-600/75 dark:text-white/45">
        {label}
      </span>
      <span className={`font-semibold font-mono-tabular ${VALUE_COLOR[sev]}`}>
        {formatTpmsValue(bar, tpmsUnit)}
      </span>
      {sev !== 'normal' && (
        <AlertTriangle
          aria-hidden="true"
          className={`w-3 h-3 shrink-0 self-center ${
            sev === 'crit'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-amber-600 dark:text-amber-400'
          }`}
          strokeWidth={2.2}
        />
      )}
    </span>
  );

  const dialBorderClass =
    worst === 'crit'
      ? 'border-rose-500/45 bg-rose-500/8'
      : worst === 'warn'
        ? 'border-amber-500/45 bg-amber-500/8'
        : 'border-zinc-900/15 dark:border-white/15';

  const statusText =
    worst === 'crit'
      ? 'Давление критическое'
      : worst === 'warn'
        ? 'Проверьте давление'
        : isBluetooth
          ? `BT TPMS · ${unit}`
          : `TPMS · ${unit}`;

  return (
    <button
      type="button"
      onClick={onOpenDetails}
      aria-label={`Давление в шинах: ПЛ ${formatTpmsValue(fl.bar, tpmsUnit)}, ПП ${formatTpmsValue(fr.bar, tpmsUnit)}, ЗЛ ${formatTpmsValue(rl.bar, tpmsUnit)}, ЗП ${formatTpmsValue(rr.bar, tpmsUnit)} ${unit}. ${statusText}`}
      className="inline-flex items-center gap-3 max-w-full min-h-[44px] py-1 pr-2 text-left select-none rounded-xl transition-opacity hover:opacity-90 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]/60"
    >
      {/* Minimal unboxed 4-wheel chassis dial matching HomeCompassWidget */}
      <div
        className={`relative w-9 h-9 rounded-full border flex items-center justify-center shrink-0 text-zinc-700/75 dark:text-white/70 ${dialBorderClass}`}
      >
        <svg
          viewBox="0 0 24 24"
          className="w-5 h-5 shrink-0"
          fill="none"
          aria-hidden="true"
        >
          {/* Axles & chassis spine */}
          <line x1="12" y1="6.5" x2="12" y2="17.5" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="6.5" y1="7.5" x2="17.5" y2="7.5" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="6.5" y1="16.5" x2="17.5" y2="16.5" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" />
          {/* 4 wheels */}
          <rect x="4" y="4.8" width="3.2" height="5.4" rx="1.1" fill={TIRE_FILL[sevMap.fl]} />
          <rect x="16.8" y="4.8" width="3.2" height="5.4" rx="1.1" fill={TIRE_FILL[sevMap.fr]} />
          <rect x="4" y="13.8" width="3.2" height="5.4" rx="1.1" fill={TIRE_FILL[sevMap.rl]} />
          <rect x="16.8" y="13.8" width="3.2" height="5.4" rx="1.1" fill={TIRE_FILL[sevMap.rr]} />
        </svg>
      </div>

      {/* Compact 2-line pressure grid */}
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[13px] sm:text-sm leading-snug">
          {renderCorner('ПЛ', fl.bar, sevMap.fl)}
          <span className="text-zinc-900/20 dark:text-white/20 select-none">·</span>
          {renderCorner('ПП', fr.bar, sevMap.fr)}
          <span className="text-[11px] font-medium text-zinc-600/75 dark:text-white/50 whitespace-nowrap">
            {unit}
          </span>
          {isBluetooth && (
            <Bluetooth
              aria-hidden="true"
              className="w-3 h-3 shrink-0 text-sky-600 dark:text-sky-400"
              strokeWidth={2.2}
            />
          )}
        </div>
        <div className="flex items-center gap-2 text-[13px] sm:text-sm leading-snug mt-0.5">
          {renderCorner('ЗЛ', rl.bar, sevMap.rl)}
          <span className="text-zinc-900/20 dark:text-white/20 select-none">·</span>
          {renderCorner('ЗП', rr.bar, sevMap.rr)}
          {worst !== 'normal' && (
            <span
              className={`text-[11px] font-medium whitespace-nowrap ${
                worst === 'crit'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {worst === 'crit' ? 'Критич.' : 'Ниже нормы'}
            </span>
          )}
        </div>
      </div>
    </button>
  );
};
