import React from 'react';
import type { CarTelemetry, TempUnit, TpmsUnit } from '../types/launcher';
import { convTemp, tempUnitLabel } from '../utils/obdDiagnostics';
import { formatTpmsValue, getTireSeverity, type TireSeverity } from '../utils/tpms';

interface CarSchematicSvgProps {
  telemetry: CarTelemetry;
  tpmsUnit: TpmsUnit;
  tempUnit?: TempUnit;
  compact?: boolean;
  mini?: boolean;
  responsive?: boolean;
}

const PRESSURE_COLOR: Record<TireSeverity, string> = {
  normal: 'text-zinc-900 dark:text-zinc-100',
  warn: 'text-amber-600 dark:text-amber-400',
  crit: 'text-rose-600 dark:text-rose-400',
};

const WHEEL_FILL_CLASS: Record<TireSeverity, string> = {
  normal: 'fill-zinc-800 dark:fill-zinc-300',
  warn: 'fill-amber-500',
  crit: 'fill-rose-500',
};

function formatPressure(bar: number | null, unit: TpmsUnit): string {
  return formatTpmsValue(bar, unit);
}

function formatTireTemp(tempC: number | null, tempUnit: TempUnit): string {
  const unitLbl = tempUnitLabel(tempUnit);
  if (tempC === null || !Number.isFinite(tempC)) return `—${unitLbl}`;
  return `${Math.round(convTemp(tempC, tempUnit))}${unitLbl}`;
}

export const CarSchematicSvg: React.FC<CarSchematicSvgProps> = ({
  telemetry,
  tpmsUnit,
  tempUnit = 'c',
  compact = false,
  mini = false,
  responsive = false,
}) => {
  const { tiresBar, headlightsOn, doorsLocked, trunkOpen } = telemetry;

  const sevFl = getTireSeverity(tiresBar.fl.bar);
  const sevFr = getTireSeverity(tiresBar.fr.bar);
  const sevRl = getTireSeverity(tiresBar.rl.bar);
  const sevRr = getTireSeverity(tiresBar.rr.bar);

  const svgSizeClass = responsive
    ? 'h-[clamp(112px,30vh,280px)] w-auto aspect-[120/220]'
    : mini
      ? 'w-[48px] h-[84px]'
      : compact
        ? 'w-[74px] h-[132px]'
        : 'w-[104px] h-[188px]';

  const pressureTextClass = responsive
    ? 'font-mono-tabular text-sm sm:text-base lg:text-lg font-semibold'
    : 'font-mono-tabular text-xs sm:text-sm font-semibold';

  const tempTextClass = responsive
    ? 'font-mono-tabular text-xs sm:text-sm text-zinc-500 dark:text-zinc-400'
    : 'font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400';

  return (
    <div className="relative flex items-center justify-center w-full h-full min-h-0 select-none">
      <div
        className={`grid grid-cols-[1fr_auto_1fr] items-center w-full ${
          responsive ? 'gap-3 sm:gap-5 max-w-[380px] h-full' : 'gap-2 max-w-[300px]'
        }`}
      >
        {/* Left Tires */}
        <div
          className={`flex flex-col justify-between h-full py-1 text-right ${
            mini ? 'gap-2' : responsive ? 'gap-4 py-2' : 'gap-3'
          }`}
        >
          <div>
            <div className={`${pressureTextClass} ${PRESSURE_COLOR[sevFl]}`}>
              {formatPressure(tiresBar.fl.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className={tempTextClass}>
                {formatTireTemp(tiresBar.fl.tempC, tempUnit)}
              </div>
            )}
          </div>
          <div>
            <div className={`${pressureTextClass} ${PRESSURE_COLOR[sevRl]}`}>
              {formatPressure(tiresBar.rl.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className={tempTextClass}>
                {formatTireTemp(tiresBar.rl.tempC, tempUnit)}
              </div>
            )}
          </div>
        </div>

        {/* Minimalist Top-Down Car Vector */}
        <svg
          viewBox="0 0 120 220"
          className={svgSizeClass}
          aria-label="Схема автомобиля и датчиков давления в шинах"
        >
          {headlightsOn === true && (
            <g opacity="0.22">
              <polygon points="22,22 8,0 44,0 38,22" fill="var(--accent-color)" />
              <polygon points="82,22 76,0 112,0 98,22" fill="var(--accent-color)" />
            </g>
          )}

          {/* Wheels */}
          <rect x="10" y="42" width="10" height="28" rx="3" className={WHEEL_FILL_CLASS[sevFl]} />
          <rect x="100" y="42" width="10" height="28" rx="3" className={WHEEL_FILL_CLASS[sevFr]} />
          <rect x="10" y="146" width="10" height="28" rx="3" className={WHEEL_FILL_CLASS[sevRl]} />
          <rect x="100" y="146" width="10" height="28" rx="3" className={WHEEL_FILL_CLASS[sevRr]} />

          {/* Side Mirrors */}
          <path d="M18 68 L6 73 L6 78 L18 76 Z" className="fill-zinc-300 dark:fill-zinc-700" />
          <path d="M102 68 L114 73 L114 78 L102 76 Z" className="fill-zinc-300 dark:fill-zinc-700" />

          {/* Car Body Shell */}
          <rect
            x="18"
            y="20"
            width="84"
            height="180"
            rx="28"
            className="fill-zinc-100 dark:fill-zinc-800 stroke-zinc-300 dark:stroke-zinc-600"
            strokeWidth="2"
          />

          {/* Hood & Windshield */}
          <path
            d="M27 66 C34 55, 86 55, 93 66 L89 92 C78 88, 42 88, 31 92 Z"
            className="fill-zinc-800 dark:fill-zinc-950"
          />

          {/* Panoramic Roof */}
          <rect
            x="31"
            y="95"
            width="58"
            height="58"
            rx="10"
            className="fill-zinc-900 dark:fill-black stroke-zinc-700"
            strokeWidth="1"
          />

          {/* Rear Glass */}
          <path
            d="M32 157 L88 157 L83 177 C72 181, 48 181, 37 177 Z"
            className="fill-zinc-800 dark:fill-zinc-950"
          />

          {/* Headlights */}
          <rect
            x="24"
            y="24"
            width="16"
            height="5"
            rx="2.5"
            fill={headlightsOn ? 'var(--accent-color)' : 'currentColor'}
            className={headlightsOn ? '' : 'text-zinc-300 dark:text-zinc-600'}
          />
          <rect
            x="80"
            y="24"
            width="16"
            height="5"
            rx="2.5"
            fill={headlightsOn ? 'var(--accent-color)' : 'currentColor'}
            className={headlightsOn ? '' : 'text-zinc-300 dark:text-zinc-600'}
          />

          {/* Taillights */}
          <rect
            x="24"
            y="192"
            width="72"
            height="4"
            rx="2"
            fill={trunkOpen ? 'var(--accent-color)' : '#D71921'}
            opacity={trunkOpen ? 1 : 0.45}
          />

          {/* Center Lock Dot */}
          <circle
            cx="60"
            cy="124"
            r="4"
            fill={doorsLocked === null ? '#71717A' : doorsLocked ? '#16A34A' : 'var(--accent-color)'}
          />
        </svg>

        {/* Right Tires */}
        <div
          className={`flex flex-col justify-between h-full py-1 text-left ${
            mini ? 'gap-2' : responsive ? 'gap-4 py-2' : 'gap-3'
          }`}
        >
          <div>
            <div className={`${pressureTextClass} ${PRESSURE_COLOR[sevFr]}`}>
              {formatPressure(tiresBar.fr.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className={tempTextClass}>
                {formatTireTemp(tiresBar.fr.tempC, tempUnit)}
              </div>
            )}
          </div>
          <div>
            <div className={`${pressureTextClass} ${PRESSURE_COLOR[sevRr]}`}>
              {formatPressure(tiresBar.rr.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className={tempTextClass}>
                {formatTireTemp(tiresBar.rr.tempC, tempUnit)}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
