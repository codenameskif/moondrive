import React, { useId, useMemo } from 'react';
import type { HourlyFullPoint } from '../../hooks/useWeather';
import type { TempUnit } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { formatSignedTemp } from '../../utils/weatherInsights';
import { renderWeatherGlyph } from './WeatherIcon';

interface HourlyForecast24hCardProps {
  points: HourlyFullPoint[];
  tempUnit: TempUnit;
}

const CHART_WIDTH = 360;
const CHART_HEIGHT = 54;
const PAD_TOP = 10;
const PAD_BOTTOM = 10;

interface ChartPoint {
  x: number;
  y: number;
}

function buildSmoothCurvePath(pts: ChartPoint[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export const HourlyForecast24hCard: React.FC<HourlyForecast24hCardProps> = ({
  points,
  tempUnit,
}) => {
  useLang();
  const uid = useId().replace(/:/g, '');
  const fillGradId = `h6-fill-${uid}`;

  const { minC, maxC, linePath, areaPath } = useMemo(() => {
    if (points.length === 0) {
      return { minC: 0, maxC: 0, linePath: '', areaPath: '' };
    }
    const temps = points.map((p) => p.temperatureC);
    const min = Math.min(...temps);
    const max = Math.max(...temps);
    const span = max - min;
    const usableH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
    const colW = CHART_WIDTH / points.length;

    const pts: ChartPoint[] = points.map((p, i) => {
      const x = i * colW + colW / 2;
      const ratio = span === 0 ? 0.5 : (p.temperatureC - min) / span;
      const y = PAD_TOP + (1 - ratio) * usableH;
      return { x, y };
    });

    // Extend edges smoothly from col centers to full card width like the reference mockup
    const extendedPts: ChartPoint[] = [
      { x: 0, y: pts[0].y },
      ...pts,
      { x: CHART_WIDTH, y: pts[pts.length - 1].y },
    ];

    const line = buildSmoothCurvePath(extendedPts);
    const area = `${line} L ${CHART_WIDTH} ${CHART_HEIGHT} L 0 ${CHART_HEIGHT} Z`;

    return {
      minC: Math.round(min),
      maxC: Math.round(max),
      linePath: line,
      areaPath: area,
    };
  }, [points]);

  return (
    <div
      className="flex-1 min-h-[144px] min-w-0 w-full overflow-hidden bg-zinc-100/85 dark:bg-[#333742]/90 rounded-2xl p-3 flex flex-col justify-between gap-2 weather-item-in"
      style={{ animationDelay: '55ms' }}
    >
      {/* Header: Title + High / Low */}
      <div className="flex items-center justify-between gap-2 shrink-0 min-w-0">
        <span className="text-xs font-semibold tracking-wide text-zinc-800 dark:text-zinc-100 truncate">
          {t('Ближайшие 6 часов')}
        </span>
        <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
          {points.length > 0
            ? `${formatSignedTemp(maxC, tempUnit)} / ${formatSignedTemp(minC, tempUnit)}`
            : '—'}
        </span>
      </div>

      {points.length > 0 ? (
        <div className="flex-1 min-h-0 flex flex-col justify-end gap-2.5 w-full">
          {/* Smooth solid orange curve + subtle downward fade matching reference screenshot */}
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className="w-full h-[50px] shrink-0 block overflow-hidden"
          >
            <defs>
              <linearGradient
                id={fillGradId}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1="0"
                x2="0"
                y2={CHART_HEIGHT}
              >
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.2" />
                <stop offset="55%" stopColor="#f97316" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
              </linearGradient>
            </defs>

            <path d={areaPath} fill={`url(#${fillGradId})`} />
            <path
              d={linePath}
              fill="none"
              stroke="#f97316"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          {/* 6 evenly distributed hourly columns */}
          <div
            className="grid shrink-0"
            style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
          >
            {points.map((pt, idx) => (
              <div
                key={`${pt.hour}-${idx}`}
                className="flex flex-col items-center justify-center gap-1 min-w-0"
              >
                <span
                  className={`font-mono-tabular text-[10px] leading-none truncate ${
                    idx === 0
                      ? 'font-semibold text-zinc-900 dark:text-zinc-200'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {pt.timeLabel}
                </span>
                <span
                  className={
                    idx === 0
                      ? 'text-[var(--accent-color)]'
                      : 'text-zinc-600 dark:text-zinc-300'
                  }
                >
                  {renderWeatherGlyph(pt.weatherCode, pt.isDay, 'w-4 h-4')}
                </span>
                <span className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100 leading-none">
                  {formatSignedTemp(pt.temperatureC, tempUnit)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
          {t('Нет почасовых данных')}
        </div>
      )}
    </div>
  );
};
