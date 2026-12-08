import React from 'react';
import { Compass, Navigation2 } from 'lucide-react';
import type { GpsReading } from '../../types/launcher';
import { type CardinalDirection, formatCardinalDirection } from '../../utils/units';

interface HomeCompassWidgetProps {
  gps: GpsReading;
  reduceMotion: boolean;
}

const CARDINAL_RU: Record<CardinalDirection, string> = {
  N: 'Север',
  NE: 'Северо-восток',
  E: 'Восток',
  SE: 'Юго-восток',
  S: 'Юг',
  SW: 'Юго-запад',
  W: 'Запад',
  NW: 'Северо-запад',
};

export const HomeCompassWidget: React.FC<HomeCompassWidgetProps> = ({ gps, reduceMotion }) => {
  const hasHeading =
    gps.available && gps.headingDeg !== null && Number.isFinite(gps.headingDeg);

  const normalizedHeading = hasHeading
    ? ((gps.headingDeg! % 360) + 360) % 360
    : null;
  const cardinalDir =
    normalizedHeading !== null ? formatCardinalDirection(normalizedHeading) : null;
  const headingRounded = normalizedHeading !== null ? Math.round(normalizedHeading) % 360 : null;

  const primaryLabel =
    cardinalDir && headingRounded !== null
      ? `${cardinalDir} · ${headingRounded}°`
      : gps.available
        ? '— · —°'
        : 'Компас';

  const secondaryLabel = cardinalDir
    ? CARDINAL_RU[cardinalDir]
    : gps.available
      ? 'Ожидание курса'
      : 'GPS не активен';

  return (
    <div
      aria-label={
        cardinalDir && headingRounded !== null
          ? `Компас: ${CARDINAL_RU[cardinalDir]}, ${headingRounded} градусов`
          : `Компас: ${secondaryLabel}`
      }
      className="inline-flex items-center gap-3 max-w-full py-1 pr-2 select-none"
    >
      {/* Unboxed minimal compass dial */}
      <div className="relative w-9 h-9 rounded-full border border-zinc-900/15 dark:border-white/15 flex items-center justify-center shrink-0">
        <span
          aria-hidden="true"
          className={`absolute -top-[2px] left-1/2 -translate-x-1/2 w-[3px] h-[3px] rounded-full ${
            hasHeading ? 'opacity-80' : 'bg-zinc-900/25 dark:bg-white/25'
          }`}
          style={hasHeading ? { backgroundColor: 'var(--accent-color)' } : undefined}
        />
        {hasHeading && headingRounded !== null ? (
          <Navigation2
            className="w-4 h-4 shrink-0"
            style={{
              color: 'var(--accent-color)',
              transform: `rotate(${headingRounded}deg)`,
              transition: reduceMotion
                ? undefined
                : 'transform 300ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            strokeWidth={2}
          />
        ) : (
          <Compass
            className={`w-4 h-4 shrink-0 ${
              gps.available
                ? 'text-zinc-700/65 dark:text-white/60'
                : 'text-zinc-700/45 dark:text-white/40'
            }`}
            strokeWidth={1.85}
          />
        )}
      </div>

      {/* Two-line HUD typography aligned with NearestMaintenanceWidget */}
      <div className="min-w-0">
        <div
          className={`text-sm sm:text-[15px] font-semibold leading-snug font-mono-tabular truncate ${
            hasHeading
              ? 'text-zinc-900/90 dark:text-white/90'
              : 'text-zinc-900/70 dark:text-white/70'
          }`}
        >
          {primaryLabel}
        </div>
        <div
          className={`text-xs leading-snug truncate mt-0.5 ${
            hasHeading
              ? 'text-zinc-700/75 dark:text-white/60'
              : 'text-zinc-700/55 dark:text-white/45'
          }`}
        >
          {secondaryLabel}
        </div>
      </div>
    </div>
  );
};
