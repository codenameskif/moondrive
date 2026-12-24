import React, { useMemo, useState } from 'react';
import { Compass, ExternalLink, Navigation } from 'lucide-react';
import type {
  GpsReading,
  HomeWidgetStyle,
  OsmRoadMatch,
  SpeedUnitMode,
  WidgetSize,
} from '../../types/launcher';
import {
  headingToCardinal,
  loadGpsTrack,
  normalizeBearingDeg,
  speedToTrackColor,
  type GpsTrackPoint,
} from '../../utils/gpsTrack';
import { t, useLang } from '../../utils/i18n';
import { loadActiveRouteDestination } from '../../utils/mapNavigation';
import { MapPinSolid } from '../icons/SolidIcons';
import { WidgetSizeButton } from './WidgetSizeButton';

export interface MapWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  gps: GpsReading;
  telemetrySpeedKmh?: number | null;
  speedUnit?: SpeedUnitMode;
  osmRoadInfo?: OsmRoadMatch;
  isDark?: boolean;
  onOpenMaps?: () => void;
  onCycleSize: () => void;
}

const TILE_SIZE = 256;
const GRID_RADIUS = 1; // 3x3 tiles (768x768)
const GRID_PX = TILE_SIZE * (GRID_RADIUS * 2 + 1);
const DEFAULT_CENTER: [number, number] = [51.1605, 71.4704];
const CARTO_SUBDOMAINS = ['a', 'b', 'c'] as const;

export function latLonToWorldPx(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export interface SlippyTileSpec {
  key: string;
  url: string;
  left: number;
  top: number;
}

export function buildMiniMapTiles(
  lat: number,
  lon: number,
  zoom: number,
  isDark: boolean,
): {
  tiles: SlippyTileSpec[];
  originX: number;
  originY: number;
  offsetX: number;
  offsetY: number;
} {
  const center = latLonToWorldPx(lat, lon, zoom);
  const centerTx = Math.floor(center.x / TILE_SIZE);
  const centerTy = Math.floor(center.y / TILE_SIZE);
  const numTiles = Math.pow(2, zoom);
  const style = isDark ? 'dark_all' : 'light_all';

  const originX = (centerTx - GRID_RADIUS) * TILE_SIZE;
  const originY = (centerTy - GRID_RADIUS) * TILE_SIZE;

  const tiles: SlippyTileSpec[] = [];
  for (let dy = -GRID_RADIUS; dy <= GRID_RADIUS; dy += 1) {
    const ty = centerTy + dy;
    if (ty < 0 || ty >= numTiles) continue;
    for (let dx = -GRID_RADIUS; dx <= GRID_RADIUS; dx += 1) {
      const tx = (((centerTx + dx) % numTiles) + numTiles) % numTiles;
      const sub = CARTO_SUBDOMAINS[(tx + ty) % CARTO_SUBDOMAINS.length];
      tiles.push({
        key: `${style}:${zoom}:${tx}:${ty}`,
        url: `https://${sub}.basemaps.cartocdn.com/${style}/${zoom}/${tx}/${ty}.png`,
        left: (dx + GRID_RADIUS) * TILE_SIZE,
        top: (dy + GRID_RADIUS) * TILE_SIZE,
      });
    }
  }

  // Shift 768x768 layer so the exact center coordinate aligns with container center (50%, 50%)
  const offsetX = GRID_PX / 2 - (center.x - originX);
  const offsetY = GRID_PX / 2 - (center.y - originY);

  return { tiles, originX, originY, offsetX, offsetY };
}

interface TrackSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

function projectTrackSegments(
  points: GpsTrackPoint[],
  originX: number,
  originY: number,
  zoom: number,
  isDark: boolean,
): TrackSegment[] {
  if (points.length < 2) return [];
  const segs: TrackSegment[] = [];
  let prev = latLonToWorldPx(points[0].lat, points[0].lng, zoom);
  for (let i = 1; i < points.length; i += 1) {
    const curr = latLonToWorldPx(points[i].lat, points[i].lng, zoom);
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    if (dx * dx + dy * dy >= 1) {
      segs.push({
        x1: prev.x - originX,
        y1: prev.y - originY,
        x2: curr.x - originX,
        y2: curr.y - originY,
        color: speedToTrackColor(points[i].speedKmh, isDark),
      });
      prev = curr;
    }
  }
  return segs;
}

export const MapWidget: React.FC<MapWidgetProps> = ({
  size,
  widgetStyle = 'compact',
  gps,
  telemetrySpeedKmh,
  speedUnit = 'auto',
  osmRoadInfo,
  isDark = true,
  onOpenMaps,
  onCycleSize,
}) => {
  useLang();
  const [failedTiles, setFailedTiles] = useState<Record<string, true>>({});

  const hasFix =
    gps.available &&
    typeof gps.latitude === 'number' &&
    typeof gps.longitude === 'number' &&
    Number.isFinite(gps.latitude) &&
    Number.isFinite(gps.longitude);

  const activeLat = hasFix ? (gps.latitude as number) : DEFAULT_CENTER[0];
  const activeLon = hasFix ? (gps.longitude as number) : DEFAULT_CENTER[1];
  const zoom = size === 'full' ? 14 : size === 'column' ? 14 : 15;
  const heading =
    typeof gps.headingDeg === 'number' && Number.isFinite(gps.headingDeg)
      ? normalizeBearingDeg(gps.headingDeg)
      : null;

  const rawSpeedKmh =
    typeof telemetrySpeedKmh === 'number' && Number.isFinite(telemetrySpeedKmh)
      ? Math.max(0, telemetrySpeedKmh)
      : typeof gps.speedKmh === 'number' && Number.isFinite(gps.speedKmh)
        ? Math.max(0, gps.speedKmh)
        : null;

  const isMph = speedUnit === 'mph';
  const displaySpeed =
    rawSpeedKmh !== null ? Math.round(isMph ? rawSpeedKmh * 0.621371 : rawSpeedKmh) : null;
  const speedUnitText = isMph ? t('миль/ч') : t('км/ч');

  const routeDest = useMemo(() => loadActiveRouteDestination(), []);
  const trackPoints = useMemo(
    () => loadGpsTrack(),
    // Re-read lightweight cached track when position changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLat, activeLon],
  );

  const tileData = useMemo(
    () => buildMiniMapTiles(activeLat, activeLon, zoom, isDark),
    [activeLat, activeLon, zoom, isDark],
  );

  const trackSegments = useMemo(
    () => projectTrackSegments(trackPoints, tileData.originX, tileData.originY, zoom, isDark),
    [trackPoints, tileData.originX, tileData.originY, zoom, isDark],
  );

  const streetLabel = osmRoadInfo?.streetName?.trim() || null;
  const speedLimitKmh =
    osmRoadInfo?.speedLimitKmh ?? osmRoadInfo?.lastKnownSpeedLimitKmh ?? null;
  const coordsLabel = hasFix ? `${activeLat.toFixed(4)}, ${activeLon.toFixed(4)}` : t('Ожидание GPS...');
  const primaryLocationLabel = streetLabel || routeDest?.destination.name || coordsLabel;
  const isExpandedStyle = widgetStyle === 'expanded';
  const padClass = size === 'full' ? 'p-4 sm:p-5' : isExpandedStyle ? 'p-3.5 lg:p-4' : 'p-3 lg:p-3.5';

  const handleOpenMap = () => {
    onOpenMaps?.();
  };

  const renderMapViewport = (viewportClass: string) => (
    <div
      className={`relative overflow-hidden ${
        isDark ? 'bg-[#111621]' : 'bg-[#ece9e2]'
      } ${viewportClass}`}
    >
      {/* Procedural road-grid fallback visible offline or before tiles load */}
      <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
      >
        <g stroke={isDark ? '#1e2738' : '#d6d1c6'} strokeWidth="1.5" fill="none">
          <path d="M-20 40 L340 20" />
          <path d="M-20 95 L340 120" />
          <path d="M-20 155 L340 140" />
          <path d="M55 -20 L35 220" />
          <path d="M135 -20 L165 220" />
          <path d="M235 -20 L215 220" />
          <path d="M295 -20 L310 220" />
        </g>
        <g stroke={isDark ? '#2e3c56' : '#f8f6f0'} strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M-10 145 Q95 95 160 100 T335 45" />
          <path d="M115 -10 Q150 95 190 210" />
        </g>
      </svg>

      {/* Live Web Mercator slippy map tiles + gradient GPS track */}
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 pointer-events-none select-none"
        style={{
          width: `${GRID_PX}px`,
          height: `${GRID_PX}px`,
          transform: `translate(calc(-50% + ${tileData.offsetX}px), calc(-50% + ${tileData.offsetY}px))`,
        }}
      >
        {tileData.tiles.map((tile) =>
          failedTiles[tile.key] ? null : (
            <img
              key={tile.key}
              src={tile.url}
              alt=""
              width={TILE_SIZE}
              height={TILE_SIZE}
              loading="lazy"
              decoding="async"
              draggable={false}
              onError={() =>
                setFailedTiles((prev) => (prev[tile.key] ? prev : { ...prev, [tile.key]: true }))
              }
              className="absolute block max-w-none"
              style={{ left: `${tile.left}px`, top: `${tile.top}px` }}
            />
          ),
        )}

        {trackSegments.length > 0 && (
          <svg
            width={GRID_PX}
            height={GRID_PX}
            viewBox={`0 0 ${GRID_PX} ${GRID_PX}`}
            className="absolute inset-0 overflow-visible"
          >
            {trackSegments.map((seg, idx) => (
              <line
                key={idx}
                x1={seg.x1}
                y1={seg.y1}
                x2={seg.x2}
                y2={seg.y2}
                stroke={seg.color}
                strokeWidth="4"
                strokeLinecap="round"
                strokeOpacity="0.92"
              />
            ))}
          </svg>
        )}
      </div>

      {/* Clickable surface to launch full MapView */}
      {onOpenMaps && (
        <button
          type="button"
          onClick={handleOpenMap}
          aria-label={t('Открыть карту')}
          className="absolute inset-0 z-10 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-color)]"
        />
      )}

      {/* Centered current position / heading marker */}
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none"
      >
        {hasFix && (
          <span className="absolute -inset-3 rounded-full bg-[var(--accent-color)]/20 animate-ping" />
        )}
        <div
          className={`w-7 h-7 rounded-full grid place-items-center shadow-lg border-2 border-white ${
            hasFix ? 'bg-[var(--accent-color)] text-white' : 'bg-zinc-600 text-zinc-200'
          }`}
          style={heading !== null ? { transform: `rotate(${heading}deg)` } : undefined}
        >
          <Navigation className="w-3.5 h-3.5 fill-current -translate-y-[0.5px]" />
        </div>
      </div>

      {/* Top/Bottom legibility scrims */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-16 pointer-events-none z-10 ${
          isDark
            ? 'bg-gradient-to-b from-[#0b0f17]/85 via-[#0b0f17]/40 to-transparent'
            : 'bg-gradient-to-b from-white/85 via-white/40 to-transparent'
        }`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-20 pointer-events-none z-10 ${
          isDark
            ? 'bg-gradient-to-t from-[#0b0f17]/90 via-[#0b0f17]/50 to-transparent'
            : 'bg-gradient-to-t from-white/92 via-white/55 to-transparent'
        }`}
      />

      {/* Top Header inside map viewport */}
      <div className="absolute inset-x-0 top-0 z-20 p-3 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-black/35 backdrop-blur-sm grid place-items-center shrink-0">
            <MapPinSolid className="w-3.5 h-3.5 text-[var(--accent-color)]" />
          </span>
          <span
            className={`text-xs font-bold tracking-tight truncate ${
              isDark ? 'text-white drop-shadow-xs' : 'text-zinc-900'
            }`}
          >
            {t('Карта')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto">
          <span
            title={t('Компас')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono-tabular font-semibold backdrop-blur-sm ${
              isDark
                ? 'bg-black/45 text-zinc-100'
                : 'bg-white/80 text-zinc-800 shadow-xs'
            }`}
          >
            <Compass
              className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0"
              style={heading !== null ? { transform: `rotate(${heading}deg)` } : undefined}
            />
            <span>
              {heading !== null
                ? `${headingToCardinal(heading)} ${Math.round(heading)}°`
                : t('С', { ctx: 'compass' })}
            </span>
          </span>
          <WidgetSizeButton size={size} onCycle={onCycleSize} light={isDark} />
        </div>
      </div>

      {/* Bottom HUD overlay for compact size (full/column render dedicated footer bar too) */}
      {size === 'compact' && (
        <div className="absolute inset-x-0 bottom-0 z-20 p-3 flex items-end justify-between gap-2 pointer-events-none">
          <div className="min-w-0 flex-1">
            {routeDest && streetLabel && (
              <div
                className={`text-[10px] font-semibold truncate flex items-center gap-1 mb-0.5 ${
                  isDark ? 'text-sky-300' : 'text-sky-700'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                <span className="truncate">{routeDest.destination.name}</span>
              </div>
            )}
            <div
              className={`text-xs font-semibold truncate ${
                isDark ? 'text-white drop-shadow-xs' : 'text-zinc-900'
              }`}
            >
              {primaryLocationLabel}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {speedLimitKmh !== null && speedLimitKmh > 0 && (
              <span
                aria-label={t('Ограничение скорости')}
                className="w-7 h-7 rounded-full bg-white text-zinc-950 border-[2.5px] border-red-500 grid place-items-center text-[10px] font-mono-tabular font-extrabold shadow-xs"
              >
                {speedLimitKmh}
              </span>
            )}
            {displaySpeed !== null && (
              <span
                className={`px-2 py-1 rounded-lg text-xs font-mono-tabular font-bold backdrop-blur-sm ${
                  isDark ? 'bg-black/50 text-white' : 'bg-white/85 text-zinc-900 shadow-xs'
                }`}
              >
                {displaySpeed}{' '}
                <span className="text-[10px] font-medium opacity-75">{speedUnitText}</span>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (size === 'compact') {
    return (
      <section
        aria-label={t('Виджет карты')}
        className="w-full h-full min-h-0 rounded-2xl overflow-hidden relative bg-white dark:bg-[#22252D] shadow-sm border border-zinc-200/70 dark:border-white/[0.06] flex flex-col"
      >
        {renderMapViewport('flex-1 min-h-0 w-full')}
      </section>
    );
  }

  return (
    <section
      aria-label={t('Виджет карты')}
      className={`w-full h-full min-h-0 rounded-2xl overflow-hidden bg-white dark:bg-[#22252D] shadow-sm border border-zinc-200/70 dark:border-white/[0.06] flex flex-col ${
        size === 'full' ? 'gap-0' : ''
      }`}
    >
      {renderMapViewport('flex-1 min-h-0 w-full')}

      <div
        className={`shrink-0 ${padClass} border-t border-zinc-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            {speedLimitKmh !== null && speedLimitKmh > 0 && (
              <span
                aria-label={t('Ограничение скорости')}
                className="w-7 h-7 rounded-full bg-white text-zinc-950 border-[2.5px] border-red-500 grid place-items-center text-[11px] font-mono-tabular font-extrabold shrink-0"
              >
                {speedLimitKmh}
              </span>
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                {primaryLocationLabel}
              </div>
              <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                {routeDest
                  ? t('Маршрут: {}', routeDest.destination.name)
                  : hasFix
                    ? coordsLabel
                    : t('Ожидание сигнала GPS')}
                {trackPoints.length >= 2 && (
                  <>
                    {' · '}
                    {t('Трек: {} точек', trackPoints.length)}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {displaySpeed !== null && (
            <div className="text-right mr-1">
              <div className="text-xl font-mono-tabular font-bold leading-none text-zinc-900 dark:text-white">
                {displaySpeed}
              </div>
              <div className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mt-0.5">
                {speedUnitText}
              </div>
            </div>
          )}

          {onOpenMaps && (
            <button
              type="button"
              onClick={handleOpenMap}
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--accent-color)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 car-transition shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t('Открыть карту')}
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
