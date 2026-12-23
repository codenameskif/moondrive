import { describe, expect, it } from 'vitest';
import {
  INITIAL_OFF_ROUTE_STATE,
  buildRouteCumulativeDistances,
  computeActiveGuidance,
  detectSharpBends,
  evaluateOffRoute,
  formatEtaTime,
  interpolatePointOnRoute,
  snapPositionToRoute,
} from './mapNavigation';
import type { MapRouteResult } from './mapRouting';

function makeStraightNorthRoute(lengthM: number = 1000): MapRouteResult {
  const latStep = 0.001; // ~111 m
  const coords: [number, number][] = [];
  const count = Math.ceil(lengthM / 111) + 1;
  for (let i = 0; i < count; i++) {
    coords.push([55.75 + i * latStep, 37.62]);
  }
  return {
    coords,
    distanceMeters: lengthM,
    durationMillis: 120_000,
    nextManeuver: {
      type: 'turn',
      modifier: 'right',
      streetName: 'ул. Пример',
      distanceMeters: 400,
      cumDistanceM: 400,
      label: 'Поверните направо · ул. Пример',
    },
    steps: [
      {
        type: 'depart',
        streetName: 'пр-т Старт',
        distanceMeters: 400,
        cumDistanceM: 0,
        label: 'Начните движение',
      },
      {
        type: 'turn',
        modifier: 'right',
        streetName: 'ул. Пример',
        distanceMeters: 600,
        cumDistanceM: 400,
        label: 'Поверните направо · ул. Пример',
      },
      {
        type: 'arrive',
        streetName: '',
        distanceMeters: 0,
        cumDistanceM: 1000,
        label: 'Вы прибываете в пункт назначения',
      },
    ],
  };
}

describe('mapNavigation', () => {
  it('builds cumulative distances and interpolates points accurately', () => {
    const route = makeStraightNorthRoute(500);
    const cum = buildRouteCumulativeDistances(route.coords);
    expect(cum[0]).toBe(0);
    expect(cum[cum.length - 1]).toBeGreaterThan(500);

    const mid = interpolatePointOnRoute(route.coords, cum, cum[cum.length - 1] / 2);
    expect(mid[1]).toBeCloseTo(37.62, 5);
    expect(mid[0]).toBeGreaterThan(route.coords[0][0]);
    expect(mid[0]).toBeLessThan(route.coords[route.coords.length - 1][0]);
  });

  it('snaps GPS position onto route and tracks progress cleanly', () => {
    const route = makeStraightNorthRoute(1000);
    const cum = buildRouteCumulativeDistances(route.coords);

    // Slightly east of the route (~12 m), moving north (0 deg)
    const snap = snapPositionToRoute(route.coords, cum, 55.7525, 37.6202, 0, 0);
    expect(snap).not.toBeNull();
    expect(snap!.distanceM).toBeGreaterThan(8);
    expect(snap!.distanceM).toBeLessThan(20);
    expect(snap!.point[1]).toBeCloseTo(37.62, 4);
    expect(snap!.bearingDeg).toBeCloseTo(0, 1);
  });

  it('prefers matching direction over closer opposite segment when heading is given', () => {
    // Out-and-back parallel legs 15 m apart
    const coords: [number, number][] = [
      [55.750, 37.6200],
      [55.754, 37.6200], // northbound (0 deg)
      [55.754, 37.6202],
      [55.750, 37.6202], // southbound (180 deg)
    ];
    const cum = buildRouteCumulativeDistances(coords);
    // Closer to southbound leg, but heading north
    const snap = snapPositionToRoute(coords, cum, 55.752, 37.62018, 0, 0);
    expect(snap).not.toBeNull();
    expect(snap!.segmentIndex).toBe(0);
  });

  it('evaluates off-route strikes and cooldown before triggering reroute', () => {
    let state = INITIAL_OFF_ROUTE_STATE;
    const t0 = 1_000_000;

    let res = evaluateOffRoute(state, 80, 40, t0);
    expect(res.shouldReroute).toBe(false);
    state = res.nextState;

    res = evaluateOffRoute(state, 85, 40, t0 + 1000);
    expect(res.shouldReroute).toBe(false);
    state = res.nextState;

    // 3rd consecutive off-route reading fires reroute
    res = evaluateOffRoute(state, 90, 40, t0 + 2000);
    expect(res.shouldReroute).toBe(true);
    state = res.nextState;

    // Within cooldown window -> suppressed even if severe
    res = evaluateOffRoute(state, 180, 50, t0 + 4000);
    expect(res.shouldReroute).toBe(false);

    // After cooldown -> severe deviation triggers immediately
    res = evaluateOffRoute(state, 180, 50, t0 + 20_000);
    expect(res.shouldReroute).toBe(true);
  });

  it('detects sharp bends on smooth curved highway segments and excludes straight roads', () => {
    const straight = makeStraightNorthRoute(800);
    expect(detectSharpBends(straight)).toEqual([]);

    // Build a ~90-degree smooth curve with radius ~55 m (comfort speed ~45 km/h)
    const centerLat = 55.75;
    const centerLng = 37.62;
    const radiusM = 55;
    const dLatPerM = 1 / 111_132;
    const dLngPerM = 1 / (111_320 * Math.cos((centerLat * Math.PI) / 180));
    const coords: [number, number][] = [];

    // 150 m straight approach heading north
    for (let y = -150; y <= 0; y += 10) {
      coords.push([centerLat + y * dLatPerM, centerLng - radiusM * dLngPerM]);
    }
    // Quarter-circle right turn (90 deg)
    for (let deg = 180; deg >= 90; deg -= 6) {
      const rad = (deg * Math.PI) / 180;
      coords.push([
        centerLat + radiusM * Math.sin(rad) * dLatPerM,
        centerLng + radiusM * Math.cos(rad) * dLngPerM,
      ]);
    }
    // 150 m straight exit heading east
    for (let x = 10; x <= 150; x += 10) {
      coords.push([centerLat + radiusM * dLatPerM, centerLng + x * dLngPerM]);
    }

    const curvedRoute: MapRouteResult = {
      coords,
      distanceMeters: 400,
      durationMillis: 40_000,
      nextManeuver: null,
      steps: [
        { type: 'depart', streetName: '', distanceMeters: 400, cumDistanceM: 0, label: 'Start' },
      ],
    };

    const bends = detectSharpBends(curvedRoute);
    expect(bends.length).toBe(1);
    expect(bends[0].right).toBe(true);
    expect(bends[0].comfortSpeedKmh).toBeGreaterThanOrEqual(35);
    expect(bends[0].comfortSpeedKmh).toBeLessThanOrEqual(65);
  });

  it('computes live guidance progress, next turn distance, arrival, and ETA', () => {
    const route = makeStraightNorthRoute(1000);
    const cum = buildRouteCumulativeDistances(route.coords);
    const total = cum[cum.length - 1];

    const snap = snapPositionToRoute(route.coords, cum, 55.752, 37.62, 0, 0);
    expect(snap).not.toBeNull();
    const guidance = computeActiveGuidance(route, snap, total, []);
    expect(guidance.arrived).toBe(false);
    expect(guidance.nextManeuver?.modifier).toBe('right');
    expect(guidance.distanceToNextTurnM).toBeGreaterThan(100);
    expect(guidance.progressPct).toBeGreaterThan(10);
    expect(guidance.progressPct).toBeLessThan(40);

    const endSnap = snapPositionToRoute(
      route.coords,
      cum,
      route.coords[route.coords.length - 1][0],
      37.62,
      route.coords.length - 2,
      0,
    );
    const arrivedGuidance = computeActiveGuidance(route, endSnap, total, []);
    expect(arrivedGuidance.arrived).toBe(true);
    expect(arrivedGuidance.remainingDistanceM).toBeLessThanOrEqual(35);

    expect(formatEtaTime(30 * 60_000, new Date(2026, 0, 1, 14, 15).getTime())).toBe('14:45');
  });

  it('finds upcoming posted speed limit changes ahead along route and skips short blips', async () => {
    const { findUpcomingSpeedLimitChange } = await import('./mapNavigation');
    const route = makeStraightNorthRoute(800);
    const cum = buildRouteCumulativeDistances(route.coords);

    const tile = {
      key: '55.74:37.62',
      fetchedAt: Date.now(),
      hazards: [],
      ways: [
        {
          name: 'пр-т Старт',
          maxspeed: 60,
          highway: 'primary',
          tunnel: false,
          oneway: false,
          pts: [55.750, 37.62, 55.7522, 37.62],
        },
        {
          name: 'ул. Школьная',
          maxspeed: 40,
          highway: 'primary',
          tunnel: false,
          oneway: false,
          pts: [55.7522, 37.62, 55.756, 37.62],
        },
      ],
    };

    const nextLimit = findUpcomingSpeedLimitChange(route.coords, cum, 0, 60, [tile]);
    expect(nextLimit).not.toBeNull();
    expect(nextLimit!.limitKmh).toBe(40);
    expect(nextLimit!.distanceM).toBeGreaterThan(150);
    expect(nextLimit!.distanceM).toBeLessThan(350);
  });

  it('computes speed-based auto-zoom and 2D turn flattening', async () => {
    const { computeDynamicCameraTarget } = await import('./mapNavigation');

    const slow = computeDynamicCameraTarget(true, 20, null, true, true, 15.6);
    const fast = computeDynamicCameraTarget(true, 110, null, true, true, 15.6);
    expect(slow.zoom).toBeGreaterThan(fast.zoom);
    expect(slow.pitch).toBeGreaterThanOrEqual(42);
    expect(slow.pitch).toBeLessThan(fast.pitch);
    expect(fast.pitch).toBe(62);
    expect(fast.flatteningForTurn).toBe(false);

    const nearTurn = computeDynamicCameraTarget(
      true,
      50,
      {
        nextManeuver: {
          type: 'turn',
          modifier: 'left',
          streetName: 'ул. Ленина',
          distanceMeters: 90,
          label: 'Поверните налево',
        },
        distanceToNextTurnM: 90,
        remainingDistanceM: 400,
        remainingDurationMs: 40_000,
        progressPct: 50,
        arrived: false,
        upcomingBend: null,
      },
      true,
      true,
      15.6,
    );
    expect(nearTurn.flatteningForTurn).toBe(true);
    expect(nearTurn.pitch).toBe(10);
    expect(nearTurn.zoom).toBeGreaterThan(15.8);
  });

  it('computes turn junction arrow and persists/restores active route destination', async () => {
    const {
      clearActiveRouteDestination,
      computeNextTurnArrow,
      loadActiveRouteDestination,
      saveActiveRouteDestination,
    } = await import('./mapNavigation');

    const route = makeStraightNorthRoute(1000);
    const cum = buildRouteCumulativeDistances(route.coords);
    const snap = snapPositionToRoute(route.coords, cum, 55.752, 37.62, 0, 0);
    const guidance = computeActiveGuidance(route, snap, cum[cum.length - 1], []);
    const arrow = computeNextTurnArrow(route, cum, guidance);
    expect(arrow).not.toBeNull();
    expect(typeof arrow!.bearingDeg).toBe('number');

    const mem = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mem.set(k, v);
        },
        removeItem: (k: string) => {
          mem.delete(k);
        },
      },
    });
    try {
      saveActiveRouteDestination({ name: 'Дом', lat: 55.75, lng: 37.62 }, 1);
      const restored = loadActiveRouteDestination();
      expect(restored?.destination.name).toBe('Дом');
      expect(restored?.selectedRouteIndex).toBe(1);

      clearActiveRouteDestination();
      expect(loadActiveRouteDestination()).toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('detects wrong-way driving on oneway OSM roads', async () => {
    const { matchRoadAndHazards } = await import('./osmRoadData');
    const tile = {
      key: '55.74:37.62',
      fetchedAt: Date.now(),
      hazards: [],
      ways: [
        {
          name: 'ул. Односторонняя',
          maxspeed: 60,
          highway: 'primary',
          tunnel: false,
          oneway: true,
          pts: [55.750, 37.62, 55.755, 37.62], // northbound (0 deg)
        },
      ],
    };

    const rightWay = matchRoadAndHazards(55.752, 37.62, 0, 45, [tile]);
    expect(rightWay.wrongWay).toBe(false);

    const wrongWay = matchRoadAndHazards(55.752, 37.62, 180, 45, [tile]);
    expect(wrongWay.wrongWay).toBe(true);
  });

  it('parses stop, traffic_signal, and ped crossing nodes without triggering camera alerts', async () => {
    const { matchRoadAndHazards, parseOverpassResponseToTile } = await import('./osmRoadData');
    const tile = parseOverpassResponseToTile('55.74:37.62', {
      elements: [
        { type: 'node', id: 1, lat: 55.752, lon: 37.62, tags: { highway: 'stop' } },
        { type: 'node', id: 2, lat: 55.7521, lon: 37.62, tags: { highway: 'traffic_signals' } },
        { type: 'node', id: 3, lat: 55.7522, lon: 37.62, tags: { highway: 'crossing' } },
      ],
    });
    expect(tile.hazards.map((h) => h.kind)).toEqual(['stop', 'traffic_signal', 'crossing_ped']);

    const match = matchRoadAndHazards(55.7515, 37.62, 0, 40, [tile]);
    expect(match.upcomingHazard).toBeNull();
  });

  it('matches corridor tile keys, route proximity, and upcoming signs strictly along route', async () => {
    const {
      findClosestAheadRouteSign,
      getRouteCorridorTileKeys,
      isHazardNearRoute,
    } = await import('./mapNavigation');
    const route = makeStraightNorthRoute(1000);
    const cum = buildRouteCumulativeDistances(route.coords);

    const corridorKeys = getRouteCorridorTileKeys(route.coords, cum, 0, 1000);
    expect(corridorKeys.length).toBeGreaterThanOrEqual(1);

    // Point right on route vs 120 m east of route
    expect(isHazardNearRoute(55.7525, 37.62005, route.coords, 28)).toBe(true);
    expect(isHazardNearRoute(55.7525, 37.622, route.coords, 28)).toBe(false);

    const tile = {
      key: corridorKeys[0],
      fetchedAt: Date.now(),
      ways: [],
      hazards: [
        // Behind the vehicle (progress ~0 m, vehicle at ~222 m)
        { id: 'behind', kind: 'stop' as const, lat: 55.7505, lon: 37.62, maxspeed: null, name: null },
        // Too far off-route laterally (~125 m east)
        { id: 'offroute', kind: 'traffic_signal' as const, lat: 55.7528, lon: 37.622, maxspeed: null, name: null },
        // Directly ahead along route (~100 m north of 55.752)
        { id: 'ahead_ped', kind: 'crossing_ped' as const, lat: 55.7529, lon: 37.62005, maxspeed: null, name: null },
        // Further ahead along route (~155 m north of 55.752)
        { id: 'ahead_stop', kind: 'stop' as const, lat: 55.7534, lon: 37.62, maxspeed: null, name: null },
      ],
    };

    const snap = snapPositionToRoute(route.coords, cum, 55.752, 37.62, 0, 0)!;
    const found = findClosestAheadRouteSign(
      route.coords,
      cum,
      snap.progressM,
      snap.segmentIndex,
      175,
      [tile],
    );
    expect(found).not.toBeNull();
    expect(found!.hazard.id).toBe('ahead_ped');
    expect(found!.hazard.kind).toBe('crossing_ped');
    expect(found!.distanceM).toBeGreaterThanOrEqual(80);
    expect(found!.distanceM).toBeLessThanOrEqual(120);
  });
});
