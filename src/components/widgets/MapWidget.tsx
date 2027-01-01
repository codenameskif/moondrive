import {buildCarMarkerMarkup} from '../../utils/mapPreferences';
import {LocateFixed,Layers,Map as MapIcon,Plus,Minus,X,ArrowUp,CornerUpLeft,CornerUpRight,ArrowUpLeft,ArrowUpRight,Undo2,Redo2} from 'lucide-react';
import { useExternalTurn } from "../../navigation/connected";
import { getNativeBridge as navBridge } from "../../utils/nativeBridge";
import { useNavigation } from '../../navigation/NavigationCore';
import { useAdaptive } from '../../contexts/AdaptiveContext';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Compass, ExternalLink, Navigation, Route } from 'lucide-react';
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
import {
  ACTIVE_ROUTE_STORAGE_KEY,
  ACTIVE_ROUTE_UPDATED_EVENT,
  buildRouteCumulativeDistances,
  computeActiveGuidance,
  formatEtaTime,
  loadActiveRouteDestination,
  snapPositionToRoute,
  type PersistedRouteTarget,
} from '../../utils/mapNavigation';
import {
  formatRouteDistance,
  formatRouteDuration,
  loadMapShortcuts,
  type MapRouteResult,
} from '../../utils/mapRouting';
import { haversineDistanceMeters } from '../../utils/osmRoadData';
import { MapPinSolid } from '../icons/SolidIcons';
import { DEFAULT_CENTER_KK, DEFAULT_CENTER_RU, ManeuverGlyph } from '../map/mapViewHelpers';
import { WidgetSizeButton } from './WidgetSizeButton';
import type { MiniVectorMapProps } from '../map/MiniVectorMap';

function UnavailableMiniMap({ onUnavailable }: MiniVectorMapProps) {
  useEffect(() => { onUnavailable?.(); }, [onUnavailable]);
  return null;
}
const MiniVectorMap = lazy(async () => {
  if (typeof BigInt !== 'function') return { default: UnavailableMiniMap };
  try { return await import('../map/MiniVectorMap'); }
  catch { return { default: UnavailableMiniMap }; }
});

export interface MapWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  gps: GpsReading;
  telemetrySpeedKmh?: number | null;
  speedUnit?: SpeedUnitMode;
  osmRoadInfo?: OsmRoadMatch;
  isDark?: boolean;
  onOpenMaps?: () => void;
  onCycleSize?: () => void;
  schematicOnly?: boolean;
  workspace?: boolean;
  thumbnail?: boolean;
}

const TILE_SIZE = 256;
const FALLBACK_GRID_PX = TILE_SIZE * 3; // 768x768 offline/WebGL-less SVG track & route viewport

export function latLonToWorldPx(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

interface TrackSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

interface ProjectedFallbackRoute {
  pointsAttr: string;
  destPt: { x: number; y: number } | null;
  dashed: boolean;
}

function projectFallbackTrackSegments(
  points: GpsTrackPoint[],
  centerLat: number,
  centerLon: number,
  zoom: number,
  isDark: boolean,
): { segments: TrackSegment[]; offsetX: number; offsetY: number } {
  const center = latLonToWorldPx(centerLat, centerLon, zoom);
  const centerTx = Math.floor(center.x / TILE_SIZE);
  const centerTy = Math.floor(center.y / TILE_SIZE);
  const originX = (centerTx - 1) * TILE_SIZE;
  const originY = (centerTy - 1) * TILE_SIZE;
  const offsetX = FALLBACK_GRID_PX / 2 - (center.x - originX);
  const offsetY = FALLBACK_GRID_PX / 2 - (center.y - originY);

  if (points.length < 2) {
    return { segments: [], offsetX, offsetY };
  }

  const segments: TrackSegment[] = [];
  let prev = latLonToWorldPx(points[0].lat, points[0].lng, zoom);
  for (let i = 1; i < points.length; i += 1) {
    const curr = latLonToWorldPx(points[i].lat, points[i].lng, zoom);
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    if (dx * dx + dy * dy >= 1) {
      segments.push({
        x1: prev.x - originX,
        y1: prev.y - originY,
        x2: curr.x - originX,
        y2: curr.y - originY,
        color: speedToTrackColor(points[i].speedKmh, isDark),
      });
      prev = curr;
    }
  }
  return { segments, offsetX, offsetY };
}

function projectFallbackRoute(
  routeCoords: [number, number][],
  destination: { lat: number; lng: number } | null,
  centerLat: number,
  centerLon: number,
  zoom: number,
): ProjectedFallbackRoute {
  const center = latLonToWorldPx(centerLat, centerLon, zoom);
  const centerTx = Math.floor(center.x / TILE_SIZE);
  const centerTy = Math.floor(center.y / TILE_SIZE);
  const originX = (centerTx - 1) * TILE_SIZE;
  const originY = (centerTy - 1) * TILE_SIZE;

  const sourceCoords: [number, number][] =
    routeCoords.length >= 2
      ? routeCoords
      : destination
        ? [
            [centerLat, centerLon],
            [destination.lat, destination.lng],
          ]
        : [];

  if (sourceCoords.length < 2) {
    return { pointsAttr: '', destPt: null, dashed: false };
  }

  const pts: string[] = [];
  let prevPx: { x: number; y: number } | null = null;
  for (let i = 0; i < sourceCoords.length; i += 1) {
    const px = latLonToWorldPx(sourceCoords[i][0], sourceCoords[i][1], zoom);
    const lx = px.x - originX;
    const ly = px.y - originY;
    if (
      !prevPx ||
      i === sourceCoords.length - 1 ||
      (lx - prevPx.x) * (lx - prevPx.x) + (ly - prevPx.y) * (ly - prevPx.y) >= 4
    ) {
      pts.push(`${lx.toFixed(1)},${ly.toFixed(1)}`);
      prevPx = { x: lx, y: ly };
    }
  }

  const destCoord = destination
    ? latLonToWorldPx(destination.lat, destination.lng, zoom)
    : latLonToWorldPx(sourceCoords[sourceCoords.length - 1][0], sourceCoords[sourceCoords.length - 1][1], zoom);

  return {
    pointsAttr: pts.join(' '),
    destPt: {
      x: destCoord.x - originX,
      y: destCoord.y - originY,
    },
    dashed: routeCoords.length < 2,
  };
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
  schematicOnly = false,
  workspace = false,
  thumbnail = false,
}) => {
  const lang = useLang();
  const adaptive=useAdaptive();
  const [miniUnavailable, setMiniUnavailable] = useState(false);
  const onMiniUnavailable = useCallback(() => setMiniUnavailable(true), []);
  useEffect(() => {
    if (!workspace || !miniUnavailable) return;
    const retry = () => setMiniUnavailable(false);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [workspace, miniUnavailable]);
  const baseSchematic = schematicOnly || miniUnavailable || adaptive?.vectorMiniMap === false;

  const navigation = useNavigation();
  const [storedRouteState, setRouteState] = useState<PersistedRouteTarget | null>(() =>
    loadActiveRouteDestination(),
  );

  useEffect(() => {
    if(navigation)return;
    const refreshRoute = () => {
      setRouteState(loadActiveRouteDestination());
    };
    refreshRoute();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === ACTIVE_ROUTE_STORAGE_KEY) {
        refreshRoute();
      }
    };
    window.addEventListener(ACTIVE_ROUTE_UPDATED_EVENT, refreshRoute);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ACTIVE_ROUTE_UPDATED_EVENT, refreshRoute);
      window.removeEventListener('storage', onStorage);
    };
  }, [Boolean(navigation)]);

  const routeState = useMemo(() => navigation
    ? navigation.destination ? { destination: navigation.destination, route: navigation.activeRoute ?? undefined,
      selectedRouteIndex: navigation.selectedRouteIndex, savedAt: 0 } : null
    : storedRouteState, [navigation?.destination, navigation?.activeRoute, navigation?.selectedRouteIndex, storedRouteState, Boolean(navigation)]);
  const hasFix = navigation ? navigation.hasFix :
    gps.available &&
    typeof gps.latitude === 'number' &&
    typeof gps.longitude === 'number' &&
    Number.isFinite(gps.latitude) &&
    Number.isFinite(gps.longitude);

  const fallbackCenter = useMemo(() => {
    const shortcuts = loadMapShortcuts();
    const saved = shortcuts.find(
      (s) => s.lat !== null && s.lng !== null && Number.isFinite(s.lat) && Number.isFinite(s.lng),
    );
    if (saved && saved.lat !== null && saved.lng !== null) {
      return { lat: saved.lat, lng: saved.lng };
    }
    return lang === 'kk' ? DEFAULT_CENTER_KK : DEFAULT_CENTER_RU;
  }, [lang]);

  const routeCoords = useMemo(() => routeState?.route?.coords ?? [], [routeState]);
  const activeLat = hasFix
    ? ((navigation?.fix.latitude ?? gps.latitude) as number)
    : routeCoords.length >= 2
      ? routeCoords[0][0]
      : fallbackCenter.lat;
  const activeLon = hasFix
    ? ((navigation?.fix.longitude ?? gps.longitude) as number)
    : routeCoords.length >= 2
      ? routeCoords[0][1]
      : fallbackCenter.lng;

  const [level,setLevel]=useState(15)
  const [north,setNorth]=useState(false)
  const [lines,setLines]=useState(false)
  const canShowScheme = !baseSchematic && routeCoords.length >= 2;
  useEffect(() => { setLines(false); }, [canShowScheme, routeState?.destination.lat, routeState?.destination.lng]);
  const useSchematic=baseSchematic || (canShowScheme && lines);
  const zoom = workspace?level:size === 'full' ? 14 : size === 'column' ? 14 : 15;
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

  const routeCumDist = useMemo(() => {
    if (routeCoords.length < 2) return [];
    return buildRouteCumulativeDistances(routeCoords);
  }, [routeCoords]);

  const routeSnap = useMemo(() => {
    if (navigation) return navigation.routeSnap;
    if (!hasFix || routeCoords.length < 2 || routeCumDist.length < 2) return null;
    const snap = snapPositionToRoute(
      routeCoords,
      routeCumDist,
      activeLat,
      activeLon,
      0,
      rawSpeedKmh !== null && rawSpeedKmh >= 5 ? heading : null,
    );
    return snap && snap.distanceM <= 85 ? snap : null;
  }, [hasFix, routeCoords, routeCumDist, activeLat, activeLon, heading, rawSpeedKmh, navigation?.routeSnap]);

  const routeEtaMetrics = useMemo(() => {
    if (!routeState?.route) return null;
    const totalMeters =
      routeState.route && routeState.route.distanceMeters > 0
        ? routeState.route.distanceMeters
        : routeCumDist.length > 0
          ? routeCumDist[routeCumDist.length - 1]
          : haversineDistanceMeters(
              activeLat,
              activeLon,
              routeState.destination.lat,
              routeState.destination.lng,
            );
    const totalDurationMs = routeState.route?.durationMillis ?? 0;

    if (routeSnap && routeCumDist.length >= 2) {
      const polyTotal = routeCumDist[routeCumDist.length - 1];
      const remainingM = Math.max(0, polyTotal - routeSnap.progressM);
      const ratio = polyTotal > 0 ? Math.max(0, Math.min(1, remainingM / polyTotal)) : 1;
      const remainingDurationMs = totalDurationMs > 0 ? totalDurationMs * ratio : 0;
      return {
        distanceText: formatRouteDistance(remainingM),
        durationText: remainingDurationMs > 0 ? formatRouteDuration(remainingDurationMs) : null,
        etaTimeText:
          remainingDurationMs > 0 ? formatEtaTime(remainingDurationMs) || null : null,
      };
    }

    return {
      distanceText: totalMeters > 0 ? formatRouteDistance(totalMeters) : null,
      durationText: totalDurationMs > 0 ? formatRouteDuration(totalDurationMs) : null,
      etaTimeText: hasFix && (!navigation || navigation.routeSnap) && totalDurationMs > 0 ? formatEtaTime(totalDurationMs) || null : null,
    };
  }, [routeState, routeCumDist, routeSnap, activeLat, activeLon, hasFix]);

  const routeGuidance = useMemo(() => {
    if (navigation) return navigation.routeSnap ? navigation.guidance : null;
    if (!hasFix) return null;
    const r = routeState?.route;
    if (!r || r.coords.length < 2) return null;
    const routeObj: MapRouteResult = {
      coords: r.coords,
      distanceMeters: r.distanceMeters,
      durationMillis: r.durationMillis,
      nextManeuver: r.nextManeuver ?? r.steps?.[0] ?? null,
      steps: r.steps ?? [],
    };
    const polyTotal =
      routeCumDist.length > 0 ? routeCumDist[routeCumDist.length - 1] : r.distanceMeters;
    return computeActiveGuidance(routeObj, routeSnap, polyTotal, [], routeCumDist);
  }, [routeState, routeCumDist, routeSnap, hasFix, navigation?.guidance]);

  const trackPoints = useMemo(
    () => navigation?.gpsTrack ?? loadGpsTrack(),
    // Re-read lightweight cached track when position changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLat, activeLon, navigation?.gpsTrack],
  );

  const fallbackTrack = useMemo(
    () => projectFallbackTrackSegments(trackPoints, activeLat, activeLon, zoom, isDark),
    [trackPoints, activeLat, activeLon, zoom, isDark],
  );

  const fallbackRoute = useMemo(
    () =>
      projectFallbackRoute(
        routeCoords,
        routeState?.route ? routeState.destination : null,
        activeLat,
        activeLon,
        zoom,
      ),
    [routeCoords, routeState?.destination, activeLat, activeLon, zoom],
  );

  const external = useExternalTurn(!routeState);
  const hasActiveRoute = Boolean(external || routeState?.destination || routeCoords.length >= 2);
  const streetLabel = hasFix ? osmRoadInfo?.streetName?.trim() || null : null;
  const speedLimitKmh =
    hasFix ? (osmRoadInfo?.speedLimitKmh ?? osmRoadInfo?.lastKnownSpeedLimitKmh ?? null) : null;
  const coordsLabel = hasFix
    ? `${activeLat.toFixed(4)}, ${activeLon.toFixed(4)}`
    : t('Ожидание GPS...');
  const primaryLocationLabel = streetLabel || routeState?.destination.name || coordsLabel;
  const routeMetricsLabel = external?.metrics ?? [routeEtaMetrics?.durationText, routeEtaMetrics?.distanceText]
    .filter(Boolean)
    .join(' · ');
  const activeManeuver = external ? external.maneuver : hasFix && (!navigation || navigation.routeSnap) ? (routeGuidance?.nextManeuver ?? routeState?.route?.nextManeuver ?? null) : null;
  const maneuverDistText =
    routeGuidance?.distanceToNextTurnM !== null &&
    routeGuidance?.distanceToNextTurnM !== undefined
      ? t('через {}', formatRouteDistance(routeGuidance.distanceToNextTurnM))
      : null;
  const maneuverCueLabel = external ? external.cue : routeGuidance?.arrived
    ? t('Вы прибываете в пункт назначения')
    : activeManeuver
      ? maneuverDistText
        ? `${maneuverDistText} · ${activeManeuver.label}`
        : activeManeuver.label
      : null;

  const isExpandedStyle = widgetStyle === 'expanded';
  const padClass =
    size === 'full' ? 'p-5 sm:p-6' : isExpandedStyle ? 'p-3.5 lg:p-4' : 'p-3 lg:p-3.5';

  const handleOpenMap = () => {
    if(external && navBridge()?.launchApp){navBridge()?.launchApp?.(external.pkg);return}
    onOpenMaps?.();
  };

  const renderMapViewport = (viewportClass: string) => (
    <div
      className={`relative overflow-hidden ${
        isDark ? 'bg-[#121212]' : 'bg-[#F6F6F6]'
      } ${viewportClass}`}
    >
      {/* Decorative loading backdrop is not a road map. In schematic mode show only real track/route data. */}
      {!useSchematic && <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
      >
        <g stroke={isDark ? '#222222' : '#DCDCDC'} strokeWidth="1.5" fill="none">
          <path d="M-20 40 L340 20" />
          <path d="M-20 95 L340 120" />
          <path d="M-20 155 L340 140" />
          <path d="M55 -20 L35 220" />
          <path d="M135 -20 L165 220" />
          <path d="M235 -20 L215 220" />
          <path d="M295 -20 L310 220" />
        </g>
        <g stroke={isDark ? '#2B2B2B' : '#EAEAEA'} strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M-10 145 Q95 95 160 100 T335 45" />
          <path d="M115 -10 Q150 95 190 210" />
        </g>
      </svg>}

      {(!workspace || useSchematic) && (fallbackTrack.segments.length > 0 || fallbackRoute.pointsAttr) && (
        <div
          aria-hidden="true"
          className="absolute left-1/2 top-1/2 pointer-events-none select-none"
          style={{
            width: `${FALLBACK_GRID_PX}px`,
            height: `${FALLBACK_GRID_PX}px`,
            transform: `translate(calc(-50% + ${fallbackTrack.offsetX}px), calc(-50% + ${fallbackTrack.offsetY}px))`,
          }}
        >
          <svg
            width={FALLBACK_GRID_PX}
            height={FALLBACK_GRID_PX}
            viewBox={`0 0 ${FALLBACK_GRID_PX} ${FALLBACK_GRID_PX}`}
            className="absolute inset-0 overflow-visible"
          >
            {fallbackTrack.segments.map((seg, idx) => (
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
            {fallbackRoute.pointsAttr && (
              <>
                <polyline
                  points={fallbackRoute.pointsAttr}
                  fill="none"
                  stroke={isDark ? '#0b2559' : '#1e3a8a'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity={fallbackRoute.dashed ? 0.45 : 0.9}
                />
                <polyline
                  points={fallbackRoute.pointsAttr}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={fallbackRoute.dashed ? '8 6' : undefined}
                />
                {fallbackRoute.destPt && (
                  <circle
                    cx={fallbackRoute.destPt.x}
                    cy={fallbackRoute.destPt.y}
                    r="6"
                    fill="#ef4444"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                )}
              </>
            )}
          </svg>
        </div>
      )}

      {/* Live API-key-free OpenFreeMap vector mini-map (mirrors active route & offline cache) */}
      {!useSchematic && <Suspense fallback={null}>
        <MiniVectorMap
          onUnavailable={onMiniUnavailable}
          workspace={workspace} forward={workspace&&hasFix}
          pixelRatioCap={adaptive?.effective === 'balanced' ? 1.25 : 2}
          lat={activeLat}
          lon={activeLon}
          zoom={zoom}
          heading={workspace&&north?0:heading}
          isDark={isDark}
          hasFix={hasFix}
          trackPoints={trackPoints}
          destination={routeState?.route ? routeState.destination : null}
          routeCoords={routeCoords}
          snappedPoint={routeSnap?.point ?? null}
          splitSegmentIndex={routeSnap?.segmentIndex ?? 0}
        />
      </Suspense>}

      {/* Clickable surface to immediately launch full MapView */}
      {onOpenMaps && (
        <button
          type="button"
          onClick={handleOpenMap}
          aria-label={t('Открыть карту')}
          className="absolute inset-0 z-10 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-color)]"
        />
      )}

      {workspace?<>{hasFix&&<div aria-hidden="true" style={{top:useSchematic?'50%':'67%',left:'50%',transform:'translate(-50%,-50%) rotate('+((north||useSchematic)?heading??0:0)+'deg)'}} className="absolute z-10 pointer-events-none" dangerouslySetInnerHTML={{__html:buildCarMarkerMarkup('prism',82,true,true,isDark)}}/>}
      </>:<>
      {/* Centered current position / heading marker (hidden during full-route overview when no GPS fix) */}
      {(hasFix || (!useSchematic && !hasActiveRoute)) && (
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
      )}

      {/* Top/Bottom legibility scrims */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-16 pointer-events-none z-10 ${
          isDark
            ? 'bg-gradient-to-b from-[#121212]/90 via-[#121212]/45 to-transparent'
            : 'bg-gradient-to-b from-white/88 via-white/42 to-transparent'
        }`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-22 pointer-events-none z-10 ${
          isDark
            ? 'bg-gradient-to-t from-[#121212]/94 via-[#121212]/55 to-transparent'
            : 'bg-gradient-to-t from-white/94 via-white/58 to-transparent'
        }`}
      />

      {/* Top Header inside map viewport */}
      <div className="absolute inset-x-0 top-0 z-20 p-3 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-black/55 backdrop-blur-md grid place-items-center shrink-0">
            {hasActiveRoute ? (
              <Route className="w-3.5 h-3.5 text-[var(--accent-color)]" />
            ) : (
              <MapPinSolid className="w-3.5 h-3.5 text-[var(--accent-color)]" />
            )}
          </span>
          <span
            className={`text-xs font-bold tracking-tight truncate px-2 py-0.5 rounded-lg bg-black/55 text-white backdrop-blur-md`}
          >
            {useSchematic ? t('Схема маршрута') : t('Карта')}
          </span>
          {size === 'compact' && (routeMetricsLabel || external?.eta) && (
            <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono-tabular font-semibold bg-black/58 text-white backdrop-blur-md truncate">
              {routeMetricsLabel}
              {(external?.eta ?? routeEtaMetrics?.etaTimeText) ? ` · ${(external?.eta ?? routeEtaMetrics?.etaTimeText ?? "")}` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 pointer-events-none">
          <span
            title={t('Компас')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono-tabular font-semibold bg-black/58 text-white backdrop-blur-md pointer-events-none"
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
          <div
            className="relative z-30 pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {onCycleSize && <WidgetSizeButton size={size} onCycle={onCycleSize} light={isDark} />}
          </div>
        </div>
      </div>

      {routeState?.route?.provider==='tomtom' && size!=='compact' && (
        <span className="pointer-events-none absolute bottom-2 right-3 z-20 rounded-md bg-white/80 dark:bg-[#181b22]/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-300">© TomTom</span>
      )}

      {/* Bottom HUD overlay for compact size (full/column render dedicated footer bar too) */}
      {size === 'compact' && (
        <div className="absolute inset-x-0 bottom-0 z-20 p-3 flex items-end justify-between gap-2 pointer-events-none">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            {hasActiveRoute && activeManeuver && (
              <div
                aria-label={maneuverCueLabel ?? undefined}
                className="w-7 h-7 rounded-xl bg-[var(--accent-color)] text-[var(--accent-contrast)] grid place-items-center shrink-0 shadow-sm"
              >
                <ManeuverGlyph
                  maneuver={activeManeuver}
                  className="w-4 h-4 text-[var(--accent-contrast)]"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              {maneuverCueLabel ? (
                <>
                  <div
                    className={`text-xs font-bold truncate leading-tight ${
                      isDark ? 'text-white drop-shadow-xs' : 'text-zinc-900'
                    }`}
                  >
                    {maneuverCueLabel}
                  </div>
                  <div
                    className={`text-[10px] font-semibold truncate flex items-center gap-1 mt-0.5 ${
                      isDark ? 'text-zinc-300' : 'text-zinc-600'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0" />
                    <span className="truncate">{external?.street || routeState?.destination.name}</span>
                    {streetLabel && (
                      <span className="truncate opacity-75">· {streetLabel}</span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {routeState && streetLabel && (
                    <div
                      className={`text-[10px] font-semibold truncate flex items-center gap-1 mb-0.5 ${
                        isDark ? 'text-zinc-200' : 'text-zinc-700'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0" />
                      <span className="truncate">{routeState.destination.name}</span>
                    </div>
                  )}
                  <div
                    className={`text-xs font-semibold truncate ${
                      isDark ? 'text-white drop-shadow-xs' : 'text-zinc-900'
                    }`}
                  >
                    {primaryLocationLabel}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-0.5 shrink-0">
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
              <span className="px-2 py-1 rounded-lg text-xs font-mono-tabular font-bold bg-black/58 text-white backdrop-blur-md">
                {displaySpeed}{' '}
                <span className="text-[10px] font-medium opacity-80">{speedUnitText}</span>
              </span>
            )}
          </div>
            {routeState?.route?.provider==='tomtom' && (
              <span className="rounded-md bg-white/80 dark:bg-[#181b22]/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap">© TomTom</span>
            )}
          </div>
        </div>
      )}
    </>}
    </div>
  );

  if (thumbnail) return <div className="ws-map">{renderMapViewport('h-full w-full')}</div>;
  if (workspace) {
    const turn = external ? null : routeGuidance?.distanceToNextTurnM;
    const lanes = activeManeuver?.lanes ?? [];
    const noBase = baseSchematic && routeCoords.length < 2;
    const retryAvailable = miniUnavailable && !schematicOnly && adaptive?.vectorMiniMap !== false;
    const showLanes = lanes.some((l) => l.valid) && lanes.length <= 8;
    const road = external?.street || activeManeuver?.streetName || activeManeuver?.label;
    return (
      <div className={noBase ? "ws-map ws-map-empty" : "ws-map"}>
        {renderMapViewport('h-full w-full')}
        {activeManeuver && (
          <button className="ws-turn" onClick={handleOpenMap}>
            <ManeuverGlyph maneuver={activeManeuver} className="ws-glyph" />
            <span>
              <b>{turn != null ? formatRouteDistance(turn) : external?.cue || t('Маршрут')}</b>
              <small>{road}</small>
            </span>
          </button>
        )}
        {showLanes && (
          <div className="ws-lanes" aria-label={t('Полосы движения')}>
            {lanes.map((lane, i) => {
              const way = lane.validIndication || lane.indications[0] || '';
              const Icon =
                way === 'straight'
                  ? ArrowUp
                  : way.includes('uturn')
                    ? way.includes('right')
                      ? Redo2
                      : Undo2
                    : way.includes('right')
                      ? way.includes('slight')
                        ? ArrowUpRight
                        : CornerUpRight
                      : way.includes('left')
                        ? way.includes('slight')
                          ? ArrowUpLeft
                          : CornerUpLeft
                        : null;
              return (
                <span key={i} style={{ opacity: lane.valid ? 1 : 0.38 }}>
                  {Icon ? <Icon /> : '–'}
                </span>
              );
            })}
          </div>
        )}
        {noBase && (
          <button className="ws-map-info" onClick={() => {
            if (retryAvailable) setMiniUnavailable(false);
            else handleOpenMap();
          }}>
            <MapIcon />{retryAvailable
              ? t('Карта недоступна. Повторить') : t('Открыть карты')}
          </button>
        )}
        {(!noBase || fallbackTrack.segments.length > 0) && <div className="ws-tools">
          <button
            aria-label={t('Север сверху')}
            aria-pressed={north}
            onClick={() => setNorth(!north)}
            disabled={useSchematic}
          >
            <Compass style={{ transform: 'rotate(' + (north ? 0 : -(heading ?? 0)) + 'deg)' }} />
          </button>
          <button
            aria-label={t('Моё местоположение')}
            onClick={() => {
              setLevel(15);
              setNorth(false);
              setLines(false);
            }}
          >
            <LocateFixed />
          </button>
          {canShowScheme && <button
            aria-label={lines ? t('Вернуться к карте') : t('Схема маршрута')}
            aria-pressed={lines}
            onClick={() => setLines(v => !v)}
          >
            {lines ? <MapIcon /> : <Layers />}
          </button>}
          <button
            aria-label={t('Приблизить')}
            disabled={level >= 19 || (!hasFix && hasActiveRoute && !useSchematic)}
            onClick={() => setLevel(level + 1)}
          >
            <Plus />
          </button>
          <button
            aria-label={t('Отдалить')}
            disabled={level <= 4 || (!hasFix && hasActiveRoute && !useSchematic)}
            onClick={() => setLevel(level - 1)}
          >
            <Minus />
          </button>
        </div>}
        <div className="ws-eta">
          <button onClick={handleOpenMap}>
            <span>
              <b>{external?.eta || routeEtaMetrics?.etaTimeText || ''}</b>{' '}
              {routeMetricsLabel || t('Открыть карты')}
            </span>
            <small>{streetLabel || routeState?.destination.name || primaryLocationLabel}</small>
          </button>
          <button onClick={handleOpenMap} aria-label={t('Маршрут')}>
            <Route />
          </button>
          {routeState && navigation && !external && (
            <button onClick={() => navigation.setDestination(null)} aria-label={t('Завершить маршрут')}>
              <X />
            </button>
          )}
          {routeGuidance && !external && <progress max="100" value={routeGuidance.progressPct} />}
        </div>
        {(!useSchematic || routeCoords.length>=2) && <small className="ws-credit">
          {useSchematic ? (routeCoords.length >= 2 ? t('Схема маршрута') : '') : '© OpenFreeMap · OSM'}
          {routeState?.route?.provider === 'tomtom' ? ' · © TomTom' : ''}
        </small>}
      </div>
    );
  }

  if (size === 'compact') {
    return (
      <section
        aria-label={t('Виджет карты')}
        className="w-full h-full min-h-0 md-card border-0 overflow-hidden relative flex flex-col"
      >
        {renderMapViewport('flex-1 min-h-0 w-full')}
      </section>
    );
  }

  return (
    <section
      aria-label={t('Виджет карты')}
      className={`w-full h-full min-h-0 md-card border-0 overflow-hidden flex flex-col ${
        size === 'full' ? 'gap-0' : ''
      }`}
    >
      {renderMapViewport('flex-1 min-h-0 w-full')}

      <div
        onClick={onOpenMaps ? handleOpenMap : undefined}
        className={`shrink-0 ${padClass} flex flex-col gap-2 ${
          onOpenMaps ? 'cursor-pointer' : ''
        }`}
      >
        {routeGuidance && (
          <div className="w-full h-1 rounded-full bg-zinc-200/85 dark:bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-color)] car-transition"
              style={{ width: `${Math.max(2, Math.min(100, routeGuidance.progressPct))}%` }}
            />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2.5 min-w-0">
              {hasActiveRoute && activeManeuver ? (
                <span className="w-8 h-8 rounded-xl bg-[var(--accent-color)] text-[var(--accent-contrast)] grid place-items-center shrink-0 shadow-xs">
                  <ManeuverGlyph
                    maneuver={activeManeuver}
                    className="w-4 h-4 text-[var(--accent-contrast)]"
                  />
                </span>
              ) : (
                speedLimitKmh !== null &&
                speedLimitKmh > 0 && (
                  <span
                    aria-label={t('Ограничение скорости')}
                    className="w-7 h-7 rounded-full bg-white text-zinc-950 border-[2.5px] border-red-500 grid place-items-center text-[11px] font-mono-tabular font-extrabold shrink-0"
                  >
                    {speedLimitKmh}
                  </span>
                )
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {maneuverCueLabel ?? primaryLocationLabel}
                </div>
                <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                  {external ? external.street : routeState
                    ? t('Маршрут: {}', routeState.destination.name)
                    : hasFix
                      ? coordsLabel
                      : t('Ожидание сигнала GPS')}
                  {routeMetricsLabel && (
                    <>
                      {' · '}
                      {routeMetricsLabel}
                    </>
                  )}
                  {(external?.eta ?? routeEtaMetrics?.etaTimeText) && (
                    <>
                      {' · '}
                      {t('прибытие в {}', (external?.eta ?? routeEtaMetrics?.etaTimeText ?? ""))}
                    </>
                  )}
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
            {hasActiveRoute && activeManeuver && speedLimitKmh !== null && speedLimitKmh > 0 && (
              <span
                aria-label={t('Ограничение скорости')}
                className="w-7 h-7 rounded-full bg-white text-zinc-950 border-[2.5px] border-red-500 grid place-items-center text-[10px] font-mono-tabular font-extrabold shrink-0"
              >
                {speedLimitKmh}
              </span>
            )}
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
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenMap();
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--accent-color)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 car-transition shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t('Открыть карту')}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
