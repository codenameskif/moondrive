import { describe, expect, it, vi } from 'vitest';
import { EMPTY_POSITION, filterPosition, usableFix } from './position';
import type { GpsReading } from '../types/launcher';
import { calculateGraphRoute, validateGraph, type RoadGraph } from './offlineGraph';
import { parseCoordinateRoute, computeMapRoutes } from '../utils/mapRouting';
const gps: GpsReading={available:true,latitude:47,longitude:51,headingDeg:90,speedKmh:25,altitudeM:null,accuracyM:5,error:null,fixAgeMs:0};
const graph:RoadGraph={format:'moondrive-routing-v1',name:'synthetic test only',nodes:[[47,51],[47,51.001],[47.001,51.001],[47.001,51]],edges:[
 {from:0,to:1,seconds:8},{from:1,to:2,seconds:10,flags:['toll']},{from:0,to:3,seconds:12},{from:3,to:2,seconds:12}],forbiddenTurns:[[0,1]]};
describe('adaptive navigation',()=>{
 it('rejects bad accuracy, stale, and invalid fixes',()=>{
   expect(usableFix({...gps,accuracyM:90})).toBe(false);
   expect(usableFix({...gps,fixAgeMs:16000})).toBe(false);
   expect(usableFix({...gps,latitude:100})).toBe(false);
 });
 it('rejects an isolated GPS teleport and accepts a fresh confirmation',()=>{
   const a=filterPosition(EMPTY_POSITION,gps,1000);
   const b=filterPosition(a.state,{...gps,latitude:48},2000);
   expect(b.fix.available).toBe(false);
   const stale=filterPosition(b.state,{...gps,latitude:48,fixAgeMs:1000},3000);
   expect(stale.fix.available).toBe(false);
   const confirmed=filterPosition(stale.state,{...gps,latitude:48,fixAgeMs:0},4000);
   expect(confirmed.fix.available).toBe(true);
 });
 it('suppresses stationary GPS jitter',()=>{
   const a=filterPosition(EMPTY_POSITION,{...gps,speedKmh:0},1000);
   expect(filterPosition(a.state,{...gps,speedKmh:0,latitude:47.00001},2000).fix.latitude).toBe(47);
 });
 it('does not infer road direction from raster or vector tiles',()=>{
   expect(()=>validateGraph({format:'pmtiles'})).toThrow();
   expect(()=>validateGraph({...graph,forbiddenTurns:[[0,3]]})).toThrow();
 });
 it('observes restricted turns and one-way edges',()=>{
   expect(calculateGraphRoute(validateGraph(graph),[graph.nodes[0],graph.nodes[2]])?.coords).toEqual([graph.nodes[0],graph.nodes[3],graph.nodes[2]]);
   expect(calculateGraphRoute(graph,[graph.nodes[2],graph.nodes[0]])).toBeNull();
 });
 it('does not relax avoidance rules to fabricate a route',()=>{
   const g={...graph,forbiddenTurns:[]};
   expect(calculateGraphRoute(g,[g.nodes[0],g.nodes[2]])?.seconds).toBe(18);
   expect(calculateGraphRoute(g,[g.nodes[0],g.nodes[2]],['toll'])?.seconds).toBe(24);
   expect(calculateGraphRoute(g,[g.nodes[1],g.nodes[2]],['toll'])).toBeNull();
 });
 it('does not build a route outside the available graph',()=>{
   expect(calculateGraphRoute(graph,[[48,51],graph.nodes[2]])).toBeNull();
 });
 it('parses coordinate itineraries and rejects invalid flags or points',()=>{
   const p=parseCoordinateRoute('47, 51 > 47.001, 51.002 ! toll,ferry');
   expect(p?.waypoints).toEqual([{lat:47,lng:51}]);
   expect(p?.avoid).toEqual(['toll','ferry']);
   expect(parseCoordinateRoute('91, 51')).toBeNull();
   expect(parseCoordinateRoute('47,51 ! unknown')).toBeNull();
 });
 it('never sends coordinates online if explicitly offline',async()=>{
   const spy=vi.spyOn(globalThis,'fetch');
   expect(await computeMapRoutes(47,51,47.001,51.001,{offline:true})).toEqual([]);
   expect(spy).not.toHaveBeenCalled();
   spy.mockRestore();
 });
});

it('prioritizes POIs ahead and close to the actual route', async ()=>{
  const {prioritizeRoutePois}=await import('./routePois');
  const {buildRouteCumulativeDistances,snapPositionToRoute}=await import('../utils/mapNavigation');
  const route={coords:[[47,51],[47.005,51],[47.01,51]] as [number,number][],distanceMeters:1112,durationMillis:80000,nextManeuver:null,steps:[]};
  const cum=buildRouteCumulativeDistances(route.coords);
  const snap=snapPositionToRoute(route.coords,cum,47.004,51)!;
  const items=[{id:'behind',lat:47.001,lon:51,distanceM:300},{id:'ahead',lat:47.008,lon:51,distanceM:400},{id:'far',lat:47.005,lon:51.1,distanceM:8000}];
  expect(prioritizeRoutePois(items,route,cum,snap)[0].id).toBe('ahead');
});
