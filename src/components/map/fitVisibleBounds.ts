import type { FitBoundsOptions, LngLatBounds, Map as MapLibreMap } from 'maplibre-gl';

type Insets = { top: number; bottom: number; left: number; right: number };

// MapLibre adds camera padding to the bounds padding. Leave room on both axes.
export function visiblePadding(width: number, height: number, camera: Partial<Insets>, wanted: Insets | number) {
  const w = width - (camera.left ?? 0) - (camera.right ?? 0);
  const h = height - (camera.top ?? 0) - (camera.bottom ?? 0);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 16 || h < 16) return null;
  const { left, right, top, bottom } = typeof wanted === 'number'
    ? { left: wanted, right: wanted, top: wanted, bottom: wanted } : wanted;
  const x = Math.min(1, w * 0.65 / Math.max(1, left + right));
  const y = Math.min(1, h * 0.65 / Math.max(1, top + bottom));
  return { left: Math.floor(left * x), right: Math.floor(right * x),
    top: Math.floor(top * y), bottom: Math.floor(bottom * y) };
}

export function fitVisibleBounds(map: MapLibreMap, bounds: LngLatBounds,
  options: FitBoundsOptions & { padding: Insets | number }) {
  const container = map.getContainer();
  const padding = visiblePadding(container.clientWidth, container.clientHeight, map.getPadding(), options.padding);
  if (padding && !bounds.isEmpty()) map.fitBounds(bounds, { ...options, padding });
}
