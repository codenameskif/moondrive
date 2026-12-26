import { describe, expect, it } from 'vitest';
import {
  buildLanesFromPainted,
  normalizeOneSideLanes,
  resolveSmartLaneGuidance,
  selectThroughLaneSection,
} from './laneChoice';
import { extractThroughLaneSections, type RouteLaneItem, type RouteManeuver } from './mapRouting';

describe('normalizeOneSideLanes (LaneChoice.oneSide)', () => {
  it('keeps only the rightmost contiguous block for a right turn when a far-left lane is falsely valid', () => {
    const lanes: RouteLaneItem[] = [
      { indications: ['right'], valid: true, validIndication: 'right' }, // bogus merging far-left lane
      { indications: ['straight'], valid: false },
      { indications: ['straight', 'right'], valid: true, validIndication: 'right' },
      { indications: ['right'], valid: true, validIndication: 'right' },
    ];
    const result = normalizeOneSideLanes(lanes, 'turn', 'right');
    expect(result.map((l) => l.valid)).toEqual([false, false, true, true]);
    expect(result[0].validIndication).toBeUndefined();
  });

  it('keeps only the leftmost contiguous block for a left turn', () => {
    const lanes: RouteLaneItem[] = [
      { indications: ['left'], valid: true, validIndication: 'left' },
      { indications: ['left', 'straight'], valid: true, validIndication: 'left' },
      { indications: ['straight'], valid: false },
      { indications: ['left'], valid: true, validIndication: 'left' },
    ];
    const result = normalizeOneSideLanes(lanes, 'turn', 'left');
    expect(result.map((l) => l.valid)).toEqual([true, true, false, false]);
  });

  it('does not modify contiguous valid lanes or U-turn maneuvers', () => {
    const contiguous: RouteLaneItem[] = [
      { indications: ['straight'], valid: false },
      { indications: ['right'], valid: true },
      { indications: ['right'], valid: true },
    ];
    expect(normalizeOneSideLanes(contiguous, 'turn', 'right')).toBe(contiguous);

    const splitUturn: RouteLaneItem[] = [
      { indications: ['uturn'], valid: true },
      { indications: ['straight'], valid: false },
      { indications: ['uturn'], valid: true },
    ];
    expect(normalizeOneSideLanes(splitUturn, 'turn', 'uturn')).toBe(splitUturn);
  });
});

describe('selectThroughLaneSection (LaneChoice.through)', () => {
  const splitSection = {
    startM: 120,
    endM: 300,
    lanes: [
      { indications: ['left'], valid: false },
      { indications: ['straight'], valid: true },
      { indications: ['straight'], valid: true },
    ],
  };

  it('selects an upcoming through junction well before the turn', () => {
    const picked = selectThroughLaneSection([splitSection], 50, 700, 500);
    expect(picked).toBe(splitSection);
  });

  it('skips sections too close to the next turn (< 150 m before turn)', () => {
    const picked = selectThroughLaneSection([splitSection], 50, 420, 500);
    expect(picked).toBeNull();
  });

  it('skips sections already passed or beyond reach', () => {
    expect(selectThroughLaneSection([splitSection], 296, 900, 500)).toBeNull();
    expect(selectThroughLaneSection([splitSection], 0, 900, 250)).toBeNull();
  });

  it('skips sections where all lanes are valid or none are valid', () => {
    const allValid = {
      startM: 100,
      endM: 250,
      lanes: [
        { indications: ['straight'], valid: true },
        { indications: ['straight'], valid: true },
      ],
    };
    expect(selectThroughLaneSection([allValid], 0, 900, 500)).toBeNull();
  });
});

describe('buildLanesFromPainted (LaneChoice.fromPainted)', () => {
  it('marks matching painted turn arrows and ignores U-turn tokens', () => {
    const res = buildLanesFromPainted(
      [['left', 'uturn'], ['left'], ['straight'], ['right']],
      'turn',
      'left',
    );
    expect(res?.map((l) => l.valid)).toEqual([true, true, false, false]);
    expect(res?.[0].validIndication).toBe('left');
  });

  it('falls back to straight lanes for keep/fork maneuvers when only the opposite side peels off', () => {
    const res = buildLanesFromPainted(
      [['through'], ['through'], ['slight_right']],
      'fork',
      'slight left',
    );
    expect(res?.map((l) => l.valid)).toEqual([true, true, false]);
  });

  it('returns null for arrive, u-turn, or single-lane roads', () => {
    expect(buildLanesFromPainted([['straight'], ['right']], 'arrive')).toBeNull();
    expect(buildLanesFromPainted([['uturn'], ['straight']], 'turn', 'uturn')).toBeNull();
    expect(buildLanesFromPainted([['left']], 'turn', 'left')).toBeNull();
  });
});

describe('resolveSmartLaneGuidance & extractThroughLaneSections', () => {
  it('extracts through-lane splits from OSRM step intersections with approximate offset', () => {
    const sections = extractThroughLaneSections([
      {
        distance: 800,
        maneuver: { location: [76.88, 43.24] },
        intersections: [
          {
            location: [76.88, 43.24],
            lanes: [
              { indications: ['straight'], valid: true },
              { indications: ['straight'], valid: true },
            ],
          },
          {
            location: [76.88, 43.243],
            lanes: [
              { indications: ['straight'], valid: true },
              { indications: ['straight'], valid: true },
              { indications: ['right'], valid: false },
            ],
          },
        ],
      },
    ]);
    expect(sections).toHaveLength(1);
    expect(sections[0].endM).toBeGreaterThan(250);
    expect(sections[0].endM).toBeLessThan(400);
    expect(sections[0].lanes.map((l) => l.valid)).toEqual([true, true, false]);
  });

  it('prioritizes through section ahead of distant turn, then recovers from all-invalid OSRM lanes', () => {
    const maneuver: RouteManeuver = {
      type: 'turn',
      modifier: 'right',
      streetName: 'Main St',
      distanceMeters: 900,
      cumDistanceM: 900,
      label: 'Поверните направо',
      lanes: [
        { indications: ['straight'], valid: false },
        { indications: ['right'], valid: false },
      ],
    };

    const throughRes = resolveSmartLaneGuidance({
      maneuver,
      distanceToTurnM: 800,
      progressM: 100,
      throughLanes: [
        {
          startM: 200,
          endM: 380,
          lanes: [
            { indications: ['left'], valid: false },
            { indications: ['straight'], valid: true },
            { indications: ['straight'], valid: true },
          ],
        },
      ],
    });
    expect(throughRes?.source).toBe('through');

    const paintedRes = resolveSmartLaneGuidance({
      maneuver,
      distanceToTurnM: 200,
      progressM: 700,
    });
    expect(paintedRes?.source).toBe('painted');
    expect(paintedRes?.lanes.map((l) => l.valid)).toEqual([false, true]);
  });
});
