import type { LayerSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import {
  OPENFREEMAP_GLYPHS_URL,
  OPENFREEMAP_TILEJSON_URL,
  wrapMdCacheUrl,
} from '../../utils/offlineMapCache';

export function getThemePalette(theme: 'dark' | 'light', premium = false) {
  const isDark = theme === 'dark';
  const classic = {
    isDark,
    cBg: isDark ? '#12161d' : '#f2f1ec',
    cLand: isDark ? '#181d26' : '#e9e7e0',
    cPark: isDark ? '#172b23' : '#c6e5b8',
    cParkLight: isDark ? '#1a3027' : '#d2eac6',
    cWater: isDark ? '#17344f' : '#85c6f2',
    cBuilding: isDark ? '#2b303a' : '#ece8e1',
    cBuildingShadow: isDark ? 'rgba(0, 0, 0, 0.24)' : 'rgba(30, 41, 59, 0.08)',
    cBound: isDark ? '#3a4252' : '#c5c7cc',
    cCasing: isDark ? '#0e1218' : '#d2d6dc',
    cMinorCasing: isDark ? '#141922' : '#d8dce2',
    cMinor: isDark ? '#242b36' : '#ffffff',
    cSecondary: isDark ? '#2f3847' : '#e1e5eb',
    cMajor: isDark ? '#3c475a' : '#c4cad4',
    cMotorwayCasing: isDark ? '#1c2432' : '#96a0ae',
    cMotorway: isDark ? '#4a576d' : '#b2bac6',
    cLaneDash: isDark ? 'rgba(226, 232, 240, 0.34)' : 'rgba(255, 255, 255, 0.9)',
    cLaneDashSoft: isDark ? 'rgba(226, 232, 240, 0.22)' : 'rgba(255, 255, 255, 0.72)',
    cText: isDark ? '#f8fafc' : '#1e293b',
    cTextMuted: isDark ? '#9aa5b5' : '#64748b',
    cHalo: isDark ? '#11161f' : '#ffffff',
  };
  if (!premium) return classic;
  // A quiet, material-like cartographic palette: buildings and roads remain
  // distinguishable without letting the basemap compete with guidance.
  return {
    ...classic,
    cBg: isDark ? '#181F26' : '#E3E8E9',
    cLand: isDark ? '#1F2830' : '#D9DFDF',
    cPark: isDark ? '#263D38' : '#BDD4C4',
    cParkLight: isDark ? '#293B37' : '#C6D9CB',
    cWater: isDark ? '#1D3949' : '#A2C8DA',
    cBuilding: isDark ? '#3D505D' : '#B9C9CE',
    cBuildingShadow: isDark ? 'rgba(7, 12, 19, 0.32)' : 'rgba(42, 61, 72, 0.12)',
    cBound: isDark ? '#53626B' : '#A7B4BA',
    cCasing: isDark ? '#212C35' : '#BCC8CC',
    cMinorCasing: isDark ? '#202930' : '#C5CFD0',
    cMinor: isDark ? '#303A43' : '#EDF1F1',
    cSecondary: isDark ? '#3D4A55' : '#F6F8F7',
    cMajor: isDark ? '#4F5E6B' : '#F9FAF8',
    cMotorwayCasing: isDark ? '#35434F' : '#A9B9C1',
    cMotorway: isDark ? '#697986' : '#FFFFFF',
    cLaneDash: isDark ? 'rgba(195, 214, 226, 0.22)' : 'rgba(92, 118, 134, 0.35)',
    cLaneDashSoft: isDark ? 'rgba(195, 214, 226, 0.12)' : 'rgba(92, 118, 134, 0.2)',
    cText: isDark ? '#DDE7EB' : '#31434D',
    cTextMuted: isDark ? '#A5B5BF' : '#586D75',
    cHalo: isDark ? '#202A32' : '#EAF0F1',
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

export function buildOpenFreeMapStyle(theme: 'dark' | 'light', premium = false): StyleSpecification {
  const p = getThemePalette(theme, premium);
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
      paint: { 'fill-color': p.cParkLight, 'fill-opacity': 0.72 },
    },
    {
      id: 'park-fill',
      type: 'fill',
      source: 'ofm',
      'source-layer': 'park',
      paint: { 'fill-color': p.cPark, 'fill-opacity': 0.85 },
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
        'line-color': p.cMinorCasing,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 3.0, 15, 11.4, 16, 19.2, 19, 46.0],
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
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 9, 2.4, 14, 12.8, 15, 23.0, 16, 35.6, 19, 70.0],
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
        'line-width': [
          'interpolate',
          ['exponential', 1.5],
          ['zoom'],
          6,
          2.2,
          14,
          16.0,
          15,
          31.5,
          16,
          48.0,
          19,
          94.0,
        ],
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
        'line-width': [
          'interpolate',
          ['exponential', 1.5],
          ['zoom'],
          5,
          ['case', ['==', ['get', 'ramp'], 1], 1.2, 2.4],
          14,
          ['case', ['==', ['get', 'ramp'], 1], 10.4, 19.6],
          15,
          ['case', ['==', ['get', 'ramp'], 1], 19.0, 37.0],
          16,
          ['case', ['==', ['get', 'ramp'], 1], 28.4, 56.5],
          19,
          ['case', ['==', ['get', 'ramp'], 1], 54.0, 108.0],
        ],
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
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 1.8, 15, 8.6, 16, 15.2, 19, 40.0],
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
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 9, 1.4, 14, 10.2, 15, 19.4, 16, 31.0, 19, 63.0],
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
        'line-width': [
          'interpolate',
          ['exponential', 1.5],
          ['zoom'],
          6,
          1.4,
          14,
          13.0,
          15,
          27.2,
          16,
          43.0,
          19,
          86.0,
        ],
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
        'line-width': [
          'interpolate',
          ['exponential', 1.5],
          ['zoom'],
          5,
          ['case', ['==', ['get', 'ramp'], 1], 0.9, 1.6],
          14,
          ['case', ['==', ['get', 'ramp'], 1], 8.0, 16.4],
          15,
          ['case', ['==', ['get', 'ramp'], 1], 15.4, 32.5],
          16,
          ['case', ['==', ['get', 'ramp'], 1], 24.0, 51.0],
          19,
          ['case', ['==', ['get', 'ramp'], 1], 47.0, 99.0],
        ],
      },
    },
    {
      id: 'roads-secondary-lane-dash',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 14.8,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'ramp'], 1],
        ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.cLaneDashSoft,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14.8, 1.1, 17, 1.7, 19, 2.4],
        'line-dasharray': [2.8, 3.0],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 14.8, 0, 15.4, 0.76, 18, 0.92],
      },
    },
    {
      id: 'roads-major-lane-dash',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 14.4,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'ramp'], 1],
        ['in', ['get', 'class'], ['literal', ['primary', 'trunk']]],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.cLaneDash,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14.4, 1.15, 16.5, 1.85, 19, 2.6],
        'line-dasharray': [3.0, 2.6],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 14.4, 0, 15.0, 0.85, 18, 0.96],
      },
    },
    {
      id: 'roads-major-lane-dash-left',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 15.4,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'ramp'], 1],
        ['in', ['get', 'class'], ['literal', ['primary', 'trunk']]],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.cLaneDashSoft,
        'line-width': ['interpolate', ['linear'], ['zoom'], 15.4, 1.0, 17.5, 1.55, 19, 2.2],
        'line-offset': ['interpolate', ['exponential', 1.5], ['zoom'], 15.4, -8.6, 16.5, -13.8, 19, -23.0],
        'line-dasharray': [3.0, 2.8],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.4, 0, 16.0, 0.72, 18.5, 0.88],
      },
    },
    {
      id: 'roads-major-lane-dash-right',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 15.4,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'ramp'], 1],
        ['in', ['get', 'class'], ['literal', ['primary', 'trunk']]],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.cLaneDashSoft,
        'line-width': ['interpolate', ['linear'], ['zoom'], 15.4, 1.0, 17.5, 1.55, 19, 2.2],
        'line-offset': ['interpolate', ['exponential', 1.5], ['zoom'], 15.4, 8.6, 16.5, 13.8, 19, 23.0],
        'line-dasharray': [3.0, 2.8],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.4, 0, 16.0, 0.72, 18.5, 0.88],
      },
    },
    {
      id: 'roads-motorway-lane-dash',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 14,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'ramp'], 1],
        ['==', ['get', 'class'], 'motorway'],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.cLaneDash,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.15, 16.5, 2.0, 19, 2.8],
        'line-dasharray': [3.2, 2.5],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.8, 0.88, 18, 0.98],
      },
    },
    {
      id: 'roads-motorway-lane-dash-left',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 15.0,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'ramp'], 1],
        ['==', ['get', 'class'], 'motorway'],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.cLaneDashSoft,
        'line-width': ['interpolate', ['linear'], ['zoom'], 15.0, 1.05, 17, 1.65, 19, 2.3],
        'line-offset': ['interpolate', ['exponential', 1.5], ['zoom'], 15.0, -9.8, 16.5, -16.8, 19, -27.5],
        'line-dasharray': [3.2, 2.6],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, 0, 15.6, 0.76, 18.5, 0.92],
      },
    },
    {
      id: 'roads-motorway-lane-dash-right',
      type: 'line',
      source: 'ofm',
      'source-layer': 'transportation',
      minzoom: 15.0,
      filter: [
        'all',
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'ramp'], 1],
        ['==', ['get', 'class'], 'motorway'],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.cLaneDashSoft,
        'line-width': ['interpolate', ['linear'], ['zoom'], 15.0, 1.05, 17, 1.65, 19, 2.3],
        'line-offset': ['interpolate', ['exponential', 1.5], ['zoom'], 15.0, 9.8, 16.5, 16.8, 19, 27.5],
        'line-dasharray': [3.2, 2.6],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, 0, 15.6, 0.76, 18.5, 0.92],
      },
    },
    {
      id: 'buildings-shadow',
      type: 'fill',
      source: 'ofm',
      'source-layer': 'building',
      minzoom: 14.5,
      paint: {
        'fill-color': p.cBuildingShadow,
        'fill-translate': [2.5, 3],
        'fill-translate-anchor': 'map',
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15, 0.72],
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
        'fill-extrusion-opacity': premium ? 0.94 : p.isDark ? 0.84 : 0.85,
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          14,
          0,
          15,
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
        'text-halo-width': 1.6,
        'text-halo-blur': 0.3,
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
        'text-padding': 3,
        'symbol-spacing': 260,
      },
      paint: {
        'text-color': p.cText,
        'text-halo-color': p.cHalo,
        'text-halo-width': 2.1,
        'text-halo-blur': 0.4,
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
      minzoom: premium ? 15.4 : 14.4,
      filter: premium
        ? ['all', ['any', ['has', 'name:ru'], ['has', 'name:latin'], ['has', 'name']],
            ['in', ['get', 'class'], ['literal', ['fuel', 'parking', 'car_repair', 'hospital', 'pharmacy', 'rail', 'airport', 'attraction']]]]
        : ['any', ['has', 'name:ru'], ['has', 'name:latin'], ['has', 'name']],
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
        'text-color': premium ? p.cTextMuted : getPoiColorExpr(p.isDark) as unknown as string,
        'text-halo-color': p.cHalo,
        'text-halo-width': 2.0,
        'text-halo-blur': 0.35,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 14.4, 0, 15.0, 0.88, 16.5, 1],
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

export function applyVectorThemeColors(map: MapLibreMap, theme: 'dark' | 'light', premium = false): void {
  const p = getThemePalette(theme, premium);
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
  set('landcover-green', 'fill-color', p.cParkLight);
  set('park-fill', 'fill-color', p.cPark);
  set('water-fill', 'fill-color', p.cWater);
  set('waterway-line', 'line-color', p.cWater);
  set('boundary-admin', 'line-color', p.cBound);
  set('roads-minor-casing', 'line-color', p.cMinorCasing);
  set('roads-secondary-casing', 'line-color', p.cCasing);
  set('roads-major-casing', 'line-color', p.cCasing);
  set('roads-motorway-casing', 'line-color', p.cMotorwayCasing);
  set('roads-minor', 'line-color', p.cMinor);
  set('roads-secondary', 'line-color', p.cSecondary);
  set('roads-major', 'line-color', p.cMajor);
  set('roads-motorway', 'line-color', p.cMotorway);
  set('roads-secondary-lane-dash', 'line-color', p.cLaneDashSoft);
  set('roads-major-lane-dash', 'line-color', p.cLaneDash);
  set('roads-major-lane-dash-left', 'line-color', p.cLaneDashSoft);
  set('roads-major-lane-dash-right', 'line-color', p.cLaneDashSoft);
  set('roads-motorway-lane-dash', 'line-color', p.cLaneDash);
  set('roads-motorway-lane-dash-left', 'line-color', p.cLaneDashSoft);
  set('roads-motorway-lane-dash-right', 'line-color', p.cLaneDashSoft);
  set('buildings-shadow', 'fill-color', p.cBuildingShadow);
  set('buildings-3d', 'fill-extrusion-color', p.cBuilding);
  set('buildings-3d', 'fill-extrusion-opacity', premium ? 0.94 : p.isDark ? 0.84 : 0.85);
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
    map.setPaintProperty('poi-labels', 'text-color', premium ? p.cTextMuted : getPoiColorExpr(p.isDark) as unknown as string);
    map.setPaintProperty('poi-labels', 'text-halo-color', p.cHalo);
  }
}
