import { describe, expect, it } from 'vitest';
import {
  findUniqueAltSegments,
  formatAltRouteCardCopy,
  placeAltRouteCards,
  type ScreenPx,
} from './altCardLayout';
import type { MapRouteResult } from './mapRouting';

function makeRoute(coords: [number, number][], distanceMeters: number, durationMin: number): MapRouteResult {
  return {
    coords,
    distanceMeters,
    durationMillis: durationMin * 60_000,
    nextManeuver: null,
    steps: [],
  };
}

describe('findUniqueAltSegments', () => {
  it('isolates only the non-overlapping divergence stretch of each alternative route', () => {
    const active = makeRoute(
      [
        [43.24, 76.88],
        [43.241, 76.88],
        [43.242, 76.88],
        [43.243, 76.88],
        [43.244, 76.88],
      ],
      500,
      5,
    );
    const alt = makeRoute(
      [
        [43.24, 76.88],
        [43.241, 76.88],
        [43.2415, 76.884],
        [43.2425, 76.884],
        [43.2435, 76.884],
        [43.244, 76.88],
      ],
      900,
      8,
    );

    const segments = findUniqueAltSegments([active, alt], 0);
    expect(segments).toHaveLength(1);
    expect(segments[0].routeIndex).toBe(1);
    expect(segments[0].coords).toHaveLength(3);
    expect(segments[0].coords[0]).toEqual([43.2415, 76.884]);
  });
});

describe('placeAltRouteCards (AltCard.places)', () => {
  const area = {
    width: 800,
    height: 480,
    scale: 1,
    isClear: (_x: number, _y: number, _hw: number, _h: number) => true,
  };

  it('skips points too close to the junction (< 36px) and places cards clear of overlap', () => {
    const lineA: ScreenPx[] = [
      { x: 200, y: 200 },
      { x: 220, y: 200 }, // 20px away - too close!
      { x: 260, y: 200 }, // 60px away - good
      { x: 320, y: 200 },
    ];
    const lineB: ScreenPx[] = [
      { x: 200, y: 210 },
      { x: 265, y: 205 }, // overlaps lineA's card
      { x: 390, y: 310 }, // clear spot
    ];

    const picks = placeAltRouteCards(
      [lineA, lineB],
      [],
      [
        { halfW: 60, height: 48 },
        { halfW: 60, height: 48 },
      ],
      area,
    );
    expect(picks[0]).toBe(2);
    expect(picks[1]).toBe(2);
  });

  it('avoids HUD exclusion areas when a clear spot is available within maxAway', () => {
    const line: ScreenPx[] = [
      { x: 100, y: 40 },
      { x: 160, y: 60 }, // blocked by top-left HUD (+2)
      { x: 260, y: 180 }, // clear and ~212px away (rank 0)
    ];
    const picks = placeAltRouteCards(
      [line],
      [],
      [{ halfW: 60, height: 48 }],
      {
        ...area,
        isClear: (x, y) => !(x < 220 && y < 120),
      },
    );
    expect(picks[0]).toBe(2);
  });

  it('prefers staying near the divergence over jumping far away (> 260px)', () => {
    const line: ScreenPx[] = [
      { x: 100, y: 40 },
      { x: 160, y: 60 }, // blocked by HUD (rank 2)
      { x: 400, y: 220 }, // clear but ~350px away (rank 4)
    ];
    const picks = placeAltRouteCards(
      [line],
      [],
      [{ halfW: 60, height: 48 }],
      {
        ...area,
        isClear: (x, y) => !(x < 220 && y < 120),
      },
    );
    expect(picks[0]).toBe(1);
  });

  it('keeps previous valid index when its rank is still optimal (anti-jump)', () => {
    const line: ScreenPx[] = [
      { x: 200, y: 200 },
      { x: 260, y: 200 }, // rank 0
      { x: 340, y: 200 }, // rank 0
    ];
    const picks = placeAltRouteCards(
      [line],
      [],
      [{ halfW: 60, height: 48 }],
      area,
      [2],
    );
    expect(picks[0]).toBe(2);
  });

  it('formats faster/slower/same copy and distance delta honestly', () => {
    const base = makeRoute([[43.24, 76.88], [43.25, 76.89]], 5000, 10);
    const faster = makeRoute([[43.24, 76.88], [43.25, 76.89]], 4200, 7);
    const slower = makeRoute([[43.24, 76.88], [43.25, 76.89]], 6500, 14);
    const same = makeRoute([[43.24, 76.88], [43.25, 76.89]], 5050, 10);

    const fCopy = formatAltRouteCardCopy(1, faster, base);
    expect(fCopy.tone).toBe('faster');
    expect(fCopy.heading).toContain('3');
    expect(fCopy.subtext).toContain('800');

    const sCopy = formatAltRouteCardCopy(2, slower, base);
    expect(sCopy.tone).toBe('slower');
    expect(sCopy.heading).toContain('4');

    const eqCopy = formatAltRouteCardCopy(3, same, base);
    expect(eqCopy.tone).toBe('same');
  });
});
