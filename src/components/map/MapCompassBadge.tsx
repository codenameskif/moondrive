import React from 'react';
import { headingToCardinal, normalizeBearingDeg } from '../../utils/gpsTrack';
import { t } from '../../utils/i18n';

export interface MapCompassBadgeProps {
  /** Current map camera bearing in degrees (clockwise from North). */
  mapBearingDeg: number;
  /** Vehicle / GPS heading in degrees (0 = North, 90 = East). */
  headingDeg: number;
  /** Whether a GPS fix is currently available. */
  hasGpsFix: boolean;
  /** Surface styling class shared with map controls. */
  surfaceCls: string;
  /** Resets the map bearing smoothly back to North-up. */
  onResetNorth: () => void;
}

export const MapCompassBadge = React.memo<MapCompassBadgeProps>(
  ({ mapBearingDeg, headingDeg, hasGpsFix, surfaceCls, onResetNorth }) => {
    const normMapBearing = normalizeBearingDeg(mapBearingDeg);
    const normHeading = normalizeBearingDeg(headingDeg);
    const roundedHeading = Math.round(normHeading) % 360;
    const cardinal = headingToCardinal(normHeading);
    const northOffset = normMapBearing > 180 ? 360 - normMapBearing : normMapBearing;
    const isRotated = northOffset >= 2;
    const needleRotation = -normMapBearing;
    const headingArrowRotation = normHeading - normMapBearing;

    const ariaLabel = hasGpsFix
      ? [t('Компас'), `${cardinal} ${t('Курс {}°', roundedHeading)}`, t('Ориентация на север')].join('. ')
      : [t('Компас'), t('Ориентация на север')].join('. ');

    return (
      <button
        type="button"
        onClick={onResetNorth}
        aria-label={ariaLabel}
        title={ariaLabel}
        className={`h-11 rounded-2xl px-2.5 flex items-center gap-1.5 car-transition cursor-pointer active:scale-95 shrink-0 ${surfaceCls} ${
          isRotated ? 'ring-2 ring-[var(--accent-color)]/70' : ''
        }`}
      >
        <svg
          width="26"
          height="26"
          viewBox="0 0 28 28"
          aria-hidden="true"
          className="shrink-0"
        >
          <circle
            cx="14"
            cy="14"
            r="12"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.18"
            strokeWidth="1.5"
          />
          {/* Rotating North/South compass needle */}
          <g transform={`rotate(${needleRotation.toFixed(1)} 14 14)`}>
            <polygon points="14,3.5 11.4,13.5 16.6,13.5" fill="#ef4444" />
            <polygon
              points="14,24.5 11.4,14.5 16.6,14.5"
              fill="currentColor"
              fillOpacity="0.32"
            />
          </g>
          {/* Movement direction chevron when GPS fix is active */}
          {hasGpsFix && (
            <g transform={`rotate(${headingArrowRotation.toFixed(1)} 14 14)`}>
              <path
                d="M14 5.5 L16.2 9.2 L14 8.2 L11.8 9.2 Z"
                fill="var(--accent-color)"
                stroke="#ffffff"
                strokeWidth="0.6"
              />
            </g>
          )}
          <circle cx="14" cy="14" r="1.8" fill="currentColor" />
        </svg>

        <div className="hidden sm:flex flex-col items-start leading-none min-w-[30px]">
          <span className="text-[11px] font-extrabold tracking-tight">
            {hasGpsFix ? cardinal : t('С', { ctx: 'compass' })}
          </span>
          <span className="text-[10px] font-mono-tabular font-semibold opacity-70 mt-0.5">
            {hasGpsFix ? `${roundedHeading}°` : '0°'}
          </span>
        </div>
      </button>
    );
  },
);
