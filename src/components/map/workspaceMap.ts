import type { Map as MapLibreMap, SymbolLayerSpecification } from 'maplibre-gl';
import { buildOpenFreeMapStyle } from './openFreeMapStyle';

// Keep the full-screen navigator and classic mini-map independent of Workspace.
const badges = {
  fuel: ['#ffbf58', 'M6 17V6h8v11M5 17h10M7 11h6M14 12h2v3q0 3 2 1V9l-2-2'],
  parking: ['#85ceff', 'M9 18V6h4a3.5 3.5 0 0 1 0 7H9'],
  cafe: ['#ffc270', 'M5 9h12v4q0 4-6 4t-6-4ZM17 10q6 1 0 4M9 5v1M13 5v1'],
  care: ['#ff9399', 'M12 6v12M6 12h12'],
  park: ['#72e3b0', 'M12 19v-5M12 5l-6 10h12Z'],
  landmark: ['#aaaeff', 'M5 9l7-4 7 4ZM7 12v4M12 12v4M17 12v4M5 19h14'],
} as const;
const groups = {
  fuel: ['fuel', 'charging_station'],
  parking: ['parking'],
  cafe: ['cafe', 'restaurant', 'fast_food'],
  care: ['hospital', 'pharmacy'],
  park: ['park', 'garden'],
  landmark: ['attraction', 'museum', 'airport', 'rail'],
} as const;

export function workspaceMapStyle(dark: boolean) {
  const style = buildOpenFreeMapStyle(dark ? 'dark' : 'light', true);
  for (const layer of style.layers) {
    if (layer.type !== 'symbol') continue;
    if (layer.id === 'road-labels') {
      layer.layout = {
        ...layer.layout,
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 12, 17, 16],
        'symbol-spacing': 325,
        'text-padding': 5,
      };
    }
    if (layer.id === 'poi-labels') {
      layer.minzoom = 14.5;
      layer.filter = [
        'all',
        ['any', ['has', 'name'], ['has', 'name:ru'], ['has', 'name:latin']],
        ['in', ['get', 'class'], ['literal', Object.values(groups).flat()]],
      ];
      layer.layout = { ...layer.layout, 'text-size': 13, 'text-padding': 10, 'text-max-width': 8 };
    }
  }
  return style;
}

// Emit a single symbol per feature so MapLibre handles icon/label collisions together.
export function addWorkspaceBadges(map: MapLibreMap) {
  if (!map.getLayer('poi-labels') || typeof Path2D === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.height = canvas.width = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(2, 2);
  ctx.lineCap = ctx.lineJoin = 'round';
  const keys = Object.keys(badges) as (keyof typeof badges)[];
  for (const key of keys) {
    const id = 'ws-' + key;
    if (map.hasImage(id)) continue;
    const [color, path] = badges[key];
    ctx.clearRect(0, 0, 24, 24);
    ctx.beginPath();
    ctx.arc(12, 12, 11, 0, 2 * Math.PI);
    ctx.fillStyle = '#152331';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.lineWidth = 1.7;
    ctx.stroke(new Path2D(path));
    map.addImage(id, ctx.getImageData(0, 0, 48, 48), { pixelRatio: 2 });
  }
  const expression = [
    'match',
    ['get', 'class'],
    ...keys.flatMap((key) => [[...groups[key]], 'ws-' + key]),
    'ws-landmark',
  ];
  map.setLayoutProperty(
    'poi-labels',
    'icon-image',
    expression as NonNullable<SymbolLayerSpecification['layout']>['icon-image'],
  );
  map.setLayoutProperty('poi-labels', 'icon-padding', 6);
  map.setLayoutProperty('poi-labels', 'text-anchor', 'top');
  map.setLayoutProperty('poi-labels', 'text-offset', [0, 1.12]);
}
