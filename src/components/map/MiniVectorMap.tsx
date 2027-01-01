import { workspaceMapStyle, addWorkspaceBadges } from './workspaceMap';
import { fitVisibleBounds } from './fitVisibleBounds';
import React, { useEffect, useRef, useState } from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  buildGpsTrackGeoJson,
  buildGpsTrackLineGradient,
  type GpsTrackPoint,
} from '../../utils/gpsTrack';
import { ensureMapLibreWorkerUrl } from '../../utils/maplibreWorker';
import { ensureOfflineMapProtocols } from '../../utils/offlineMapCache';
import { applyVectorThemeColors, buildOpenFreeMapStyle } from './openFreeMapStyle';

export interface MiniVectorRouteDestination {
  name: string;
  lat: number;
  lng: number;
}

export interface MiniVectorMapProps {
  onUnavailable?: () => void;
  pixelRatioCap?: number;
  lat: number;
  lon: number;
  zoom: number;
  forward?: boolean;
  workspace?:boolean;
  heading: number | null;
  isDark: boolean;
  hasFix?: boolean;
  trackPoints?: GpsTrackPoint[];
  destination?: MiniVectorRouteDestination | null;
  routeCoords?: [number, number][]; // [lat, lng]
  snappedPoint?: [number, number] | null; // [lat, lng]
  splitSegmentIndex?: number;
}

export const MiniVectorMap: React.FC<MiniVectorMapProps> = ({
  lat,
  lon,
  forward=false, workspace=false,
  zoom,
  heading,
  isDark,
  hasFix = false,
  trackPoints = [],
  destination = null,
  routeCoords = [],
  snappedPoint = null,
  splitSegmentIndex = 0,
  onUnavailable,
  pixelRatioCap = 2,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const destMarkerRef = useRef<Marker | null>(null);
  const originMarkerRef = useRef<Marker | null>(null);
  const styleReadyRef = useRef(false);
  const isDarkRef = useRef(isDark);
  const hasFixRef = useRef(hasFix);
  const trackPointsRef = useRef(trackPoints);
  const routeStateRef = useRef({
    lat,
    lon,
    destination,
    routeCoords,
    snappedPoint,
    splitSegmentIndex,
  });
  const [unavailable, setUnavailable] = useState(false);

  isDarkRef.current = isDark;
  hasFixRef.current = hasFix;
  trackPointsRef.current = trackPoints;
  routeStateRef.current = {
    lat,
    lon,
    destination,
    routeCoords,
    snappedPoint,
    splitSegmentIndex,
  };

  const removeRouteLayers = (map: MapLibreMap) => {
    for (const layerId of [
      'ofm-mini-route-core',
      'ofm-mini-route-casing',
      'ofm-mini-route-glow',
      'ofm-mini-route-shadow',
      'ofm-mini-route-done-core',
    ]) {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    }
    for (const srcId of ['ofm-mini-route', 'ofm-mini-route-done']) {
      if (map.getSource(srcId)) map.removeSource(srcId);
    }
  };

  const syncRouteOverlay = (map: MapLibreMap) => {
    if (!styleReadyRef.current) return;
    const {
      lat: curLat,
      lon: curLon,
      destination: dest,
      routeCoords: coords,
      snappedPoint: snapped,
      splitSegmentIndex: splitIdx,
    } = routeStateRef.current;

    if (!dest && coords.length < 2) {
      removeRouteLayers(map);
      return;
    }

    const dark = isDarkRef.current;
    let remainingCoords: [number, number][];
    let doneCoords: [number, number][] = [];
    let isDashed = false;

    if (coords.length >= 2) {
      const idx = Math.max(0, Math.min(coords.length - 2, splitIdx));
      if (snapped && idx > 0) {
        doneCoords = [
          ...coords.slice(0, idx + 1).map(([la, lo]): [number, number] => [lo, la]),
          [snapped[1], snapped[0]],
        ];
        remainingCoords = [
          [snapped[1], snapped[0]],
          ...coords.slice(idx + 1).map(([la, lo]): [number, number] => [lo, la]),
        ];
      } else {
        remainingCoords = coords.map(([la, lo]): [number, number] => [lo, la]);
      }
    } else if (dest) {
      remainingCoords = [
        [curLon, curLat],
        [dest.lng, dest.lat],
      ];
      isDashed = true;
    } else {
      removeRouteLayers(map);
      return;
    }

    if (!map.getSource('ofm-mini-route-done')) {
      map.addSource('ofm-mini-route-done', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: doneCoords },
        },
      });
      map.addLayer({
        id: 'ofm-mini-route-done-core',
        type: 'line',
        source: 'ofm-mini-route-done',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': dark ? '#475569' : '#94a3b8',
          'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 2.5, 12, 4, 16, 5.5],
          'line-opacity': 0.65,
        },
      });
    } else {
      const src = map.getSource('ofm-mini-route-done') as GeoJSONSource | undefined;
      src?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: doneCoords },
      });
      if (map.getLayer('ofm-mini-route-done-core')) {
        map.setPaintProperty('ofm-mini-route-done-core', 'line-color', dark ? '#475569' : '#94a3b8');
      }
    }

    if (!map.getSource('ofm-mini-route')) {
      map.addSource('ofm-mini-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: remainingCoords },
        },
      });
      map.addLayer({
        id: 'ofm-mini-route-shadow',
        type: 'line',
        source: 'ofm-mini-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#0f172a',
          'line-width': workspace ? ['interpolate', ['exponential', 1.3], ['zoom'], 8, 11, 12, 17, 16, 23] : ['interpolate', ['exponential', 1.3], ['zoom'], 8, 9.5, 12, 14, 16, 19.5],
          'line-blur': 6,
          'line-opacity': isDashed ? 0.16 : dark ? 0.5 : 0.28,
        },
      });
      map.addLayer({
        id: 'ofm-mini-route-glow',
        type: 'line',
        source: 'ofm-mini-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': workspace?'#26dafa':dark ? '#60a5fa' : '#2563eb',
          'line-width': workspace ? ['interpolate', ['exponential', 1.3], ['zoom'], 8, 10, 12, 16, 16, 22] : ['interpolate', ['exponential', 1.3], ['zoom'], 8, 8.8, 12, 13.5, 16, 18.5],
          'line-blur': 4.5,
          'line-opacity': isDashed ? 0.14 : dark ? 0.46 : 0.24,
        },
      });
      map.addLayer({
        id: 'ofm-mini-route-casing',
        type: 'line',
        source: 'ofm-mini-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': workspace?'#04c0e6':dark ? '#0a2159' : '#1e3a8a',
          'line-width': workspace ? ['interpolate', ['exponential', 1.3], ['zoom'], 8, 8, 12, 12, 16, 16] : ['interpolate', ['exponential', 1.3], ['zoom'], 8, 6.4, 12, 9.6, 16, 13.2],
          'line-opacity': isDashed ? 0.48 : 0.96,
        },
      });
      map.addLayer({
        id: 'ofm-mini-route-core',
        type: 'line',
        source: 'ofm-mini-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': workspace?'#ecffff':dark ? '#3b82f6' : '#2563eb',
          'line-width': workspace ? ['interpolate', ['linear'], ['zoom'], 8, 2.5, 15, 4.5, 19, 5.5] : ['interpolate', ['exponential', 1.3], ['zoom'], 8, 4.0, 12, 6.2, 16, 8.8],
          ...(isDashed ? { 'line-dasharray': [2, 1.5] } : {}),
        },
      });
    } else {
      const src = map.getSource('ofm-mini-route') as GeoJSONSource | undefined;
      src?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: remainingCoords },
      });
      if (map.getLayer('ofm-mini-route-shadow')) {
        map.setPaintProperty('ofm-mini-route-shadow', 'line-opacity', isDashed ? 0.16 : dark ? 0.5 : 0.28);
      }
      if (map.getLayer('ofm-mini-route-glow')) {
        map.setPaintProperty('ofm-mini-route-glow', 'line-color', workspace?'#26dafa':dark ? '#60a5fa' : '#2563eb');
        map.setPaintProperty(
          'ofm-mini-route-glow',
          'line-opacity',
          isDashed ? 0.14 : dark ? 0.46 : 0.24,
        );
      }
      if (map.getLayer('ofm-mini-route-casing')) {
        map.setPaintProperty('ofm-mini-route-casing', 'line-color', workspace?'#04c0e6':dark ? '#0a2159' : '#1e3a8a');
        map.setPaintProperty('ofm-mini-route-casing', 'line-opacity', isDashed ? 0.48 : 0.96);
      }
      if (map.getLayer('ofm-mini-route-core')) {
        map.setPaintProperty('ofm-mini-route-core', 'line-color', workspace?'#ecffff':dark ? '#3b82f6' : '#2563eb');
        map.setPaintProperty('ofm-mini-route-core', 'line-dasharray', isDashed ? [2, 1.5] : undefined);
      }
    }

    if (map.getLayer('ofm-mini-gps-track-casing') && map.getLayer('ofm-mini-route-shadow')) {
      map.moveLayer('ofm-mini-gps-track-casing', 'ofm-mini-route-shadow');
    }
    if (map.getLayer('ofm-mini-gps-track-core') && map.getLayer('ofm-mini-route-shadow')) {
      map.moveLayer('ofm-mini-gps-track-core', 'ofm-mini-route-shadow');
    }
  };

  const syncTrack = (map: MapLibreMap, points: GpsTrackPoint[], dark: boolean) => {
    if (!styleReadyRef.current) return;
    const feature = buildGpsTrackGeoJson(points);
    const hasLine = feature.geometry.coordinates.length >= 2;
    if (!hasLine) {
      const src = map.getSource('ofm-mini-gps-track') as GeoJSONSource | undefined;
      src?.setData(feature);
      return;
    }

    const gradient = buildGpsTrackLineGradient(points, dark);
    const beforeId = map.getLayer('ofm-mini-route-shadow') ? 'ofm-mini-route-shadow' : undefined;

    if (!map.getSource('ofm-mini-gps-track')) {
      map.addSource('ofm-mini-gps-track', {
        type: 'geojson',
        lineMetrics: true,
        data: feature,
      });
      map.addLayer(
        {
          id: 'ofm-mini-gps-track-casing',
          type: 'line',
          source: 'ofm-mini-gps-track',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': dark ? '#020617' : '#ffffff',
            'line-width': 6,
            'line-opacity': 0.8,
          },
        },
        beforeId,
      );
      map.addLayer(
        {
          id: 'ofm-mini-gps-track-core',
          type: 'line',
          source: 'ofm-mini-gps-track',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-width': 3.5,
            'line-opacity': 0.94,
            'line-gradient': gradient as never,
          },
        },
        beforeId,
      );
    } else {
      const src = map.getSource('ofm-mini-gps-track') as GeoJSONSource | undefined;
      src?.setData(feature);
      if (map.getLayer('ofm-mini-gps-track-casing')) {
        map.setPaintProperty('ofm-mini-gps-track-casing', 'line-color', dark ? '#020617' : '#ffffff');
      }
      if (map.getLayer('ofm-mini-gps-track-core')) {
        map.setPaintProperty('ofm-mini-gps-track-core', 'line-gradient', gradient as never);
      }
    }
  };

  const syncMarkers = (map: MapLibreMap) => {
    const { lat: curLat, lon: curLon, destination: dest, routeCoords: coords } = routeStateRef.current;

    if (!dest) {
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
    } else if (!destMarkerRef.current) {
      const pinEl = document.createElement('div');
      pinEl.style.width = '16px';
      pinEl.style.height = '16px';
      pinEl.style.borderRadius = '9999px';
      pinEl.style.background = '#ef4444';
      pinEl.style.border = '2px solid #ffffff';
      pinEl.style.boxShadow = '0 2px 8px rgba(0,0,0,0.45)';
      pinEl.style.pointerEvents = 'none';
      destMarkerRef.current = new Marker({ element: pinEl })
        .setLngLat([dest.lng, dest.lat])
        .addTo(map);
    } else {
      destMarkerRef.current.setLngLat([dest.lng, dest.lat]);
    }

    // Show route-origin marker when viewing route overview without a live GPS fix
    const showOverviewOrigin = !hasFixRef.current && Boolean(dest || coords.length >= 2);
    if (!showOverviewOrigin) {
      originMarkerRef.current?.remove();
      originMarkerRef.current = null;
    } else {
      const originLat = coords.length >= 2 ? coords[0][0] : curLat;
      const originLon = coords.length >= 2 ? coords[0][1] : curLon;
      if (!originMarkerRef.current) {
        const dotEl = document.createElement('div');
        dotEl.style.width = '14px';
        dotEl.style.height = '14px';
        dotEl.style.borderRadius = '9999px';
        dotEl.style.background = '#3b82f6';
        dotEl.style.border = '2px solid #ffffff';
        dotEl.style.boxShadow = '0 2px 8px rgba(0,0,0,0.45)';
        dotEl.style.pointerEvents = 'none';
        originMarkerRef.current = new Marker({ element: dotEl })
          .setLngLat([originLon, originLat])
          .addTo(map);
      } else {
        originMarkerRef.current.setLngLat([originLon, originLat]);
      }
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let map: MapLibreMap;
    try {
      ensureMapLibreWorkerUrl();
      ensureOfflineMapProtocols();
      map = new MapLibreMap({
        container: el,
        style: workspace ? workspaceMapStyle(isDarkRef.current) : buildOpenFreeMapStyle(isDarkRef.current ? 'dark' : 'light'),
        center: [lon, lat],
        zoom,
        pitch: 0,
        bearing: heading ?? 0,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        pixelRatio: Math.min(window.devicePixelRatio || 1, pixelRatioCap),
        maxTileCacheZoomLevels: 2,
        maxTileCacheSize: 32,
      });
    } catch {
      setUnavailable(true);
      onUnavailable?.();
      return;
    }

    mapRef.current = map;

    const onStyleLoad = () => {
      styleReadyRef.current = true;
      applyVectorThemeColors(map, isDarkRef.current ? 'dark' : 'light', workspace);
      if (workspace) addWorkspaceBadges(map);
      if (map.getLayer('buildings-3d')) {
        map.setPaintProperty('buildings-3d', 'fill-extrusion-height', 0);
        map.setPaintProperty('buildings-3d', 'fill-extrusion-base', 0);
      }
      syncRouteOverlay(map);
      syncTrack(map, trackPointsRef.current, isDarkRef.current);
      syncMarkers(map);
    };

    const onWebglContextLost = () => {
      setUnavailable(true);
      onUnavailable?.();
    };

    // A WebGL canvas can initialise successfully even if the vector source never arrives.
    // Ignore sprite/glyph errors and isolated missing tiles when the basemap has loaded.
    let hasBaseTile = false;
    let failedBase: number | undefined;
    if (workspace) {
      map.on('sourcedata', event => {
        if (event.sourceId === 'ofm' && event.tile && event.sourceDataType === 'content') {
          hasBaseTile = true;
          clearTimeout(failedBase);
        }
      });
      map.on('error', event => {
        if (hasBaseTile || failedBase !== undefined || !('sourceId' in event) || event.sourceId !== 'ofm') return;
        failedBase = window.setTimeout(() => {
          if (!hasBaseTile && mapRef.current === map) onUnavailable?.();
        }, 3500);
      });
    }
    map.on('style.load', onStyleLoad);
    map.on('webglcontextlost', onWebglContextLost);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.resize())
        : null;
    ro?.observe(el);

    return () => {
      clearTimeout(failedBase);
      ro?.disconnect();
      styleReadyRef.current = false;
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      originMarkerRef.current?.remove();
      originMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    applyVectorThemeColors(map, isDark ? 'dark' : 'light', workspace);
    syncRouteOverlay(map);
    syncTrack(map, trackPointsRef.current, isDark);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDark]);

  // Sync active route overlay, destination marker & camera framing
  const destKey = destination ? `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}` : '';
  const routeLenKey = `${routeCoords.length}:${routeCoords[0]?.[0]?.toFixed(4) ?? ''}:${routeCoords[routeCoords.length - 1]?.[0]?.toFixed(4) ?? ''}`;
  const effectiveLat = snappedPoint ? snappedPoint[0] : lat;
  const effectiveLon = snappedPoint ? snappedPoint[1] : lon;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    syncMarkers(map);
    if (styleReadyRef.current) {
      syncRouteOverlay(map);
    }

    const hasActiveRoute = Boolean(destination || routeCoords.length >= 2);
    if (!hasFix && hasActiveRoute) {
      const bounds = new LngLatBounds([lon, lat], [lon, lat]);
      if (destination) bounds.extend([destination.lng, destination.lat]);
      for (const [la, lo] of routeCoords) bounds.extend([lo, la]);
      fitVisibleBounds(map, bounds, {
        padding: { top: 44, bottom: 44, left: 26, right: 26 },
        maxZoom: 14.5,
        bearing: 0,
        duration: 320,
      });
      return;
    }

    map.easeTo({
      center: [effectiveLon, effectiveLat],
      offset:[0,forward?map.getContainer().clientHeight*.17:0],
      zoom,
      bearing: heading ?? 0,
      duration: 350,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    forward,
    effectiveLat,
    effectiveLon,
    lat,
    lon,
    zoom,
    heading,
    hasFix,
    destKey,
    routeLenKey,
    splitSegmentIndex,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncTrack(map, trackPoints, isDarkRef.current);
  }, [trackPoints]);

  if (unavailable) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
    />
  );
};

export default MiniVectorMap;
