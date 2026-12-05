import React from 'react';
import type { CarTelemetry, TpmsUnit } from '../types/launcher';

interface CarSchematicSvgProps {
  telemetry: CarTelemetry;
  tpmsUnit: TpmsUnit;
  compact?: boolean;
  mini?: boolean;
}

function formatPressure(bar: number | null, unit: TpmsUnit): string {
  if (bar === null) return unit === 'psi' ? '— psi' : '— bar';
  if (unit === 'psi') {
    return `${Math.round(bar * 14.5038)} psi`;
  }
  return `${bar.toFixed(1)} bar`;
}

function formatTireTemp(tempC: number | null): string {
  return tempC !== null ? `${tempC}°C` : '—°C';
}

export const CarSchematicSvg: React.FC<CarSchematicSvgProps> = ({
  telemetry,
  tpmsUnit,
  compact = false,
  mini = false,
}) => {
  const { tiresBar, headlightsOn, doorsLocked, trunkOpen } = telemetry;

  const svgSizeClass = mini
    ? 'w-[54px] h-[98px]'
    : compact
      ? 'w-[74px] h-[132px]'
      : 'w-[104px] h-[188px]';

  return (
    <div className="relative flex items-center justify-center w-full h-full select-none">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 w-full max-w-[300px]">
        {/* Left Tires */}
        <div className={`flex flex-col justify-between h-full py-1 text-right ${mini ? 'gap-2' : 'gap-3'}`}>
          <div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {formatPressure(tiresBar.fl.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                {formatTireTemp(tiresBar.fl.tempC)}
              </div>
            )}
          </div>
          <div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {formatPressure(tiresBar.rl.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                {formatTireTemp(tiresBar.rl.tempC)}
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
          <rect x="10" y="42" width="10" height="28" rx="3" className="fill-zinc-800 dark:fill-zinc-300" />
          <rect x="100" y="42" width="10" height="28" rx="3" className="fill-zinc-800 dark:fill-zinc-300" />
          <rect x="10" y="146" width="10" height="28" rx="3" className="fill-zinc-800 dark:fill-zinc-300" />
          <rect x="100" y="146" width="10" height="28" rx="3" className="fill-zinc-800 dark:fill-zinc-300" />

          {/* Side Mirrors */}
          <path d="M18 68 L6 73 L6 78 L18 76 Z" className="fill-zinc-400 dark:fill-zinc-600" />
          <path d="M102 68 L114 73 L114 78 L102 76 Z" className="fill-zinc-400 dark:fill-zinc-600" />

          {/* Car Body Shell */}
          <rect
            x="18"
            y="20"
            width="84"
            height="180"
            rx="28"
            className="fill-zinc-200 dark:fill-zinc-800 stroke-zinc-400 dark:stroke-zinc-600"
            strokeWidth="2"
          />

          {/* Hood & Windshield */}
          <path
            d="M27 66 C34 55, 86 55, 93 66 L89 92 C78 88, 42 88, 31 92 Z"
            className="fill-zinc-700 dark:fill-zinc-950"
          />

          {/* Panoramic Roof */}
          <rect
            x="31"
            y="95"
            width="58"
            height="58"
            rx="10"
            className="fill-zinc-800 dark:fill-black stroke-zinc-500 dark:stroke-zinc-700"
            strokeWidth="1"
          />

          {/* Rear Glass */}
          <path
            d="M32 157 L88 157 L83 177 C72 181, 48 181, 37 177 Z"
            className="fill-zinc-700 dark:fill-zinc-950"
          />

          {/* Headlights */}
          <rect
            x="24"
            y="24"
            width="16"
            height="5"
            rx="2.5"
            fill={headlightsOn ? 'var(--accent-color)' : 'currentColor'}
            className={headlightsOn ? '' : 'text-zinc-400 dark:text-zinc-500'}
          />
          <rect
            x="80"
            y="24"
            width="16"
            height="5"
            rx="2.5"
            fill={headlightsOn ? 'var(--accent-color)' : 'currentColor'}
            className={headlightsOn ? '' : 'text-zinc-400 dark:text-zinc-500'}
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
        <div className={`flex flex-col justify-between h-full py-1 text-left ${mini ? 'gap-2' : 'gap-3'}`}>
          <div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {formatPressure(tiresBar.fr.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                {formatTireTemp(tiresBar.fr.tempC)}
              </div>
            )}
          </div>
          <div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {formatPressure(tiresBar.rr.bar, tpmsUnit)}
            </div>
            {!mini && (
              <div className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                {formatTireTemp(tiresBar.rr.tempC)}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
