import { formatRouteDistance, type MapRouteResult } from './mapRouting';
import { t } from './i18n';

export interface ScreenPx {
  x: number;
  y: number;
}

export interface ScreenRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface AltCardSize {
  halfW: number;
  height: number;
}

export interface AltCardArea {
  width: number;
  height: number;
  scale?: number;
  isClear: (x: number, y: number, halfW: number, height: number) => boolean;
}

export interface UniqueAltSegment {
  routeIndex: number;
  /** Polyline points `[lat, lng]` strictly on this alternative's unique stretch. */
  coords: [number, number][];
}

export interface AltRouteCardCopy {
  routeIndex: number;
  diffMin: number;
  tone: 'faster' | 'slower' | 'same';
  heading: string;
  subtext: string;
}

function approxDistMetersSq(
  latA: number,
  lngA: number,
  latB: number,
  lngB: number,
  cosLat: number,
): number {
  const dy = (latA - latB) * 111_320;
  const dx = (lngA - lngB) * 111_320 * cosLat;
  return dx * dx + dy * dy;
}

function isNearPolyline(
  lat: number,
  lng: number,
  refCoords: [number, number][],
  thresholdSqM: number,
  cosLat: number,
  step: number,
): boolean {
  for (let i = 0; i < refCoords.length; i += step) {
    const [rLat, rLng] = refCoords[i];
    if (approxDistMetersSq(lat, lng, rLat, rLng, cosLat) <= thresholdSqM) {
      return true;
    }
  }
  return false;
}

/**
 * Downsamples a polyline to at most `maxPoints` evenly spaced points,
 * always keeping start and end so divergence anchoring stays exact.
 */
function downsampleCoords(coords: [number, number][], maxPoints: number): [number, number][] {
  if (coords.length <= maxPoints) return coords;
  const out: [number, number][] = [coords[0]];
  const stride = (coords.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i += 1) {
    out.push(coords[Math.round(i * stride)]);
  }
  out.push(coords[coords.length - 1]);
  return out;
}

/**
 * Extracts each alternative route's longest unique stretch that does NOT overlap
 * the active route (within `overlapThresholdM`). Anchoring pills only along these
 * stretches prevents cards from sitting on shared roads or junctions.
 */
export function findUniqueAltSegments(
  routes: MapRouteResult[],
  activeIndex: number,
  overlapThresholdM = 28,
): UniqueAltSegment[] {
  if (routes.length < 2) return [];
  const activeRoute = routes[activeIndex] ?? routes[0];
  if (!activeRoute || activeRoute.coords.length < 2) return [];

  const refCoords = activeRoute.coords;
  const cosLat = Math.max(0.2, Math.cos((refCoords[0][0] * Math.PI) / 180));
  const thresholdSq = overlapThresholdM * overlapThresholdM;
  const refStep = refCoords.length > 800 ? Math.max(2, Math.floor(refCoords.length / 400)) : 1;

  const segments: UniqueAltSegment[] = [];

  for (let idx = 0; idx < routes.length; idx += 1) {
    if (idx === activeIndex) continue;
    const alt = routes[idx];
    if (!alt || alt.coords.length < 2) continue;

    // Sample alt route moderately so checks stay fast on long trips.
    const sampled = downsampleCoords(alt.coords, 140);
    let bestRun: [number, number][] = [];
    let currentRun: [number, number][] = [];

    for (const pt of sampled) {
      const shared = isNearPolyline(pt[0], pt[1], refCoords, thresholdSq, cosLat, refStep);
      if (!shared) {
        currentRun.push(pt);
      } else if (currentRun.length > 0) {
        if (currentRun.length > bestRun.length) bestRun = currentRun;
        currentRun = [];
      }
    }
    if (currentRun.length > bestRun.length) bestRun = currentRun;

    // If the entire route somehow runs parallel very closely, fall back to its middle slice.
    if (bestRun.length < 2) {
      const start = Math.floor(sampled.length * 0.25);
      const end = Math.max(start + 2, Math.ceil(sampled.length * 0.75));
      bestRun = sampled.slice(start, end);
    }

    if (bestRun.length >= 2) {
      segments.push({
        routeIndex: idx,
        coords: bestRun,
      });
    }
  }

  return segments;
}

/**
 * Checks whether a candidate card rectangle overlaps any point in a screen polyline.
 */
function hitsLine(line: ScreenPx[], x0: number, y0: number, x1: number, y1: number): boolean {
  for (let i = 0; i < line.length; i += 1) {
    const p = line[i];
    if (p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1) return true;
  }
  return false;
}

/**
 * Port of Horizon-Maps `AltCard.places`:
 * Picks one screen-point index along each alternative route's unique polyline segment:
 * - At least `36px` away from the start of the divergence (`l[0]`, never at the junction)
 * - Strictly inside viewport edges (`8px` margin)
 * - Never overlapping any already placed alternative card (`4px` gap)
 * - Never sitting within `18px` of an earlier alternative's polyline
 * - Prefers clear areas off HUD panels (`+2` penalty) and off the active route (`+1` penalty)
 * - Preserves `previousIndices[k]` while its rank is still as good as the best found,
 *   preventing labels from jumping as the driver pans or moves.
 */
export function placeAltRouteCards(
  lines: ScreenPx[][],
  activeRoutePx: ScreenPx[],
  cardSizes: AltCardSize[],
  area: AltCardArea,
  previousIndices: number[] = [],
): number[] {
  const dp = area.scale ?? 1;
  const gap = 4 * dp;
  const edge = 8 * dp;
  const minAway = 36 * dp;
  const maxAway = 260 * dp;
  const altLineClear = 18 * dp;
  const placed: ScreenRect[] = [];

  return lines.map((line, k) => {
    const size = cardSizes[k];
    if (!size || line.length < 2) return -1;
    const hw = size.halfW;
    const tall = size.height;

    const first = line[0];
    if (first.x < -80 || first.x > area.width + 80 || first.y < -80 || first.y > area.height + 80) {
      // Even if the divergence start itself is slightly off-screen, still allow on-screen points
      // when panning zoomed-in; only bail if the whole segment is off-screen.
      const anyVisible = line.some(
        (p) => p.x >= edge && p.x <= area.width - edge && p.y >= edge && p.y <= area.height - edge,
      );
      if (!anyVisible) return -1;
    }

    const rank = (i: number): number => {
      const p = line[i];
      const away = Math.hypot(p.x - first.x, p.y - first.y);
      if (away < minAway) return 9;

      const x0 = p.x - hw;
      const x1 = p.x + hw;
      const y0 = p.y - tall;
      if (x0 < edge || x1 > area.width - edge || y0 < edge || p.y > area.height - edge) {
        return 9;
      }

      for (let oIdx = 0; oIdx < placed.length; oIdx += 1) {
        const o = placed[oIdx];
        if (x0 - gap < o.x1 && x1 + gap > o.x0 && y0 - gap < o.y1 && p.y + gap > o.y0) {
          return 9;
        }
      }

      for (let j = 0; j < k; j += 1) {
        const prevLine = lines[j];
        for (let qIdx = 0; qIdx < prevLine.length; qIdx += 1) {
          const q = prevLine[qIdx];
          if (Math.abs(q.x - p.x) < altLineClear && Math.abs(q.y - p.y) < altLineClear) {
            return 9;
          }
        }
      }

      const far = away > maxAway ? 4 : 0;
      const hudPenalty = area.isClear(p.x, p.y, hw, tall) ? 0 : 2;
      const activePenalty = hitsLine(activeRoutePx, x0, y0, x1, p.y) ? 1 : 0;
      return far + hudPenalty + activePenalty;
    };

    let best = -1;
    let bestRank = 9;
    for (let i = 1; i < line.length; i += 1) {
      const r = rank(i);
      if (r < bestRank) {
        bestRank = r;
        best = i;
        if (r === 0) break;
      }
    }

    const was = previousIndices[k] ?? -1;
    if (best >= 0 && was >= 1 && was < line.length && rank(was) <= bestRank) {
      best = was;
    }

    if (best >= 0) {
      const pt = line[best];
      placed.push({ x0: pt.x - hw, y0: pt.y - tall, x1: pt.x + hw, y1: pt.y });
    }
    return best;
  });
}

/**
 * Returns default exclusion rectangles covering MoonDrive's HUD overlays
 * so alternative route pills prefer open map space.
 */
export function buildDefaultHudExclusionRects(width: number, height: number): ScreenRect[] {
  const rects: ScreenRect[] = [
    // Top-left speedometer cluster
    { x0: 0, y0: 0, x1: Math.min(260, width * 0.42), y1: 86 },
    // Bottom-left active route guidance card
    { x0: 0, y0: Math.max(0, height - 180), x1: Math.min(392, width * 0.62), y1: height },
    // Right controls rail + compass
    { x0: Math.max(0, width - 64), y0: 0, x1: width, y1: Math.min(height, 360) },
    // Bottom-right bookmarks shortcut pill
    { x0: Math.max(0, width - 290), y0: Math.max(0, height - 66), x1: width, y1: height },
  ];
  return rects;
}

export function isCardRectClear(
  x: number,
  y: number,
  halfW: number,
  height: number,
  blocked: ScreenRect[],
): boolean {
  const x0 = x - halfW;
  const x1 = x + halfW;
  const y0 = y - height;
  for (const r of blocked) {
    if (x0 < r.x1 && x1 > r.x0 && y0 < r.y1 && y > r.y0) return false;
  }
  return true;
}

/**
 * Builds crisp, localized label copy for an on-map alternative route pill
 * relative to the currently selected route.
 */
export function formatAltRouteCardCopy(
  routeIndex: number,
  altRoute: MapRouteResult,
  activeRoute: MapRouteResult,
): AltRouteCardCopy {
  const diffMin = Math.round((altRoute.durationMillis - activeRoute.durationMillis) / 60_000);
  const diffDistM = Math.round(altRoute.distanceMeters - activeRoute.distanceMeters);

  let tone: AltRouteCardCopy['tone'] = 'same';
  let heading: string;
  if (diffMin < 0) {
    tone = 'faster';
    heading = t('{} мин быстрее', -diffMin);
  } else if (diffMin > 0) {
    tone = 'slower';
    heading = t('{} мин дольше', diffMin);
  } else {
    heading = t('То же время');
  }

  let subtext: string;
  if (Math.abs(diffDistM) >= 150) {
    const formatted = formatRouteDistance(Math.abs(diffDistM));
    subtext = diffDistM < 0 ? t('короче на {}', formatted) : t('длиннее на {}', formatted);
  } else {
    subtext = formatRouteDistance(altRoute.distanceMeters);
  }

  return {
    routeIndex,
    diffMin,
    tone,
    heading,
    subtext,
  };
}
