import type { RouteLaneItem, RouteManeuver, RouteThroughLaneSection } from './mapRouting';

export type SmartLaneSource = 'turn' | 'through' | 'painted';

export interface SmartLaneResolution {
  lanes: RouteLaneItem[];
  source: SmartLaneSource;
  /** Cumulative route offset (metres) where this lane section ends (for through junctions). */
  endM?: number;
}

function getManeuverToken(type?: string, modifier?: string): string {
  return `${type ?? ''} ${modifier ?? ''}`.toUpperCase().replace(/-/g, '_');
}

function isUTurnToken(value: string): boolean {
  const upper = value.toUpperCase().replace(/-/g, '_');
  return upper.includes('UTURN') || upper.includes('U_TURN') || upper.includes('REVERSE');
}

function normalizePaintedIndication(raw: string): string {
  const t = raw.trim().toLowerCase().replace(/_/g, ' ');
  if (t === 'through' || t === 'straight' || t === 'none') return 'straight';
  if (t === 'reverse' || t === 'u turn' || t === 'uturn') return 'uturn';
  return t;
}

/**
 * Port of Horizon-Maps `LaneChoice.oneSide`:
 * Keeps only the contiguous block of valid lanes on the maneuver's own side
 * when valid lanes are split across the road (e.g. a far-left lane merging
 * out to the right was falsely highlighted for a right exit, Horizon #714).
 */
export function normalizeOneSideLanes(
  lanes: RouteLaneItem[],
  maneuverType?: string,
  modifier?: string,
): RouteLaneItem[] {
  const use: number[] = [];
  for (let i = 0; i < lanes.length; i += 1) {
    if (lanes[i].valid) use.push(i);
  }
  if (use.length === 0 || use[use.length - 1] - use[0] === use.length - 1) {
    return lanes;
  }

  const m = getManeuverToken(maneuverType, modifier);
  if (isUTurnToken(m)) return lanes;

  let keepStart = -1;
  let keepEnd = -1;

  if (m.includes('LEFT')) {
    const useSet = new Set(use);
    keepStart = use[0];
    let i = keepStart;
    while (useSet.has(i + 1)) i += 1;
    keepEnd = i;
  } else if (m.includes('RIGHT')) {
    const useSet = new Set(use);
    keepEnd = use[use.length - 1];
    let i = keepEnd;
    while (useSet.has(i - 1)) i -= 1;
    keepStart = i;
  } else {
    return lanes;
  }

  return lanes.map((lane, i) => {
    if (!lane.valid || (i >= keepStart && i <= keepEnd)) return lane;
    const { validIndication: _dropped, ...rest } = lane;
    return { ...rest, valid: false };
  });
}

/**
 * Port of Horizon-Maps `LaneChoice.through`:
 * Selects the nearest straight-through junction/split BEFORE the next turn
 * (e.g. a motorway where the left/right lane leaves while you stay on the main road).
 */
export function selectThroughLaneSection(
  sections: RouteThroughLaneSection[] | undefined,
  progressM: number,
  turnOffM: number,
  reachM = 500,
): RouteThroughLaneSection | null {
  if (!sections || sections.length === 0 || !Number.isFinite(progressM)) return null;
  const effectiveTurnOff = Number.isFinite(turnOffM) ? turnOffM : Number.POSITIVE_INFINITY;

  let best: RouteThroughLaneSection | null = null;
  for (const s of sections) {
    if (s.endM <= progressM + 5) continue;
    if (s.endM - progressM >= reachM) continue;
    if (s.endM >= effectiveTurnOff - 150) continue;
    if (s.lanes.length < 2) continue;

    let hasValid = false;
    let hasInvalid = false;
    for (const lane of s.lanes) {
      if (lane.valid) hasValid = true;
      else hasInvalid = true;
      if (hasValid && hasInvalid) break;
    }
    if (!hasValid || !hasInvalid) continue;

    if (!best || s.endM < best.endM) {
      best = s;
    }
  }
  return best;
}

/**
 * Port of Horizon-Maps `LaneChoice.fromPainted`:
 * Builds lane guidance directly from road-painted arrows (`turns`, left-to-right),
 * including the KEEP/BEAR/SLIGHT fallback to STRAIGHT when only opposite lanes exit.
 */
export function buildLanesFromPainted(
  paintedTurns: string[][],
  maneuverType?: string,
  modifier?: string,
): RouteLaneItem[] | null {
  if (paintedTurns.length < 2) return null;
  const typeUpper = (maneuverType ?? '').toUpperCase().replace(/-/g, '_');
  const m = getManeuverToken(maneuverType, modifier);

  if (
    typeUpper.startsWith('ARRIVE') ||
    isUTurnToken(m) ||
    typeUpper === 'ROUNDABOUT_BACK'
  ) {
    return null;
  }

  const side: 'LEFT' | 'RIGHT' | 'STRAIGHT' = m.includes('LEFT')
    ? 'LEFT'
    : m.includes('RIGHT')
      ? 'RIGHT'
      : 'STRAIGHT';

  const isKeepOrBear =
    typeUpper.startsWith('KEEP') ||
    typeUpper.startsWith('BEAR') ||
    m.includes('SLIGHT') ||
    m.includes('FORK');

  const hasSideArrow = paintedTurns.some((dirs) =>
    dirs.some((d) => {
      const up = normalizePaintedIndication(d).toUpperCase();
      return up.includes(side) && !isUTurnToken(up);
    }),
  );

  const want: 'LEFT' | 'RIGHT' | 'STRAIGHT' =
    isKeepOrBear && side !== 'STRAIGHT' && !hasSideArrow ? 'STRAIGHT' : side;

  let anyValid = false;
  const out: RouteLaneItem[] = paintedTurns.map((rawDirs) => {
    const indications = rawDirs
      .map(normalizePaintedIndication)
      .filter((x) => x.length > 0);
    const match = indications.find((ind) => {
      const up = ind.toUpperCase();
      if (isUTurnToken(up)) return false;
      if (want === 'STRAIGHT') return up === 'STRAIGHT' || up === 'THROUGH';
      return up.includes(want);
    });
    if (match) anyValid = true;
    return match
      ? { indications, valid: true, validIndication: match }
      : { indications, valid: false };
  });

  if (!anyValid) return null;
  return normalizeOneSideLanes(out, maneuverType, modifier);
}

/**
 * Unified smart lane resolver combining:
 * 1) `oneSide` normalization on the approaching turn's own lanes
 * 2) `through` straight-ahead motorway/split lane guidance before the next turn
 * 3) `fromPainted` fallback when lane markings exist without valid flags
 *    (or from explicit OSM `turn:lanes` data when passed in).
 */
export function resolveSmartLaneGuidance(params: {
  maneuver: RouteManeuver | null | undefined;
  distanceToTurnM: number | null | undefined;
  throughLanes?: RouteThroughLaneSection[];
  progressM?: number | null;
  paintedTurns?: string[][];
  maxShowDistanceM?: number;
}): SmartLaneResolution | null {
  const {
    maneuver,
    distanceToTurnM,
    throughLanes,
    progressM,
    paintedTurns,
    maxShowDistanceM = 500,
  } = params;

  const hasValidTurnDist =
    typeof distanceToTurnM === 'number' && Number.isFinite(distanceToTurnM);
  const turnWithinReach = !hasValidTurnDist || distanceToTurnM <= maxShowDistanceM;
  const effectiveProgressM =
    typeof progressM === 'number' && Number.isFinite(progressM) ? progressM : null;
  const turnOffM =
    maneuver && typeof maneuver.cumDistanceM === 'number'
      ? maneuver.cumDistanceM
      : effectiveProgressM !== null && hasValidTurnDist
        ? effectiveProgressM + distanceToTurnM
        : Number.POSITIVE_INFINITY;

  // 1) Straight-through junction BEFORE the turn takes priority when well ahead of the turn
  if (effectiveProgressM !== null && throughLanes && throughLanes.length > 0) {
    const throughSec = selectThroughLaneSection(
      throughLanes,
      effectiveProgressM,
      turnOffM,
      maxShowDistanceM,
    );
    if (throughSec) {
      return {
        lanes: normalizeOneSideLanes(throughSec.lanes, 'continue', 'straight'),
        source: 'through',
        endM: throughSec.endM,
      };
    }
  }

  // 2) Approaching turn's own lane list (cleaned via oneSide)
  if (maneuver?.lanes && maneuver.lanes.length > 0 && turnWithinReach) {
    const hasAnyValid = maneuver.lanes.some((l) => l.valid);
    if (hasAnyValid) {
      return {
        lanes: normalizeOneSideLanes(maneuver.lanes, maneuver.type, maneuver.modifier),
        source: 'turn',
      };
    }
    // OSRM occasionally populates lane arrows (`indications`) while marking every lane invalid;
    // recover using painted-arrow matching.
    const recovered = buildLanesFromPainted(
      maneuver.lanes.map((l) => l.indications),
      maneuver.type,
      maneuver.modifier,
    );
    if (recovered) {
      return {
        lanes: recovered,
        source: 'painted',
      };
    }
  }

  // 3) Explicit painted-arrow fallback (e.g. OSM `turn:lanes`)
  if (maneuver && paintedTurns && paintedTurns.length >= 2 && turnWithinReach) {
    const built = buildLanesFromPainted(paintedTurns, maneuver.type, maneuver.modifier);
    if (built) {
      return {
        lanes: built,
        source: 'painted',
      };
    }
  }

  return null;
}
