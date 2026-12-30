import { remainingRouteDuration } from '../navigation/experienceRouting';
import type { NavigationRouteOptions } from './mapRouting';
import {
  shortestAngleDelta,
  formatManeuverLabel,
  type MapRouteResult,
  type RouteManeuver,
  type RouteThroughLaneSection,
} from './mapRouting';
import { resolveSmartLaneGuidance } from './laneChoice';
import {
  getCachedOsmTile,
  getOsmTileKey,
  haversineDistanceMeters,
  matchSpeedLimitAtPoint,
  parseOsmTileBounds,
  type OsmHazardPoint,
  type OsmRoadTile,
} from './osmRoadData';
import {
  mergeUniqueCameras,
  querySpeedCamerasInBox,
  querySpeedCamerasNear,
} from './speedCamerasIndex';

export interface RouteSnap {
  distanceM: number;
  segmentIndex: number;
  progressM: number;
  point: [number, number]; // [lat, lng]
  bearingDeg: number;
}

/** Visual-only map matching; do not change the route engine or off-route detection. */
export function isVisualRouteSnapReliable(
  snap: RouteSnap | null, accuracyM: number | null, headingDeg: number | null, speedKmh: number,
): boolean {
  if (!snap || !Number.isFinite(snap.distanceM) || snap.distanceM < 0) return false;
  if (accuracyM !== null && (!Number.isFinite(accuracyM) || accuracyM < 0 || accuracyM > 55)) return false;
  const tolerance = Math.min(35, Math.max(10, (accuracyM ?? 12) * 1.5 + 5));
  if (snap.distanceM > tolerance || !snap.point.every(Number.isFinite)) return false;
  if (speedKmh >= 10 && headingDeg !== null && Number.isFinite(headingDeg) &&
      Math.abs(shortestAngleDelta(headingDeg, snap.bearingDeg)) > 70) return false;
  return Number.isFinite(snap.bearingDeg);
}

/** Bounded interpolation along the shortest longitude arc, never extrapolates. */
export function interpolateMapMarker(
  from: [number, number], to: [number, number], fraction: number,
): [number, number] {
  const t = Math.max(0, Math.min(1, fraction));
  if (t === 1) return to;
  return [from[0] + shortestAngleDelta(from[0], to[0]) * t, from[1] + (to[1] - from[1]) * t];
}

export interface SharpBend {
  startM: number;
  endM: number;
  apexM: number;
  comfortSpeedKmh: number;
  right: boolean;
  coords: [number, number][]; // [lat, lng]
}

export interface UpcomingBendAlert {
  distanceM: number;
  comfortSpeedKmh: number;
  right: boolean;
}

export interface ActiveRouteGuidance {
  nextManeuver: RouteManeuver | null;
  distanceToNextTurnM: number | null;
  followingManeuver?: RouteManeuver | null;
  distanceAfterNextTurnM?: number | null;
  remainingDistanceM: number;
  remainingDurationMs: number;
  progressPct: number;
  arrived: boolean;
  upcomingBend: UpcomingBendAlert | null;
}

export interface OffRouteState {
  strikes: number;
  lastRerouteAt: number;
}

export const INITIAL_OFF_ROUTE_STATE: OffRouteState = {
  strikes: 0,
  lastRerouteAt: 0,
};

function normalizeBearingDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function signedAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

export function computeSegmentBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const cosLat = Math.max(0.1, Math.cos((lat1 * Math.PI) / 180));
  const dx = (lng2 - lng1) * 111_320 * cosLat;
  const dy = (lat2 - lat1) * 110_574;
  return normalizeBearingDeg((Math.atan2(dx, dy) * 180) / Math.PI);
}

/**
 * Builds cumulative distance array (meters) along a [lat, lng] route polyline.
 */
export function buildRouteCumulativeDistances(coords: [number, number][]): number[] {
  const cum: number[] = new Array(coords.length).fill(0);
  for (let i = 1; i < coords.length; i++) {
    cum[i] =
      cum[i - 1] +
      haversineDistanceMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
  }
  return cum;
}

/**
 * Interpolates a [lat, lng] point at `offsetM` meters along the route polyline.
 */
export function interpolatePointOnRoute(
  coords: [number, number][],
  cumDist: number[],
  offsetM: number,
): [number, number] {
  if (coords.length === 0) return [0, 0];
  if (coords.length === 1 || cumDist.length < coords.length) return coords[0];
  const total = cumDist[cumDist.length - 1];
  const clamped = Math.max(0, Math.min(total, offsetM));
  let lo = 0;
  let hi = cumDist.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >>> 1;
    if (cumDist[mid] <= clamped) lo = mid;
    else hi = mid;
  }
  const segLen = cumDist[hi] - cumDist[lo];
  const frac = segLen > 0 ? Math.max(0, Math.min(1, (clamped - cumDist[lo]) / segLen)) : 0;
  const a = coords[lo];
  const b = coords[hi];
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
}

/**
 * Projects a GPS position onto the nearest segment of a route polyline.
 * Uses a local scan window around `previousIndex` first, falling back to the
 * full route only when further than 60 m away, with a heading penalty to avoid
 * snapping onto opposite carriageways or return legs (ported from Horizon Maps).
 */
export function snapPositionToRoute(
  coords: [number, number][],
  cumDist: number[],
  lat: number,
  lng: number,
  previousIndex: number = 0,
  headingDeg: number | null = null,
  maxProgressMeters: number | null = null,
  minProgressMeters: number = 0,
  preferredProgressMeters: number | null = null,
): RouteSnap | null {
  if (coords.length < 2 || cumDist.length < coords.length) return null;

  let bestDistance = Number.POSITIVE_INFINITY;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestIndex = 0;
  let bestFrac = 0;
  let bestBearing = 0;

  const lonScale = Math.max(0.1, Math.cos((lat * Math.PI) / 180)) * 111_320;
  const latScale = 110_574;
  const hasHeading = headingDeg !== null && Number.isFinite(headingDeg);

  const scan = (from: number, until: number) => {
    const end = Math.min(until, coords.length - 1);
    for (let i = Math.max(0, from); i < end; i++) {
      if (maxProgressMeters !== null && cumDist[i] > maxProgressMeters) break;
      if (cumDist[i+1] < minProgressMeters) continue;

      const ax = (coords[i][1] - lng) * lonScale;
      const ay = (coords[i][0] - lat) * latScale;
      const bx = (coords[i + 1][1] - lng) * lonScale;
      const by = (coords[i + 1][0] - lat) * latScale;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;

      const span = cumDist[i+1]-cumDist[i];
      const low = span>0 ? Math.max(0,(minProgressMeters-cumDist[i])/span) : 0;
      const high = maxProgressMeters!==null && span>0 ? Math.min(1,(maxProgressMeters-cumDist[i])/span) : 1;
      const frac = lenSq > 0 ? Math.max(low, Math.min(high, -(ax * dx + ay * dy) / lenSq)) : 0;
      const dist = Math.hypot(ax + dx * frac, ay + dy * frac);
      const bearing = lenSq > 0.01 ? normalizeBearingDeg((Math.atan2(dx, dy) * 180) / Math.PI) : bestBearing;

      let headingPenalty = 0;
      if (hasHeading && lenSq > 4) {
        const delta = Math.abs(signedAngleDeltaDeg(headingDeg as number, bearing));
        if (delta > 135) headingPenalty = 100;
        else if (delta > 90) headingPenalty = 35;
      }

      const progress=cumDist[i]+frac*span;
      const continuityPenalty=preferredProgressMeters===null?0:Math.min(24,Math.abs(progress-preferredProgressMeters)*.09);
      const score = dist + headingPenalty + continuityPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestDistance = dist;
        bestIndex = i;
        bestFrac = frac;
        bestBearing = bearing;
      }
    }
  };

  scan(previousIndex - 20, previousIndex + 500);
  if (bestDistance > 60) {
    scan(0, coords.length - 1);
  }
  if (!Number.isFinite(bestDistance)) return null;

  const a = coords[bestIndex];
  const b = coords[bestIndex + 1];
  const segLen = cumDist[bestIndex + 1] - cumDist[bestIndex];

  return {
    distanceM: bestDistance,
    segmentIndex: bestIndex,
    progressM: cumDist[bestIndex] + bestFrac * segLen,
    point: [a[0] + (b[0] - a[0]) * bestFrac, a[1] + (b[1] - a[1]) * bestFrac],
    bearingDeg: bestBearing,
  };
}

/**
 * Evaluates whether the driver has gone off-route and a reroute should fire.
 * Requires 3 consecutive off-route readings (> 65 m) or an immediate severe
 * deviation (> 140 m), respecting a 12-second cooldown between requests.
 */
export function evaluateOffRoute(
  state: OffRouteState,
  snapDistanceM: number,
  speedKmh: number | null,
  nowMs: number,
  options?: { thresholdM?: number; severeM?: number; requiredStrikes?: number; cooldownMs?: number },
): { nextState: OffRouteState; shouldReroute: boolean } {
  const thresholdM = options?.thresholdM ?? 65;
  const severeM = options?.severeM ?? 140;
  const requiredStrikes = options?.requiredStrikes ?? 3;
  const cooldownMs = options?.cooldownMs ?? 12_000;

  if (!Number.isFinite(snapDistanceM)) {
    return { nextState: state, shouldReroute: false };
  }

  if (snapDistanceM <= thresholdM) {
    return {
      nextState: { ...state, strikes: 0 },
      shouldReroute: false,
    };
  }

  // Don't churn reroutes while stationary unless very far away
  const isSlow = speedKmh !== null && Number.isFinite(speedKmh) && speedKmh < 4;
  if (isSlow && snapDistanceM < severeM) {
    return { nextState: state, shouldReroute: false };
  }

  const nextStrikes = state.strikes + 1;
  const cooldownElapsed = nowMs - state.lastRerouteAt >= cooldownMs;
  const triggered = cooldownElapsed && (nextStrikes >= requiredStrikes || snapDistanceM >= severeM);

  if (triggered) {
    return {
      nextState: { strikes: 0, lastRerouteAt: nowMs },
      shouldReroute: true,
    };
  }

  return {
    nextState: { ...state, strikes: nextStrikes },
    shouldReroute: false,
  };
}

const BEND_STEP_M = 8;
const BEND_WIN_M = 60;
const BEND_MAX_RADIUS_M = 150;
const BEND_MIN_TURN_DEG = 40;
const BEND_LAT_ACC_MS2 = 3.0;

/**
 * Detects sharp bends along a route polyline by estimating curvature radius
 * over a 60 m sliding window (ported from Horizon Maps Bends.kt).
 * Excludes junction turns where turn-by-turn guidance already warns the driver.
 */
export function detectSharpBends(route: MapRouteResult): SharpBend[] {
  const coords = route.coords;
  if (coords.length < 3) return [];

  const cumDist = buildRouteCumulativeDistances(coords);
  const totalLen = cumDist[cumDist.length - 1];
  if (!Number.isFinite(totalLen) || totalLen < 200) return [];

  const n = Math.floor(totalLen / BEND_STEP_M);
  if (n < 10 || n > 40_000) return [];

  const headings = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const d = i * BEND_STEP_M;
    const p1 = interpolatePointOnRoute(coords, cumDist, Math.max(0, d - 10));
    const p2 = interpolatePointOnRoute(coords, cumDist, Math.min(totalLen, d + 10));
    headings[i] = computeSegmentBearingDeg(p1[0], p1[1], p2[0], p2[1]);
  }

  const half = Math.floor(BEND_WIN_M / 2 / BEND_STEP_M);
  const turns = new Float64Array(n + 1);
  const radii = new Float64Array(n + 1).fill(1e9);
  for (let i = half; i <= n - half; i++) {
    const delta = signedAngleDeltaDeg(headings[i - half], headings[i + half]);
    turns[i] = delta;
    if (Math.abs(delta) > 1) {
      radii[i] = (2 * half * BEND_STEP_M) / ((Math.abs(delta) * Math.PI) / 180);
    }
  }

  // Exclude bends located directly at junction turns
  const junctionOffsets: number[] = [];
  let runningOffset = 0;
  for (const step of route.steps) {
    const off = step.cumDistanceM ?? runningOffset;
    const isJunction =
      step.type !== 'depart' &&
      step.type !== 'continue' &&
      step.type !== 'new name' &&
      step.modifier !== 'straight';
    if (isJunction) {
      junctionOffsets.push(off);
    }
    runningOffset += step.distanceMeters || 0;
  }

  const out: SharpBend[] = [];
  let i = 0;
  while (i <= n) {
    if (radii[i] >= BEND_MAX_RADIUS_M) {
      i++;
      continue;
    }
    const sign = turns[i] >= 0 ? 1 : -1;
    let j = i;
    let minR = radii[i];
    let apexIdx = i;
    while (
      j + 1 <= n &&
      radii[j + 1] < BEND_MAX_RADIUS_M &&
      (turns[j + 1] >= 0 ? 1 : -1) === sign
    ) {
      j++;
      if (radii[j] < minR) {
        minR = radii[j];
        apexIdx = j;
      }
    }

    const startM = Math.max(0, (i - half) * BEND_STEP_M + (BEND_STEP_M * half) / 2);
    const endM = Math.min(totalLen, (j + half) * BEND_STEP_M - (BEND_STEP_M * half) / 2);
    const totalTurn = Math.abs(
      signedAngleDeltaDeg(
        headings[Math.max(0, i - half)],
        headings[Math.min(n, j + half)],
      ),
    );
    const nearJunction = junctionOffsets.some((off) => off > startM - 35 && off < endM + 35);

    if (totalTurn >= BEND_MIN_TURN_DEG && !nearJunction && endM - startM >= 15) {
      const comfortMps = Math.sqrt(BEND_LAT_ACC_MS2 * minR);
      const comfortSpeedKmh = Math.max(20, Math.round((comfortMps * 3.6) / 5) * 5);
      const bendCoords: [number, number][] = [];
      for (let d = startM; d < endM; d += 6) {
        bendCoords.push(interpolatePointOnRoute(coords, cumDist, d));
      }
      bendCoords.push(interpolatePointOnRoute(coords, cumDist, endM));
      out.push({
        startM,
        endM,
        apexM: apexIdx * BEND_STEP_M,
        comfortSpeedKmh,
        right: sign > 0,
        coords: bendCoords,
      });
    }

    i = j + 1;
  }

  return out;
}

/**
 * Match the provider's actual maneuver point against the same selected
 * polyline. Never substitute a nearby bend or a different route branch.
 * Provider offsets are in service metres, not necessarily geometric metres.
 */
function verifiedManeuverOffset(
  route: MapRouteResult, cum: number[], maneuver: RouteManeuver,
): number | null {
  const loc = maneuver.location;
  const total = cum[cum.length - 1];
  if (!loc || !loc.every(Number.isFinite) || !Number.isFinite(total) || total <= 0 ||
      route.distanceMeters <= 0 || typeof maneuver.cumDistanceM !== 'number' ||
      !Number.isFinite(maneuver.cumDistanceM) || maneuver.cumDistanceM < 0) return null;
  const expected = maneuver.cumDistanceM * total / route.distanceMeters;
  const min = Math.max(0, expected - 60), max = Math.min(total, expected + 60);
  let lo = 0, hi = cum.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (cum[mid] < min) lo = mid + 1; else hi = mid; }
  let best = -1, bestDistance = 12;
  for (let i = lo; i < cum.length && cum[i] <= max && i < lo + 300; i++) {
    const distance = haversineDistanceMeters(...loc, ...route.coords[i]);
    if (distance < bestDistance) { best = i; bestDistance = distance; }
  }
  if (best < 0) return null;
  // Loops or closely parallel segments make the maneuver position ambiguous.
  for (let i = lo; i < cum.length && cum[i] <= max && i < lo + 300; i++) {
    if (Math.abs(cum[i] - cum[best]) > 25 &&
        haversineDistanceMeters(...loc, ...route.coords[i]) <= 12) return null;
  }
  return cum[best];
}

/** Correct only an unmistakable opposite ordinary turn, with a verified
 * maneuver location and matching short/long approaches. Keep fork, roundabout,
 * U-turn, straight and unverifiable instructions from the routing service. */
export function reconcileManeuverDirection(
  route: MapRouteResult, cum: number[], maneuver: RouteManeuver | null,
): RouteManeuver | null {
  if (!maneuver || (maneuver.type !== 'turn' && maneuver.type !== 'end of road') ||
      (maneuver.modifier !== 'left' && maneuver.modifier !== 'right' &&
       maneuver.modifier !== 'sharp left' && maneuver.modifier !== 'sharp right')) return maneuver;
  const offset = verifiedManeuverOffset(route, cum, maneuver);
  const total = cum[cum.length - 1];
  if (offset === null || offset < 30 || total - offset < 30) return maneuver;
  const at = interpolatePointOnRoute(route.coords, cum, offset);
  const measure = (distance: number) => {
    const before = interpolatePointOnRoute(route.coords, cum, offset - distance);
    const after = interpolatePointOnRoute(route.coords, cum, offset + distance);
    if (haversineDistanceMeters(...before, ...at) < distance * .65 ||
        haversineDistanceMeters(...at, ...after) < distance * .65) return null;
    return shortestAngleDelta(computeSegmentBearingDeg(...before, ...at), computeSegmentBearingDeg(...at, ...after));
  };
  const near = measure(12), far = measure(30);
  if (near === null || far === null || Math.sign(near) !== Math.sign(far) ||
      Math.abs(near) < 55 || Math.abs(near) > 140 ||
      Math.abs(far) < 55 || Math.abs(far) > 140 ||
      Math.abs(near - far) > 30) return maneuver;
  const right = near > 0;
  if (right === maneuver.modifier.endsWith('right')) return maneuver;
  const modifier = (Math.abs(near) >= 120 && Math.abs(far) >= 120 ? 'sharp ' : '') + (right ? 'right' : 'left');
  // Do not reuse potentially contradictory lane recommendations.
  return { ...maneuver, modifier, label: formatManeuverLabel(maneuver.type, modifier, maneuver.streetName),
    lanes: undefined, geometryCorrected: true };
}

/**
 * Computes live guidance telemetry from the current snapped route progress.
 */
export function computeActiveGuidance(
  route: MapRouteResult,
  snap: RouteSnap | null,
  totalPolylineDistM: number,
  bends: SharpBend[],
  polylineCum?: number[],
): ActiveRouteGuidance {
  const totalRouteDist = Math.max(1, route.distanceMeters || totalPolylineDistM);
  if (!snap) {
    const cum = polylineCum ?? buildRouteCumulativeDistances(route.coords);
    const firstTurnIdx = route.steps.findIndex((s, i) => !(i === 0 && s.type === 'depart'));
    const following =
      firstTurnIdx >= 0 && firstTurnIdx + 1 < route.steps.length
        ? route.steps[firstTurnIdx + 1]
        : null;
    const distAfter =
      firstTurnIdx >= 0 && following
        ? Math.max(0, Math.round(route.steps[firstTurnIdx].distanceMeters || 0))
        : null;
    return {
      nextManeuver: reconcileManeuverDirection(route, cum, route.nextManeuver),
      distanceToNextTurnM: route.nextManeuver ? Math.max(0, route.nextManeuver.cumDistanceM ?? route.nextManeuver.distanceMeters) : null,
      followingManeuver: reconcileManeuverDirection(route, cum, following),
      distanceAfterNextTurnM: distAfter,
      remainingDistanceM: route.distanceMeters,
      remainingDurationMs: route.durationMillis,
      progressPct: 0,
      arrived: false,
      upcomingBend: null,
    };
  }

  const ratio =
    totalPolylineDistM > 0
      ? Math.max(0, Math.min(1, snap.progressM / totalPolylineDistM))
      : 0;
  const scaledProgressM = ratio * totalRouteDist;
  const remainingDistanceM = Math.max(0, totalRouteDist - scaledProgressM);
  const remainingDurationMs = remainingRouteDuration(route, scaledProgressM);
  const progressPct = Math.round(ratio * 1000) / 10;
  const arrived = remainingDistanceM <= 35;

  let nextManeuver: RouteManeuver | null = null;
  let distanceToNextTurnM: number | null = null;
  let followingManeuver: RouteManeuver | null = null;
  let distanceAfterNextTurnM: number | null = null;

  if (arrived) {
    nextManeuver = route.steps[route.steps.length - 1] ?? route.nextManeuver;
    distanceToNextTurnM = 0;
  } else if (route.steps.length > 0) {
    let runningOffset = 0;
    for (let i = 0; i < route.steps.length; i++) {
      const step = route.steps[i];
      const stepOffset = step.cumDistanceM ?? runningOffset;
      runningOffset += step.distanceMeters || 0;
      if (i === 0 && step.type === 'depart') continue;
      const nextStep = i + 1 < route.steps.length ? route.steps[i + 1] : null;
      const nextOffset=nextStep?.cumDistanceM??runningOffset;
      // Keep the first lane instruction until independently measured progress crosses
      // a tightly spaced junction. Never infer a lane connection for the next turn.
      const closeSequence=nextStep&&nextOffset>stepOffset&&nextOffset-stepOffset<=120;
      const roundabout=step.type==='roundabout'||step.type==='rotary'||step.type==='roundabout turn';
      if (stepOffset > scaledProgressM + (roundabout?-12:closeSequence?-3:8)) {
        nextManeuver = step;
        distanceToNextTurnM = Math.max(0, Math.round(stepOffset - scaledProgressM));
        if (nextStep) {
          followingManeuver = nextStep;
          const nextStepOffset = nextStep.cumDistanceM ?? runningOffset;
          distanceAfterNextTurnM = Math.max(0, Math.round(nextStepOffset - stepOffset));
        }
        break;
      }
    }
    if (!nextManeuver) {
      nextManeuver = route.steps[route.steps.length - 1] ?? route.nextManeuver;
      distanceToNextTurnM = Math.round(remainingDistanceM);
    }
  } else {
    nextManeuver = route.nextManeuver;
    distanceToNextTurnM = Math.round(remainingDistanceM);
  }

  let upcomingBend: UpcomingBendAlert | null = null;
  for (const bend of bends) {
    const distToBend = bend.startM - snap.progressM;
    if (distToBend >= -15 && distToBend <= 500) {
      upcomingBend = {
        distanceM: Math.max(0, Math.round(distToBend / 10) * 10),
        comfortSpeedKmh: bend.comfortSpeedKmh,
        right: bend.right,
      };
      break;
    }
  }

  const cum = polylineCum ?? buildRouteCumulativeDistances(route.coords);
  return {
    nextManeuver: reconcileManeuverDirection(route, cum, nextManeuver),
    distanceToNextTurnM,
    followingManeuver: reconcileManeuverDirection(route, cum, followingManeuver),
    distanceAfterNextTurnM,
    remainingDistanceM,
    remainingDurationMs,
    progressPct,
    arrived,
    upcomingBend,
  };
}

/**
 * Returns the 3x3 OSM tile keys surrounding `centerLat, centerLng` (~6.6 x 4.4 km).
 */
export function getSurroundingTileKeys(centerLat: number, centerLng: number): string[] {
  const step = 0.02;
  const keys: string[] = [];
  for (let dLat = -1; dLat <= 1; dLat++) {
    for (let dLng = -1; dLng <= 1; dLng++) {
      keys.push(getOsmTileKey(centerLat + dLat * step, centerLng + dLng * step));
    }
  }
  return Array.from(new Set(keys));
}

/**
 * Returns deduplicated OSM tile keys covering the upcoming corridor along an
 * active route polyline so road signs/cameras/crossings load ahead of arrival.
 */
export function getRouteCorridorTileKeys(
  coords: [number, number][],
  cumDist: number[],
  fromM = 0,
  lookaheadM = 3500,
): string[] {
  if (coords.length < 2 || cumDist.length < coords.length) return [];
  const totalLen = cumDist[cumDist.length - 1];
  const start = Math.max(0, fromM);
  const end = Math.min(totalLen, start + lookaheadM);
  if (end <= start) return [];

  const keys = new Set<string>();
  const stepM = 650;
  for (let d = start; d <= end; d += stepM) {
    const pt = interpolatePointOnRoute(coords, cumDist, d);
    keys.add(getOsmTileKey(pt[0], pt[1]));
  }
  const endPt = interpolatePointOnRoute(coords, cumDist, end);
  keys.add(getOsmTileKey(endPt[0], endPt[1]));
  return Array.from(keys);
}

/**
 * Checks whether a point lies within thresholdM of a route polyline (using
 * downsampled segment checks for speed).
 */
export function isHazardNearRoute(
  lat: number,
  lon: number,
  routeCoords: [number, number][],
  thresholdM = 28,
): boolean {
  if (routeCoords.length < 2) return false;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const latScale = 111_320;
  const lonScale = 111_320 * cosLat;
  const threshSq = thresholdM * thresholdM;
  // Coarse bounding reject (~0.0005 deg padding ~ 55 m)
  const degPad = Math.max(0.0005, thresholdM / 90_000);

  for (let i = 0; i < routeCoords.length - 1; i++) {
    const aLat = routeCoords[i][0];
    const aLon = routeCoords[i][1];
    const bLat = routeCoords[i + 1][0];
    const bLon = routeCoords[i + 1][1];
    const minLa = aLat < bLat ? aLat : bLat;
    const maxLa = aLat > bLat ? aLat : bLat;
    const minLo = aLon < bLon ? aLon : bLon;
    const maxLo = aLon > bLon ? aLon : bLon;
    if (lat < minLa - degPad || lat > maxLa + degPad || lon < minLo - degPad || lon > maxLo + degPad) {
      continue;
    }

    const ax = (aLon - lon) * lonScale;
    const ay = (aLat - lat) * latScale;
    const bx = (bLon - lon) * lonScale;
    const by = (bLat - lat) * latScale;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.001) {
      t = -(ax * dx + ay * dy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const px = ax + t * dx;
    const py = ay + t * dy;
    if (px * px + py * py <= threshSq) {
      return true;
    }
  }
  return false;
}

/**
 * Collects deduplicated road hazard & sign points (cameras, level crossings,
 * STOP signs, traffic signals, pedestrian crossings) from cached OSM tiles
 * surrounding the given coordinate, keeping high-priority points first.
 */
export function collectVisibleOsmHazards(
  centerLat: number,
  centerLng: number,
  maxCount = 260,
  extraTileKeys: string[] = [],
): OsmHazardPoint[] {
  const keys = Array.from(new Set([...getSurroundingTileKeys(centerLat, centerLng), ...extraTileKeys]));
  const seen = new Set<string>();
  const highPriority: OsmHazardPoint[] = [];
  const secondary: OsmHazardPoint[] = [];

  for (const key of keys) {
    const tile = getCachedOsmTile(key);
    if (!tile) continue;
    for (const hz of tile.hazards) {
      if (hz.kind === 'tunnel') continue;
      if (seen.has(hz.id)) continue;
      seen.add(hz.id);
      if (hz.kind === 'camera' || hz.kind === 'crossing' || hz.kind === 'stop') {
        highPriority.push(hz);
      } else {
        secondary.push(hz);
      }
    }
  }

  // Merge cameras from the local compressed binary index so speed & red-light
  // cameras appear immediately offline and without waiting for Overpass.
  let minLat = centerLat - 0.03;
  let maxLat = centerLat + 0.03;
  let minLon = centerLng - 0.03;
  let maxLon = centerLng + 0.03;
  for (const key of extraTileKeys) {
    const bounds = parseOsmTileBounds(key);
    if (!bounds) continue;
    if (bounds.south < minLat) minLat = bounds.south;
    if (bounds.north > maxLat) maxLat = bounds.north;
    if (bounds.west < minLon) minLon = bounds.west;
    if (bounds.east > maxLon) maxLon = bounds.east;
  }
  const indexCams = querySpeedCamerasInBox(minLat, minLon, maxLat, maxLon, maxCount);
  const mergedHighPriority = mergeUniqueCameras(highPriority, indexCams);

  const remaining = Math.max(0, maxCount - mergedHighPriority.length);
  return [...mergedHighPriority, ...secondary.slice(0, remaining)];
}

export function formatEtaTime(durationMs: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return '';
  const arrival = new Date(nowMs + durationMs);
  const hh = String(arrival.getHours()).padStart(2, '0');
  const mm = String(arrival.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface UpcomingSpeedLimitChange {
  limitKmh: number;
  distanceM: number;
  point: [number, number]; // [lat, lng]
}

/**
 * Scans the active route ahead (20..900 m) against cached OSM road tiles to
 * find the next posted speed limit change, ignoring short (<45 m) junction blips
 * (ported from Horizon Maps RouteLimitsAhead.kt).
 */
export function findUpcomingSpeedLimitChange(
  coords: [number, number][],
  cumDist: number[],
  progressM: number,
  currentLimitKmh: number | null,
  explicitTiles?: OsmRoadTile[],
): UpcomingSpeedLimitChange | null {
  if (coords.length < 2 || cumDist.length < coords.length) return null;
  const totalLen = cumDist[cumDist.length - 1];
  const fromM = Math.max(0, progressM + 20);
  const toM = Math.min(totalLen, progressM + 900);
  if (toM <= fromM + 40) return null;

  const tilesMap = new Map<string, OsmRoadTile>();
  if (explicitTiles) {
    for (const tile of explicitTiles) {
      tilesMap.set(tile.key, tile);
    }
  } else {
    for (let d = fromM; d <= toM; d += 180) {
      const pt = interpolatePointOnRoute(coords, cumDist, d);
      const key = getOsmTileKey(pt[0], pt[1]);
      if (!tilesMap.has(key)) {
        const cached = getCachedOsmTile(key);
        if (cached) tilesMap.set(key, cached);
      }
    }
  }
  const tiles = Array.from(tilesMap.values());
  if (tiles.length === 0) return null;

  const stepM = 25;
  const sections: Array<{ startM: number; endM: number; limitKmh: number; point: [number, number] }> = [];

  for (let d = fromM; d <= toM; d += stepM) {
    const pt = interpolatePointOnRoute(coords, cumDist, d);
    const prev = interpolatePointOnRoute(coords, cumDist, Math.max(0, d - 12));
    const next = interpolatePointOnRoute(coords, cumDist, Math.min(totalLen, d + 12));
    const bearing = computeSegmentBearingDeg(prev[0], prev[1], next[0], next[1]);
    const limit = matchSpeedLimitAtPoint(pt[0], pt[1], bearing, tiles);
    if (limit === null) continue;

    const last = sections[sections.length - 1];
    if (last && last.limitKmh === limit && d - last.endM <= stepM + 10) {
      last.endM = d;
    } else {
      sections.push({ startM: d, endM: d + stepM, limitKmh: limit, point: pt });
    }
  }

  for (const sec of sections) {
    if (sec.endM - sec.startM < 45) continue;
    if (currentLimitKmh !== null && sec.limitKmh === currentLimitKmh) continue;
    return {
      limitKmh: sec.limitKmh,
      distanceM: Math.max(10, Math.round((sec.startM - progressM) / 10) * 10),
      point: sec.point,
    };
  }

  return null;
}

export interface DynamicCameraTarget {
  zoom: number;
  pitch: number;
  flatteningForTurn: boolean;
}

/**
 * Computes dynamic camera zoom (based on speed) and pitch (flattens gently
 * toward 2D before complex turns/roundabouts so junction geometry is clear).
 */
export function computeDynamicCameraTarget(
  view3D: boolean,
  speedKmh: number,
  guidance: ActiveRouteGuidance | null,
  autoZoom: boolean,
  flattenAtTurns: boolean,
  fallbackZoom: number,
): DynamicCameraTarget {
  const safeSpeed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  const stops = [[0, 17.85], [35, 17.65], [65, 17.2], [95, 16.7], [130, 16.25]];
  let zoom = fallbackZoom;
  if (autoZoom) {
    zoom = stops[stops.length - 1][1];
    for (let i = 1; i < stops.length; i++) {
      const [hiSpeed, hiZoom] = stops[i];
      const [loSpeed, loZoom] = stops[i - 1];
      if (safeSpeed <= hiSpeed) {
        zoom = loZoom + (hiZoom - loZoom) * (safeSpeed - loSpeed) / (hiSpeed - loSpeed);
        break;
      }
    }
    if (!view3D) zoom -= 1.2;
  }

  const maneuverType = guidance?.nextManeuver?.type ?? '';
  const isTurn = Boolean(guidance && !guidance.arrived && maneuverType &&
    !['depart', 'continue', 'new name', 'arrive'].includes(maneuverType));
  const distance = guidance?.distanceToNextTurnM ?? null;
  const approach = Math.min(330, Math.max(150, 125 + safeSpeed * 2));
  const ratio = isTurn && distance !== null && Number.isFinite(distance) && distance >= 0
    ? Math.max(0, Math.min(1, (approach - distance) / (approach - 90))) : 0;
  const blend = ratio * ratio * (3 - 2 * ratio);
  const flatteningForTurn = view3D && flattenAtTurns && blend > 0;
  const basePitch = 42 + Math.min(safeSpeed, 110) / 110 * 2;
  const pitch = view3D ? (flatteningForTurn ? basePitch + (10 - basePitch) * blend : basePitch) : 0;
  if (autoZoom) zoom = Math.min(18, zoom + blend * 0.45);

  return { zoom, pitch, flatteningForTurn };
}

export interface NextTurnArrow {
  lat: number;
  lng: number;
  bearingDeg: number;
}

/**
 * Computes the placement & outgoing road bearing for the bold white arrow
 * rendered directly on the upcoming turn/roundabout junction along the route.
 */
export function computeNextTurnArrow(
  route: MapRouteResult | null,
  cumDist: number[],
  guidance: ActiveRouteGuidance | null,
): NextTurnArrow | null {
  if (!route || route.coords.length < 2 || cumDist.length < route.coords.length || !guidance) {
    return null;
  }
  const m = guidance.nextManeuver;
  if (
    !m ||
    m.type === 'depart' ||
    m.type === 'arrive' ||
    m.type === 'continue' ||
    m.type === 'new name' ||
    typeof m.cumDistanceM !== 'number'
  ) {
    return null;
  }
  if (guidance.distanceToNextTurnM !== null && guidance.distanceToNextTurnM > 1200) {
    return null;
  }

  const totalLen = cumDist[cumDist.length - 1];
  const offset = verifiedManeuverOffset(route, cumDist, m) ?? (m.cumDistanceM * totalLen / Math.max(1, route.distanceMeters));
  const at = interpolatePointOnRoute(route.coords, cumDist, offset);
  const ahead = interpolatePointOnRoute(
    route.coords,
    cumDist,
    Math.min(totalLen, offset + 26),
  );
  const behind = interpolatePointOnRoute(
    route.coords,
    cumDist,
    Math.max(0, offset - 10),
  );
  const useAhead =
    Math.abs(ahead[0] - at[0]) > 1e-6 || Math.abs(ahead[1] - at[1]) > 1e-6;
  const bearingDeg = useAhead
    ? computeSegmentBearingDeg(at[0], at[1], ahead[0], ahead[1])
    : computeSegmentBearingDeg(behind[0], behind[1], at[0], at[1]);

  return { lat: at[0], lng: at[1], bearingDeg };
}

export interface PersistedActiveRouteSummary {
  provider?: 'tomtom';
  coords: [number, number][];
  distanceMeters: number;
  durationMillis: number;
  nextManeuver?: RouteManeuver | null;
  steps?: RouteManeuver[];
  throughLanes?: RouteThroughLaneSection[];
}

export interface PersistedRouteTarget {
  destination: { name: string; address?: string; lat: number; lng: number } & NavigationRouteOptions;
  selectedRouteIndex: number;
  savedAt: number;
  route?: PersistedActiveRouteSummary;
}

export const ACTIVE_ROUTE_STORAGE_KEY = 'moondrive:active-route:v1';
export const ACTIVE_ROUTE_UPDATED_EVENT = 'moondrive:active-route-updated';
const ACTIVE_ROUTE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_PERSISTED_ROUTE_COORDS = 60_000;

let cachedFullRoute: PersistedActiveRouteSummary | null = null;
let cachedFullRouteKey = '';

function makeRouteCacheKey(
  destination: { lat: number; lng: number } & NavigationRouteOptions,
  selectedRouteIndex: number,
): string {
  return `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}:${selectedRouteIndex}:${JSON.stringify([destination.waypoints??[],destination.avoid??[]])}`; 
}

// Preserve every intersection: evenly subsampling can cut across streets and lose turn geometry.
function persistedCoords(coords: [number, number][]): [number, number][] {
  return coords.map(([lat,lng])=>[Number(lat.toFixed(6)),Number(lng.toFixed(6))]);
}
function cleanLanes(raw: unknown) {
  if (!Array.isArray(raw)) return undefined;
  const lanes=raw.slice(0,20).filter(l=>l && Array.isArray(l.indications) && typeof l.valid==='boolean').map(l=>({
    indications:l.indications.filter((i:unknown)=>typeof i==='string').slice(0,12),
    valid:l.valid,...(typeof l.validIndication==='string'?{validIndication:l.validIndication}:{})
  }));
  return lanes.length?lanes:undefined;
}
function cleanThroughLanes(raw: unknown): RouteThroughLaneSection[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items:RouteThroughLaneSection[]=[];
  for(const s of raw.slice(0,1000)){
    if(!s||!Number.isFinite(s.startM)||!Number.isFinite(s.endM)||s.startM<0||s.endM<s.startM)continue;
    const lanes=cleanLanes(s.lanes);if(lanes)items.push({startM:s.startM,endM:s.endM,lanes,
      ...(Array.isArray(s.location)&&s.location.length===2&&s.location.every(Number.isFinite)?{location:s.location as [number,number]}:{})});
  }
  return items.length?items:undefined;
}

function sanitizePersistedManeuver(raw: unknown): RouteManeuver | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Partial<RouteManeuver>;
  if (typeof m.type !== 'string' || typeof m.label !== 'string') return null;
  const location: [number, number] | undefined =
    Array.isArray(m.location) &&
    m.location.length >= 2 &&
    typeof m.location[0] === 'number' &&
    typeof m.location[1] === 'number' &&
    Number.isFinite(m.location[0]) &&
    Number.isFinite(m.location[1])
      ? [Number(m.location[0].toFixed(5)), Number(m.location[1].toFixed(5))]
      : undefined;
  return {
    type: m.type,
    ...(typeof m.modifier === 'string' ? { modifier: m.modifier } : {}),
    streetName: typeof m.streetName === 'string' ? m.streetName : '',
    distanceMeters:
      typeof m.distanceMeters === 'number' && Number.isFinite(m.distanceMeters)
        ? Math.max(0, Math.round(m.distanceMeters))
        : 0,
    ...(typeof m.cumDistanceM === 'number' && Number.isFinite(m.cumDistanceM)
      ? { cumDistanceM: Math.max(0, Math.round(m.cumDistanceM)) }
      : {}),
    ...(typeof m.cumDurationMs==='number'&&Number.isFinite(m.cumDurationMs)&&m.cumDurationMs>=0?{cumDurationMs:Math.round(m.cumDurationMs)}:{}),
    ...(location ? { location } : {}),
    ...(cleanLanes(m.lanes) ? {lanes:cleanLanes(m.lanes)} : {}),
    label: m.label,
  };
}

function sanitizePersistedSteps(raw: unknown): RouteManeuver[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: RouteManeuver[] = [];
  for (const item of raw) {
    const clean = sanitizePersistedManeuver(item);
    if (clean) out.push(clean);
    if (out.length >= 3000) break;
  }
  return out.length > 0 ? out : undefined;
}

function sanitizePersistedRouteSummary(raw: unknown): PersistedActiveRouteSummary | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<PersistedActiveRouteSummary>;
  if (candidate.provider==='tomtom') return undefined;
  if (!Array.isArray(candidate.coords) || candidate.coords.length < 2 || candidate.coords.length > MAX_PERSISTED_ROUTE_COORDS) return undefined;
  const coords: [number, number][] = [];
  for (const pt of candidate.coords) {
    if (
      Array.isArray(pt) &&
      pt.length >= 2 &&
      typeof pt[0] === 'number' &&
      typeof pt[1] === 'number' &&
      Number.isFinite(pt[0]) &&
      Number.isFinite(pt[1]) && Math.abs(pt[0])<=90 && Math.abs(pt[1])<=180
    ) {
      coords.push([pt[0], pt[1]]);
    } else return undefined;
  }
  if (coords.length < 2) return undefined;
  const nextManeuver = sanitizePersistedManeuver(candidate.nextManeuver);
  const steps = sanitizePersistedSteps(candidate.steps);
  return {
    coords,
    distanceMeters:
      typeof candidate.distanceMeters === 'number' && Number.isFinite(candidate.distanceMeters)
        ? Math.max(0, candidate.distanceMeters)
        : 0,
    durationMillis:
      typeof candidate.durationMillis === 'number' && Number.isFinite(candidate.durationMillis)
        ? Math.max(0, candidate.durationMillis)
        : 0,
    ...(nextManeuver ? { nextManeuver } : {}),
    ...(steps ? { steps } : {}),
    ...(cleanThroughLanes(candidate.throughLanes) ? {throughLanes:cleanThroughLanes(candidate.throughLanes)} : {}),
  };
}

function emitActiveRouteUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(ACTIVE_ROUTE_UPDATED_EVENT));
  }
}

export function saveActiveRouteDestination(
  destination: PersistedRouteTarget['destination'],
  selectedRouteIndex = 0,
  route?: PersistedActiveRouteSummary,
): void {
  const validRoute =
    route && Array.isArray(route.coords) && route.coords.length >= 2 ? route : undefined;
  if (validRoute) {
    cachedFullRoute = validRoute;
    cachedFullRouteKey = makeRouteCacheKey(destination, selectedRouteIndex);
  } else {
    cachedFullRoute = null;
    cachedFullRouteKey = '';
  }

  try {
    const cleanNext = sanitizePersistedManeuver(validRoute?.nextManeuver);
    const cleanSteps = sanitizePersistedSteps(validRoute?.steps);
    const payload: PersistedRouteTarget = {
      destination,
      selectedRouteIndex,
      savedAt: Date.now(),
      ...(validRoute && validRoute.provider!=='tomtom' && validRoute.coords.length <= MAX_PERSISTED_ROUTE_COORDS
        ? {
            route: {
              coords: persistedCoords(validRoute.coords),
              distanceMeters: validRoute.distanceMeters,
              durationMillis: validRoute.durationMillis,
              ...(cleanNext ? { nextManeuver: cleanNext } : {}),
              ...(cleanSteps ? { steps: cleanSteps } : {}),
              ...(cleanThroughLanes(validRoute.throughLanes) ? {throughLanes:cleanThroughLanes(validRoute.throughLanes)} : {}),
            },
          }
        : {}),
    };
    try { localStorage.setItem(ACTIVE_ROUTE_STORAGE_KEY, JSON.stringify(payload)); }
    catch { localStorage.setItem(ACTIVE_ROUTE_STORAGE_KEY, JSON.stringify({destination,selectedRouteIndex,savedAt:payload.savedAt})); }
  } catch {
    // Ignore storage quota / privacy errors
  }
  emitActiveRouteUpdated();
}

export function loadActiveRouteDestination(nowMs: number = Date.now()): PersistedRouteTarget | null {
  try {
    const raw = localStorage.getItem(ACTIVE_ROUTE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedRouteTarget>;
    const dest = parsed?.destination;
    if (
      !dest ||
      typeof dest.name !== 'string' ||
      typeof dest.lat !== 'number' ||
      typeof dest.lng !== 'number' ||
      !Number.isFinite(dest.lat) ||
      !Number.isFinite(dest.lng) || Math.abs(dest.lat)>90 || Math.abs(dest.lng)>180
    ) {
      return null;
    }
    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0;
    if (!Number.isFinite(savedAt) || !savedAt || savedAt>nowMs || nowMs - savedAt > ACTIVE_ROUTE_MAX_AGE_MS) {
      localStorage.removeItem(ACTIVE_ROUTE_STORAGE_KEY);
      cachedFullRoute = null;
      cachedFullRouteKey = '';
      return null;
    }
    const selectedRouteIndex =
      typeof parsed.selectedRouteIndex === 'number' && parsed.selectedRouteIndex >= 0
        ? Math.floor(parsed.selectedRouteIndex)
        : 0;
    const key = makeRouteCacheKey(dest, selectedRouteIndex);
    const persistedRoute =
      cachedFullRoute && cachedFullRouteKey === key
        ? cachedFullRoute
        : sanitizePersistedRouteSummary(parsed.route);

    return {
      destination: {
        name: dest.name,
        ...(typeof dest.address === 'string' ? { address: dest.address } : {}),
        lat: dest.lat,
        lng: dest.lng,
        ...(Array.isArray(dest.waypoints) && dest.waypoints.length<=10 && dest.waypoints.every(p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180) ? {waypoints:dest.waypoints} : {}),
        ...(Array.isArray(dest.avoid) && dest.avoid.every(f=>['toll','ferry','motorway','unpaved'].includes(f)) ? {avoid:dest.avoid} : {}),
      },
      selectedRouteIndex,
      savedAt,
      ...(persistedRoute ? { route: persistedRoute } : {}),
    };
  } catch {
    return null;
  }
}

export function clearActiveRouteDestination(): void {
  cachedFullRoute = null;
  cachedFullRouteKey = '';
  try {
    localStorage.removeItem(ACTIVE_ROUTE_STORAGE_KEY);
  } catch {
    // Ignore
  }
  emitActiveRouteUpdated();
}

export interface UpcomingRouteSignMatch {
  hazard: OsmHazardPoint;
  distanceM: number;
}

/**
 * Finds the nearest upcoming STOP sign, traffic signal, or pedestrian crossing
 * strictly along the active route polyline ahead of the vehicle's progress.
 */
export function findClosestAheadRouteSign(
  coords: [number, number][],
  cumDist: number[],
  progressM: number,
  segmentIndex = 0,
  maxRangeM = 175,
  explicitTiles?: OsmRoadTile[],
): UpcomingRouteSignMatch | null {
  if (coords.length < 2 || cumDist.length < coords.length) return null;
  const totalLen = cumDist[cumDist.length - 1];
  const fromM = Math.max(0, progressM + 10);
  const toM = Math.min(totalLen, progressM + maxRangeM);
  if (toM <= fromM) return null;

  const corridorKeys = getRouteCorridorTileKeys(coords, cumDist, progressM, maxRangeM + 200);
  const hazards: OsmHazardPoint[] = explicitTiles
    ? explicitTiles.flatMap((tile) => tile.hazards)
    : (() => {
        const seen = new Set<string>();
        const out: OsmHazardPoint[] = [];
        for (const k of corridorKeys) {
          const tile = getCachedOsmTile(k);
          if (!tile) continue;
          for (const hz of tile.hazards) {
            if (hz.kind !== 'stop' && hz.kind !== 'traffic_signal' && hz.kind !== 'crossing_ped') {
              continue;
            }
            if (seen.has(hz.id)) continue;
            seen.add(hz.id);
            out.push(hz);
          }
        }
        return out;
      })();

  let best: OsmHazardPoint | null = null;
  let bestAhead = Infinity;
  const searchStart = Math.max(0, segmentIndex - 1);

  for (const hz of hazards) {
    if (hz.kind !== 'stop' && hz.kind !== 'traffic_signal' && hz.kind !== 'crossing_ped') {
      continue;
    }
    const snap = snapPositionToRoute(coords, cumDist, hz.lat, hz.lon, searchStart, null);
    if (!snap || snap.distanceM > 26) continue;
    const aheadM = snap.progressM - progressM;
    if (aheadM < 10 || aheadM > maxRangeM) continue;
    if (aheadM < bestAhead) {
      bestAhead = aheadM;
      best = hz;
    }
  }

  if (!best) return null;
  return {
    hazard: best,
    distanceM: Math.max(10, Math.round(bestAhead / 10) * 10),
  };
}

/**
 * Finds the nearest upcoming speed camera strictly ahead of the vehicle
 * within maxRangeM along the current heading (free-drive mode).
 */
export function findClosestAheadCamera(
  lat: number,
  lon: number,
  headingDeg: number,
  maxRangeM = 500,
  explicitTiles?: OsmRoadTile[],
): UpcomingRouteSignMatch | null {
  const hazards = explicitTiles
    ? explicitTiles.flatMap((tile) => tile.hazards)
    : mergeUniqueCameras(
        collectVisibleOsmHazards(lat, lon, maxRangeM + 150),
        querySpeedCamerasNear(lat, lon, maxRangeM + 100),
      );
  let best: OsmHazardPoint | null = null;
  let bestDist = Infinity;

  for (const hz of hazards) {
    if (hz.kind !== 'camera') continue;
    const dist = haversineDistanceMeters(lat, lon, hz.lat, hz.lon);
    if (dist > maxRangeM || dist < 5) continue;
    const bearing = computeSegmentBearingDeg(lat, lon, hz.lat, hz.lon);
    const angleDiff = Math.abs(shortestAngleDelta(headingDeg, bearing));
    if (angleDiff > 40) continue;
    const lateral = dist * Math.sin((angleDiff * Math.PI) / 180);
    if (lateral > 32) continue;
    if (dist < bestDist) {
      bestDist = dist;
      best = hz;
    }
  }

  if (!best) return null;
  return {
    hazard: best,
    distanceM: Math.max(10, Math.round(bestDist / 10) * 10),
  };
}

/**
 * Finds the nearest upcoming speed camera strictly along the active route
 * polyline ahead of the vehicle's progress.
 */
export function findClosestAheadRouteCamera(
  coords: [number, number][],
  cumDist: number[],
  progressM: number,
  segmentIndex = 0,
  maxRangeM = 600,
  explicitTiles?: OsmRoadTile[],
): UpcomingRouteSignMatch | null {
  if (coords.length < 2 || cumDist.length < coords.length) return null;
  const totalLen = cumDist[cumDist.length - 1];
  const fromM = Math.max(0, progressM + 5);
  const toM = Math.min(totalLen, progressM + maxRangeM);
  if (toM <= fromM) return null;

  const corridorKeys = getRouteCorridorTileKeys(coords, cumDist, progressM, maxRangeM + 200);
  const hazards: OsmHazardPoint[] = explicitTiles
    ? explicitTiles.flatMap((tile) => tile.hazards)
    : (() => {
        const seen = new Set<string>();
        const out: OsmHazardPoint[] = [];
        let minLat = Infinity;
        let maxLat = -Infinity;
        let minLon = Infinity;
        let maxLon = -Infinity;
        for (const k of corridorKeys) {
          const bounds = parseOsmTileBounds(k);
          if (bounds) {
            if (bounds.south < minLat) minLat = bounds.south;
            if (bounds.north > maxLat) maxLat = bounds.north;
            if (bounds.west < minLon) minLon = bounds.west;
            if (bounds.east > maxLon) maxLon = bounds.east;
          }
          const tile = getCachedOsmTile(k);
          if (!tile) continue;
          for (const hz of tile.hazards) {
            if (hz.kind !== 'camera') continue;
            if (seen.has(hz.id)) continue;
            seen.add(hz.id);
            out.push(hz);
          }
        }
        if (Number.isFinite(minLat) && Number.isFinite(minLon)) {
          return mergeUniqueCameras(out, querySpeedCamerasInBox(minLat, minLon, maxLat, maxLon));
        }
        return out;
      })();

  let best: OsmHazardPoint | null = null;
  let bestAhead = Infinity;
  const searchStart = Math.max(0, segmentIndex - 1);

  for (const hz of hazards) {
    if (hz.kind !== 'camera') continue;
    const snap = snapPositionToRoute(coords, cumDist, hz.lat, hz.lon, searchStart, null);
    if (!snap || snap.distanceM > 32) continue;
    const aheadM = snap.progressM - progressM;
    if (aheadM < 5 || aheadM > maxRangeM) continue;
    if (aheadM < bestAhead) {
      bestAhead = aheadM;
      best = hz;
    }
  }

  if (!best) return null;
  return {
    hazard: best,
    distanceM: Math.max(10, Math.round(bestAhead / 10) * 10),
  };
}

export const AVERAGE_SPEED_ZONE_MIN_M = 300;
export const AVERAGE_SPEED_ZONE_MAX_M = 12_000;
export const AVERAGE_SPEED_ZONE_FREE_MAX_M = 4_000;
export const AVERAGE_SPEED_ZONE_PASS_RADIUS_M = 45;
export const AVERAGE_SPEED_ZONE_MAX_AGE_MS = 20 * 60 * 1000;

export interface AverageSpeedZoneState {
  startCameraId: string;
  startAtMs: number;
  startProgressM: number | null;
  startLat: number;
  startLon: number;
  distanceSamplesM: number;
  lastLat: number;
  lastLon: number;
  endCameraId: string;
  endProgressM: number | null;
  endLat: number;
  endLon: number;
  limitKmh: number | null;
  totalZoneDistanceM: number;
}

export interface AverageSpeedZoneReading {
  avgSpeedKmh: number;
  limitKmh: number | null;
  remainingM: number;
  progressPct: number;
  status: 'ok' | 'warn' | 'crit';
  zoneDistanceM: number;
}

export interface AverageSpeedZoneUpdateInput {
  nowMs: number;
  lat: number;
  lon: number;
  headingDeg: number;
  speedKmh: number;
  gpsLive: boolean;
  routeCoords?: [number, number][] | null;
  routeCumDist?: number[] | null;
  routeSnap?: RouteSnap | null;
  speedLimitKmh: number | null;
  explicitTiles?: OsmRoadTile[];
}

function collectCamerasForAverageZone(
  lat: number,
  lon: number,
  routeCoords: [number, number][] | null,
  routeCumDist: number[] | null,
  routeSnap: RouteSnap | null,
  explicitTiles?: OsmRoadTile[],
): OsmHazardPoint[] {
  if (explicitTiles) {
    const seen = new Set<string>();
    const out: OsmHazardPoint[] = [];
    for (const tile of explicitTiles) {
      for (const hz of tile.hazards) {
        if (hz.kind !== 'camera' || seen.has(hz.id)) continue;
        seen.add(hz.id);
        out.push(hz);
      }
    }
    return out;
  }

  const corridorKeys =
    routeCoords && routeCumDist && routeCoords.length >= 2 && routeCumDist.length >= routeCoords.length && routeSnap
      ? getRouteCorridorTileKeys(routeCoords, routeCumDist, Math.max(0, routeSnap.progressM - 100), AVERAGE_SPEED_ZONE_MAX_M + 300)
      : [];
  const allKeys = Array.from(new Set([...getSurroundingTileKeys(lat, lon), ...corridorKeys]));
  const seen = new Set<string>();
  const out: OsmHazardPoint[] = [];
  let minLat = lat - 0.03;
  let maxLat = lat + 0.03;
  let minLon = lon - 0.03;
  let maxLon = lon + 0.03;
  for (const key of allKeys) {
    const bounds = parseOsmTileBounds(key);
    if (bounds) {
      if (bounds.south < minLat) minLat = bounds.south;
      if (bounds.north > maxLat) maxLat = bounds.north;
      if (bounds.west < minLon) minLon = bounds.west;
      if (bounds.east > maxLon) maxLon = bounds.east;
    }
    const tile = getCachedOsmTile(key);
    if (!tile) continue;
    for (const hz of tile.hazards) {
      if (hz.kind !== 'camera' || seen.has(hz.id)) continue;
      seen.add(hz.id);
      out.push(hz);
    }
  }
  return mergeUniqueCameras(out, querySpeedCamerasInBox(minLat, minLon, maxLat, maxLon));
}

/**
 * Tracks entry, progression, and exit of an average-speed check zone formed by
 * two consecutive speed cameras along the active route (or ahead along heading
 * in free-drive mode).
 */
export function updateAverageSpeedZoneState(
  prev: AverageSpeedZoneState | null,
  input: AverageSpeedZoneUpdateInput,
): AverageSpeedZoneState | null {
  const {
    nowMs,
    lat,
    lon,
    headingDeg,
    speedKmh,
    gpsLive,
    routeCoords = null,
    routeCumDist = null,
    routeSnap = null,
    speedLimitKmh,
    explicitTiles,
  } = input;

  if (prev && nowMs - prev.startAtMs > AVERAGE_SPEED_ZONE_MAX_AGE_MS) {
    return null;
  }

  if (!gpsLive) {
    return prev;
  }

  const onRoute =
    Boolean(routeCoords) &&
    Boolean(routeCumDist) &&
    Boolean(routeSnap) &&
    (routeCoords?.length ?? 0) >= 2 &&
    (routeCumDist?.length ?? 0) >= (routeCoords?.length ?? 0) &&
    (routeSnap?.distanceM ?? Infinity) <= 50;

  if (prev) {
    // Route-locked exit check
    if (prev.endProgressM !== null && onRoute && routeSnap) {
      if (routeSnap.progressM >= prev.endProgressM - 15) {
        return null;
      }
      // If user jumped backwards before start camera (e.g. reroute/reset)
      if (prev.startProgressM !== null && routeSnap.progressM < prev.startProgressM - 150) {
        return null;
      }
      return {
        ...prev,
        lastLat: lat,
        lastLon: lon,
      };
    }

    // Free-drive or rerouted fallback progression
    const stepM = haversineDistanceMeters(prev.lastLat, prev.lastLon, lat, lon);
    const addedM = stepM >= 2 && stepM <= 500 ? stepM : 0;
    const distanceSamplesM = prev.distanceSamplesM + addedM;
    const distToEnd = haversineDistanceMeters(lat, lon, prev.endLat, prev.endLon);

    if (distanceSamplesM >= 250 && distToEnd <= AVERAGE_SPEED_ZONE_PASS_RADIUS_M) {
      return null;
    }
    if (distanceSamplesM > prev.totalZoneDistanceM + 250) {
      return null;
    }

    return {
      ...prev,
      distanceSamplesM,
      lastLat: lat,
      lastLon: lon,
    };
  }

  // Only initiate a zone while actually moving
  if (speedKmh < 5) return null;

  const cameras = collectCamerasForAverageZone(
    lat,
    lon,
    onRoute ? routeCoords : null,
    onRoute ? routeCumDist : null,
    onRoute ? routeSnap : null,
    explicitTiles,
  );
  if (cameras.length < 2) return null;

  // Prefer route-aligned pairing when following an active route
  if (onRoute && routeCoords && routeCumDist && routeSnap) {
    const searchStart = Math.max(0, routeSnap.segmentIndex - 2);
    let startCam: { hz: OsmHazardPoint; progressM: number; absDelta: number } | null = null;
    const snappedCams: Array<{ hz: OsmHazardPoint; progressM: number }> = [];

    for (const hz of cameras) {
      const snap = snapPositionToRoute(routeCoords, routeCumDist, hz.lat, hz.lon, searchStart, null);
      if (!snap || snap.distanceM > 35) continue;
      snappedCams.push({ hz, progressM: snap.progressM });
      const delta = snap.progressM - routeSnap.progressM;
      // Passing camera window: 25 m behind to 25 m ahead
      if (delta >= -25 && delta <= 25) {
        const absDelta = Math.abs(delta);
        if (!startCam || absDelta < startCam.absDelta) {
          startCam = { hz, progressM: snap.progressM, absDelta };
        }
      }
    }

    if (!startCam) return null;

    let endCam: { hz: OsmHazardPoint; progressM: number; gapM: number } | null = null;
    for (const item of snappedCams) {
      if (item.hz.id === startCam.hz.id) continue;
      const gapM = item.progressM - startCam.progressM;
      if (gapM < AVERAGE_SPEED_ZONE_MIN_M || gapM > AVERAGE_SPEED_ZONE_MAX_M) continue;
      if (!endCam || gapM < endCam.gapM) {
        endCam = { hz: item.hz, progressM: item.progressM, gapM };
      }
    }

    if (!endCam) return null;

    return {
      startCameraId: startCam.hz.id,
      startAtMs: nowMs,
      startProgressM: startCam.progressM,
      startLat: startCam.hz.lat,
      startLon: startCam.hz.lon,
      distanceSamplesM: 0,
      lastLat: lat,
      lastLon: lon,
      endCameraId: endCam.hz.id,
      endProgressM: endCam.progressM,
      endLat: endCam.hz.lat,
      endLon: endCam.hz.lon,
      limitKmh: startCam.hz.maxspeed ?? endCam.hz.maxspeed ?? speedLimitKmh,
      totalZoneDistanceM: Math.round(endCam.gapM),
    };
  }

  // Free-drive pairing along current heading
  let startCam: { hz: OsmHazardPoint; distM: number } | null = null;
  for (const hz of cameras) {
    const distM = haversineDistanceMeters(lat, lon, hz.lat, hz.lon);
    if (distM > 35) continue;
    if (!startCam || distM < startCam.distM) {
      startCam = { hz, distM };
    }
  }
  if (!startCam) return null;

  let endCam: { hz: OsmHazardPoint; distM: number } | null = null;
  for (const hz of cameras) {
    if (hz.id === startCam.hz.id) continue;
    const distM = haversineDistanceMeters(startCam.hz.lat, startCam.hz.lon, hz.lat, hz.lon);
    if (distM < AVERAGE_SPEED_ZONE_MIN_M || distM > AVERAGE_SPEED_ZONE_FREE_MAX_M) continue;
    const bearing = computeSegmentBearingDeg(startCam.hz.lat, startCam.hz.lon, hz.lat, hz.lon);
    const angleDiff = Math.abs(shortestAngleDelta(headingDeg, bearing));
    if (angleDiff > 35) continue;
    const lateral = distM * Math.sin((angleDiff * Math.PI) / 180);
    if (lateral > 80) continue;
    if (!endCam || distM < endCam.distM) {
      endCam = { hz, distM };
    }
  }
  if (!endCam) return null;

  return {
    startCameraId: startCam.hz.id,
    startAtMs: nowMs,
    startProgressM: null,
    startLat: startCam.hz.lat,
    startLon: startCam.hz.lon,
    distanceSamplesM: 0,
    lastLat: lat,
    lastLon: lon,
    endCameraId: endCam.hz.id,
    endProgressM: null,
    endLat: endCam.hz.lat,
    endLon: endCam.hz.lon,
    limitKmh: startCam.hz.maxspeed ?? endCam.hz.maxspeed ?? speedLimitKmh,
    totalZoneDistanceM: Math.round(endCam.distM),
  };
}

/**
 * Computes the current average speed, remaining distance, progress percentage,
 * and overspeed status inside an active average-speed zone.
 */
export function computeAverageSpeedZoneReading(
  state: AverageSpeedZoneState | null,
  nowMs: number,
  routeProgressM: number | null,
  currentLat: number,
  currentLon: number,
): AverageSpeedZoneReading | null {
  if (!state) return null;

  const useRoute = state.startProgressM !== null && state.endProgressM !== null && routeProgressM !== null;
  const drivenM = useRoute
    ? Math.max(0, (routeProgressM as number) - (state.startProgressM as number))
    : Math.max(0, state.distanceSamplesM);
  const remainingM = useRoute
    ? Math.max(0, (state.endProgressM as number) - (routeProgressM as number))
    : Math.max(0, haversineDistanceMeters(currentLat, currentLon, state.endLat, state.endLon));

  const elapsedS = Math.max(1, (nowMs - state.startAtMs) / 1000);
  const avgSpeedKmh = drivenM < 10 ? 0 : Math.round((drivenM / elapsedS) * 3.6);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round((drivenM / Math.max(1, state.totalZoneDistanceM)) * 100)),
  );

  let status: 'ok' | 'warn' | 'crit' = 'ok';
  if (state.limitKmh !== null) {
    const delta = avgSpeedKmh - state.limitKmh;
    if (delta >= 10) status = 'crit';
    else if (delta >= 5) status = 'warn';
  }

  return {
    avgSpeedKmh,
    limitKmh: state.limitKmh,
    remainingM: Math.round(remainingM),
    progressPct,
    status,
    zoneDistanceM: state.totalZoneDistanceM,
  };
}

export interface LaneRoadArrow {
  lat: number;
  lng: number;
  bearingDeg: number;
  indication: string;
  valid: boolean;
}

export interface LaneGuidanceMapOverlay {
  corridorCoords: [number, number][]; // [lat, lng] shifted into target lane
  targetLaneIndex: number;
  laneCount: number;
  arrows: LaneRoadArrow[];
}

function offsetLatLngLateral(
  lat: number,
  lng: number,
  bearingDeg: number,
  rightMeters: number,
): [number, number] {
  const rad = ((bearingDeg + 90) * Math.PI) / 180;
  const dNorth = Math.cos(rad) * rightMeters;
  const dEast = Math.sin(rad) * rightMeters;
  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  return [lat + dNorth / 111_320, lng + dEast / (111_320 * cosLat)];
}

/**
 * Builds an on-map lane guidance overlay (green corridor shifted smoothly into
 * the recommended lane(s) + rows of painted lane arrows across the road) from
 * OSRM intersections[].lanes when approaching a turn maneuver.
 */
export function buildLaneGuidanceOverlay(
  route: MapRouteResult | null,
  cumDist: number[],
  guidance: ActiveRouteGuidance | null,
  maxShowDistanceM = 500,
  progressM: number | null = null,
): LaneGuidanceMapOverlay | null {
  if (
    !route ||
    route.coords.length < 2 ||
    cumDist.length < route.coords.length ||
    !guidance ||
    guidance.arrived
  ) {
    return null;
  }

  const m = guidance.nextManeuver;
  if (m?.geometryCorrected) return null;
  const distToTurn = guidance.distanceToNextTurnM;
  const totalLen = cumDist[cumDist.length-1];
  const ratio=route.distanceMeters>0?route.distanceMeters/Math.max(1,totalLen):1;
  const providerProgress=progressM===null?null:progressM*ratio;
  const resolved = resolveSmartLaneGuidance({
    maneuver: m,
    distanceToTurnM: distToTurn,
    throughLanes: route.throughLanes,
    progressM:providerProgress,
    maxShowDistanceM,
  });

  if (!resolved || resolved.lanes.length < 2) {
    return null;
  }

  const targetOffsetEndM =
    resolved.source === 'through' && typeof resolved.endM === 'number'
      ? resolved.endM
      : m && typeof m.cumDistanceM === 'number'
        ? m.cumDistanceM
        : null;
  if (targetOffsetEndM === null) {
    return null;
  }

  const distToAnchor =
    resolved.source === 'through' && typeof resolved.endM === 'number' && progressM !== null
      ? Math.max(0, resolved.endM - (providerProgress??0))
      : distToTurn;
  if (
    distToAnchor === null ||
    !Number.isFinite(distToAnchor) ||
    distToAnchor > maxShowDistanceM ||
    distToAnchor < 0
  ) {
    return null;
  }

  const lanes = resolved.lanes;
  const laneCount = lanes.length;
  const validIndices: number[] = [];
  for (let i = 0; i < laneCount; i += 1) {
    if (lanes[i].valid) validIndices.push(i);
  }
  if (validIndices.length === 0) return null;

  const avgValidIdx = validIndices.reduce((sum, idx) => sum + idx, 0) / validIndices.length;
  const centerIdx = (laneCount - 1) / 2;
  const laneWidthM = 3.5;
  const targetOffsetM = (avgValidIdx - centerIdx) * laneWidthM;

  const turnDistM = Math.max(0, Math.min(totalLen, targetOffsetEndM/ratio));
  const approachLenM = Math.min(turnDistM, Math.max(120, Math.min(520, distToAnchor + 40)));
  const startDistM = Math.max(0, turnDistM - approachLenM);
  const rampInM = Math.min(55, approachLenM * 0.35);

  const corridorCoords: [number, number][] = [];
  const sampleStepM = 14;
  for (let d = startDistM; d <= turnDistM; d += sampleStepM) {
    const pt = interpolatePointOnRoute(route.coords, cumDist, d);
    const prev = interpolatePointOnRoute(route.coords, cumDist, Math.max(0, d - 6));
    const next = interpolatePointOnRoute(route.coords, cumDist, Math.min(totalLen, d + 6));
    const bearing = computeSegmentBearingDeg(prev[0], prev[1], next[0], next[1]);

    const t = rampInM > 0 ? Math.min(1, (d - startDistM) / rampInM) : 1;
    // Smoothstep S-curve transition from road centerline into the target lane
    const ease = t * t * (3 - 2 * t);
    corridorCoords.push(offsetLatLngLateral(pt[0], pt[1], bearing, targetOffsetM * ease));
  }
  if (corridorCoords.length < 2) {
    const ptStart = interpolatePointOnRoute(route.coords, cumDist, startDistM);
    const ptEnd = interpolatePointOnRoute(route.coords, cumDist, turnDistM);
    const bearing = computeSegmentBearingDeg(ptStart[0], ptStart[1], ptEnd[0], ptEnd[1]);
    corridorCoords.push(
      offsetLatLngLateral(ptStart[0], ptStart[1], bearing, 0),
      offsetLatLngLateral(ptEnd[0], ptEnd[1], bearing, targetOffsetM),
    );
  }

  // Place 1–2 rows of lane arrows across the road ahead of the junction
  const rowOffsetsBeforeTurn = approachLenM >= 170 ? [52, 130] : approachLenM >= 80 ? [48] : [];
  const arrows: LaneRoadArrow[] = [];
  for (const backM of rowOffsetsBeforeTurn) {
    const d = turnDistM - backM;
    if (d <= startDistM + 8 || d >= turnDistM - 12) continue;
    const pt = interpolatePointOnRoute(route.coords, cumDist, d);
    const prev = interpolatePointOnRoute(route.coords, cumDist, Math.max(0, d - 8));
    const next = interpolatePointOnRoute(route.coords, cumDist, Math.min(totalLen, d + 8));
    const bearing = computeSegmentBearingDeg(prev[0], prev[1], next[0], next[1]);
    for (let i = 0; i < laneCount; i += 1) {
      const lane = lanes[i];
      const latLng = offsetLatLngLateral(pt[0], pt[1], bearing, (i - centerIdx) * laneWidthM);
      const primary =
        (lane.validIndication && lane.indications.includes(lane.validIndication)
          ? lane.validIndication
          : lane.indications[0]) ?? 'straight';
      arrows.push({
        lat: latLng[0],
        lng: latLng[1],
        bearingDeg: bearing,
        indication: primary,
        valid: lane.valid,
      });
    }
  }

  return {
    corridorCoords,
    targetLaneIndex: Math.round(avgValidIdx),
    laneCount,
    arrows,
  };
}

/**
 * Slices the first `maxMeters` of a GeoJSON [lng, lat] LineString so the active
 * route approach right ahead of the car smoothly gradients from emerald green
 * into royal blue (Horizon-style) even on intersections lacking OSM lane tags.
 */
export function sliceRouteApproachLngLat(
  remainingLngLat: [number, number][],
  maxMeters = 220,
): [number, number][] {
  if (remainingLngLat.length < 2 || maxMeters <= 0) return [];
  const out: [number, number][] = [remainingLngLat[0]];
  let accum = 0;
  for (let i = 1; i < remainingLngLat.length; i += 1) {
    const prev = remainingLngLat[i - 1];
    const curr = remainingLngLat[i];
    const segLen = haversineDistanceMeters(prev[1], prev[0], curr[1], curr[0]);
    if (!Number.isFinite(segLen) || segLen <= 0.01) continue;
    if (accum + segLen >= maxMeters) {
      const t = Math.max(0, Math.min(1, (maxMeters - accum) / segLen));
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
      return out;
    }
    out.push(curr);
    accum += segLen;
  }
  return out.length >= 2 ? out : [];
}
