import type { LayerSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import {
  OPENFREEMAP_GLYPHS_URL,
  OPENFREEMAP_TILEJSON_URL,
  wrapMdCacheUrl,
} from '../../utils/offlineMapCache';

export function getThemePalette(theme: 'dark' | 'light') {
  const isDark = theme === 'dark';
  return {
    isDark,
    cBg: isDark ? '#121212' : '#f6f6f6',
    cLand: isDark ? '#1a1a1a' : '#eeeeee',
    cPark: isDark ? '#1a2821' : '#d8ead0',
    cWater: isDark ? '#162432' : '#a8d3e8',
    cBuilding: isDark ? '#222222' : '#e2e2e2',
    cBound: isDark ? '#363636' : '#c0c0c0',
    cCasing: isDark ? '#0d0d0d' : '#cccccc',
    cMinor: isDark ? '#2b2b2b' : '#ffffff',
    cSecondary: isDark ? '#3b3b3b' : '#fff2c9',
    cMajor: isDark ? '#545454' : '#fed98a',
    cMotorwayCasing: isDark ? '#8f3f27' : '#d46a2e',
    cMotorway: isDark ? '#e8613d' : '#f08a43',
    cText: isDark ? '#ffffff' : '#1a1a1a',
    cTextMuted: isDark ? '#9e9e9e' : '#787878',
    cHalo: isDark ? '#101010' : '#ffffff',
  };
}

export function getPoiColorExpr(isDark: boolean): unknown[] {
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

export function buildOpenFreeMapStyle(theme: 'dark' | 'light'): StyleSpecification {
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
        url: wrapMdCacheUrl(OPENFREEMAP_TILEJSON_URL),
      },
    },
    glyphs: wrapMdCacheUrl(OPENFREEMAP_GLYPHS_URL),
    layers,
  };
}

export function applyVectorThemeColors(map: MapLibreMap, theme: 'dark' | 'light'): void {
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
