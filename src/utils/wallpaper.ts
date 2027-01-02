import type { BackgroundStyle as Bg, ThemeSettings } from '../types/launcher';
import { WORKSPACE_BACKGROUNDS } from './workspaceCatalog';
export type Photo = 'photo1' | 'photo2';
export type Frame = { x: number; y: number; zoom: number; dim: number };
export type Wallpaper = {
  day?: Bg;
  night?: Bg;
  all?: boolean;
  contrast?: boolean;
  frames?: Record<string, Frame>;
};
export const photo = (k: Bg): k is Photo => k === 'photo1' || k === 'photo2';
export const raster = (k: Bg) => photo(k) || ['dragon', 'crane', 'redmoon', 'sakura', 'kitsune'].includes(k);
export const modeKey = (dark: boolean) => (dark ? 'night' : 'day');
export const frameId = (k: Bg, dark: boolean) => modeKey(dark) + '-' + k;
export function initial(k: Bg): Frame {
  const [x, y] =
    k === 'sakura'
      ? [44, 44]
      : k === 'redmoon'
        ? [55, 22]
        : k === 'kitsune'
          ? [50, 24]
          : k === 'crane'
            ? [54, 46]
            : [50, 50];
  return { x, y, zoom: 1, dim: 0 };
}
export const bounded = (x: number, l: number, h: number) => Math.min(h, Math.max(l, x));
export function cleanWallpaper(w?: Wallpaper): Wallpaper | undefined {
  if (!w || typeof w !== 'object') return undefined;
  const result: Wallpaper = { all: w.all === true, contrast: w.contrast === true, frames: {} };
  for (const m of ['day', 'night'] as const) {
    const v = w[m];
    if (v && WORKSPACE_BACKGROUNDS.includes(v)) result[m] = v;
    for (const k of WORKSPACE_BACKGROUNDS) {
      const id = m + '-' + k,
        f = w.frames?.[id];
      if (!f || typeof f !== 'object') continue;
      const d = initial(k);
      const get = (n: keyof Frame, l: number, h: number) => (Number.isFinite(f[n]) ? bounded(f[n], l, h) : d[n]);
      result.frames![id] = {
        x: get('x', 0, 100),
        y: get('y', 0, 100),
        zoom: get('zoom', 1, 3),
        dim: get('dim', 0, 80),
      };
    }
  }
  return result;
}
export function resolveWall(t: ThemeSettings, dark: boolean, desk?: Bg | null): Bg {
  const w = t.wallpaper;
  return (!w?.all && desk) || w?.[modeKey(dark)] || t.backgroundStyle || 'orbit';
}
export function budget(width: number, height: number, ratio: number, low: boolean, zoom = 1) {
  const needed = Math.max(width, height * 1.78) * Math.min(2, ratio) * zoom;
  return low || needed <= 1024 ? 'small' : 'full';
}
export function contrast(y: number, dark: boolean) {
  return bounded(dark ? (y - 105) / 300 : (160 - y) / 300, 0, 0.38);
}
