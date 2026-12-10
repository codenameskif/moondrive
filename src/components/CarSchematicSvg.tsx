import React, { useId } from 'react';
import type { CarTelemetry, TempUnit, TpmsUnit } from '../types/launcher';
import { convTemp, tempUnitLabel } from '../utils/obdDiagnostics';
import { formatTpmsValue, getTireSeverity, type TireSeverity } from '../utils/tpms';
import { t, useLang } from '../utils/i18n';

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
  normal: 'fill-zinc-700 dark:fill-zinc-300',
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
  useLang();
  const uid = useId().replace(/:/g, '');
  const { tiresBar, headlightsOn, doorsLocked, trunkOpen } = telemetry;

  const sevFl = getTireSeverity(tiresBar.fl.bar);
  const sevFr = getTireSeverity(tiresBar.fr.bar);
  const sevRl = getTireSeverity(tiresBar.rl.bar);
  const sevRr = getTireSeverity(tiresBar.rr.bar);

  const svgSizeClass = responsive
    ? 'h-[clamp(116px,31vh,284px)] w-auto aspect-[120/220]'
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

  const beamGradId = `car-beam-${uid}`;
  const sheenGradId = `car-sheen-${uid}`;
  const glassGradId = `car-glass-${uid}`;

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

        {/* Sculpted Top-Down Sedan Vector */}
        <svg
          viewBox="0 0 120 220"
          className={svgSizeClass}
          aria-label={t('Схема автомобиля и датчиков давления в шинах')}
        >
          <defs>
            <linearGradient id={beamGradId} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="var(--accent-color)" stopOpacity="0.42" />
              <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.02" />
              <stop offset="32%" stopColor="#ffffff" stopOpacity="0.1" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity="0.16" />
              <stop offset="68%" stopColor="#ffffff" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={glassGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#18181b" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#09090b" stopOpacity="0.98" />
            </linearGradient>
          </defs>

          {/* Soft Ground Shadow */}
          <ellipse cx="60" cy="113" rx="43" ry="93" fill="#000000" opacity="0.22" />

          {/* Headlight Beams */}
          {headlightsOn === true && (
            <g>
              <polygon points="24,28 7,0 44,0 39,22" fill={`url(#${beamGradId})`} />
              <polygon points="96,28 81,22 76,0 113,0" fill={`url(#${beamGradId})`} />
            </g>
          )}

          {/* Wheels */}
          <g>
            <rect x="11" y="42" width="9" height="27" rx="3.5" className={WHEEL_FILL_CLASS[sevFl]} />
            <rect x="100" y="42" width="9" height="27" rx="3.5" className={WHEEL_FILL_CLASS[sevFr]} />
            <rect x="11" y="146" width="9" height="27" rx="3.5" className={WHEEL_FILL_CLASS[sevRl]} />
            <rect x="100" y="146" width="9" height="27" rx="3.5" className={WHEEL_FILL_CLASS[sevRr]} />
            {/* Tire shoulder accents */}
            <line x1="13.5" y1="46" x2="13.5" y2="65" stroke="#000000" strokeOpacity="0.22" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="106.5" y1="46" x2="106.5" y2="65" stroke="#000000" strokeOpacity="0.22" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="13.5" y1="150" x2="13.5" y2="169" stroke="#000000" strokeOpacity="0.22" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="106.5" y1="150" x2="106.5" y2="169" stroke="#000000" strokeOpacity="0.22" strokeWidth="1.2" strokeLinecap="round" />
          </g>

          {/* Aerodynamic Side Mirrors */}
          <path
            d="M21 67 C14 67, 8 70, 7 74 C7 77, 13 77, 20 75 Z"
            className="fill-zinc-300 dark:fill-zinc-700 stroke-zinc-400/60 dark:stroke-zinc-500/60"
            strokeWidth="0.8"
          />
          <path
            d="M99 67 C106 67, 112 70, 113 74 C113 77, 107 77, 100 75 Z"
            className="fill-zinc-300 dark:fill-zinc-700 stroke-zinc-400/60 dark:stroke-zinc-500/60"
            strokeWidth="0.8"
          />

          {/* Sculpted Car Body Shell */}
          <path
            d="M60 15 C79 15, 93 21, 98 34 C101 42, 102 52, 101 64 C100 76, 100 132, 101 146 C102 162, 100 179, 95 189 C89 199, 76 203, 60 203 C44 203, 31 199, 25 189 C20 179, 18 162, 19 146 C20 132, 20 76, 19 64 C18 52, 19 42, 22 34 C27 21, 41 15, 60 15 Z"
            className="fill-zinc-200 dark:fill-[#262932] stroke-zinc-300 dark:stroke-zinc-600"
            strokeWidth="1.6"
          />
          {/* Subtle Metallic Body Sheen */}
          <path
            d="M60 15 C79 15, 93 21, 98 34 C101 42, 102 52, 101 64 C100 76, 100 132, 101 146 C102 162, 100 179, 95 189 C89 199, 76 203, 60 203 C44 203, 31 199, 25 189 C20 179, 18 162, 19 146 C20 132, 20 76, 19 64 C18 52, 19 42, 22 34 C27 21, 41 15, 60 15 Z"
            fill={`url(#${sheenGradId})`}
          />

          {/* Hood Sculpt Lines & Front Bumper Lip */}
          <path
            d="M35 61 C36 45, 39 31, 43 22"
            fill="none"
            className="stroke-zinc-400/55 dark:stroke-zinc-500/45"
            strokeWidth="1"
            strokeLinecap="round"
          />
          <path
            d="M85 61 C84 45, 81 31, 77 22"
            fill="none"
            className="stroke-zinc-400/55 dark:stroke-zinc-500/45"
            strokeWidth="1"
            strokeLinecap="round"
          />
          <path
            d="M46 18.5 Q60 16.5 74 18.5"
            fill="none"
            className="stroke-zinc-400/60 dark:stroke-zinc-500/50"
            strokeWidth="1"
            strokeLinecap="round"
          />

          {/* Side Shoulder Creases & Door Cuts */}
          <path
            d="M23 48 C21 88, 21 134, 24 176"
            fill="none"
            className="stroke-zinc-400/45 dark:stroke-zinc-500/35"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <path
            d="M97 48 C99 88, 99 134, 96 176"
            fill="none"
            className="stroke-zinc-400/45 dark:stroke-zinc-500/35"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <line x1="20" y1="112" x2="27" y2="112" className="stroke-zinc-400/40 dark:stroke-zinc-500/35" strokeWidth="0.8" />
          <line x1="93" y1="112" x2="100" y2="112" className="stroke-zinc-400/40 dark:stroke-zinc-500/35" strokeWidth="0.8" />

          {/* Side Windows */}
          <path
            d="M25 73 L30 93 L30 150 L25 166 C23 136, 23 102, 25 73 Z"
            fill={`url(#${glassGradId})`}
          />
          <path
            d="M95 73 L90 93 L90 150 L95 166 C97 136, 97 102, 95 73 Z"
            fill={`url(#${glassGradId})`}
          />

          {/* Swept Windshield */}
          <path
            d="M27 67 C35 53, 85 53, 93 67 L87 91 C74 86, 46 86, 33 91 Z"
            fill={`url(#${glassGradId})`}
            className="stroke-zinc-400/40 dark:stroke-zinc-600/60"
            strokeWidth="0.8"
          />
          {/* Windshield Glass Reflection */}
          <path
            d="M36 64 C47 59, 64 58, 76 60 L66 84 C55 83, 44 84, 38 86 Z"
            fill="#ffffff"
            opacity="0.06"
          />

          {/* Roof Shell & Panoramic Glass */}
          <path
            d="M34 95 C46 91, 74 91, 86 95 L84 148 C72 151, 48 151, 36 148 Z"
            className="fill-zinc-300/70 dark:fill-[#1F222A] stroke-zinc-400/45 dark:stroke-zinc-600/55"
            strokeWidth="0.9"
          />
          <rect
            x="38.5"
            y="98"
            width="43"
            height="36"
            rx="8"
            fill={`url(#${glassGradId})`}
            className="stroke-zinc-500/35 dark:stroke-zinc-700/70"
            strokeWidth="0.8"
          />

          {/* Fastback Rear Glass */}
          <path
            d="M35 153 C48 156, 72 156, 85 153 L81 176 C70 181, 50 181, 39 176 Z"
            fill={`url(#${glassGradId})`}
            className="stroke-zinc-400/40 dark:stroke-zinc-600/60"
            strokeWidth="0.8"
          />

          {/* Swept LED Headlights */}
          <path
            d="M23 32 C26 24, 33 20.5, 42 20.5 C39 24.5, 32 29, 25 34 Z"
            fill={headlightsOn ? 'var(--accent-color)' : 'currentColor'}
            className={headlightsOn ? '' : 'text-zinc-400 dark:text-zinc-500'}
            opacity={headlightsOn ? 1 : 0.7}
          />
          <path
            d="M97 32 C94 24, 87 20.5, 78 20.5 C81 24.5, 88 29, 95 34 Z"
            fill={headlightsOn ? 'var(--accent-color)' : 'currentColor'}
            className={headlightsOn ? '' : 'text-zinc-400 dark:text-zinc-500'}
            opacity={headlightsOn ? 1 : 0.7}
          />

          {/* Sculpted Taillights & Trunk Lightbar */}
          <path
            d="M25 186 C28 193, 35 196, 44 196 L44 193 C36 193, 30 190, 27 185 Z"
            fill={trunkOpen ? 'var(--accent-color)' : '#D71921'}
            opacity={trunkOpen ? 1 : 0.75}
          />
          <path
            d="M95 186 C92 193, 85 196, 76 196 L76 193 C84 193, 90 190, 93 185 Z"
            fill={trunkOpen ? 'var(--accent-color)' : '#D71921'}
            opacity={trunkOpen ? 1 : 0.75}
          />
          <line
            x1="44"
            y1="194.5"
            x2="76"
            y2="194.5"
            stroke={trunkOpen ? 'var(--accent-color)' : '#D71921'}
            strokeWidth={trunkOpen ? '2.6' : '1.6'}
            strokeLinecap="round"
            opacity={trunkOpen ? 1 : 0.45}
          />

          {/* Center Lock Status Indicator */}
          <circle
            cx="60"
            cy="116"
            r="5.5"
            fill="#000000"
            opacity="0.35"
          />
          <circle
            cx="60"
            cy="116"
            r="3.6"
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
