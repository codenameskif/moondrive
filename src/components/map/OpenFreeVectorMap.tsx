import React, { useEffect, useRef, useState } from 'react';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  type LayerSpecification,
  type MapMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPinOff } from 'lucide-react';
import { ensureMapLibreWorkerUrl } from '../../utils/maplibreWorker';
import {
  computeMapRoute,
  shortestAngleDelta,
  type MapRouteResult,
} from '../../utils/mapRouting';
import {
  DEFAULT_MAP_PREFERENCES,
  buildCarMarkerMarkup,
  getCameraPaddingForOffset,
  getMarkerPixelSize,
  resolveMapRenderConfig,
  type MapPreferences,
} from '../../utils/mapPreferences';
import { t } from '../../utils/i18n';

export interface VectorRouteTarget {
  name: string;
  address?: string;
  lat: number;
  lng: number;
}

const OPENFREEMAP_TILEJSON = 'https://tiles.openfreemap.org/planet';
const OPENFREEMAP_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

function getThemePalette(theme: 'dark' | 'light') {
  const isDark = theme === 'dark';
  return {
    isDark,
    cBg: isDark ? '#181b22' : '#eef1f6',
    cLand: isDark ? '#1e222b' : '#e5e9f0',
    cPark: isDark ? '#192b24' : '#d5ead2',
    cWater: isDark ? '#172e47' : '#a9d3e2',
    cBuilding: isDark ? '#272c38' : '#d5dce6',
    cBound: isDark ? '#3d4456' : '#b2b9c7',
    cCasing: isDark ? '#11141a' : '#cbd2de',
    cMinor: isDark ? '#2e3442' : '#ffffff',
    cSecondary: isDark ? '#3d4558' : '#fef7dc',
    cMajor: isDark ? '#54607b' : '#f7d88b',
    cMotorwayCasing: isDark ? '#143163' : '#d9822b',
    cMotorway: isDark ? '#3b82f6' : '#f3a64b',
    cText: isDark ? '#e6e9f2' : '#232836',
    cTextMuted: isDark ? '#9aa2b5' : '#535b6e',
    cHalo: isDark ? '#14171e' : '#ffffff',
  };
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
        'fill-extrusion-opacity': p.isDark ? 0.78 : 0.72,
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
        'text-halo-width': 1.5,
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
  ];

  return {
    version: 8,
    sources: {
      ofm: {
        type: 'vector',
        url: OPENFREEMAP_TILEJSON,
      },
    },
    glyphs: OPENFREEMAP_GLYPHS,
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
  set('buildings-3d', 'fill-extrusion-opacity', p.isDark ? 0.78 : 0.72);
  set('road-labels', 'text-color', p.cText);
  set('road-labels', 'text-halo-color', p.cHalo);
  set('place-suburb', 'text-color', p.cTextMuted);
  set('place-suburb', 'text-halo-color', p.cHalo);
  set('place-city', 'text-color', p.cText);
  set('place-city', 'text-halo-color', p.cHalo);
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
  pickMode: boolean;
  preferences?: MapPreferences;
  onPickLocation?: (lat: number, lng: number) => void;
  onRouteResult?: (route: MapRouteResult | null) => void;
  onRouteError?: (err: string | null) => void;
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
  pickMode,
  preferences = DEFAULT_MAP_PREFERENCES,
  onPickLocation,
  onRouteResult,
  onRouteError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const carMarkerRef = useRef<Marker | null>(null);
  const carMarkerElRef = useRef<HTMLDivElement | null>(null);
  const destMarkerRef = useRef<Marker | null>(null);
  const themeRef = useRef(theme);
  const view3DRef = useRef(view3D);
  const prefsRef = useRef(preferences);
  const isCoarsePointerRef = useRef(false);
  const firstViewRenderRef = useRef(true);
  const firstOffsetRenderRef = useRef(true);
  const viewTransitionUntilRef = useRef(0);
  const carHeadingCurRef = useRef(heading);
  const carHeadingTargetRef = useRef(heading);
  const carHeadingRafRef = useRef<number | null>(null);
  const carHeadingLastTsRef = useRef<number | null>(null);
  const styleReadyRef = useRef(false);
  const pickRef = useRef({ pickMode, onPickLocation });
  const userDragRef = useRef(onUserDrag);
  const routeCbRef = useRef({ onRouteResult, onRouteError });
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  pickRef.current = { pickMode, onPickLocation };
  userDragRef.current = onUserDrag;
  routeCbRef.current = { onRouteResult, onRouteError };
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

  const applyRouteLayers = (map: MapLibreMap, coords: [number, number][], dashed: boolean) => {
    if (map.getLayer('ofm-route-core')) map.removeLayer('ofm-route-core');
    if (map.getLayer('ofm-route-casing')) map.removeLayer('ofm-route-casing');
    if (map.getSource('ofm-route')) map.removeSource('ofm-route');
    map.addSource('ofm-route', {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      },
    });
    map.addLayer({
      id: 'ofm-route-casing',
      type: 'line',
      source: 'ofm-route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#102b6b',
        'line-width': 9,
        'line-opacity': dashed ? 0.45 : 0.85,
      },
    });
    map.addLayer({
      id: 'ofm-route-core',
      type: 'line',
      source: 'ofm-route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#3b82f6',
        'line-width': 5.2,
        ...(dashed ? { 'line-dasharray': [2, 1.5] } : {}),
      },
    });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let map: MapLibreMap;
    try {
      ensureMapLibreWorkerUrl();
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
      initialCfg.effectiveBeam,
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
      applyBuildingExtrusionMode(map, view3DRef.current, cfg.effective3dBuildings);
    };
    const onDragStart = () => userDragRef.current();
    const onClick = (e: MapMouseEvent) => {
      if (pickRef.current.pickMode && pickRef.current.onPickLocation) {
        pickRef.current.onPickLocation(e.lngLat.lat, e.lngLat.lng);
      }
    };

    map.on('style.load', onStyleLoad);
    map.on('dragstart', onDragStart);
    map.on('click', onClick);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.resize())
        : null;
    ro?.observe(el);

    return () => {
      ro?.disconnect();
      if (carHeadingRafRef.current !== null) {
        cancelAnimationFrame(carHeadingRafRef.current);
        carHeadingRafRef.current = null;
      }
      carHeadingLastTsRef.current = null;
      styleReadyRef.current = false;
      destMarkerRef.current?.remove();
      carMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      carMarkerRef.current = null;
      carMarkerElRef.current = null;
      destMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Instant 0ms Night/Day recolor with zero tile teardown
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    applyVectorThemeColors(map, theme);
  }, [theme]);

  // Live car marker customization (style, size, glow, beam, theme)
  useEffect(() => {
    const el = carMarkerElRef.current;
    if (!el) return;
    const px = getMarkerPixelSize(preferences.markerSize);
    el.style.width = `${px}px`;
    el.style.height = `${px}px`;
    el.innerHTML = buildCarMarkerMarkup(
      preferences.markerStyle,
      px,
      renderCfg.effectiveGlow,
      renderCfg.effectiveBeam,
      theme === 'dark',
    );
  }, [
    preferences.markerStyle,
    preferences.markerSize,
    renderCfg.effectiveGlow,
    renderCfg.effectiveBeam,
    theme,
  ]);

  // Live performance mode & 3D buildings update
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const cap = Math.min(window.devicePixelRatio || 1, renderCfg.pixelRatioCap);
    map.setPixelRatio(cap);
    if (styleReadyRef.current) {
      applyBuildingExtrusionMode(map, view3D, renderCfg.effective3dBuildings);
    }
  }, [renderCfg.effective3dBuildings, renderCfg.pixelRatioCap, view3D]);

  // Live camera marker offset padding
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (firstOffsetRenderRef.current) {
      firstOffsetRenderRef.current = false;
      return;
    }
    const pad = getFollowPadding();
    if (!followCar || destination) {
      map.setPadding(pad);
      return;
    }
    const duration = renderCfg.effectiveAnimations ? 320 : 0;
    map.easeTo({
      center: [activeLon, activeLat],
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
    const nextBearing = view3D && gpsLive && speedKmh > 3 ? heading : 0;
    map.stop();
    map.easeTo({
      ...(followCar && !destination ? { center: [activeLon, activeLat], padding: getFollowPadding() } : {}),
      pitch: view3D ? 52 : 0,
      bearing: nextBearing,
      zoom: view3D ? Math.max(map.getZoom(), 15.4) : Math.min(map.getZoom(), 14.5),
      duration,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view3D]);

  // Smooth car marker position & heading interpolation
  useEffect(() => {
    const marker = carMarkerRef.current;
    const map = mapRef.current;
    if (!marker || !map) return;

    marker.setLngLat([activeLon, activeLat]);

    const delta = shortestAngleDelta(carHeadingCurRef.current, heading);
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

    if (followCar && !destination && Date.now() >= viewTransitionUntilRef.current) {
      const is3D = view3DRef.current;
      const curCenter = map.getCenter();
      const targetBearing = is3D && gpsLive && speedKmh > 3 ? heading : map.getBearing();
      const posDeadzone = speedKmh < 2 ? 0.000045 : 0.000018;
      const posMoved =
        Math.abs(curCenter.lat - activeLat) > posDeadzone ||
        Math.abs(curCenter.lng - activeLon) > posDeadzone;
      const bearingMoved = Math.abs(shortestAngleDelta(map.getBearing(), targetBearing)) > 1.2;
      if (posMoved || bearingMoved) {
        map.easeTo({
          center: [activeLon, activeLat],
          padding: getFollowPadding(),
          pitch: is3D ? 52 : 0,
          ...(is3D && gpsLive && speedKmh > 3 ? { bearing: heading } : {}),
          duration: renderCfg.effectiveAnimations ? 380 : 0,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLat, activeLon, heading, speedKmh, gpsLive, followCar, destination, renderCfg.effectiveAnimations]);

  // Recenter trigger
  useEffect(() => {
    if (recenterSignal > 0 && mapRef.current) {
      mapRef.current.easeTo({
        center: [activeLon, activeLat],
        padding: getFollowPadding(),
        zoom: view3D ? 15.6 : 14.5,
        pitch: view3D ? 52 : 0,
        bearing: view3D && gpsLive && speedKmh > 3 ? heading : 0,
        duration: renderCfg.effectiveAnimations ? 420 : 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  // Explicit +/- zoom buttons
  useEffect(() => {
    if (!zoomRequest || !mapRef.current) return;
    const duration = renderCfg.effectiveAnimations ? 240 : 0;
    viewTransitionUntilRef.current = Date.now() + (duration ? 280 : 0);
    const map = mapRef.current;
    const nextZoom = Math.max(2, Math.min(19.5, map.getZoom() + zoomRequest.delta));
    map.easeTo({ zoom: nextZoom, duration });
  }, [renderCfg.effectiveAnimations, zoomRequest]);

  // Destination marker & OSRM route
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const cleanupRoute = () => {
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      if (map.getLayer('ofm-route-core')) map.removeLayer('ofm-route-core');
      if (map.getLayer('ofm-route-casing')) map.removeLayer('ofm-route-casing');
      if (map.getSource('ofm-route')) map.removeSource('ofm-route');
    };

    if (!destination) {
      cleanupRoute();
      routeCbRef.current.onRouteResult?.(null);
      routeCbRef.current.onRouteError?.(null);
      return;
    }

    routeCbRef.current.onRouteError?.(null);
    cleanupRoute();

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

    const setRouteLine = (coords: [number, number][], dashed: boolean) => {
      const draw = () => {
        if (!mapRef.current) return;
        applyRouteLayers(mapRef.current, coords, dashed);
      };
      if (styleReadyRef.current) draw();
      else map.once('style.load', draw);
    };

    setRouteLine(
      [
        [activeLon, activeLat],
        [destination.lng, destination.lat],
      ],
      true,
    );

    const getFitDuration = (ms: number) =>
      resolveMapRenderConfig(prefsRef.current, isCoarsePointerRef.current).effectiveAnimations
        ? ms
        : 0;
    const bounds = new LngLatBounds([activeLon, activeLat], [activeLon, activeLat]);
    bounds.extend([destination.lng, destination.lat]);
    map.fitBounds(bounds, {
      padding: 84,
      pitch: view3DRef.current ? 34 : 0,
      duration: getFitDuration(420),
    });

    let cancelled = false;
    computeMapRoute(activeLat, activeLon, destination.lat, destination.lng).then((res) => {
      if (cancelled) return;
      if (!res) {
        routeCbRef.current.onRouteError?.(t('Маршрут по прямой (нет связи с сервером)'));
        return;
      }
      routeCbRef.current.onRouteError?.(null);
      const routeCoords = res.coords.map(([la, lo]): [number, number] => [lo, la]);
      setRouteLine(routeCoords, false);
      const routeBounds = new LngLatBounds(routeCoords[0], routeCoords[0]);
      for (const pt of routeCoords) routeBounds.extend(pt);
      mapRef.current?.fitBounds(routeBounds, {
        padding: 84,
        pitch: view3DRef.current ? 34 : 0,
        duration: getFitDuration(450),
      });
      routeCbRef.current.onRouteResult?.(res);
    });

    return () => {
      cancelled = true;
      cleanupRoute();
      routeCbRef.current.onRouteError?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination]);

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
        © OpenFreeMap · OSM
      </span>
    </div>
  );
};
