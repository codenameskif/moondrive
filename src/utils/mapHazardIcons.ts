import type { Map as MapLibreMap } from 'maplibre-gl';

export const CAMERA_ICON_ID = 'md-icon-camera';
export const RED_LIGHT_CAMERA_ICON_ID = 'md-icon-red-light-camera';
export const CROSSING_ICON_ID = 'md-icon-crossing';
export const TRAFFIC_SIGNAL_ICON_ID = 'md-icon-signal';
export const PED_CROSSING_ICON_ID = 'md-icon-ped-crossing';
export const STOP_SIGN_ICON_ID = 'md-icon-stop';
export const ROUTE_CHEVRON_ICON_ID = 'md-route-chevron';
export const TURN_ARROW_ICON_ID = 'md-turn-arrow';

function createCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function drawSpeedCameraIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const c = size / 2;

  // Drop shadow
  ctx.beginPath();
  ctx.arc(c, c + 2, c - 7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fill();

  // Outer crimson ring
  ctx.beginPath();
  ctx.arc(c, c, c - 7, 0, Math.PI * 2);
  ctx.fillStyle = '#1f232c';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#ef4444';
  ctx.stroke();

  // Inner white ring highlight
  ctx.beginPath();
  ctx.arc(c, c, c - 10, 0, Math.PI * 2);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.stroke();

  // Camera body
  const bw = size * 0.42;
  const bh = size * 0.28;
  const bx = c - bw / 2;
  const by = c - bh / 2 + 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 4);
  ctx.fill();

  // Top flash/prism hump
  ctx.beginPath();
  ctx.roundRect(c - bw * 0.22, by - 4.5, bw * 0.44, 6, 2.5);
  ctx.fill();

  // Lens
  ctx.beginPath();
  ctx.arc(c, by + bh / 2, bh * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#1f232c';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, by + bh / 2, bh * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#ef4444';
  ctx.fill();

  return ctx.getImageData(0, 0, size, size);
}

function drawRedLightCameraIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const c = size / 2;

  // Drop shadow
  ctx.beginPath();
  ctx.arc(c, c + 2, c - 7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.fill();

  // Outer crimson ring
  ctx.beginPath();
  ctx.arc(c, c, c - 7, 0, Math.PI * 2);
  ctx.fillStyle = '#1f232c';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#dc2626';
  ctx.stroke();

  // Compact vertical traffic light housing on left + camera lens on right
  const housingW = size * 0.22;
  const housingH = size * 0.44;
  const hx = c - housingW - 1;
  const hy = c - housingH / 2;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(hx, hy, housingW, housingH, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const lights: Array<[number, string]> = [
    [hy + housingH * 0.22, '#ef4444'],
    [hy + housingH * 0.5, '#f59e0b'],
    [hy + housingH * 0.78, '#22c55e'],
  ];
  for (const [ly, color] of lights) {
    ctx.beginPath();
    ctx.arc(hx + housingW / 2, ly, 3.3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Camera body on right
  const bx = c + 2;
  const bw = size * 0.24;
  const bh = size * 0.22;
  const by = c - bh / 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 3.5);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx + bw / 2, by + bh / 2, bh * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = '#dc2626';
  ctx.fill();

  return ctx.getImageData(0, 0, size, size);
}

function drawLevelCrossingIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const c = size / 2;
  const pad = 7;

  // Triangle warning sign (shadow)
  ctx.beginPath();
  ctx.moveTo(c, pad + 3);
  ctx.lineTo(size - pad, size - pad + 1);
  ctx.lineTo(pad, size - pad + 1);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fill();

  // White inner triangle + thick amber-red border
  ctx.beginPath();
  ctx.moveTo(c, pad + 1);
  ctx.lineTo(size - pad - 1, size - pad - 1);
  ctx.lineTo(pad + 1, size - pad - 1);
  ctx.closePath();
  ctx.fillStyle = '#fef3c7';
  ctx.fill();
  ctx.lineWidth = 4.8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#f59e0b';
  ctx.stroke();

  // Outer crisp rim
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#92400e';
  ctx.stroke();

  // Black rail X cross inside triangle
  const cy = c + 6;
  const dx = size * 0.15;
  const dy = size * 0.12;
  ctx.beginPath();
  ctx.moveTo(c - dx, cy - dy);
  ctx.lineTo(c + dx, cy + dy);
  ctx.moveTo(c + dx, cy - dy);
  ctx.lineTo(c - dx, cy + dy);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

function drawTrafficSignalIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const c = size / 2;
  const w = size * 0.44;
  const h = size * 0.78;
  const x = c - w / 2;
  const y = c - h / 2;

  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.roundRect(x, y + 2, w, h, 8);
  ctx.fill();

  ctx.fillStyle = '#18181b';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  const colors = ['#ef4444', '#f59e0b', '#22c55e'];
  for (let i = 0; i < 3; i++) {
    const cy = y + h * (0.24 + i * 0.26);
    ctx.beginPath();
    ctx.arc(c, cy, size * 0.085, 0, Math.PI * 2);
    ctx.fillStyle = colors[i];
    ctx.fill();
  }

  return ctx.getImageData(0, 0, size, size);
}

function drawPedCrossingIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const pad = 8;
  const w = size - pad * 2;

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.roundRect(pad, pad + 2, w, w, 9);
  ctx.fill();

  ctx.fillStyle = '#2563eb';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pad, pad, w, w, 9);
  ctx.fill();
  ctx.stroke();

  // White triangle inside blue square sign
  const c = size / 2;
  ctx.beginPath();
  ctx.moveTo(c, pad + 8);
  ctx.lineTo(size - pad - 8, size - pad - 8);
  ctx.lineTo(pad + 8, size - pad - 8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Zebra stripes
  ctx.fillStyle = '#1e293b';
  const sy = size - pad - 13;
  for (let i = -2; i <= 2; i++) {
    ctx.fillRect(c + i * 6.5 - 1.8, sy, 3.6, 5);
  }

  // Stylized walker dot + torso
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(c, c - 3, 3.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c - 1.5, c + 9);
  ctx.moveTo(c - 1.5, c + 9);
  ctx.lineTo(c - 5.5, c + 15);
  ctx.moveTo(c - 1.5, c + 9);
  ctx.lineTo(c + 4.5, c + 14);
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

function drawStopSignIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const c = size / 2;
  const r = c - 7;

  const drawOct = (oy: number) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 8) + (i * Math.PI) / 4;
      const px = c + Math.cos(a) * r;
      const py = c + oy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  drawOct(2);
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fill();

  drawOct(0);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STOP', c, c + 0.5);

  return ctx.getImageData(0, 0, size, size);
}

function drawRouteChevronIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const c = size / 2;

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(c - 7, c - 9);
  ctx.lineTo(c + 5, c);
  ctx.lineTo(c - 7, c + 9);
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

function drawTurnArrowIcon(size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const c = size / 2;

  // Soft shadow halo
  ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
  ctx.beginPath();
  ctx.moveTo(c, 9);
  ctx.lineTo(size - 12, size - 19);
  ctx.lineTo(c, size - 27);
  ctx.lineTo(12, size - 19);
  ctx.closePath();
  ctx.fill();

  // Bold crisp white arrow pointing up (bearing 0°)
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(c, 6);
  ctx.lineTo(size - 14, size - 21);
  ctx.lineTo(c, size - 29);
  ctx.lineTo(14, size - 21);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

const LANE_INDICATIONS = [
  'straight',
  'left',
  'right',
  'slight left',
  'slight right',
  'sharp left',
  'sharp right',
  'uturn',
] as const;

export function getLaneArrowIconId(indication: string, valid: boolean): string {
  const norm =
    indication === 'merge to left'
      ? 'slight left'
      : indication === 'merge to right'
        ? 'slight right'
        : LANE_INDICATIONS.includes(indication as (typeof LANE_INDICATIONS)[number])
          ? indication
          : 'straight';
  return `md-lane-arrow-${norm.replace(/\s+/g, '-')}-${valid ? 'on' : 'off'}`;
}

function drawLaneRoadArrowIcon(indication: string, valid: boolean, size: number): ImageData | null {
  const out = createCanvas(size);
  if (!out) return null;
  const { ctx } = out;
  const s = size / 24;

  const tracePath = () => {
    ctx.beginPath();
    switch (indication) {
      case 'left':
        ctx.moveTo(13 * s, 20 * s);
        ctx.lineTo(13 * s, 11 * s);
        ctx.lineTo(6 * s, 11 * s);
        ctx.moveTo(9.5 * s, 7 * s);
        ctx.lineTo(5.5 * s, 11 * s);
        ctx.lineTo(9.5 * s, 15 * s);
        break;
      case 'sharp left':
        ctx.moveTo(14 * s, 20 * s);
        ctx.lineTo(14 * s, 9 * s);
        ctx.lineTo(6 * s, 15.5 * s);
        ctx.moveTo(6 * s, 10.5 * s);
        ctx.lineTo(6 * s, 15.5 * s);
        ctx.lineTo(11 * s, 15.5 * s);
        break;
      case 'slight left':
        ctx.moveTo(13 * s, 20 * s);
        ctx.lineTo(13 * s, 13 * s);
        ctx.lineTo(8 * s, 6.5 * s);
        ctx.moveTo(7.5 * s, 11.5 * s);
        ctx.lineTo(7.5 * s, 6 * s);
        ctx.lineTo(12.5 * s, 6.5 * s);
        break;
      case 'right':
        ctx.moveTo(11 * s, 20 * s);
        ctx.lineTo(11 * s, 11 * s);
        ctx.lineTo(18 * s, 11 * s);
        ctx.moveTo(14.5 * s, 7 * s);
        ctx.lineTo(18.5 * s, 11 * s);
        ctx.lineTo(14.5 * s, 15 * s);
        break;
      case 'sharp right':
        ctx.moveTo(10 * s, 20 * s);
        ctx.lineTo(10 * s, 9 * s);
        ctx.lineTo(18 * s, 15.5 * s);
        ctx.moveTo(18 * s, 10.5 * s);
        ctx.lineTo(18 * s, 15.5 * s);
        ctx.lineTo(13 * s, 15.5 * s);
        break;
      case 'slight right':
        ctx.moveTo(11 * s, 20 * s);
        ctx.lineTo(11 * s, 13 * s);
        ctx.lineTo(16 * s, 6.5 * s);
        ctx.moveTo(16.5 * s, 11.5 * s);
        ctx.lineTo(16.5 * s, 6 * s);
        ctx.lineTo(11.5 * s, 6.5 * s);
        break;
      case 'uturn':
        ctx.moveTo(15 * s, 20 * s);
        ctx.lineTo(15 * s, 9 * s);
        ctx.arc(11.5 * s, 9 * s, 3.5 * s, 0, Math.PI, true);
        ctx.lineTo(8 * s, 15.5 * s);
        ctx.moveTo(4.8 * s, 12.2 * s);
        ctx.lineTo(8 * s, 15.5 * s);
        ctx.lineTo(11.2 * s, 12.2 * s);
        break;
      default:
        ctx.moveTo(12 * s, 20 * s);
        ctx.lineTo(12 * s, 5 * s);
        ctx.moveTo(7.5 * s, 9.5 * s);
        ctx.lineTo(12 * s, 5 * s);
        ctx.lineTo(16.5 * s, 9.5 * s);
        break;
    }
  };

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Crisp subtle casing so arrows stay readable on both light and dark asphalt
  tracePath();
  ctx.strokeStyle = valid ? 'rgba(6, 78, 59, 0.72)' : 'rgba(15, 23, 42, 0.36)';
  ctx.lineWidth = (valid ? 5.2 : 4.2) * s;
  ctx.stroke();

  tracePath();
  ctx.strokeStyle = valid ? '#ffffff' : 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = (valid ? 2.8 : 2.2) * s;
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Registers lightweight Canvas-rendered road hazard, route chevron, lane arrow,
 * and turn arrow sprite icons on a MapLibre map instance with zero DOM overhead.
 */
export function registerMapHazardIcons(map: MapLibreMap): void {
  try {
    const size = 64;
    const items: Array<[string, () => ImageData | null, number]> = [
      [CAMERA_ICON_ID, () => drawSpeedCameraIcon(size), size],
      [RED_LIGHT_CAMERA_ICON_ID, () => drawRedLightCameraIcon(size), size],
      [CROSSING_ICON_ID, () => drawLevelCrossingIcon(size), size],
      [TRAFFIC_SIGNAL_ICON_ID, () => drawTrafficSignalIcon(size), size],
      [PED_CROSSING_ICON_ID, () => drawPedCrossingIcon(size), size],
      [STOP_SIGN_ICON_ID, () => drawStopSignIcon(size), size],
      [ROUTE_CHEVRON_ICON_ID, () => drawRouteChevronIcon(32), 32],
      [TURN_ARROW_ICON_ID, () => drawTurnArrowIcon(56), 56],
    ];
    for (const ind of LANE_INDICATIONS) {
      items.push([getLaneArrowIconId(ind, true), () => drawLaneRoadArrowIcon(ind, true, 48), 48]);
      items.push([getLaneArrowIconId(ind, false), () => drawLaneRoadArrowIcon(ind, false, 48), 48]);
    }
    for (const [id, draw] of items) {
      if (!map.hasImage(id)) {
        const img = draw();
        if (img) {
          map.addImage(id, img, { pixelRatio: 2 });
        }
      }
    }
  } catch {
    // Ignore in restricted WebGL/test environments
  }
}

