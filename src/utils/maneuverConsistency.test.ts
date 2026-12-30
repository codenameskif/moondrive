import { describe, expect, it } from 'vitest';
import { buildLaneGuidanceOverlay, buildRouteCumulativeDistances, computeActiveGuidance, computeNextTurnArrow, interpolatePointOnRoute, reconcileManeuverDirection, type RouteSnap } from './mapNavigation';
import type { MapRouteResult, RouteManeuver } from './mapRouting';

function routeFixture(right: boolean, provider: 'left' | 'right') {
  const coords: [number,number][] = [[47,51],[47.002,51],[47.002,51+(right?.003:-.003)]];
  const cum=buildRouteCumulativeDistances(coords);
  // Service distances can differ from the length of the simplified polyline.
  const total=cum[2]*1.15;
  const turn: RouteManeuver={type:'turn', modifier:provider, streetName:'Тестовая', distanceMeters:total-cum[1]*1.15,cumDistanceM:cum[1]*1.15,
    location:coords[1], label:provider==='left'?'Поверните налево':'Поверните направо',
    lanes:[{indications:[provider],valid:true},{indications:['straight'],valid:false}]};
  const route: MapRouteResult={coords,distanceMeters:total,durationMillis:30000,nextManeuver:turn,
    steps:[{type:'depart', streetName:'',label:'Старт',distanceMeters:turn.cumDistanceM!,cumDistanceM:0},turn,
      {type:'arrive',streetName:'',label:'Финиш',distanceMeters:0,cumDistanceM:total}]};
  const progressM=cum[1]-100;
  const snap: RouteSnap={progressM, segmentIndex:0, point:interpolatePointOnRoute(coords,cum,progressM),distanceM:0,bearingDeg:0};
  return {route,cum,turn,snap};
}
describe('maneuver direction is consistent with the selected route',()=>{
  it.each([[true,'left','right','Поверните направо'],[false,'right','left','Поверните налево']] as const)(
    'corrects the opposite instruction at the same confirmed turn (%s)',(right,provider,expected,label)=>{
      const {route,cum,snap,turn}=routeFixture(right,provider);
      const guidance=computeActiveGuidance(route,snap,cum[2],[],cum);
      expect(guidance.nextManeuver).toMatchObject({modifier:expected,label:label+' · Тестовая',geometryCorrected:true});
      expect(guidance.nextManeuver?.lanes).toBeUndefined();
      expect(turn.modifier).toBe(provider);
      const arrow=computeNextTurnArrow(route,cum,guidance);
      expect(arrow?.lat).toBeCloseTo(route.coords[1][0],6);
      expect(arrow?.lng).toBeCloseTo(route.coords[1][1],6);
      expect(arrow?.bearingDeg).toBeCloseTo(right?90:270,1);
      expect(buildLaneGuidanceOverlay(route,cum,guidance,500,snap.progressM)).toBeNull();
    });
  it('leaves correct directions and lane recommendations untouched',()=>{
    const {route,cum,turn}=routeFixture(true,'right');
    expect(reconcileManeuverDirection(route,cum,turn)).toBe(turn);
  });
  it('does not reinterpret an earlier bend as a later provider instruction',()=>{
    const {route,cum,turn}=routeFixture(true,'left');
    const later={...turn,cumDistanceM:route.distanceMeters*.9};
    expect(reconcileManeuverDirection(route,cum,later)).toBe(later);
  });
  it('does not invent a turn for a straight instruction, fork or roundabout',()=>{
    const {route,cum,turn}=routeFixture(true,'left');
    for (const type of ['continue','fork','roundabout','rotary','off ramp']) {
      const other={...turn,type};
      expect(reconcileManeuverDirection(route,cum,other)).toBe(other);
    }
  });
  it('preserves the provider direction without a verifiable maneuver position',()=>{
    const {route,cum,turn}=routeFixture(true,'left');
    for(const unverified of [{...turn,location:undefined},{...turn,location:[48,52] as [number,number]}]){
      expect(reconcileManeuverDirection(route,cum,unverified)).toBe(unverified);
    }
  });
});
