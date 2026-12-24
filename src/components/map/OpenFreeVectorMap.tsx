import React, { useEffect, useRef, useState } from 'react';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  type GeoJSONSource,
  type LayerSpecification,
  type MapMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPinOff } from 'lucide-react';
import { ensureMapLibreWorkerUrl } from '../../utils/maplibreWorker';
import {
  shortestAngleDelta,
  type MapRouteResult,
} from '../../utils/mapRouting';
import {
  buildRouteCumulativeDistances,
  collectVisibleOsmHazards,
  getRouteCorridorTileKeys,
  getSurroundingTileKeys,
  isHazardNearRoute,
  type DynamicCameraTarget,
  type NextTurnArrow,
  type SharpBend,
  type UpcomingSpeedLimitChange,
} from '../../utils/mapNavigation';
import {
  fetchAndCacheOsmTile,
  getCachedOsmTile,
} from '../../utils/osmRoadData';
import {
  CAMERA_ICON_ID,
  CROSSING_ICON_ID,
  PED_CROSSING_ICON_ID,
  ROUTE_CHEVRON_ICON_ID,
  STOP_SIGN_ICON_ID,
  TRAFFIC_SIGNAL_ICON_ID,
  TURN_ARROW_ICON_ID,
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
  fetchLatestRadarFrame,
} from '../../utils/mapWeather';
import {
  OPENFREEMAP_GLYPHS_URL,
  OPENFREEMAP_TILEJSON_URL,
  ensureOfflineMapProtocols,
  wrapMdCacheUrl,
  type ActivePmtilesArchive,
} from '../../utils/offlineMapCache';
import {
  buildGpsTrackGeoJson,
  buildGpsTrackLineGradient,
  type GpsTrackPoint,
} from '../../utils/gpsTrack';
import { t } from '../../utils/i18n';

export interface VectorRouteTarget {
  name: string;
  address?: string;
  lat: number;
  lng: number;
}

export type VectorSearchPinKind = 'fuel' | 'repair' | 'parking' | 'car_wash' | 'tyres' | 'search';

export interface VectorSearchPin {
  id: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  kind?: VectorSearchPinKind;
}

const OPENFREEMAP_TILEJSON = OPENFREEMAP_TILEJSON_URL;
const OPENFREEMAP_GLYPHS = OPENFREEMAP_GLYPHS_URL;

function getThemePalette(theme: 'dark' | 'light') {
  const isDark = theme === 'dark';
  return {
    isDark,
    cBg: isDark ? '#10151f' : '#f2f0eb',
    cLand: isDark ? '#161d2b' : '#eae7e0',
    cPark: isDark ? '#163128' : '#cbe8c4',
    cWater: isDark ? '#112f4c' : '#9fd3f0',
    cBuilding: isDark ? '#263042' : '#dcd9d0',
    cBound: isDark ? '#3a4559' : '#b7b3a8',
    cCasing: isDark ? '#0a0e16' : '#c6c2b8',
    cMinor: isDark ? '#2b3547' : '#ffffff',
    cSecondary: isDark ? '#414f69' : '#fff1c2',
    cMajor: isDark ? '#5c6f94' : '#ffd57a',
    cMotorwayCasing: isDark ? '#173673' : '#d97706',
    cMotorway: isDark ? '#3b82f6' : '#f59e0b',
    cText: isDark ? '#eef2ff' : '#1e2430',
    cTextMuted: isDark ? '#98a6c0' : '#4f596d',
    cHalo: isDark ? '#0d1119' : '#ffffff',
  };
}

function getPoiColorExpr(isDark: boolean): unknown[] {
  return [
    'match',
    ['get', 'class'],
    ['restaurant', 'cafe', 'fast_food', 'bar', 'bakery'],
    isDark ? '#f6b26b' : '#b45309',
    ['hospital', 'doctors', 'dentist', 'pharmacy'],
    isDark ? '#f48fb1' : '#be185d',
    ['park', 'garden', 'zoo', 'camp_site', 'cemetery'],
    isDark ? '#81c784' : '#15803d',
    ['fuel', 'car', 'car_repair', 'parking'],
    isDark ? '#90caf9' : '#1d4ed8',
    ['shop', 'grocery', 'clothing_store', 'electronics', 'mall', 'alcohol_shop', 'supermarket'],
    isDark ? '#a5b4fc' : '#4338ca',
    ['school', 'college', 'university', 'library', 'museum', 'theatre', 'cinema', 'attraction'],
    isDark ? '#ce93d8' : '#7e22ce',
    ['bus', 'rail', 'ferry', 'airport', 'entrance'],
    isDark ? '#4dd0e1' : '#0e7490',
    isDark ? '#b4bccf' : '#475569',
  ];
}

function buildOpenFreeMapStyle(theme: 'dark' | 'light'): StyleSpecification {
  const p = getThemePalette(theme);
  const labelTextExpr = [
    'coalesce',
    ['get', 'name:ru'],
    ['get', 'name:latin'],
    ['get', 'name'],
  ];

  const layers: LayerSpecification[] = [
    {
      id: 'bg',
      type: 'background',
      paint: { 'background-color': p.cBg },
    },
    {
      id: 'landuse-urban',
      type: 'fill',
      source: 'ofm',
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'suburb']]],
      paint: { 'fill-color': p.cLand, 'fill-opacity': 0.72 },
    },
    {
      id: 'landcover-green',
      type: 'fill',
      source: 'ofm',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'wetland']]],
      paint: { 'fill-color': p.cPark, 'fill-opacity': 0.55 },
    },
    {
      id: 'park-fill',
      type: 'fill',
      source: 'ofm',
      'source-layer': 'park',
      paint: { 'fill-color': p.cPark, 'fill-opacity': 0.72 },
    },
    {
      id: 'water-fill',
      type: 'fill',
      source: 'ofm',
      'source-layer': 'water',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'fill-color': p.cWater },
    },
    {
      id: 'waterway-line',
      type: 'line',
      source: 'ofm',
      'source-layer': 'waterway',
      paint: {
        'line-color': p.cWater,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 16, 4],
      },
    },
    {
      id: 'boundary-admin',
      type: 'line',
      source: 'ofm',
      'source-layer': 'boundary',
      filter: ['<=', ['get', 'admin_level'], 4],
      paint: {
        'line-color': p.cBound,
        'line-width': 1,
        'line-dasharray': [3, 2],
      },
    },
    {
      id: 'roads-minor-casing',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track']]],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cCasing,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 1.8, 16, 7.5, 19, 18],
      },
    },
    {
      id: 'roads-secondary-casing',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 9,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary', 'minor_construction']]],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cCasing,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 9, 1.5, 15, 8.5, 19, 22],
      },
    },
    {
      id: 'roads-major-casing',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['in', ['get', 'class'], ['literal', ['primary', 'trunk']]],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cCasing,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 6, 1.5, 15, 10.5, 19, 26],
      },
    },
    {
      id: 'roads-motorway-casing',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['==', ['get', 'class'], 'motorway'],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cMotorwayCasing,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 1.8, 15, 12.5, 19, 30],
      },
    },
    {
      id: 'roads-minor',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track']]],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cMinor,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 1, 16, 5.5, 19, 15],
      },
    },
    {
      id: 'roads-secondary',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 9,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cSecondary,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 9, 0.9, 15, 6.5, 19, 18.5],
      },
    },
    {
      id: 'roads-major',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['in', ['get', 'class'], ['literal', ['primary', 'trunk']]],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cMajor,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 6, 1, 15, 8, 19, 22],
      },
    },
    {
      id: 'roads-motorway',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['==', ['get', 'class'], 'motorway'],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.cMotorway,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 1.2, 15, 9.5, 19, 25],
      },
    },
    {
      id: 'buildings-3d',
      type: 'fill-extrusion',
      source: 'ofm',
      'source-layer': 'building',
      minzoom: 14,
      paint: {
        'fill-extrusion-color': p.cBuilding,
        'fill-extrusion-opacity': p.isDark ? 0.84 : 0.8,
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          14,
          0,
          14.8,
          ['min', ['coalesce', ['get', 'render_height'], 10], 80],
        ],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      },
    },
    {
      id: 'house-numbers',
      type: 'symbol',
      source: 'ofm',
      'source-layer': 'housenumber',
      minzoom: 15.5,
      filter: ['has', 'housenumber'],
      layout: {
        'text-field': ['to-string', ['get', 'housenumber']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 15.5, 9.5, 17.5, 11.5, 19, 13],
        'text-padding': 2,
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': p.cTextMuted,
        'text-halo-color': p.cHalo,
        'text-halo-width': 1.4,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.5, 0, 16, 0.88, 18, 0.96],
      },
    },
    {
      id: 'road-labels',
      type: 'symbol',
      source: 'ofm',
      'source-layer': 'transportation_name',
      minzoom: 13,
      layout: {
        'symbol-placement': 'line',
        'text-field': labelTextExpr as unknown as string,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 17, 13],
        'text-max-angle': 30,
        'symbol-spacing': 260,
      },
      paint: {
        'text-color': p.cText,
        'text-halo-color': p.cHalo,
        'text-halo-width': 1.8,
      },
    },
    {
      id: 'place-suburb',
      type: 'symbol',
      source: 'ofm',
      'source-layer': 'place',
      minzoom: 10,
      maxzoom: 15,
      filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'village']]],
      layout: {
        'text-field': labelTextExpr as unknown as string,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 14, 13.5],
      },
      paint: {
        'text-color': p.cTextMuted,
        'text-halo-color': p.cHalo,
        'text-halo-width': 1.4,
      },
    },
    {
      id: 'place-city',
      type: 'symbol',
      source: 'ofm',
      'source-layer': 'place',
      maxzoom: 13,
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
      layout: {
        'text-field': labelTextExpr as unknown as string,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 10, 15.5],
      },
      paint: {
        'text-color': p.cText,
        'text-halo-color': p.cHalo,
        'text-halo-width': 1.6,
      },
    },
    {
      id: 'poi-labels',
      type: 'symbol',
      source: 'ofm',
      'source-layer': 'poi',
      minzoom: 14,
      filter: ['any', ['has', 'name:ru'], ['has', 'name:latin'], ['has', 'name']],
      layout: {
        'text-field': labelTextExpr as unknown as string,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 16, 11.5, 18, 12.5],
        'text-max-width': 9,
        'text-padding': 4,
        'text-allow-overlap': false,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 100],
      },
      paint: {
        'text-color': getPoiColorExpr(p.isDark) as unknown as string,
        'text-halo-color': p.cHalo,
        'text-halo-width': 1.7,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 0.92, 16, 1],
      },
    },
  ];

  return {
    version: 8,
    sources: {
      ofm: {
        type: 'vector',
        url: wrapMdCacheUrl(OPENFREEMAP_TILEJSON),
      },
    },
    glyphs: wrapMdCacheUrl(OPENFREEMAP_GLYPHS),
    layers,
  };
}

function applyVectorThemeColors(map: MapLibreMap, theme: 'dark' | 'light'): void {
  const p = getThemePalette(theme);
  const set = (
    id: string,
    prop: Parameters<MapLibreMap['setPaintProperty']>[1],
    val: string | number,
  ) => {
    if (map.getLayer(id)) {
      map.setPaintProperty(id, prop, val);
    }
  };
  set('bg', 'background-color', p.cBg);
  set('landuse-urban', 'fill-color', p.cLand);
  set('landcover-green', 'fill-color', p.cPark);
  set('park-fill', 'fill-color', p.cPark);
  set('water-fill', 'fill-color', p.cWater);
  set('waterway-line', 'line-color', p.cWater);
  set('boundary-admin', 'line-color', p.cBound);
  set('roads-minor-casing', 'line-color', p.cCasing);
  set('roads-secondary-casing', 'line-color', p.cCasing);
  set('roads-major-casing', 'line-color', p.cCasing);
  set('roads-motorway-casing', 'line-color', p.cMotorwayCasing);
  set('roads-minor', 'line-color', p.cMinor);
  set('roads-secondary', 'line-color', p.cSecondary);
  set('roads-major', 'line-color', p.cMajor);
  set('roads-motorway', 'line-color', p.cMotorway);
  set('buildings-3d', 'fill-extrusion-color', p.cBuilding);
  set('buildings-3d', 'fill-extrusion-opacity', p.isDark ? 0.84 : 0.8);
  set('house-numbers', 'text-color', p.cTextMuted);
  set('house-numbers', 'text-halo-color', p.cHalo);
  set('ofm-pmtiles-housenumbers', 'text-color', p.cTextMuted);
  set('ofm-pmtiles-housenumbers', 'text-halo-color', p.cHalo);
  set('road-labels', 'text-color', p.cText);
  set('road-labels', 'text-halo-color', p.cHalo);
  set('place-suburb', 'text-color', p.cTextMuted);
  set('place-suburb', 'text-halo-color', p.cHalo);
  set('place-city', 'text-color', p.cText);
  set('place-city', 'text-halo-color', p.cHalo);
  if (map.getLayer('poi-labels')) {
    map.setPaintProperty('poi-labels', 'text-color', getPoiColorExpr(p.isDark) as unknown as string);
    map.setPaintProperty('poi-labels', 'text-halo-color', p.cHalo);
  }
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
      color: isDark ? '#c7d2fe' : '#fffdf7',
      intensity: isEco ? 0.28 : isDark ? 0.48 : 0.62,
      position: [1.3, 215, 36],
    });
  } catch {
    // Ignore on unsupported backends
  }
  try {
    if (isEco) {
      map.setSky({});
    } else {
      map.setSky({
        'sky-color': isDark ? '#0f172a' : '#93c5fd',
        'sky-horizon-blend': isDark ? 0.6 : 0.5,
        'horizon-color': isDark ? '#1e293b' : '#dbeafe',
        'horizon-fog-blend': isDark ? 0.72 : 0.6,
        'fog-color': isDark ? '#181b22' : '#eef1f6',
        'fog-ground-blend': isDark ? 0.55 : 0.45,
      });
    }
  } catch {
    // Ignore on unsupported MapLibre backends
  }
}

function applyBuildingExtrusionMode(
  map: MapLibreMap,
  is3D: boolean,
  showBuildings: boolean,
): void {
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
      14.8,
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
  upcomingLimitSign?: UpcomingSpeedLimitChange | null;
  dynamicCameraTarget?: DynamicCameraTarget | null;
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
  upcomingLimitSign = null,
  dynamicCameraTarget = null,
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
  resetNorthSignal = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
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
  const radarTileUrlRef = useRef<string | null>(null);
  const radarUrlRef = useRef<string | null>(null);
  const gpsTrackRef = useRef<GpsTrackPoint[]>(gpsTrack);
  const bearingChangeRef = useRef(onBearingChange);
  const lastEmittedBearingRef = useRef<number | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [hazardTick, setHazardTick] = useState(0);
  const [radarUrl, setRadarUrl] = useState<string | null>(null);

  radarUrlRef.current = radarUrl;
  gpsTrackRef.current = gpsTrack;
  bearingChangeRef.current = onBearingChange;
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
    return getCameraPaddingForOffset(
      prefsRef.current.markerOffset,
      el?.clientWidth ?? 800,
      el?.clientHeight ?? 500,
    );
  };

  const effectiveLat = snappedPoint ? snappedPoint[0] : activeLat;
  const effectiveLon = snappedPoint ? snappedPoint[1] : activeLon;
  const effectiveHeading =
    snappedHeading !== null && Number.isFinite(snappedHeading) ? snappedHeading : heading;

  const removeRouteLayers = (map: MapLibreMap) => {
    for (const layerId of [
      'ofm-next-turn-arrow',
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
      'ofm-sharp-bends',
      'ofm-route',
      'ofm-route-done',
      'ofm-alt-routes',
    ]) {
      if (map.getSource(srcId)) map.removeSource(srcId);
    }
  };

  const removeRadarLayer = (map: MapLibreMap) => {
    if (map.getLayer('ofm-radar-layer')) map.removeLayer('ofm-radar-layer');
    if (map.getSource('ofm-radar')) map.removeSource('ofm-radar');
    radarTileUrlRef.current = null;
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 12, 5, 16, 12],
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
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1, 12, 3.2, 16, 8.5],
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

    if (!hasLine) {
      const src = map.getSource('ofm-gps-track') as GeoJSONSource | undefined;
      src?.setData(feature);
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
          layout: { 'line-cap': 'round', 'line-join': 'round' },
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
          layout: { 'line-cap': 'round', 'line-join': 'round' },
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
        map.setPaintProperty('ofm-gps-track-casing', 'line-color', isDarkTheme ? '#020617' : '#ffffff');
        map.setPaintProperty('ofm-gps-track-casing', 'line-opacity', isDarkTheme ? 0.56 : 0.72);
      }
      if (map.getLayer('ofm-gps-track-core')) {
        map.setPaintProperty('ofm-gps-track-core', 'line-gradient', gradientExpr as never);
      }
    }
  };

  const syncRadarLayer = (map: MapLibreMap, url: string | null) => {
    if (!styleReadyRef.current) return;
    if (!url || !prefsRef.current.showWeatherRadar) {
      removeRadarLayer(map);
      return;
    }
    if (radarTileUrlRef.current === url && map.getLayer('ofm-radar-layer')) {
      map.setPaintProperty(
        'ofm-radar-layer',
        'raster-opacity',
        themeRef.current === 'dark' ? 0.56 : 0.44,
      );
      return;
    }
    removeRadarLayer(map);
    const beforeId = findRadarBeforeLayerId(map);
    map.addSource('ofm-radar', {
      type: 'raster',
      tiles: [url],
      tileSize: 256,
      maxzoom: 7,
    });
    map.addLayer(
      {
        id: 'ofm-radar-layer',
        type: 'raster',
        source: 'ofm-radar',
        paint: {
          'raster-opacity': themeRef.current === 'dark' ? 0.56 : 0.44,
          'raster-fade-duration': 300,
          'raster-resampling': 'linear',
        },
      },
      beforeId,
    );
    radarTileUrlRef.current = url;
  };

  const syncRouteOverlay = (map: MapLibreMap) => {
    if (!styleReadyRef.current) return;
    if (!destination) {
      removeRouteLayers(map);
      return;
    }

    const activeRoute = routes[selectedRouteIndex] ?? routes[0] ?? null;

    // 1. Alternative routes (drawn underneath active route, clickable!)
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
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 5, 12, 8, 16, 11],
          'line-opacity': 0.58,
        },
      });
      map.addLayer({
        id: 'ofm-alt-routes-core',
        type: 'line',
        source: 'ofm-alt-routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': themeRef.current === 'dark' ? '#64748b' : '#cbd5e1',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 3.2, 12, 5.2, 16, 7.2],
          'line-opacity': 0.88,
        },
      });
    } else {
      const src = map.getSource('ofm-alt-routes') as GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features: altFeatures });
    }

    // 2. Active route (split into traveled vs remaining when snapped)
    let remainingCoords: [number, number][];
    let doneCoords: [number, number][] = [];
    let isDashed = false;

    if (activeRoute && activeRoute.coords.length >= 2) {
      const idx = Math.max(0, Math.min(activeRoute.coords.length - 2, splitSegmentIndex));
      if (snappedPoint && idx > 0) {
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
      remainingCoords = [
        [effectiveLon, effectiveLat],
        [destination.lng, destination.lat],
      ];
      isDashed = true || routeFallbackLine;
    }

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
    } else {
      const src = map.getSource('ofm-route-done') as GeoJSONSource | undefined;
      src?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: doneCoords },
      });
    }

    if (!map.getSource('ofm-route')) {
      map.addSource('ofm-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: remainingCoords },
        },
      });
      map.addLayer({
        id: 'ofm-route-shadow',
        type: 'line',
        source: 'ofm-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#020617',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 11, 12, 16, 16, 22, 19, 26],
          'line-blur': 7,
          'line-opacity': isDashed ? 0.16 : themeRef.current === 'dark' ? 0.42 : 0.24,
          'line-translate': [0, 3],
        },
      });
      map.addLayer({
        id: 'ofm-route-glow',
        type: 'line',
        source: 'ofm-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': themeRef.current === 'dark' ? '#60a5fa' : '#3b82f6',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 10, 12, 15, 16, 21, 19, 25],
          'line-blur': 6,
          'line-opacity': isDashed ? 0.12 : themeRef.current === 'dark' ? 0.42 : 0.2,
        },
      });
      map.addLayer({
        id: 'ofm-route-casing',
        type: 'line',
        source: 'ofm-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': themeRef.current === 'dark' ? '#0b2559' : '#1e3a8a',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 7.2, 12, 10.8, 16, 14.5, 19, 17.5],
          'line-opacity': isDashed ? 0.42 : 0.94,
        },
      });
      map.addLayer({
        id: 'ofm-route-core',
        type: 'line',
        source: 'ofm-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#3b82f6',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 4.4, 12, 6.8, 16, 9.6, 19, 12],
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
          'symbol-placement': 'line',
          'symbol-spacing': 84,
          'icon-image': ROUTE_CHEVRON_ICON_ID,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.48, 15, 0.62, 18, 0.72],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': isDashed ? 0 : 0.92,
        },
      });
    } else {
      const src = map.getSource('ofm-route') as GeoJSONSource | undefined;
      src?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: remainingCoords },
      });
      if (map.getLayer('ofm-route-shadow')) {
        map.setPaintProperty('ofm-route-shadow', 'line-opacity', isDashed ? 0.16 : 0.34);
      }
      if (map.getLayer('ofm-route-glow')) {
        map.setPaintProperty(
          'ofm-route-glow',
          'line-opacity',
          isDashed ? 0.12 : themeRef.current === 'dark' ? 0.38 : 0.22,
        );
      }
      if (map.getLayer('ofm-route-casing')) {
        map.setPaintProperty('ofm-route-casing', 'line-opacity', isDashed ? 0.42 : 0.9);
      }
      if (map.getLayer('ofm-route-core')) {
        map.setPaintProperty('ofm-route-core', 'line-dasharray', isDashed ? [2, 1.5] : undefined);
      }
      if (map.getLayer('ofm-route-chevrons')) {
        map.setPaintProperty('ofm-route-chevrons', 'icon-opacity', isDashed ? 0 : 0.85);
      }
    }

    // 3. Sharp bends warning segments along active route
    const bendFeatures =
      prefsRef.current.showSharpBends && activeRoute && sharpBends.length > 0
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
    } else {
      const src = map.getSource('ofm-sharp-bends') as GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features: bendFeatures });
    }

    // 4. Crisp white arrow placed right on the upcoming turn junction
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
    } else {
      const src = map.getSource('ofm-next-turn-arrow') as GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features: arrowFeatures });
    }

    if (map.getLayer('ofm-gps-track-casing') && map.getLayer('ofm-route-shadow')) {
      map.moveLayer('ofm-gps-track-casing', 'ofm-route-shadow');
    }
    if (map.getLayer('ofm-gps-track-core') && map.getLayer('ofm-route-shadow')) {
      map.moveLayer('ofm-gps-track-core', 'ofm-route-shadow');
    }

    for (const id of [
      'ofm-hazards-road-offroute',
      'ofm-hazards-road-onroute',
      'ofm-hazards-layer',
    ]) {
      if (map.getLayer(id)) map.moveLayer(id);
    }
  };

  const syncHazardLayer = (map: MapLibreMap, centerLat: number, centerLng: number) => {
    if (!styleReadyRef.current) return;
    registerMapHazardIcons(map);
    const enabled = prefsRef.current.showHazards;
    const activeCoords = activeRouteCoordsRef.current;
    const corridorKeys =
      enabled && activeCoords.length >= 2
        ? getRouteCorridorTileKeys(
            activeCoords,
            buildRouteCumulativeDistances(activeCoords),
            0,
            3500,
          )
        : [];
    const hazards = enabled
      ? collectVisibleOsmHazards(centerLat, centerLng, 260, corridorKeys)
      : [];
    const features = hazards.map((hz) => ({
      type: 'Feature' as const,
      properties: {
        kind: hz.kind,
        tier: hz.kind === 'camera' || hz.kind === 'crossing' ? 'primary' : 'road',
        onRoute:
          activeCoords.length >= 2
            ? isHazardNearRoute(hz.lat, hz.lon, activeCoords, 28)
            : false,
        icon:
          hz.kind === 'camera'
            ? CAMERA_ICON_ID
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
    }));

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

    let map: MapLibreMap;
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
        style: buildOpenFreeMapStyle(themeRef.current),
        center: [activeLon, activeLat],
        zoom: view3DRef.current ? 15.4 : 14.2,
        pitch: view3DRef.current ? 52 : 0,
        bearing: initialBearing,
        maxPitch: 65,
        dragRotate: true,
        touchPitch: true,
        fadeDuration: cfg.fadeDurationMs,
        pixelRatio: Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap),
        attributionControl: false,
      });
      const initialPad = getCameraPaddingForOffset(
        prefsRef.current.markerOffset,
        el.clientWidth,
        el.clientHeight,
      );
      if (initialPad.top || initialPad.bottom || initialPad.left || initialPad.right) {
        map.setPadding(initialPad);
      }
    } catch {
      setWebglUnavailable(true);
      return;
    }

    mapRef.current = map;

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
      applyVectorThemeColors(map, themeRef.current);
      applyAtmosphereAndLight(map, themeRef.current, cfg.isEco);
      applyBuildingExtrusionMode(map, view3DRef.current, cfg.effective3dBuildings);
      applyHouseNumbersVisibility(map, prefsRef.current.showHouseNumbers);
      registerMapHazardIcons(map);
      const c = map.getCenter();
      syncHazardLayer(map, c.lat, c.lng);
      syncRouteOverlay(map);
      syncGpsTrackLayer(map, gpsTrackRef.current);
      syncRadarLayer(map, radarUrlRef.current);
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
      if (!styleReadyRef.current || !prefsRef.current.showHazards) return;
      const c = map.getCenter();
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
    map.on('dragstart', onDragStart);
    map.on('rotate', emitBearing);
    map.on('moveend', onMoveEnd);
    map.on('click', onClick);
    emitBearing();
    window.addEventListener('moondrive:osm-cache-updated', onCacheUpdated);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.resize())
        : null;
    ro?.observe(el);

    return () => {
      window.removeEventListener('moondrive:osm-cache-updated', onCacheUpdated);
      ro?.disconnect();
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
    applyVectorThemeColors(map, theme);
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
      map.setPaintProperty('ofm-route-shadow', 'line-opacity', theme === 'dark' ? 0.42 : 0.24);
    }
    if (map.getLayer('ofm-route-casing')) {
      map.setPaintProperty('ofm-route-casing', 'line-color', theme === 'dark' ? '#0b2559' : '#1e3a8a');
    }
    if (map.getLayer('ofm-route-glow')) {
      map.setPaintProperty('ofm-route-glow', 'line-color', theme === 'dark' ? '#60a5fa' : '#3b82f6');
      map.setPaintProperty('ofm-route-glow', 'line-opacity', theme === 'dark' ? 0.42 : 0.2);
    }
    if (map.getLayer('ofm-radar-layer')) {
      map.setPaintProperty('ofm-radar-layer', 'raster-opacity', theme === 'dark' ? 0.56 : 0.44);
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
    map.setPixelRatio(cap);
    if (styleReadyRef.current) {
      applyAtmosphereAndLight(map, theme, renderCfg.isEco);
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
    const duration = renderCfg.effectiveAnimations ? 450 : 0;
    viewTransitionUntilRef.current = Date.now() + (duration ? 500 : 0);
    const nextBearing = view3D && (snappedHeading !== null || (gpsLive && speedKmh > 3)) ? effectiveHeading : 0;
    map.stop();
    map.easeTo({
      ...(followCar ? { center: [effectiveLon, effectiveLat], padding: getFollowPadding() } : {}),
      pitch: view3D ? 52 : 0,
      bearing: nextBearing,
      zoom: view3D ? Math.max(map.getZoom(), 15.4) : Math.min(map.getZoom(), 14.5),
      duration,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view3D]);

  // Smooth car marker position & heading interpolation (supports snap-to-route)
  useEffect(() => {
    const marker = carMarkerRef.current;
    const map = mapRef.current;
    if (!marker || !map) return;

    marker.setLngLat([effectiveLon, effectiveLat]);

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

    if (followCar && Date.now() >= viewTransitionUntilRef.current) {
      const is3D = view3DRef.current;
      const curCenter = map.getCenter();
      const shouldRotate = is3D && (snappedHeading !== null || (gpsLive && speedKmh > 3));
      const targetBearing = shouldRotate ? effectiveHeading : map.getBearing();
      const posDeadzone = speedKmh < 2 ? 0.000045 : 0.000018;
      const posMoved =
        Math.abs(curCenter.lat - effectiveLat) > posDeadzone ||
        Math.abs(curCenter.lng - effectiveLon) > posDeadzone;
      const bearingMoved = Math.abs(shortestAngleDelta(map.getBearing(), targetBearing)) > 1.2;

      const allowAutoZoom =
        Boolean(dynamicCameraTarget) &&
        prefsRef.current.autoZoom &&
        Date.now() >= manualZoomUntilRef.current;
      const targetPitch = dynamicCameraTarget ? dynamicCameraTarget.pitch : is3D ? 52 : 0;
      const pitchMoved = Math.abs(map.getPitch() - targetPitch) > 1.8;
      const zoomMoved =
        allowAutoZoom &&
        dynamicCameraTarget !== null &&
        Math.abs(map.getZoom() - dynamicCameraTarget.zoom) > 0.28;

      if (posMoved || bearingMoved || pitchMoved || zoomMoved) {
        map.easeTo({
          center: [effectiveLon, effectiveLat],
          padding: getFollowPadding(),
          pitch: targetPitch,
          ...(zoomMoved && dynamicCameraTarget ? { zoom: dynamicCameraTarget.zoom } : {}),
          ...(shouldRotate ? { bearing: effectiveHeading } : {}),
          duration: renderCfg.effectiveAnimations ? 480 : 0,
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

  // Recenter trigger (returns cleanly into live driving follow)
  useEffect(() => {
    if (recenterSignal > 0 && mapRef.current) {
      manualZoomUntilRef.current = 0;
      const shouldRotate = view3D && (snappedHeading !== null || (gpsLive && speedKmh > 3));
      const targetPitch = dynamicCameraTarget ? dynamicCameraTarget.pitch : view3D ? 52 : 0;
      const targetZoom =
        dynamicCameraTarget && prefsRef.current.autoZoom
          ? dynamicCameraTarget.zoom
          : destination
            ? view3D ? 16.0 : 15.0
            : view3D ? 15.6 : 14.5;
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
    const duration = renderCfg.effectiveAnimations ? 240 : 0;
    viewTransitionUntilRef.current = Date.now() + (duration ? 280 : 0);
    manualZoomUntilRef.current = Date.now() + 12_000;
    const map = mapRef.current;
    const nextZoom = Math.max(2, Math.min(19.5, map.getZoom() + zoomRequest.delta));
    map.easeTo({ zoom: nextZoom, duration });
  }, [renderCfg.effectiveAnimations, zoomRequest]);

  // Reset map bearing smoothly back to North-up when compass button is tapped
  useEffect(() => {
    if (resetNorthSignal <= 0 || !mapRef.current) return;
    const duration = renderCfg.effectiveAnimations ? 360 : 0;
    viewTransitionUntilRef.current = Date.now() + (duration ? 420 : 0);
    mapRef.current.easeTo({ bearing: 0, duration });
  }, [renderCfg.effectiveAnimations, resetNorthSignal]);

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

    const signHtml = `<div style="width:30px;height:30px;border-radius:9999px;background:#ffffff;border:3.2px solid #e53935;color:#111827;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.42);">${upcomingLimitSign.limitKmh}</div>`;
    if (!limitMarkerRef.current) {
      const el = document.createElement('div');
      el.style.pointerEvents = 'none';
      el.innerHTML = signHtml;
      limitMarkerRef.current = new Marker({ element: el })
        .setLngLat([upcomingLimitSign.point[1], upcomingLimitSign.point[0]])
        .addTo(map);
    } else {
      limitMarkerRef.current.getElement().innerHTML = signHtml;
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

  // Fetch & refresh RainViewer precipitation radar tiles (every 5 min while enabled)
  useEffect(() => {
    if (!preferences.showWeatherRadar) {
      setRadarUrl(null);
      const map = mapRef.current;
      if (map && styleReadyRef.current) {
        removeRadarLayer(map);
      }
      return;
    }

    let cancelled = false;
    const loadFrame = (force: boolean) => {
      void fetchLatestRadarFrame(force).then((frame) => {
        if (cancelled) return;
        setRadarUrl(frame?.tileUrlTemplate ?? null);
      });
    };

    loadFrame(false);
    const interval = setInterval(() => loadFrame(true), 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [preferences.showWeatherRadar]);

  // Sync RainViewer radar raster layer strictly underneath route & label layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncRadarLayer(map, radarUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radarUrl, preferences.showWeatherRadar]);

  // Destination marker & route layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!destination) {
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      removeRouteLayers(map);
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
    map.fitBounds(bounds, {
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
    map.fitBounds(bounds, {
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
      tag.style.background = themeRef.current === 'dark' ? 'rgba(24,27,34,0.9)' : 'rgba(255,255,255,0.92)';
      tag.style.color = themeRef.current === 'dark' ? '#f4f4f5' : '#18181b';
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
      map.fitBounds(bounds, {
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
      <span className="pointer-events-none absolute bottom-[68px] right-3 z-[1] text-[10px] font-medium text-zinc-700/80 dark:text-zinc-300/70 bg-white/65 dark:bg-[#181b22]/60 backdrop-blur-sm px-2 py-0.5 rounded-lg">
        {[
          activePmtiles ? 'PMTiles' : '© OpenFreeMap',
          'OSM',
          ...(preferences.showWeatherRadar && radarUrl ? ['RainViewer'] : []),
        ].join(' · ')}
      </span>
    </div>
  );
};
