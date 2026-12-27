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
    const needleRotation = -normMapBearing;

    const courseLabel = t('Курс {}°', roundedHeading);
    const ariaLabel = hasGpsFix
      ? [t('Компас'), `${cardinal} ${courseLabel}`, t('Ориентация на север')].join('. ')
      : [t('Компас'), t('Ориентация на север')].join('. ');

    return (
      <button
        type="button"
        onClick={onResetNorth}
        aria-label={ariaLabel}
        title={ariaLabel}
        className={`w-12 h-12 rounded-full flex items-center justify-center car-transition cursor-pointer active:scale-95 shrink-0 ${surfaceCls}`}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 28 28"
          aria-hidden="true"
          className="shrink-0"
        >
          <g transform={`rotate(${needleRotation.toFixed(1)} 14 14)`}>
            <polygon points="14,2.5 9.2,14 18.8,14" fill="#ef4444" />
            <polygon
              points="14,25.5 9.2,14 18.8,14"
              className="fill-zinc-700 dark:fill-zinc-300"
            />
          </g>
        </svg>
      </button>
    );
  },
);
