import { fitVisibleBounds } from './fitVisibleBounds';
import { isHostForeground, subscribeHostForeground } from '../../hooks/useHostForeground';
import type { NavigationRouteOptions } from '../../utils/mapRouting';
import React, { useEffect, useRef, useState } from 'react';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  type GeoJSONSource,
  type VectorTileSource,
  type MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPinOff } from 'lucide-react';
import { ensureMapLibreWorkerUrl } from '../../utils/maplibreWorker';
import {
  shortestAngleDelta,
  type MapRouteResult,
} from '../../utils/mapRouting';
import { AltRouteCardsOverlay } from './AltRouteCardsOverlay';
import {
  buildRouteCumulativeDistances,
  interpolateMapMarker,
  collectVisibleOsmHazards,
  getRouteCorridorTileKeys,
  getSurroundingTileKeys,
  isHazardNearRoute,
  sliceRouteApproachLngLat,
  type DynamicCameraTarget,
  type LaneGuidanceMapOverlay,
  type NextTurnArrow,
  type SharpBend,
  type UpcomingSpeedLimitChange,
} from '../../utils/mapNavigation';
import {
  fetchAndCacheOsmTile,
  haversineDistanceMeters,
  getCachedOsmTile,
} from '../../utils/osmRoadData';
import { loadSpeedCamerasIndex } from '../../utils/speedCamerasIndex';
import {
  CAMERA_ICON_ID,
  RED_LIGHT_CAMERA_ICON_ID,
  CROSSING_ICON_ID,
  PED_CROSSING_ICON_ID,
  ROUTE_CHEVRON_ICON_ID,
  STOP_SIGN_ICON_ID,
  TRAFFIC_SIGNAL_ICON_ID,
  TURN_ARROW_ICON_ID,
  getLaneArrowIconId,
  registerMapHazardIcons,
} from '../../utils/mapHazardIcons';
import {
  DEFAULT_MAP_PREFERENCES,
  buildCarMarkerMarkup,
  getCameraPaddingForOffset,
  getMarkerPixelSize,
  resolveMapRenderConfig,
  type MapPreferences,
} from '../../utils/mapPreferences';
import {
  ensureOfflineMapProtocols,
  OPENFREEMAP_TILEJSON_URL,
  wrapMdCacheUrl,
  type ActivePmtilesArchive,
} from '../../utils/offlineMapCache';
import {
  applyVectorThemeColors,
  buildOpenFreeMapStyle,
  getThemePalette,
} from './openFreeMapStyle';
import {
  buildGpsTrackGeoJson,
  buildGpsTrackLineGradient,
  type GpsTrackPoint,
} from '../../utils/gpsTrack';
import { t } from '../../utils/i18n';

export interface VectorRouteTarget extends NavigationRouteOptions {
  name: string;
  address?: string;
  lat: number;
  lng: number;
}

export type VectorSearchPinKind =
  | 'fuel'
  | 'repair'
  | 'parking'
  | 'car_wash'
  | 'tyres'
  | 'pharmacy'
  | 'hospital'
  | 'search';

export interface VectorSearchPin {
  id: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  kind?: VectorSearchPinKind;
}


function applyAtmosphereAndLight(
  map: MapLibreMap,
  theme: 'dark' | 'light',
  isEco: boolean,
): void {
  const isDark = theme === 'dark';
  try {
    map.setLight({
      anchor: 'viewport',
      color: isDark ? '#D8E9F5' : '#ffffff',
      intensity: isEco ? 0.2 : isDark ? 0.54 : 0.46,
      position: [1.25, 200, 52],
    });
  } catch {
    // Ignore on unsupported backends
  }
  try {
    if (isEco) {
      map.setSky(undefined as never);
    } else {
      map.setSky({
        'sky-color': isDark ? '#0f172a' : '#a8d1f7',
        'sky-horizon-blend': isDark ? 0.62 : 0.52,
        'horizon-color': isDark ? '#1e293b' : '#e8f1fa',
        'horizon-fog-blend': isDark ? 0.78 : 0.68,
        'fog-color': isDark ? '#151a22' : '#f1f0eb',
        'fog-ground-blend': isDark ? 0.64 : 0.54,
      });
    }
  } catch {
    // Ignore on unsupported MapLibre backends
  }
}

const ECO_HIDDEN_LAYER_IDS = [
  'ofm-route-shadow',
  'ofm-route-glow',
  'ofm-route-chevrons',
  'roads-secondary-lane-dash',
  'roads-major-lane-dash',
  'roads-major-lane-dash-left',
  'roads-major-lane-dash-right',
  'roads-motorway-lane-dash',
  'roads-motorway-lane-dash-left',
  'roads-motorway-lane-dash-right',
];

function applyEcoLayerVisibility(map: MapLibreMap, isEco: boolean): void {
  const vis = isEco ? 'none' : 'visible';
  for (const id of ECO_HIDDEN_LAYER_IDS) {
    if (map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== vis) {
      map.setLayoutProperty(id, 'visibility', vis);
    }
  }
}

function applyBuildingExtrusionMode(
  map: MapLibreMap,
  is3D: boolean,
  showBuildings: boolean,
): void {
  if (map.getLayer('buildings-shadow')) {
    map.setLayoutProperty(
      'buildings-shadow',
      'visibility',
      showBuildings && is3D ? 'visible' : 'none',
    );
  }
  if (!map.getLayer('buildings-3d')) return;
  map.setLayoutProperty('buildings-3d', 'visibility', showBuildings ? 'visible' : 'none');
  if (!showBuildings) return;
  if (is3D) {
    map.setPaintProperty('buildings-3d', 'fill-extrusion-height', [
      'interpolate',
      ['linear'],
      ['zoom'],
      14,
      0,
      15,
      ['min', ['coalesce', ['get', 'render_height'], 10], 80],
    ]);
    map.setPaintProperty('buildings-3d', 'fill-extrusion-base', [
      'coalesce',
      ['get', 'render_min_height'],
      0,
    ]);
  } else {
    map.setPaintProperty('buildings-3d', 'fill-extrusion-height', 0);
    map.setPaintProperty('buildings-3d', 'fill-extrusion-base', 0);
  }
}

function applyHouseNumbersVisibility(map: MapLibreMap, showHouseNumbers: boolean): void {
  const vis = showHouseNumbers ? 'visible' : 'none';
  if (map.getLayer('house-numbers')) {
    map.setLayoutProperty('house-numbers', 'visibility', vis);
  }
  if (map.getLayer('ofm-pmtiles-housenumbers')) {
    map.setLayoutProperty('ofm-pmtiles-housenumbers', 'visibility', vis);
  }
}

export interface OpenFreeVectorMapProps {
  onUnavailable?: () => void;
  theme: 'dark' | 'light';
  view3D: boolean;
  activeLat: number;
  activeLon: number;
  heading: number;
  speedKmh: number;
  gpsLive: boolean;
  followCar: boolean;
  onUserDrag: () => void;
  recenterSignal: number;
  zoomRequest?: { seq: number; delta: 1 | -1 } | null;
  destination: VectorRouteTarget | null;
  routes?: MapRouteResult[];
  selectedRouteIndex?: number;
  onSelectRouteIndex?: (idx: number) => void;
  sharpBends?: SharpBend[];
  nextTurnArrow?: NextTurnArrow | null;
  laneOverlay?: LaneGuidanceMapOverlay | null;
  upcomingLimitSign?: UpcomingSpeedLimitChange | null;
  dynamicCameraTarget?: DynamicCameraTarget | null;
  visualMarkerPoint?: [number, number] | null;
  snappedPoint?: [number, number] | null; // [lat, lng]
  snappedHeading?: number | null;
  splitSegmentIndex?: number;
  fitRouteSignal?: number;
  routeFallbackLine?: boolean;
  pickMode: boolean;
  preferences?: MapPreferences;
  activePmtiles?: ActivePmtilesArchive | null;
  flyToBoundsRequest?: { seq: number; bbox: [number, number, number, number] } | null;
  onPickLocation?: (lat: number, lng: number, label?: string) => void;
  searchPins?: VectorSearchPin[];
  onSelectSearchPin?: (pin: VectorSearchPin) => void;
  gpsTrack?: GpsTrackPoint[];
  onBearingChange?: (bearingDeg: number) => void;
  onCenterChange?: (lat: number, lng: number) => void;
  resetNorthSignal?: number;
}

export const OpenFreeVectorMap: React.FC<OpenFreeVectorMapProps> = ({
  theme,
  view3D,
  activeLat,
  activeLon,
  heading,
  speedKmh,
  gpsLive,
  followCar,
  onUserDrag,
  recenterSignal,
  zoomRequest,
  destination,
  routes = [],
  selectedRouteIndex = 0,
  onSelectRouteIndex,
  sharpBends = [],
  nextTurnArrow = null,
  laneOverlay = null,
  upcomingLimitSign = null,
  dynamicCameraTarget = null,
  visualMarkerPoint = null,
  snappedPoint = null,
  snappedHeading = null,
  splitSegmentIndex = 0,
  fitRouteSignal = 0,
  routeFallbackLine = false,
  pickMode,
  preferences = DEFAULT_MAP_PREFERENCES,
  activePmtiles = null,
  flyToBoundsRequest = null,
  onPickLocation,
  searchPins = [],
  onSelectSearchPin,
  gpsTrack = [],
  onBearingChange,
  onCenterChange,
  resetNorthSignal = 0,
  onUnavailable,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  const carMarkerRef = useRef<Marker | null>(null);
  const carMarkerElRef = useRef<HTMLDivElement | null>(null);
  const destMarkerRef = useRef<Marker | null>(null);
  const limitMarkerRef = useRef<Marker | null>(null);
  const searchPinMarkersRef = useRef<Marker[]>([]);
  const selectSearchPinRef = useRef(onSelectSearchPin);
  selectSearchPinRef.current = onSelectSearchPin;
  const themeRef = useRef(theme);
  const view3DRef = useRef(view3D);
  const prefsRef = useRef(preferences);
  const isCoarsePointerRef = useRef(false);
  const firstViewRenderRef = useRef(true);
  const firstOffsetRenderRef = useRef(true);
  const viewTransitionUntilRef = useRef(0);
  const manualZoomUntilRef = useRef(0);
  const followAimRef = useRef<{ lat: number; lon: number; bearing: number; pitch: number; zoom: number } | null>(null);
  const carPositionRafRef = useRef<number | null>(null);
  const carHeadingCurRef = useRef(heading);
  const carHeadingTargetRef = useRef(heading);
  const carHeadingRafRef = useRef<number | null>(null);
  const carHeadingLastTsRef = useRef<number | null>(null);
  const styleReadyRef = useRef(false);
  const pickRef = useRef({ pickMode, onPickLocation });
  const userDragRef = useRef(onUserDrag);
  const selectRouteRef = useRef(onSelectRouteIndex);
  const hazardTileKeyRef = useRef('');
  const routeHazardTileKeyRef = useRef('');
  const activeRouteCoordsRef = useRef<[number, number][]>([]);
  const activePmtilesRef = useRef<ActivePmtilesArchive | null>(null);
  const pmtilesAppliedKeyRef = useRef<string | null>(null);
  const gpsTrackRef = useRef<GpsTrackPoint[]>(gpsTrack);
  const destinationRef = useRef<typeof destination>(destination);
  const lastAltCacheRef = useRef<{ routes: MapRouteResult[]; idx: number } | null>(null);
  const lastBendsCacheRef = useRef<{ bends: SharpBend[]; show: boolean } | null>(null);
  const lastRouteDataKeyRef = useRef<string>('');
  const lastRouteIdentityRef = useRef<MapRouteResult|null>(null);
  const lastDoneKeyRef = useRef<string>('');
  const lastApproachKeyRef = useRef<string>('');
  const lastApproachThemeRef = useRef<'dark' | 'light' | null>(null);
  const lastArrowKeyRef = useRef<string>('');
  const lastLaneArrowsRef = useRef<LaneGuidanceMapOverlay | null>(null);
  const lastDashedRef = useRef<boolean | null>(null);
  const routeLayersOrderedRef = useRef(false);
  const lastAtmosKeyRef = useRef<string>('');
  const hazardCorridorCacheRef = useRef<{
    coords: [number, number][];
    keys: string[];
  } | null>(null);
  const lastHazardCenterRef = useRef<{ lat: number; lng: number } | null>(null);
  const bearingChangeRef = useRef(onBearingChange);
  const centerChangeRef = useRef(onCenterChange);
  const lastEmittedBearingRef = useRef<number | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [hazardTick, setHazardTick] = useState(0);

  gpsTrackRef.current = gpsTrack;
  destinationRef.current = destination;
  bearingChangeRef.current = onBearingChange;
  centerChangeRef.current = onCenterChange;
  activePmtilesRef.current = activePmtiles;
  activeRouteCoordsRef.current =
    destination && routes.length > 0
      ? (routes[selectedRouteIndex] ?? routes[0])?.coords ?? []
      : [];

  pickRef.current = { pickMode, onPickLocation };
  userDragRef.current = onUserDrag;
  selectRouteRef.current = onSelectRouteIndex;
  view3DRef.current = view3D;
  themeRef.current = theme;
  prefsRef.current = preferences;

  const renderCfg = resolveMapRenderConfig(preferences, isCoarsePointerRef.current);
  const getFollowPadding = () => {
    const el = containerRef.current;
    const width = el?.clientWidth ?? 800;
    const height = el?.clientHeight ?? 500;
    const pad = getCameraPaddingForOffset(prefsRef.current.markerOffset, width, height);
    // The portrait dock and shortcuts take a real part of the viewport.
    // Give the car enough clearance without changing the user's offset preference.
    if (height > width) pad.bottom += Math.min(112, Math.round(height * 0.19));
    else if (height < 420) pad.bottom += 48;
    pad.bottom = Math.min(pad.bottom, Math.max(0, height - pad.top - 100));
    return pad;
  };

  const effectiveLat = snappedPoint ? snappedPoint[0] : activeLat;
  const effectiveLon = snappedPoint ? snappedPoint[1] : activeLon;
  const effectiveHeading =
    snappedHeading !== null && Number.isFinite(snappedHeading) ? snappedHeading : heading;

  const removeRouteLayers = (map: MapLibreMap) => {
    for (const layerId of [
      'ofm-next-turn-arrow',
      'ofm-lane-arrows',
      'ofm-lane-corridor-core',
      'ofm-lane-corridor-casing',
      'ofm-sharp-bends-core',
      'ofm-sharp-bends-casing',
      'ofm-route-chevrons',
      'ofm-route-core',
      'ofm-route-casing',
      'ofm-route-glow',
      'ofm-route-shadow',
      'ofm-route-done-core',
      'ofm-alt-routes-core',
      'ofm-alt-routes-casing',
    ]) {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    }
    for (const srcId of [
      'ofm-next-turn-arrow',
      'ofm-lane-arrows',
      'ofm-lane-corridor',
      'ofm-sharp-bends',
      'ofm-route',
      'ofm-route-done',
      'ofm-alt-routes',
    ]) {
      if (map.getSource(srcId)) map.removeSource(srcId);
    }
    lastAltCacheRef.current = null;
    lastBendsCacheRef.current = null;
    lastRouteDataKeyRef.current = '';
    lastDoneKeyRef.current = '';
    lastApproachKeyRef.current = '';
    lastApproachThemeRef.current = null;
    lastArrowKeyRef.current = '';
    lastLaneArrowsRef.current = null;
    lastDashedRef.current = null;
    routeLayersOrderedRef.current = false;
  };

  const removePmtilesLayers = (map: MapLibreMap) => {
    for (const id of [
      'ofm-pmtiles-places',
      'ofm-pmtiles-housenumbers',
      'ofm-pmtiles-roads',
      'ofm-pmtiles-roads-casing',
      'ofm-pmtiles-buildings',
      'ofm-pmtiles-water',
      'ofm-pmtiles-park',
      'ofm-pmtiles-earth',
      'ofm-pmtiles-raster',
    ]) {
      if (map.getLayer(id)) map.removeLayer(id);
    }
    if (map.getSource('ofm-pmtiles')) map.removeSource('ofm-pmtiles');
    pmtilesAppliedKeyRef.current = null;
  };

  const syncActivePmtilesOverlay = (map: MapLibreMap, archive: ActivePmtilesArchive | null) => {
    if (!styleReadyRef.current) return;
    if (!archive) {
      if (pmtilesAppliedKeyRef.current !== null) removePmtilesLayers(map);
      return;
    }

    const p = getThemePalette(themeRef.current);
    const cacheKey = `${archive.key}:${themeRef.current}`;
    if (pmtilesAppliedKeyRef.current === cacheKey && map.getSource('ofm-pmtiles')) {
      return;
    }
    removePmtilesLayers(map);

    const beforeId = findRadarBeforeLayerId(map);
    const pmtilesUrl = `pmtiles://${archive.url}`;

    if (archive.schema === 'raster') {
      map.addSource('ofm-pmtiles', {
        type: 'raster',
        url: pmtilesUrl,
        tileSize: 256,
      });
      map.addLayer(
        {
          id: 'ofm-pmtiles-raster',
          type: 'raster',
          source: 'ofm-pmtiles',
          paint: { 'raster-opacity': 1 },
        },
        beforeId,
      );
      pmtilesAppliedKeyRef.current = cacheKey;
      return;
    }

    map.addSource('ofm-pmtiles', {
      type: 'vector',
      url: pmtilesUrl,
      minzoom: archive.minZoom,
      maxzoom: archive.maxZoom,
    });

    const isProtomaps = archive.schema === 'protomaps';
    const roadLayer = isProtomaps ? 'roads' : 'transportation';
    const waterLayer = 'water';
    const buildingLayer = isProtomaps ? 'buildings' : 'building';
    const landLayer = isProtomaps ? 'earth' : 'landuse';
    const parkLayer = isProtomaps ? 'landuse' : 'park';
    const placeLayer = isProtomaps ? 'places' : 'place';

    map.addLayer(
      {
        id: 'ofm-pmtiles-earth',
        type: 'fill',
        source: 'ofm-pmtiles',
        'source-layer': landLayer,
        paint: { 'fill-color': p.cLand },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'ofm-pmtiles-park',
        type: 'fill',
        source: 'ofm-pmtiles',
        'source-layer': parkLayer,
        ...(isProtomaps
          ? { filter: ['in', ['get', 'kind'], ['literal', ['park', 'forest', 'nature_reserve', 'grass']]] }
          : {}),
        paint: { 'fill-color': p.cPark, 'fill-opacity': 0.72 },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'ofm-pmtiles-water',
        type: 'fill',
        source: 'ofm-pmtiles',
        'source-layer': waterLayer,
        paint: { 'fill-color': p.cWater },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'ofm-pmtiles-buildings',
        type: 'fill',
        source: 'ofm-pmtiles',
        'source-layer': buildingLayer,
        minzoom: 13,
        paint: { 'fill-color': p.cBuilding, 'fill-opacity': 0.72 },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'ofm-pmtiles-roads-casing',
        type: 'line',
        source: 'ofm-pmtiles',
        'source-layer': roadLayer,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.cCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2.0, 12, 7.0, 16, 18.0],
        },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'ofm-pmtiles-roads',
        type: 'line',
        source: 'ofm-pmtiles',
        'source-layer': roadLayer,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.cMajor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.2, 12, 4.8, 16, 13.2],
        },
      },
      beforeId,
    );
    if (!isProtomaps) {
      map.addLayer(
        {
          id: 'ofm-pmtiles-housenumbers',
          type: 'symbol',
          source: 'ofm-pmtiles',
          'source-layer': 'housenumber',
          minzoom: 15.5,
          filter: ['has', 'housenumber'],
          paint: {
            'text-color': p.cTextMuted,
            'text-halo-color': p.cHalo,
            'text-halo-width': 1.4,
            'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.5, 0, 16, 0.88, 18, 0.96],
          },
          layout: {
            visibility: prefsRef.current.showHouseNumbers ? 'visible' : 'none',
            'text-field': ['to-string', ['get', 'housenumber']],
            'text-font': ['Noto Sans Regular'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 15.5, 9.5, 17.5, 11.5, 19, 13],
            'text-padding': 2,
            'text-allow-overlap': false,
          },
        },
        beforeId,
      );
    }
    map.addLayer(
      {
        id: 'ofm-pmtiles-places',
        type: 'symbol',
        source: 'ofm-pmtiles',
        'source-layer': placeLayer,
        layout: {
          'text-field': ['coalesce', ['get', 'name:ru'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 13, 14.5],
        },
        paint: {
          'text-color': p.cText,
          'text-halo-color': p.cHalo,
          'text-halo-width': 1.5,
        },
      },
      beforeId,
    );
    pmtilesAppliedKeyRef.current = cacheKey;
  };

  const findRadarBeforeLayerId = (map: MapLibreMap): string | undefined => {
    const candidates = [
      'ofm-alt-routes-casing',
      'ofm-route-done-core',
      'ofm-gps-track-casing',
      'ofm-route-shadow',
      'ofm-route-casing',
      'ofm-sharp-bends-casing',
      'ofm-hazards-layer',
      'house-numbers',
      'road-labels',
      'place-suburb',
      'place-city',
    ];
    for (const id of candidates) {
      if (map.getLayer(id)) return id;
    }
    return undefined;
  };

  const findGpsTrackBeforeLayerId = (map: MapLibreMap): string | undefined => {
    const candidates = [
      'ofm-route-shadow',
      'ofm-route-glow',
      'ofm-route-casing',
      'ofm-route-core',
      'ofm-sharp-bends-casing',
      'ofm-next-turn-arrow',
      'ofm-hazards-road-offroute',
      'ofm-hazards-road-onroute',
      'ofm-hazards-layer',
    ];
    for (const id of candidates) {
      if (map.getLayer(id)) return id;
    }
    return undefined;
  };

  const syncGpsTrackLayer = (map: MapLibreMap, track: GpsTrackPoint[]) => {
    if (!styleReadyRef.current) return;
    const feature = buildGpsTrackGeoJson(track);
    const hasLine = feature.geometry.coordinates.length >= 2;
    const isDarkTheme = themeRef.current === 'dark';
    const trackVis = destinationRef.current ? 'none' : 'visible';

    if (!hasLine) {
      const src = map.getSource('ofm-gps-track') as GeoJSONSource | undefined;
      src?.setData(feature);
      if (map.getLayer('ofm-gps-track-casing')) {
        map.setLayoutProperty('ofm-gps-track-casing', 'visibility', trackVis);
      }
      if (map.getLayer('ofm-gps-track-core')) {
        map.setLayoutProperty('ofm-gps-track-core', 'visibility', trackVis);
      }
      return;
    }

    const gradientExpr = buildGpsTrackLineGradient(track, isDarkTheme);
    if (!map.getSource('ofm-gps-track')) {
      const beforeId = findGpsTrackBeforeLayerId(map);
      map.addSource('ofm-gps-track', {
        type: 'geojson',
        lineMetrics: true,
        data: feature,
      });
      map.addLayer(
        {
          id: 'ofm-gps-track-casing',
          type: 'line',
          source: 'ofm-gps-track',
          layout: { 'line-cap': 'round', 'line-join': 'round', visibility: trackVis },
          paint: {
            'line-color': isDarkTheme ? '#020617' : '#ffffff',
            'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 5.2, 12, 7.6, 16, 10.2, 19, 12.6],
            'line-opacity': isDarkTheme ? 0.56 : 0.72,
          },
        },
        beforeId,
      );
      map.addLayer(
        {
          id: 'ofm-gps-track-core',
          type: 'line',
          source: 'ofm-gps-track',
          layout: { 'line-cap': 'round', 'line-join': 'round', visibility: trackVis },
          paint: {
            'line-gradient': gradientExpr as never,
            'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 3.0, 12, 4.8, 16, 6.8, 19, 8.6],
            'line-opacity': 0.94,
          },
        },
        beforeId,
      );
    } else {
      const src = map.getSource('ofm-gps-track') as GeoJSONSource | undefined;
      src?.setData(feature);
      if (map.getLayer('ofm-gps-track-casing')) {
        map.setLayoutProperty('ofm-gps-track-casing', 'visibility', trackVis);
        map.setPaintProperty('ofm-gps-track-casing', 'line-color', isDarkTheme ? '#020617' : '#ffffff');
        map.setPaintProperty('ofm-gps-track-casing', 'line-opacity', isDarkTheme ? 0.56 : 0.72);
      }
      if (map.getLayer('ofm-gps-track-core')) {
        map.setLayoutProperty('ofm-gps-track-core', 'visibility', trackVis);
        map.setPaintProperty('ofm-gps-track-core', 'line-gradient', gradientExpr as never);
      }
    }
  };

  const syncRouteOverlay = (map: MapLibreMap) => {
    if (!styleReadyRef.current) return;
    if (!destination) {
      removeRouteLayers(map);
      return;
    }

    const activeRoute = routes[selectedRouteIndex] ?? routes[0] ?? null;
    const isEcoNow = resolveMapRenderConfig(prefsRef.current, isCoarsePointerRef.current).isEco;

    // 1. Alternative routes (drawn underneath active route, clickable!)
    const altNeedsUpdate =
      !map.getSource('ofm-alt-routes') ||
      !lastAltCacheRef.current ||
      lastAltCacheRef.current.routes !== routes ||
      lastAltCacheRef.current.idx !== selectedRouteIndex;

    if (altNeedsUpdate) {
      const altFeatures = routes
        .map((r, idx) => ({ r, idx }))
        .filter(({ idx }) => idx !== selectedRouteIndex && routes.length > 1)
        .map(({ r, idx }) => ({
          type: 'Feature' as const,
          properties: { routeIndex: idx },
          geometry: {
            type: 'LineString' as const,
            coordinates: r.coords.map(([la, lo]) => [lo, la] as [number, number]),
          },
        }));

      if (!map.getSource('ofm-alt-routes')) {
        map.addSource('ofm-alt-routes', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: altFeatures },
        });
        map.addLayer({
          id: 'ofm-alt-routes-casing',
          type: 'line',
          source: 'ofm-alt-routes',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': themeRef.current === 'dark' ? '#0f172a' : '#64748b',
            'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 5.5, 12, 8.6, 16, 12.2],
            'line-opacity': 0.56,
          },
        });
        map.addLayer({
          id: 'ofm-alt-routes-core',
          type: 'line',
          source: 'ofm-alt-routes',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': themeRef.current === 'dark' ? '#64748b' : '#cbd5e1',
            'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 3.4, 12, 5.6, 16, 8.0],
            'line-opacity': 0.86,
          },
        });
        routeLayersOrderedRef.current = false;
      } else {
        const src = map.getSource('ofm-alt-routes') as GeoJSONSource | undefined;
        src?.setData({ type: 'FeatureCollection', features: altFeatures });
      }
      lastAltCacheRef.current = { routes, idx: selectedRouteIndex };
    }

    // 2. Active route (split into traveled vs remaining when snapped)
    let remainingCoords: [number, number][];
    let doneCoords: [number, number][] = [];
    let isDashed = false;

    if (activeRoute && activeRoute.coords.length >= 2) {
      const idx = Math.max(0, Math.min(activeRoute.coords.length - 2, splitSegmentIndex));
      if (snappedPoint) {
        doneCoords = [
          ...activeRoute.coords.slice(0, idx + 1).map(([la, lo]): [number, number] => [lo, la]),
          [snappedPoint[1], snappedPoint[0]],
        ];
        remainingCoords = [
          [snappedPoint[1], snappedPoint[0]],
          ...activeRoute.coords.slice(idx + 1).map(([la, lo]): [number, number] => [lo, la]),
        ];
      } else {
        remainingCoords = activeRoute.coords.map(([la, lo]): [number, number] => [lo, la]);
      }
    } else {
      remainingCoords = routeFallbackLine ? [[effectiveLon,effectiveLat],[destination.lng,destination.lat]] : [];
      isDashed = true;
    }

    // Pre-compute approach corridor so we only upload `ofm-route` ONCE per change
    const hasShiftedLaneOverlay = Boolean(laneOverlay && laneOverlay.corridorCoords.length >= 2);
    const approachLngLat: [number, number][] = hasShiftedLaneOverlay
      ? laneOverlay!.corridorCoords.map(([la, lo]) => [lo, la] as [number, number])
      : !isDashed && activeRoute && remainingCoords.length >= 2
        ? sliceRouteApproachLngLat(remainingCoords, 220)
        : [];

    let routeCoordsToUpload = remainingCoords;
    if (hasShiftedLaneOverlay && !isDashed && remainingCoords.length >= 2) {
      const endCorridor = approachLngLat[approachLngLat.length - 1];
      let bestIdx = 0;
      let bestD2 = Infinity;
      const limit = Math.min(remainingCoords.length, 80);
      for (let i = 0; i < limit; i += 1) {
        const dx = remainingCoords[i][0] - endCorridor[0];
        const dy = remainingCoords[i][1] - endCorridor[1];
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
      if (bestIdx > 0 && bestIdx < remainingCoords.length - 1) {
        routeCoordsToUpload = [endCorridor, ...remainingCoords.slice(bestIdx + 1)];
      }
    }

    const changedRoute = lastRouteIdentityRef.current !== (activeRoute ?? null);
    lastRouteIdentityRef.current = activeRoute ?? null;
    const doneKey = doneCoords.length
      ? `${activeRoute?.coords.length ?? 0}:${splitSegmentIndex}:${snappedPoint ? `${snappedPoint[0].toFixed(5)},${snappedPoint[1].toFixed(5)}` : ''}`
      : 'empty';

    if (!map.getSource('ofm-route-done')) {
      map.addSource('ofm-route-done', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: doneCoords },
        },
      });
      map.addLayer({
        id: 'ofm-route-done-core',
        type: 'line',
        source: 'ofm-route-done',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': themeRef.current === 'dark' ? '#475569' : '#94a3b8',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 3, 12, 4.8, 16, 6.8],
          'line-opacity': 0.65,
        },
      });
      lastDoneKeyRef.current = doneKey;
      routeLayersOrderedRef.current = false;
    } else if (changedRoute || doneKey !== lastDoneKeyRef.current) {
      const src = map.getSource('ofm-route-done') as GeoJSONSource | undefined;
      src?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: doneCoords },
      });
      lastDoneKeyRef.current = doneKey;
    }

    const routeEndKey = hasShiftedLaneOverlay
      ? `${approachLngLat[approachLngLat.length - 1][0].toFixed(5)},${approachLngLat[approachLngLat.length - 1][1].toFixed(5)}`
      : '';
    const routeDataKey = `${activeRoute ? `${activeRoute.coords.length}:${activeRoute.distanceMeters}` : `fb:${effectiveLat.toFixed(4)},${effectiveLon.toFixed(4)}:${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`}:${splitSegmentIndex}:${isDashed ? 1 : 0}:${snappedPoint?.map(v=>v.toFixed(5)).join(",")??""}:${routeEndKey}`;

    if (!map.getSource('ofm-route')) {
      map.addSource('ofm-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: routeCoordsToUpload },
        },
      });
      map.addLayer({
        id: 'ofm-route-shadow',
        type: 'line',
        source: 'ofm-route',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
          visibility: isEcoNow ? 'none' : 'visible',
        },
        paint: {
          'line-color': '#0f172a',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 10.5, 12, 13.5, 16, 17.5, 19, 22.5],
          'line-blur': 3,
          'line-opacity': isDashed ? 0.14 : themeRef.current === 'dark' ? 0.44 : 0.22,
          'line-translate': [0, 3],
        },
      });
      map.addLayer({
        id: 'ofm-route-glow',
        type: 'line',
        source: 'ofm-route',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
          visibility: isEcoNow ? 'none' : 'visible',
        },
        paint: {
          'line-color': themeRef.current === 'dark' ? '#84C6FF' : '#337CB7',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 9.5, 12, 12.2, 16, 15.8, 19, 20.5],
          'line-blur': 2,
          'line-opacity': isDashed ? 0.12 : themeRef.current === 'dark' ? 0.22 : 0.12,
        },
      });
      map.addLayer({
        id: 'ofm-route-casing',
        type: 'line',
        source: 'ofm-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': themeRef.current === 'dark' ? '#234A6C' : '#225A86',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 8.2, 12, 10.8, 16, 15.0, 19, 19.4],
          'line-opacity': isDashed ? 0.46 : 0.94,
        },
      });
      map.addLayer({
        id: 'ofm-route-core',
        type: 'line',
        source: 'ofm-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': themeRef.current === 'dark' ? '#64B4F7' : '#2D7BB9',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 5.6, 12, 7.8, 16, 11.4, 19, 15.2],
          ...(isDashed ? { 'line-dasharray': [2, 1.5] } : {}),
        },
      });
      registerMapHazardIcons(map);
      map.addLayer({
        id: 'ofm-route-chevrons',
        type: 'symbol',
        source: 'ofm-route',
        minzoom: 12,
        layout: {
          visibility: isEcoNow ? 'none' : 'visible',
          'symbol-placement': 'line',
          'symbol-spacing': 76,
          'icon-image': ROUTE_CHEVRON_ICON_ID,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.46, 15, 0.56, 18, 0.66],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': isDashed ? 0 : 0.92,
        },
      });
      lastRouteDataKeyRef.current = routeDataKey;
      lastDashedRef.current = isDashed;
      routeLayersOrderedRef.current = false;
    } else {
      if (changedRoute || routeDataKey !== lastRouteDataKeyRef.current) {
        const src = map.getSource('ofm-route') as GeoJSONSource | undefined;
        src?.setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: routeCoordsToUpload },
        });
        lastRouteDataKeyRef.current = routeDataKey;
      }
      if (lastDashedRef.current !== isDashed) {
        if (map.getLayer('ofm-route-shadow')) {
          map.setPaintProperty(
            'ofm-route-shadow',
            'line-opacity',
            isDashed ? 0.14 : themeRef.current === 'dark' ? 0.44 : 0.22,
          );
        }
        if (map.getLayer('ofm-route-glow')) {
          map.setPaintProperty(
            'ofm-route-glow',
            'line-opacity',
            isDashed ? 0.12 : themeRef.current === 'dark' ? 0.22 : 0.12,
          );
        }
        if (map.getLayer('ofm-route-casing')) {
          map.setPaintProperty('ofm-route-casing', 'line-opacity', isDashed ? 0.46 : 0.94);
        }
        if (map.getLayer('ofm-route-core')) {
          map.setPaintProperty('ofm-route-core', 'line-dasharray', isDashed ? [2, 1.5] : undefined);
        }
        if (map.getLayer('ofm-route-chevrons')) {
          map.setPaintProperty('ofm-route-chevrons', 'icon-opacity', isDashed ? 0 : 0.92);
        }
        lastDashedRef.current = isDashed;
      }
    }

    // 3. Sharp bends warning segments along active route
    const showBends = prefsRef.current.showSharpBends && Boolean(activeRoute);
    const bendsNeedsUpdate =
      !map.getSource('ofm-sharp-bends') ||
      !lastBendsCacheRef.current ||
      lastBendsCacheRef.current.bends !== sharpBends ||
      lastBendsCacheRef.current.show !== showBends;

    if (bendsNeedsUpdate) {
      const bendFeatures =
        showBends && sharpBends.length > 0
          ? sharpBends.map((b) => ({
              type: 'Feature' as const,
              properties: { speed: b.comfortSpeedKmh, right: b.right },
              geometry: {
                type: 'LineString' as const,
                coordinates: b.coords.map(([la, lo]) => [lo, la] as [number, number]),
              },
            }))
          : [];

      if (!map.getSource('ofm-sharp-bends')) {
        map.addSource('ofm-sharp-bends', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: bendFeatures },
        });
        map.addLayer({
          id: 'ofm-sharp-bends-casing',
          type: 'line',
          source: 'ofm-sharp-bends',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#78350f',
            'line-width': 10,
            'line-opacity': 0.85,
          },
        });
        map.addLayer({
          id: 'ofm-sharp-bends-core',
          type: 'line',
          source: 'ofm-sharp-bends',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#f59e0b',
            'line-width': 5.8,
            'line-dasharray': [1.6, 0.9],
          },
        });
        routeLayersOrderedRef.current = false;
      } else {
        const src = map.getSource('ofm-sharp-bends') as GeoJSONSource | undefined;
        src?.setData({ type: 'FeatureCollection', features: bendFeatures });
      }
      lastBendsCacheRef.current = { bends: sharpBends, show: showBends };
    }

    // 4. Crisp white arrow placed right on the upcoming turn junction
    const arrowKey = nextTurnArrow
      ? `${nextTurnArrow.lat.toFixed(5)},${nextTurnArrow.lng.toFixed(5)},${Math.round(nextTurnArrow.bearingDeg)}`
      : 'empty';
    if (!map.getSource('ofm-next-turn-arrow') || arrowKey !== lastArrowKeyRef.current) {
      const arrowFeatures = nextTurnArrow
        ? [
            {
              type: 'Feature' as const,
              properties: { bearing: nextTurnArrow.bearingDeg },
              geometry: {
                type: 'Point' as const,
                coordinates: [nextTurnArrow.lng, nextTurnArrow.lat] as [number, number],
              },
            },
          ]
        : [];

      if (!map.getSource('ofm-next-turn-arrow')) {
        registerMapHazardIcons(map);
        map.addSource('ofm-next-turn-arrow', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: arrowFeatures },
        });
        map.addLayer({
          id: 'ofm-next-turn-arrow',
          type: 'symbol',
          source: 'ofm-next-turn-arrow',
          minzoom: 12.5,
          layout: {
            'icon-image': TURN_ARROW_ICON_ID,
            'icon-size': ['interpolate', ['linear'], ['zoom'], 12.5, 0.65, 16, 0.95],
            'icon-rotate': ['get', 'bearing'],
            'icon-rotation-alignment': 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        });
        routeLayersOrderedRef.current = false;
      } else {
        const src = map.getSource('ofm-next-turn-arrow') as GeoJSONSource | undefined;
        src?.setData({ type: 'FeatureCollection', features: arrowFeatures });
      }
      lastArrowKeyRef.current = arrowKey;
    }

    // 5. Horizon-style emerald-to-blue approach corridor + painted lane arrows

    const approachFeature =
      approachLngLat.length >= 2
        ? {
            type: 'Feature' as const,
            properties: {},
            geometry: { type: 'LineString' as const, coordinates: approachLngLat },
          }
        : {
            type: 'Feature' as const,
            properties: {},
            geometry: { type: 'LineString' as const, coordinates: [] as [number, number][] },
          };
    const isDarkNow = themeRef.current === 'dark';
    const approachEndBlue = isDarkNow ? '#64B4F7' : '#2D7BB9';
    const approachCoreGradient = [
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      isDarkNow ? '#8DD5FB' : '#3FA2D6',
      0.52,
      isDarkNow ? '#7AC7FC' : '#348AC6',
      0.76,
      isDarkNow ? '#6FBDF8' : '#317FBF',
      0.92,
      approachEndBlue,
      1,
      approachEndBlue,
    ];
    const approachCasingGradient = [
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      isDarkNow ? '#234A6C' : '#225A86',
      0.72,
      isDarkNow ? '#234A6C' : '#225A86',
      1,
      isDarkNow ? '#234A6C' : '#225A86',
    ];
    const laneArrowFeatures = laneOverlay
      ? laneOverlay.arrows.map((a) => ({
          type: 'Feature' as const,
          properties: {
            bearing: a.bearingDeg,
            icon: getLaneArrowIconId(a.indication, a.valid),
            valid: a.valid,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [a.lng, a.lat] as [number, number],
          },
        }))
      : [];

    const approachKey =
      approachLngLat.length >= 2
        ? `${approachLngLat.length}:${approachLngLat[0][0].toFixed(5)},${approachLngLat[0][1].toFixed(5)}:${approachLngLat[approachLngLat.length - 1][0].toFixed(5)},${approachLngLat[approachLngLat.length - 1][1].toFixed(5)}`
        : 'empty';

    if (!map.getSource('ofm-lane-corridor')) {
      registerMapHazardIcons(map);
      map.addSource('ofm-lane-corridor', {
        type: 'geojson',
        lineMetrics: true,
        data: approachFeature,
      });
      const beforeChevronId = map.getLayer('ofm-route-chevrons') ? 'ofm-route-chevrons' : undefined;
      map.addLayer(
        {
          id: 'ofm-lane-corridor-casing',
          type: 'line',
          source: 'ofm-lane-corridor',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-gradient': approachCasingGradient as never,
            'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 7.8, 12, 9.8, 16, 12.6, 19, 16.4],
            'line-opacity': 0.94,
          },
        },
        beforeChevronId,
      );
      map.addLayer(
        {
          id: 'ofm-lane-corridor-core',
          type: 'line',
          source: 'ofm-lane-corridor',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-gradient': approachCoreGradient as never,
            'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 5.0, 12, 6.6, 16, 9.0, 19, 11.8],
            'line-opacity': 0.99,
          },
        },
        beforeChevronId,
      );
      lastApproachKeyRef.current = approachKey;
      lastApproachThemeRef.current = themeRef.current;
      routeLayersOrderedRef.current = false;
    } else {
      if (approachKey !== lastApproachKeyRef.current) {
        const src = map.getSource('ofm-lane-corridor') as GeoJSONSource | undefined;
        src?.setData(approachFeature);
        lastApproachKeyRef.current = approachKey;
      }
      if (lastApproachThemeRef.current !== themeRef.current) {
        if (map.getLayer('ofm-lane-corridor-casing')) {
          map.setPaintProperty('ofm-lane-corridor-casing', 'line-gradient', approachCasingGradient as never);
        }
        if (map.getLayer('ofm-lane-corridor-core')) {
          map.setPaintProperty('ofm-lane-corridor-core', 'line-gradient', approachCoreGradient as never);
        }
        lastApproachThemeRef.current = themeRef.current;
      }
    }

    if (!map.getSource('ofm-lane-arrows')) {
      registerMapHazardIcons(map);
      map.addSource('ofm-lane-arrows', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: laneArrowFeatures },
      });
      map.addLayer({
        id: 'ofm-lane-arrows',
        type: 'symbol',
        source: 'ofm-lane-arrows',
        minzoom: 14.5,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 14.5, 0.56, 16.5, 0.82, 19, 1.12],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
      lastLaneArrowsRef.current = laneOverlay;
      routeLayersOrderedRef.current = false;
    } else if (lastLaneArrowsRef.current !== laneOverlay) {
      const src = map.getSource('ofm-lane-arrows') as GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features: laneArrowFeatures });
      lastLaneArrowsRef.current = laneOverlay;
    }

    if (!routeLayersOrderedRef.current) {
      if (map.getLayer('ofm-gps-track-casing') && map.getLayer('ofm-route-shadow')) {
        map.moveLayer('ofm-gps-track-casing', 'ofm-route-shadow');
      }
      if (map.getLayer('ofm-gps-track-core') && map.getLayer('ofm-route-shadow')) {
        map.moveLayer('ofm-gps-track-core', 'ofm-route-shadow');
      }

      for (const id of [
        'ofm-lane-arrows',
        'ofm-next-turn-arrow',
        'ofm-hazards-road-offroute',
        'ofm-hazards-road-onroute',
        'ofm-hazards-layer',
      ]) {
        if (map.getLayer(id)) map.moveLayer(id);
      }
      routeLayersOrderedRef.current = true;
    }
  };

  const syncHazardLayer = (map: MapLibreMap, centerLat: number, centerLng: number) => {
    if (!styleReadyRef.current) return;
    registerMapHazardIcons(map);
    const enabled = prefsRef.current.showHazards;
    const activeCoords = activeRouteCoordsRef.current;
    let corridorKeys: string[] = [];
    if (enabled && activeCoords.length >= 2) {
      if (hazardCorridorCacheRef.current?.coords === activeCoords) {
        corridorKeys = hazardCorridorCacheRef.current.keys;
      } else {
        corridorKeys = getRouteCorridorTileKeys(
          activeCoords,
          buildRouteCumulativeDistances(activeCoords),
          0,
          3500,
        );
        hazardCorridorCacheRef.current = { coords: activeCoords, keys: corridorKeys };
      }
    }
    const hazards = enabled
      ? collectVisibleOsmHazards(centerLat, centerLng, 260, corridorKeys)
      : [];
    // Pre-filter long routes to a local bounding box (~9 km around viewport) so
    // matching 260 hazards never scans 40,000+ route segments on every moveend.
    const localRouteSegments: [number, number][][] = [];
    if (enabled && activeCoords.length >= 2 && hazards.length > 0) {
      const boxPad = 0.08;
      const minLat = centerLat - boxPad;
      const maxLat = centerLat + boxPad;
      const minLon = centerLng - boxPad;
      const maxLon = centerLng + boxPad;
      let curSeg: [number, number][] | null = null;
      for (let i = 0; i < activeCoords.length; i += 1) {
        const pt = activeCoords[i];
        const inside = pt[0] >= minLat && pt[0] <= maxLat && pt[1] >= minLon && pt[1] <= maxLon;
        if (inside) {
          if (!curSeg) {
            curSeg = i > 0 ? [activeCoords[i - 1], pt] : [pt];
          } else {
            curSeg.push(pt);
          }
        } else if (curSeg) {
          curSeg.push(pt);
          localRouteSegments.push(curSeg);
          curSeg = null;
        }
      }
      if (curSeg && curSeg.length >= 2) {
        localRouteSegments.push(curSeg);
      }
    }
    const features = hazards.map((hz) => {
      let onRoute = false;
      for (let s = 0; s < localRouteSegments.length; s += 1) {
        if (isHazardNearRoute(hz.lat, hz.lon, localRouteSegments[s], 28)) {
          onRoute = true;
          break;
        }
      }
      return {
        type: 'Feature' as const,
        properties: {
          kind: hz.kind,
          tier: hz.kind === 'camera' || hz.kind === 'crossing' ? 'primary' : 'road',
          onRoute,
          icon:
            hz.kind === 'camera'
              ? hz.isRedLight
                ? RED_LIGHT_CAMERA_ICON_ID
                : CAMERA_ICON_ID
              : hz.kind === 'crossing'
                ? CROSSING_ICON_ID
                : hz.kind === 'stop'
                  ? STOP_SIGN_ICON_ID
                  : hz.kind === 'traffic_signal'
                    ? TRAFFIC_SIGNAL_ICON_ID
                    : PED_CROSSING_ICON_ID,
          label: hz.kind === 'camera' && hz.maxspeed ? `${hz.maxspeed}` : '',
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [hz.lon, hz.lat] as [number, number],
        },
      };
    });
    lastHazardCenterRef.current = { lat: centerLat, lng: centerLng };

    if (!map.getSource('ofm-hazards')) {
      map.addSource('ofm-hazards', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features },
      });
      map.addLayer({
        id: 'ofm-hazards-road-offroute',
        type: 'symbol',
        source: 'ofm-hazards',
        filter: ['all', ['==', ['get', 'tier'], 'road'], ['!=', ['get', 'onRoute'], true]],
        minzoom: 14.0,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.54, 17, 0.74],
          'icon-allow-overlap': false,
        },
        paint: {
          'icon-opacity': 0.72,
        },
      });
      map.addLayer({
        id: 'ofm-hazards-road-onroute',
        type: 'symbol',
        source: 'ofm-hazards',
        filter: ['all', ['==', ['get', 'tier'], 'road'], ['==', ['get', 'onRoute'], true]],
        minzoom: 12.2,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12.2, 0.68, 17, 0.94],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': 1,
        },
      });
      map.addLayer({
        id: 'ofm-hazards-layer',
        type: 'symbol',
        source: 'ofm-hazards',
        filter: ['==', ['get', 'tier'], 'primary'],
        minzoom: 11.5,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 11.5, 0.65, 14, 0.85, 17, 1.0],
          'icon-allow-overlap': true,
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 10,
          'text-offset': [0, 1.85],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': themeRef.current === 'dark' ? '#fecaca' : '#991b1b',
          'text-halo-color': themeRef.current === 'dark' ? '#14171e' : '#ffffff',
          'text-halo-width': 1.8,
        },
      });
    } else {
      const src = map.getSource('ofm-hazards') as GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features });
      if (map.getLayer('ofm-hazards-layer')) {
        map.setPaintProperty(
          'ofm-hazards-layer',
          'text-color',
          themeRef.current === 'dark' ? '#fecaca' : '#991b1b',
        );
        map.setPaintProperty(
          'ofm-hazards-layer',
          'text-halo-color',
          themeRef.current === 'dark' ? '#14171e' : '#ffffff',
        );
      }
    }

    for (const id of [
      'ofm-hazards-road-offroute',
      'ofm-hazards-road-onroute',
      'ofm-hazards-layer',
    ]) {
      if (map.getLayer(id)) map.moveLayer(id);
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let map: MapLibreMap | undefined;
    try {
      ensureMapLibreWorkerUrl();
      ensureOfflineMapProtocols();
      const initialBearing = view3DRef.current && gpsLive && speedKmh > 3 ? heading : 0;
      const isCoarsePointer =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches;
      isCoarsePointerRef.current = isCoarsePointer;
      const cfg = resolveMapRenderConfig(prefsRef.current, isCoarsePointer);
      map = new MapLibreMap({
        container: el,
        style: buildOpenFreeMapStyle(themeRef.current, true),
        center: [activeLon, activeLat],
        zoom: view3DRef.current ? 16.8 : 14.4,
        pitch: view3DRef.current ? 43 : 0,
        bearing: initialBearing,
        maxPitch: 65,
        dragRotate: true,
        touchPitch: true,
        fadeDuration: cfg.fadeDurationMs,
        pixelRatio: Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap),
        maxTileCacheZoomLevels: cfg.isEco ? 2 : undefined,
        maxTileCacheSize: cfg.isEco ? 48 : 160,
        attributionControl: false,
      });
      const initialPad = getFollowPadding();
      if (initialPad.top || initialPad.bottom || initialPad.left || initialPad.right) {
        map.setPadding(initialPad);
      }
    } catch {
      try { map?.remove(); } catch { /* constructor may have failed mid-init */ }
      setWebglUnavailable(true);
      onUnavailable?.();
      return;
    }

    mapRef.current = map;
    setMapInstance(map);

    const initialCfg = resolveMapRenderConfig(prefsRef.current, isCoarsePointerRef.current);
    const initialPx = getMarkerPixelSize(prefsRef.current.markerSize);
    const carEl = document.createElement('div');
    carEl.style.width = `${initialPx}px`;
    carEl.style.height = `${initialPx}px`;
    carEl.style.display = 'grid';
    carEl.style.placeItems = 'center';
    carEl.style.pointerEvents = 'none';
    carEl.innerHTML = buildCarMarkerMarkup(
      prefsRef.current.markerStyle,
      initialPx,
      initialCfg.effectiveGlow,
      initialCfg.effectiveBeam &&
        (!prefsRef.current.headlightBeamNightOnly || themeRef.current === 'dark'),
      themeRef.current === 'dark',
    );
    carMarkerElRef.current = carEl;

    carMarkerRef.current = new Marker({
      element: carEl,
      rotationAlignment: 'map',
      pitchAlignment: 'map',
      rotation: heading,
      subpixelPositioning: true,
    })
      .setLngLat([activeLon, activeLat])
      .addTo(map);

    const onStyleLoad = () => {
      styleReadyRef.current = true;
      const cfg = resolveMapRenderConfig(prefsRef.current, isCoarsePointerRef.current);
      applyVectorThemeColors(map, themeRef.current, true);
      applyAtmosphereAndLight(map, themeRef.current, cfg.isEco);
      applyBuildingExtrusionMode(map, view3DRef.current, cfg.effective3dBuildings);
      applyHouseNumbersVisibility(map, prefsRef.current.showHouseNumbers);
      registerMapHazardIcons(map);
      const c = map.getCenter();
      syncHazardLayer(map, c.lat, c.lng);
      syncRouteOverlay(map);
      syncGpsTrackLayer(map, gpsTrackRef.current);
      syncActivePmtilesOverlay(map, activePmtilesRef.current);
    };
    const emitBearing = () => {
      const cb = bearingChangeRef.current;
      if (!cb) return;
      const rounded = Math.round(map.getBearing());
      if (lastEmittedBearingRef.current !== rounded) {
        lastEmittedBearingRef.current = rounded;
        cb(rounded);
      }
    };
    const onDragStart = () => userDragRef.current();
    const onMoveEnd = () => {
      emitBearing();
      const c = map.getCenter();
      if (centerChangeRef.current && Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
        centerChangeRef.current(c.lat, c.lng);
      }
      if (!styleReadyRef.current || !prefsRef.current.showHazards) return;
      const prev = lastHazardCenterRef.current;
      if (prev && Math.abs(c.lat - prev.lat) < 0.0014 && Math.abs(c.lng - prev.lng) < 0.002) {
        return;
      }
      syncHazardLayer(map, c.lat, c.lng);
    };
    const getPickedPoiLabel = (point: { x: number; y: number }): string | undefined => {
      if (!map.getLayer('poi-labels')) return undefined;
      const pad = 24;
      const features = map.queryRenderedFeatures(
        [
          [point.x - pad, point.y - pad],
          [point.x + pad, point.y + pad],
        ],
        { layers: ['poi-labels'] },
      );
      if (!features || features.length === 0) return undefined;
      let bestLabel: string | undefined;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const feat of features) {
        const props = feat.properties as Record<string, unknown> | undefined;
        if (!props) continue;
        const raw = props['name:ru'] ?? props['name:latin'] ?? props.name;
        if (typeof raw !== 'string') continue;
        const trimmed = raw.trim();
        if (!trimmed) continue;
        let dist = 0;
        if (feat.geometry?.type === 'Point' && Array.isArray(feat.geometry.coordinates)) {
          const [fx, fy] = feat.geometry.coordinates as [number, number];
          const projected = map.project([fx, fy]);
          dist = Math.hypot(projected.x - point.x, projected.y - point.y);
        }
        if (dist < bestDist) {
          bestDist = dist;
          bestLabel = trimmed;
        }
      }
      return bestLabel;
    };
    const onClick = (e: MapMouseEvent) => {
      if (pickRef.current.pickMode && pickRef.current.onPickLocation) {
        pickRef.current.onPickLocation(e.lngLat.lat, e.lngLat.lng, getPickedPoiLabel(e.point));
        return;
      }
      if (selectRouteRef.current && map.getLayer('ofm-alt-routes-core')) {
        const hits = map.queryRenderedFeatures(e.point, {
          layers: ['ofm-alt-routes-core'],
        });
        const idx = hits?.[0]?.properties?.routeIndex;
        if (typeof idx === 'number' && Number.isFinite(idx)) {
          selectRouteRef.current(idx);
          return;
        }
      }
      if (pickRef.current.onPickLocation) {
        pickRef.current.onPickLocation(e.lngLat.lat, e.lngLat.lng, getPickedPoiLabel(e.point));
      }
    };
    const onCacheUpdated = () => setHazardTick((v) => v + 1);

    map.on('style.load', onStyleLoad);
    map.on('webglcontextlost', () => {
      setWebglUnavailable(true);
      onUnavailable?.();
    });
    map.on('dragstart', onDragStart);
    map.on('rotate', emitBearing);
    map.on('moveend', onMoveEnd);
    map.on('click', onClick);
    emitBearing();
    window.addEventListener('moondrive:osm-cache-updated', onCacheUpdated);
    let networkRetry:ReturnType<typeof setTimeout>|undefined;
    let networkWasLost=typeof navigator!=='undefined'&&navigator.onLine===false;
    const onOffline=()=>{networkWasLost=true;if(networkRetry!==undefined)clearTimeout(networkRetry);networkRetry=undefined;};
    const onOnline=()=>{
      if(!networkWasLost||!isHostForeground()||navigator.onLine===false)return;
      if(networkRetry!==undefined)clearTimeout(networkRetry);
      networkRetry=setTimeout(()=>{
        networkRetry=undefined;
        if(!isHostForeground()||navigator.onLine===false||mapRef.current!==map)return;
        networkWasLost=false;
        try{
          const source=map.getSource('ofm') as VectorTileSource|undefined;
          if(source){
            // If TileJSON itself failed, reload only source metadata. Otherwise
            // refresh tiles in-place: camera, layers, route and markers stay put.
            if(!source.tiles?.length)source.setUrl(wrapMdCacheUrl(OPENFREEMAP_TILEJSON_URL));
            else map.refreshTiles('ofm');
          }
        }catch{/* failure remains recoverable on a later explicit connection transition */}
      },1200);
    };
    const unsubNetwork=subscribeHostForeground(active=>{if(active)onOnline();});
    window.addEventListener('offline',onOffline);
    window.addEventListener('online',onOnline);
    void loadSpeedCamerasIndex();

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => { map.resize(); map.setPadding(getFollowPadding()); })
        : null;
    ro?.observe(el);

    return () => {
      window.removeEventListener('moondrive:osm-cache-updated', onCacheUpdated);
      window.removeEventListener('offline',onOffline);
      window.removeEventListener('online',onOnline);
      unsubNetwork();
      if(networkRetry!==undefined)clearTimeout(networkRetry);
      ro?.disconnect();
      if (carPositionRafRef.current !== null) {
        cancelAnimationFrame(carPositionRafRef.current);
        carPositionRafRef.current = null;
      }
      if (carHeadingRafRef.current !== null) {
        cancelAnimationFrame(carHeadingRafRef.current);
        carHeadingRafRef.current = null;
      }
      carHeadingLastTsRef.current = null;
      styleReadyRef.current = false;
      for (const m of searchPinMarkersRef.current) m.remove();
      searchPinMarkersRef.current = [];
      limitMarkerRef.current?.remove();
      destMarkerRef.current?.remove();
      carMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
      carMarkerRef.current = null;
      carMarkerElRef.current = null;
      destMarkerRef.current = null;
      limitMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Instant 0ms Night/Day recolor with zero tile teardown
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    applyVectorThemeColors(map, theme, true);
    applyAtmosphereAndLight(map, theme, renderCfg.isEco);
    const c = map.getCenter();
    syncHazardLayer(map, c.lat, c.lng);
    if (map.getLayer('ofm-alt-routes-casing')) {
      map.setPaintProperty('ofm-alt-routes-casing', 'line-color', theme === 'dark' ? '#0f172a' : '#64748b');
    }
    if (map.getLayer('ofm-alt-routes-core')) {
      map.setPaintProperty('ofm-alt-routes-core', 'line-color', theme === 'dark' ? '#64748b' : '#cbd5e1');
    }
    if (map.getLayer('ofm-route-done-core')) {
      map.setPaintProperty('ofm-route-done-core', 'line-color', theme === 'dark' ? '#475569' : '#94a3b8');
    }
    if (map.getLayer('ofm-route-shadow')) {
      map.setPaintProperty('ofm-route-shadow', 'line-opacity', theme === 'dark' ? 0.44 : 0.22);
    }
    if (map.getLayer('ofm-route-casing')) {
      map.setPaintProperty('ofm-route-casing', 'line-color', theme === 'dark' ? '#234A6C' : '#225A86');
    }
    if (map.getLayer('ofm-route-core')) {
      map.setPaintProperty('ofm-route-core', 'line-color', theme === 'dark' ? '#64B4F7' : '#2D7BB9');
    }
    if (map.getLayer('ofm-route-glow')) {
      map.setPaintProperty('ofm-route-glow', 'line-color', theme === 'dark' ? '#84C6FF' : '#337CB7');
      map.setPaintProperty('ofm-route-glow', 'line-opacity', theme === 'dark' ? 0.22 : 0.12);
    }
    if (destinationRef.current) {
      syncRouteOverlay(map);
    }
    if (activePmtilesRef.current) {
      syncActivePmtilesOverlay(map, activePmtilesRef.current);
    }
    syncGpsTrackLayer(map, gpsTrackRef.current);
  }, [theme]);

  // Live car marker customization (style, size, glow, beam, night-only beam, theme)
  useEffect(() => {
    const el = carMarkerElRef.current;
    if (!el) return;
    const px = getMarkerPixelSize(preferences.markerSize);
    el.style.width = `${px}px`;
    el.style.height = `${px}px`;
    const showBeamNow =
      renderCfg.effectiveBeam && (!preferences.headlightBeamNightOnly || theme === 'dark');
    el.innerHTML = buildCarMarkerMarkup(
      preferences.markerStyle,
      px,
      renderCfg.effectiveGlow,
      showBeamNow,
      theme === 'dark',
    );
  }, [
    preferences.markerStyle,
    preferences.markerSize,
    preferences.headlightBeamNightOnly,
    renderCfg.effectiveGlow,
    renderCfg.effectiveBeam,
    theme,
  ]);

  // Live performance mode, atmosphere & 3D buildings update
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const cap = Math.min(window.devicePixelRatio || 1, renderCfg.pixelRatioCap);
    if (typeof map.getPixelRatio !== 'function' || Math.abs(map.getPixelRatio() - cap) > 0.01) {
      map.setPixelRatio(cap);
    }
    if (styleReadyRef.current) {
      const atmosKey = `${theme}:${renderCfg.isEco ? 1 : 0}`;
      if (atmosKey !== lastAtmosKeyRef.current) {
        applyAtmosphereAndLight(map, theme, renderCfg.isEco);
        applyEcoLayerVisibility(map, renderCfg.isEco);
        lastAtmosKeyRef.current = atmosKey;
      }
      applyBuildingExtrusionMode(map, view3D, renderCfg.effective3dBuildings);
      applyHouseNumbersVisibility(map, preferences.showHouseNumbers);
    }
  }, [
    renderCfg.effective3dBuildings,
    renderCfg.pixelRatioCap,
    renderCfg.isEco,
    preferences.showHouseNumbers,
    theme,
    view3D,
  ]);

  // Live camera marker offset padding
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (firstOffsetRenderRef.current) {
      firstOffsetRenderRef.current = false;
      return;
    }
    const pad = getFollowPadding();
    if (!followCar) {
      map.setPadding(pad);
      return;
    }
    const duration = renderCfg.effectiveAnimations ? 320 : 0;
    map.easeTo({
      center: [effectiveLon, effectiveLat],
      padding: pad,
      duration,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences.markerOffset]);

  // Smoothly animate 2D <-> 3D perspective
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (firstViewRenderRef.current) {
      firstViewRenderRef.current = false;
      return;
    }
    if (styleReadyRef.current) {
      applyBuildingExtrusionMode(map, view3D, renderCfg.effective3dBuildings);
    }
    const duration = renderCfg.effectiveAnimations ? 520 : 0;
    followAimRef.current = null;
    viewTransitionUntilRef.current = Date.now() + (duration ? 580 : 0);
    const nextBearing = view3D && (snappedHeading !== null || (gpsLive && speedKmh > 3)) ? effectiveHeading : 0;
    map.stop();
    map.easeTo({
      ...(followCar ? { center: [effectiveLon, effectiveLat], padding: getFollowPadding() } : {}),
      pitch: view3D ? 43 : 0,
      bearing: nextBearing,
      zoom: view3D ? Math.max(map.getZoom(), 16.8) : Math.min(map.getZoom(), 14.5),
      duration,
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view3D]);

  // Interpolate measured positions only, with no dead reckoning or extrapolation.
  useEffect(() => {
    const marker = carMarkerRef.current;
    if (!marker) return;
    const target: [number, number] = visualMarkerPoint?[visualMarkerPoint[1],visualMarkerPoint[0]]:[effectiveLon,effectiveLat];
    const current = marker.getLngLat();
    const from: [number, number] = [current.lng, current.lat];
    const distance = haversineDistanceMeters(from[1], from[0], target[1], target[0]);
    if (!gpsLive || !renderCfg.effectiveAnimations || distance > 100 || distance < 0.5) {
      marker.setLngLat(target);
      return;
    }
    const duration = 500;
    const started = performance.now();
    const frame = (now: number) => {
      const fraction = Math.max(0, Math.min(1, (now - started) / duration));
      marker.setLngLat(interpolateMapMarker(from, target, fraction));
      carPositionRafRef.current = fraction < 1 ? requestAnimationFrame(frame) : null;
    };
    carPositionRafRef.current = requestAnimationFrame(frame);
    return () => {
      if (carPositionRafRef.current !== null) cancelAnimationFrame(carPositionRafRef.current);
      carPositionRafRef.current = null;
    };
  }, [effectiveLat, effectiveLon, gpsLive, renderCfg.effectiveAnimations,visualMarkerPoint?.[0],visualMarkerPoint?.[1]]);

  // Smooth heading and camera follow; ECO never starts new camera animation.
  useEffect(() => {
    const marker = carMarkerRef.current;
    const map = mapRef.current;
    if (!marker || !map) return;

    const delta = shortestAngleDelta(carHeadingCurRef.current, effectiveHeading);
    carHeadingTargetRef.current = carHeadingCurRef.current + delta;
    if (!renderCfg.effectiveAnimations || Math.abs(delta) <= 0.25) {
      if (carHeadingRafRef.current !== null) {
        cancelAnimationFrame(carHeadingRafRef.current);
        carHeadingRafRef.current = null;
        carHeadingLastTsRef.current = null;
      }
      carHeadingCurRef.current = carHeadingTargetRef.current;
      marker.setRotation(carHeadingCurRef.current);
    } else if (carHeadingRafRef.current === null) {
      const animateHeading = (ts: number) => {
        const m = carMarkerRef.current;
        if (!m) {
          carHeadingRafRef.current = null;
          carHeadingLastTsRef.current = null;
          return;
        }
        const prevTs = carHeadingLastTsRef.current ?? ts;
        carHeadingLastTsRef.current = ts;
        const dt = Math.min(64, Math.max(1, ts - prevTs));
        const rem = carHeadingTargetRef.current - carHeadingCurRef.current;
        if (Math.abs(rem) <= 0.25) {
          carHeadingCurRef.current = carHeadingTargetRef.current;
          m.setRotation(carHeadingCurRef.current);
          carHeadingRafRef.current = null;
          carHeadingLastTsRef.current = null;
          return;
        }
        const alpha = 1 - Math.exp(-dt / 180);
        carHeadingCurRef.current += rem * alpha;
        m.setRotation(carHeadingCurRef.current);
        carHeadingRafRef.current = requestAnimationFrame(animateHeading);
      };
      carHeadingRafRef.current = requestAnimationFrame(animateHeading);
    }

    if (!followCar) followAimRef.current = null;
    if (followCar && Date.now() >= viewTransitionUntilRef.current) {
      const is3D = view3DRef.current;
      const curCenter = map.getCenter();
      const shouldRotate = is3D && (snappedHeading !== null || (gpsLive && speedKmh > 3));
      const targetBearing = shouldRotate ? effectiveHeading : map.getBearing();
      const pending = map.isMoving() ? followAimRef.current : null;
      const posMoved = haversineDistanceMeters(
        pending?.lat ?? curCenter.lat, pending?.lon ?? curCenter.lng, effectiveLat, effectiveLon,
      ) > (speedKmh < 2 ? 4 : 1.8);
      const bearingMoved = shouldRotate && Math.abs(shortestAngleDelta(pending?.bearing ?? map.getBearing(), targetBearing)) > 1.2;

      const allowAutoZoom =
        Boolean(dynamicCameraTarget) &&
        prefsRef.current.autoZoom &&
        Date.now() >= manualZoomUntilRef.current;
      const targetPitch = dynamicCameraTarget ? Math.min(dynamicCameraTarget.pitch, 44) : is3D ? 43 : 0;
      const pitchMoved = Math.abs((pending?.pitch ?? map.getPitch()) - targetPitch) > 1.8;
      const zoomMoved =
        allowAutoZoom &&
        dynamicCameraTarget !== null &&
        Math.abs((pending?.zoom ?? map.getZoom()) - dynamicCameraTarget.zoom) > 0.15;

      if (posMoved || bearingMoved || pitchMoved || zoomMoved) {
        const camOpts = {
          center: [effectiveLon, effectiveLat] as [number, number],
          padding: getFollowPadding(),
          pitch: targetPitch,
          ...(zoomMoved && dynamicCameraTarget ? { zoom: dynamicCameraTarget.zoom } : {}),
          ...(shouldRotate ? { bearing: effectiveHeading } : {}),
        };
        followAimRef.current = {
          lat: effectiveLat, lon: effectiveLon, bearing: targetBearing, pitch: targetPitch,
          zoom: camOpts.zoom ?? map.getZoom(),
        };
        const isMoving = speedKmh > 3;
        // Слежение за машиной всегда плавное: с jumpTo карта при GPS раз в секунду двигается рывками
        map.easeTo({
          ...camOpts,
          duration: isMoving ? 900 : 500,
          easing: isMoving ? (t) => t : (t) => 1 - Math.pow(1 - t, 2),
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    effectiveLat,
    effectiveLon,
    effectiveHeading,
    speedKmh,
    gpsLive,
    followCar,
    dynamicCameraTarget?.pitch,
    dynamicCameraTarget?.zoom,
    renderCfg.effectiveAnimations,
  ]);

  // Cancel any in-flight heading interpolation immediately when Animations are turned off
  useEffect(() => {
    if (!renderCfg.effectiveAnimations && carHeadingRafRef.current !== null) {
      cancelAnimationFrame(carHeadingRafRef.current);
      carHeadingRafRef.current = null;
      carHeadingLastTsRef.current = null;
      if (carMarkerRef.current) {
        carHeadingCurRef.current = carHeadingTargetRef.current;
        carMarkerRef.current.setRotation(carHeadingCurRef.current);
      }
    }
  }, [renderCfg.effectiveAnimations]);

  // Recenter trigger (returns cleanly into live driving follow)
  useEffect(() => {
    if (recenterSignal > 0 && mapRef.current) {
      followAimRef.current = null;
      manualZoomUntilRef.current = 0;
      const shouldRotate = view3D && (snappedHeading !== null || (gpsLive && speedKmh > 3));
      const targetPitch = dynamicCameraTarget ? Math.min(dynamicCameraTarget.pitch, 44) : view3D ? 43 : 0;
      const targetZoom =
        dynamicCameraTarget && prefsRef.current.autoZoom
          ? dynamicCameraTarget.zoom
          : destination
            ? view3D ? 17.0 : 15.8
            : view3D ? 16.6 : 15.4;
      mapRef.current.easeTo({
        center: [effectiveLon, effectiveLat],
        padding: getFollowPadding(),
        zoom: targetZoom,
        pitch: targetPitch,
        bearing: shouldRotate ? effectiveHeading : 0,
        duration: renderCfg.effectiveAnimations ? 420 : 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  // Explicit +/- zoom buttons (pause auto-zoom temporarily so camera never fights driver)
  useEffect(() => {
    if (!zoomRequest || !mapRef.current) return;
    const useAnim = resolveMapRenderConfig(
      prefsRef.current,
      isCoarsePointerRef.current,
    ).effectiveAnimations;
    followAimRef.current = null;
    viewTransitionUntilRef.current = Date.now() + (useAnim ? 280 : 0);
    manualZoomUntilRef.current = Date.now() + 12_000;
    const map = mapRef.current;
    const nextZoom = Math.max(2, Math.min(19.5, map.getZoom() + zoomRequest.delta));
    if (useAnim) {
      map.easeTo({ zoom: nextZoom, duration: 240 });
    } else {
      map.jumpTo({ zoom: nextZoom });
    }
  }, [zoomRequest]);

  // Reset map bearing smoothly back to North-up when compass button is tapped
  useEffect(() => {
    if (resetNorthSignal <= 0 || !mapRef.current) return;
    const useAnim = resolveMapRenderConfig(
      prefsRef.current,
      isCoarsePointerRef.current,
    ).effectiveAnimations;
    followAimRef.current = null;
    viewTransitionUntilRef.current = Date.now() + (useAnim ? 420 : 0);
    if (useAnim) {
      mapRef.current.easeTo({ bearing: 0, duration: 360 });
    } else {
      mapRef.current.jumpTo({ bearing: 0 });
    }
  }, [resetNorthSignal]);

  // Keep recorded speed-gradient GPS track synced on the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncGpsTrackLayer(map, gpsTrack);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpsTrack]);

  // Render upcoming posted speed limit change sign directly on the route line
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!upcomingLimitSign || !destination) {
      limitMarkerRef.current?.remove();
      limitMarkerRef.current = null;
      return;
    }

    const limitText = String(Math.round(upcomingLimitSign.limitKmh));
    if (!limitMarkerRef.current) {
      const el = document.createElement('div');
      el.style.pointerEvents = 'none';
      const badge = document.createElement('div');
      badge.style.width = '30px';
      badge.style.height = '30px';
      badge.style.borderRadius = '9999px';
      badge.style.background = '#ffffff';
      badge.style.border = '3.2px solid #e53935';
      badge.style.color = '#111827';
      badge.style.fontFamily = "'JetBrains Mono',monospace";
      badge.style.fontSize = '11px';
      badge.style.fontWeight = '900';
      badge.style.display = 'flex';
      badge.style.alignItems = 'center';
      badge.style.justifyContent = 'center';
      badge.style.boxShadow = '0 4px 12px rgba(0,0,0,0.42)';
      badge.textContent = limitText;
      el.appendChild(badge);
      limitMarkerRef.current = new Marker({ element: el })
        .setLngLat([upcomingLimitSign.point[1], upcomingLimitSign.point[0]])
        .addTo(map);
    } else {
      const badge = limitMarkerRef.current.getElement().firstElementChild;
      if (badge) {
        badge.textContent = limitText;
      }
      limitMarkerRef.current.setLngLat([upcomingLimitSign.point[1], upcomingLimitSign.point[0]]);
    }
  }, [upcomingLimitSign, destination]);

  // Background lazy fetch for nearby OSM speed camera & level crossing tiles
  useEffect(() => {
    if (!preferences.showHazards || !gpsLive) return;
    const keys = getSurroundingTileKeys(effectiveLat, effectiveLon);
    const sig = keys.join('|');
    if (sig === hazardTileKeyRef.current) return;
    hazardTileKeyRef.current = sig;

    const missing = keys.filter((k) => !getCachedOsmTile(k)).slice(0, 4);
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(missing.map((k) => fetchAndCacheOsmTile(k))).then((res) => {
      if (!cancelled && res.some(Boolean)) {
        setHazardTick((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveLat, effectiveLon, gpsLive, preferences.showHazards]);

  // Prefetch OSM tiles along the active route corridor ahead
  useEffect(() => {
    if (!preferences.showHazards || !destination) {
      routeHazardTileKeyRef.current = '';
      return;
    }
    const activeRoute = routes[selectedRouteIndex] ?? routes[0] ?? null;
    if (!activeRoute || activeRoute.coords.length < 2) return;
    const cum = buildRouteCumulativeDistances(activeRoute.coords);
    const keys = getRouteCorridorTileKeys(activeRoute.coords, cum, 0, 3500);
    const sig = keys.join('|');
    if (!sig || sig === routeHazardTileKeyRef.current) return;
    routeHazardTileKeyRef.current = sig;

    const missing = keys.filter((k) => !getCachedOsmTile(k)).slice(0, 6);
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(missing.map((k) => fetchAndCacheOsmTile(k))).then((res) => {
      if (!cancelled && res.some(Boolean)) {
        setHazardTick((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [destination, routes, selectedRouteIndex, preferences.showHazards]);

  // Keep hazard icons in sync with preference toggle, active route, and cache updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const c = map.getCenter();
    syncHazardLayer(map, c.lat, c.lng);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences.showHazards, hazardTick, destination, routes, selectedRouteIndex]);

  // Destination marker & route layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!destination) {
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      removeRouteLayers(map);
      if (styleReadyRef.current) {
        syncGpsTrackLayer(map, gpsTrackRef.current);
      }
      return;
    }

    if (!destMarkerRef.current) {
      const pinEl = document.createElement('div');
      pinEl.style.width = '24px';
      pinEl.style.height = '24px';
      pinEl.style.borderRadius = '9999px';
      pinEl.style.background = '#ef4444';
      pinEl.style.border = '2.5px solid #ffffff';
      pinEl.style.boxShadow = '0 4px 12px rgba(0,0,0,0.42)';
      destMarkerRef.current = new Marker({ element: pinEl })
        .setLngLat([destination.lng, destination.lat])
        .addTo(map);
    } else {
      destMarkerRef.current.setLngLat([destination.lng, destination.lat]);
    }

    if (styleReadyRef.current) {
      syncRouteOverlay(map);
      // Toggle GPS track visibility cheaply without rebuilding its GeoJSON on every snap tick
      const trackVis = 'none';
      if (map.getLayer('ofm-gps-track-casing') && map.getLayoutProperty('ofm-gps-track-casing', 'visibility') !== trackVis) {
        map.setLayoutProperty('ofm-gps-track-casing', 'visibility', trackVis);
      }
      if (map.getLayer('ofm-gps-track-core') && map.getLayoutProperty('ofm-gps-track-core', 'visibility') !== trackVis) {
        map.setLayoutProperty('ofm-gps-track-core', 'visibility', trackVis);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    destination,
    routes,
    selectedRouteIndex,
    sharpBends,
    nextTurnArrow?.lat,
    nextTurnArrow?.lng,
    nextTurnArrow?.bearingDeg,
    laneOverlay,
    splitSegmentIndex,
    snappedPoint,
    preferences.showSharpBends,
    routeFallbackLine,
  ]);

  // Sync active PMTiles offline archive overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncActivePmtilesOverlay(map, activePmtiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePmtiles]);

  // Fly to a saved offline region pack / PMTiles bounding box
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToBoundsRequest) return;
    const [minLon, minLat, maxLon, maxLat] = flyToBoundsRequest.bbox;
    if (
      !Number.isFinite(minLon) ||
      !Number.isFinite(minLat) ||
      !Number.isFinite(maxLon) ||
      !Number.isFinite(maxLat)
    ) {
      return;
    }
    const bounds = new LngLatBounds([minLon, minLat], [maxLon, maxLat]);
    fitVisibleBounds(map, bounds, {
      padding: 64,
      pitch: view3DRef.current ? 20 : 0,
      bearing: 0,
      duration: resolveMapRenderConfig(prefsRef.current, isCoarsePointerRef.current)
        .effectiveAnimations
        ? 460
        : 0,
    });
  }, [flyToBoundsRequest]);

  // Fit map bounds around active route (initial load, alternative switch, or Overview button)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !destination || fitRouteSignal === 0) return;

    const getFitDuration = (ms: number) =>
      resolveMapRenderConfig(prefsRef.current, isCoarsePointerRef.current).effectiveAnimations
        ? ms
        : 0;

    const activeRoute = routes[selectedRouteIndex] ?? routes[0];
    const bounds = new LngLatBounds([effectiveLon, effectiveLat], [effectiveLon, effectiveLat]);
    bounds.extend([destination.lng, destination.lat]);
    if (activeRoute && activeRoute.coords.length >= 2) {
      for (const [la, lo] of activeRoute.coords) bounds.extend([lo, la]);
    }
    fitVisibleBounds(map, bounds, {
      padding: 88,
      pitch: view3DRef.current ? 28 : 0,
      bearing: 0,
      duration: getFitDuration(440),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRouteSignal]);

  // Interactive search & nearby POI pins on the map (tap to navigate)
  const searchPinsKey = searchPins
    .map((p) => `${p.id}:${p.lat.toFixed(5)}:${p.lng.toFixed(5)}:${p.kind ?? 'search'}`)
    .join('|');

  useEffect(() => {
    const map = mapRef.current;
    for (const m of searchPinMarkersRef.current) m.remove();
    searchPinMarkersRef.current = [];
    if (!map || searchPins.length === 0) return;

    const palette: Record<VectorSearchPinKind, { bg: string; svg: string }> = {
      fuel: {
        bg: '#f59e0b',
        svg: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2 2 2 0 0 0 2-2V9.8a2 2 0 0 0-.6-1.4L18 5"/></svg>',
      },
      repair: {
        bg: '#f97316',
        svg: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
      },
      parking: {
        bg: '#2563eb',
        svg: '<span style="font-size:17px;font-weight:900;line-height:1;color:#fff;">P</span>',
      },
      car_wash: {
        bg: '#06b6d4',
        svg: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.7l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>',
      },
      tyres: {
        bg: '#7c3aed',
        svg: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/></svg>',
      },
      pharmacy: {
        bg: '#059669',
        svg: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/></svg>',
      },
      hospital: {
        bg: '#dc2626',
        svg: '<svg width="17" height="17" viewBox="0 0 24 24" fill="white"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z"/></svg>',
      },
      search: {
        bg: '#10b981',
        svg: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
      },
    };

    const bounds = new LngLatBounds([effectiveLon, effectiveLat], [effectiveLon, effectiveLat]);
    const nextMarkers: Marker[] = [];

    for (const pin of searchPins) {
      if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) continue;
      bounds.extend([pin.lng, pin.lat]);
      const kind: VectorSearchPinKind = pin.kind ?? 'search';
      const style = palette[kind];

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', pin.name);
      btn.style.display = 'flex';
      btn.style.flexDirection = 'column';
      btn.style.alignItems = 'center';
      btn.style.gap = '2px';
      btn.style.background = 'transparent';
      btn.style.border = 'none';
      btn.style.padding = '0';
      btn.style.cursor = 'pointer';

      const badge = document.createElement('div');
      badge.innerHTML = style.svg;
      badge.style.width = '38px';
      badge.style.height = '38px';
      badge.style.borderRadius = '9999px';
      badge.style.background = style.bg;
      badge.style.color = '#ffffff';
      badge.style.border = '2.5px solid #ffffff';
      badge.style.boxShadow = '0 4px 14px rgba(0,0,0,0.42)';
      badge.style.display = 'flex';
      badge.style.alignItems = 'center';
      badge.style.justifyContent = 'center';

      const tag = document.createElement('span');
      tag.textContent = pin.name.length > 18 ? `${pin.name.slice(0, 17)}…` : pin.name;
      tag.style.maxWidth = '128px';
      tag.style.overflow = 'hidden';
      tag.style.textOverflow = 'ellipsis';
      tag.style.whiteSpace = 'nowrap';
      tag.style.padding = '1px 6px';
      tag.style.borderRadius = '6px';
      tag.style.background = themeRef.current === 'dark' ? 'rgba(22,26,31,0.92)' : 'rgba(255,255,255,0.92)';
      tag.style.color = themeRef.current === 'dark' ? '#F4F2ED' : '#18181b';
      tag.style.fontSize = '10px';
      tag.style.fontWeight = '700';
      tag.style.boxShadow = '0 2px 6px rgba(0,0,0,0.28)';

      btn.appendChild(badge);
      btn.appendChild(tag);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectSearchPinRef.current?.(pin);
      });

      const marker = new Marker({ element: btn, anchor: 'bottom' })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
      nextMarkers.push(marker);
    }

    searchPinMarkersRef.current = nextMarkers;

    if (nextMarkers.length > 0 && !destination) {
      fitVisibleBounds(map, bounds, {
        padding: { top: 68, bottom: 92, left: 420, right: 64 },
        maxZoom: 15.2,
        pitch: view3DRef.current ? 24 : 0,
        bearing: 0,
        duration: resolveMapRenderConfig(prefsRef.current, isCoarsePointerRef.current)
          .effectiveAnimations
          ? 420
          : 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchPinsKey]);

  if (webglUnavailable) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-100/90 dark:bg-[#1a1d24] text-zinc-600 dark:text-zinc-300 px-6 text-center">
        <MapPinOff className="w-8 h-8 opacity-70" />
        <p className="text-sm font-semibold">{t('Карта недоступна в этом режиме')}</p>
        <p className="text-xs opacity-75">
          {t('Для отображения векторной карты требуется поддержка WebGL.')}
        </p>
      </div>
    );
  }

  return (
    <div data-gesture-ignore="true" className="absolute inset-0 z-0">
      <div
        ref={containerRef}
        className={`w-full h-full ${pickMode ? 'cursor-crosshair' : ''}`}
      />
      <AltRouteCardsOverlay
        map={mapInstance}
        routes={routes}
        selectedRouteIndex={selectedRouteIndex}
        onSelectRouteIndex={onSelectRouteIndex}
        theme={theme}
        enabled={Boolean(destination && routes.length > 1 && !pickMode)}
      />
      <span className="pointer-events-none absolute bottom-[68px] right-3 z-[1] text-[10px] font-medium text-zinc-700/80 dark:text-zinc-300/70 bg-white/65 dark:bg-[#181b22]/60 backdrop-blur-sm px-2 py-0.5 rounded-lg">
        {[
          activePmtiles ? 'PMTiles' : '© OpenFreeMap',
          'OSM',
          ...(routes.some(route=>route.provider==='tomtom') ? ['© TomTom'] : []),
        ].join(' · ')}
      </span>
    </div>
  );
};
