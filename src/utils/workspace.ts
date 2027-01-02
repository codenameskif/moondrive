import type { BackgroundStyle, WidgetId } from '../types/launcher';
import { WORKSPACE_BACKGROUNDS, WORKSPACE_WIDGETS } from './workspaceCatalog';
export const themes = ['original', 'panorama', 'wide', 'portrait', 'cockpit'] as const;
export type Theme = (typeof themes)[number];
export const labels: Record<Theme, string> = {
  original: 'Vision Original',
  panorama: 'Panorama',
  wide: 'UltraWide',
  portrait: 'Portrait',
  cockpit: 'Cockpit',
};
export const papers: Record<Theme, BackgroundStyle> = {
  original: 'kitsune',
  panorama: 'redmoon',
  wide: 'crane',
  portrait: 'sakura',
  cockpit: 'redmoon',
};
export type Shape = 'landscape' | 'portrait' | 'wide';
export type Cell = {
  widget: WidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity?: number;
  radius?: number;
};
export type Grid = { cols: number; rows: number; cells: Cell[] };
export type Page = {
  id: string;
  name: string;
  theme: Theme;
  wall?: BackgroundStyle;
  grids?: Partial<Record<Shape, Grid>>;
};
export type WorkspaceSettings = {
  locked: boolean;
  pages: Page[];
  selected: Partial<Record<Shape, string>>;
  primary?: string;
};
export function initialWorkspace(): WorkspaceSettings {
  return {
    locked: false,
    pages: themes.map((id) => ({ id, name: labels[id], theme: id })),
    selected: {},
  };
}
export const shapeOf = (width: number, height: number): Shape =>
  height > width ? 'portrait' : width >= height * 2.12 ? 'wide' : 'landscape';
const presets: Record<Shape, readonly Theme[]> = {
  landscape: ['original', 'panorama', 'cockpit'],
  portrait: ['portrait'],
  wide: ['wide'],
};
export const themesFor = (shape: Shape) => presets[shape];
export function pagesFor(settings: WorkspaceSettings, shape: Shape) {
  return settings.pages.filter((p) => p.grids || themesFor(shape).includes(p.theme));
}
export function pageFor(settings: WorkspaceSettings, shape: Shape) {
  const valid = pagesFor(settings, shape);
  const fallback = themesFor(shape)[0];
  return (
    valid.find((p) => p.id === settings.selected[shape]) ??
    valid.find((p) => p.id === settings.primary) ??
    valid.find((p) => !p.grids && p.theme === fallback) ??
    valid[0] ?? { id: fallback, name: labels[fallback], theme: fallback }
  );
}
export const defaultStyle = { opacity: 100, radius: 20 } as const;
export const sizes = [
  [4, 2],
  [6, 3],
  [6, 4],
  [8, 3],
  [8, 4],
  [4, 6],
  [4, 8],
  [2, 6],
] as const;
export const gridDefault = (shape: Shape, width: number, height: number) =>
  shape === 'wide'
    ? sizes[3]
    : shape === 'portrait'
      ? width < 500
        ? sizes[7]
        : height > 1500
          ? sizes[6]
          : sizes[5]
      : height <= 500
        ? sizes[0]
        : height <= 640
          ? sizes[1]
          : width >= 1800
            ? sizes[4]
            : sizes[2];
export const overlaps = (a: Cell, b: Cell) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export function fits(grid: Grid, c: Cell) {
  return (
    WORKSPACE_WIDGETS.includes(c.widget) &&
    [c.x, c.y, c.w, c.h].every(Number.isInteger) &&
    c.x >= 0 &&
    c.y >= 0 &&
    c.w >= 1 &&
    c.h >= 1 &&
    c.x + c.w <= grid.cols &&
    c.y + c.h <= grid.rows &&
    !grid.cells.some((z) => z.widget === c.widget || overlaps(z, c))
  );
}
export function vacant(grid: Grid, c: Cell) {
  if (fits(grid, c)) return c;
  for (let y = 0; y < grid.rows; y++)
    for (let x = 0; x < grid.cols; x++) if (fits(grid, { ...c, x, y })) return { ...c, x, y };
  return null;
}
// Moving a tile is atomic. Preserve every displaced widget or leave the layout untouched.
export function move(grid: Grid, c: Cell): Grid | null {
  const old = grid.cells.find((z) => z.widget === c.widget);
  const other = grid.cells.filter((z) => z.widget !== c.widget);
  const displaced = other.filter((z) => overlaps(c, z)).sort((a, b) => b.w * b.h - a.w * a.h);
  const next = { ...grid, cells: other.filter((z) => !overlaps(c, z)) };
  if (!fits(next, c)) return null;
  next.cells.push(c);
  for (const z of displaced) {
    const tile = vacant(next, old ? { ...z, x: old.x, y: old.y } : z);
    if (!tile) return null;
    next.cells.push(tile);
  }
  return next;
}
export function resizeGrid(grid: Grid, cols: number, rows: number): Grid | null {
  const next: Grid = { cols, rows, cells: [] };
  for (const c of [...grid.cells].sort((a, b) => b.w * b.h - a.w * a.h)) {
    const tile = vacant(next, { ...c, w: Math.min(cols, c.w), h: Math.min(rows, c.h) });
    if (!tile) return null;
    next.cells.push(tile);
  }
  return next;
}
export function starter(theme: Theme, cols: number, rows: number): Grid {
  const cells: Cell[] = [];
  const put = (widget: WidgetId, x: number, y: number, w: number, h: number) =>
    cells.push({ widget, x, y, w, h });
  const mid = Math.floor(rows / 2),
    a = Math.floor(cols / 2),
    side = cols >= 6 ? 2 : 1;
  if (rows > cols) {
    put('clock_weather', 0, 0, cols, 2);
    put('map', 0, 2, cols, rows - 4);
    put('media', 0, rows - 2, cols, 1);
  } else if (theme === 'panorama' || theme === 'wide') {
    put('map', 0, 0, cols - side, rows);
    put('media', cols - side, 0, side, mid);
    put('speed_trip', cols - side, mid, side, rows - mid);
  } else if (theme === 'cockpit') {
    put('speed_trip', 0, 0, a, rows - 1);
    put('vehicle_tpms', a, 0, cols - a, mid);
    put('vehicle_metrics', a, mid, cols - a, rows - mid);
  } else {
    put('clock_weather', 0, 0, Math.max(2, a - 1), mid);
    put('media', 0, mid, a, rows - mid);
    put('speed_trip', cols - Math.max(2, a - 1), mid, Math.max(2, a - 1), rows - mid);
  }
  return { cols, rows, cells };
}
export function cleanWorkspace(raw: unknown): WorkspaceSettings {
  const s = raw as WorkspaceSettings | undefined;
  const out = initialWorkspace();
  if (!Array.isArray(s?.pages)) return out;
  out.locked = s.locked === true;
  const shapes: Shape[] = ['portrait', 'wide', 'landscape'];
  const pages: Page[] = [];
  for (const entry of s.pages.slice(0, 12)) {
    if (
      !entry ||
      typeof entry.id !== 'string' ||
      !/^([a-z0-9-]{1,48})$/.test(entry.id) ||
      !themes.includes(entry.theme) ||
      pages.some((p) => p.id === entry.id)
    )
      continue;
    const p: Page = {
      id: entry.id,
      name:
        typeof entry.name === 'string' && entry.name.trim()
          ? entry.name.trim().slice(0, 32)
          : labels[entry.theme],
      theme: entry.theme,
    };
    if (entry.wall && WORKSPACE_BACKGROUNDS.includes(entry.wall)) p.wall = entry.wall;
    for (const key of shapes) {
      const grid = entry.grids?.[key];
      if (!grid || !Array.isArray(grid.cells) || !sizes.some(([w, h]) => w === grid.cols && h === grid.rows))
        continue;
      const safe: Grid = { cols: grid.cols, rows: grid.rows, cells: [] };
      for (const c of grid.cells.slice(0, 32))
        if (c && fits(safe, c)) {
          const { x, y, w, h, widget } = c;
          const tile: Cell = { x, y, w, h, widget };
          if (Number.isInteger(c.opacity) && c.opacity! >= 30 && c.opacity! <= 100) tile.opacity = c.opacity;
          if (Number.isInteger(c.radius) && c.radius! >= 0 && c.radius! <= 36) tile.radius = c.radius;
          safe.cells.push(tile);
        }
      p.grids = { ...p.grids, [key]: safe };
    }
    pages.push(p);
  }
  // Factory desktops are always available, even after importing a partial profile.
  out.pages = out.pages
    .map((stock) => {
      const match = pages.find((p) => p.id === stock.id && p.theme === stock.theme && !p.grids);
      return match ?? stock;
    })
    .concat(pages.filter((p) => !!p.grids && !themes.some((t) => t === p.id)))
    .slice(0, 12);
  for (const key of shapes)
    if (pagesFor(out, key).some((p) => p.id === s.selected?.[key])) out.selected[key] = s.selected![key];
  if (out.pages.some((p) => p.id === s.primary)) out.primary = s.primary;
  return out;
}

// A personal page opened on another display should keep every widget. If a
// smaller grid cannot accept them, use the original dimensions without loss.
export function gridFor(page: Page, shape: Shape, width: number, height: number): Grid | undefined {
  if (!page.grids) return;
  const saved = page.grids[shape];
  if (saved) return saved;
  const source = page.grids.landscape ?? page.grids.wide ?? page.grids.portrait;
  if (!source) return;
  const [cols, rows] = gridDefault(shape, width, height);
  const turn = (shape === 'portrait') !== source.rows > source.cols;
  const grid = turn
    ? {
        rows: source.cols,
        cols: source.rows,
        cells: source.cells.map((c) => ({ ...c, x: c.y, y: c.x, w: c.h, h: c.w })),
      }
    : source;
  const adapted = resizeGrid(grid, cols, rows);
  if (adapted) return adapted;
  // Only store dimensions understood by the backup validator, even on a dense rotation.
  for (const [w, h] of sizes) {
    if (w < h !== (shape === 'portrait') || w * h < source.cells.length) continue;
    const larger = resizeGrid(grid, w, h);
    if (larger) return larger;
  }
  return source;
}
