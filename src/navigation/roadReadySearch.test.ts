import { describe,expect,it } from 'vitest';
import { addressMatchScore,rankAddressPlaces,isRouteServiceQuery } from './roadReadySearch';
import { mergeRoutePois } from './routePois';
import { computeActiveGuidance,buildRouteCumulativeDistances,snapPositionToRoute } from '../utils/mapNavigation';
import type { MapRouteResult } from '../utils/mapRouting';
describe('RoadReady map guidance',()=>{
 it('matches exact house number before proximity, respecting Cyrillic variants',()=>{
  const wrong={name:'Сатпаев',address:'ул. Сатпаева 120',lat:47.1,lng:51};
  const correct={name:'Сәтпаев',address:'Сәтпаев көшесі 12',lat:47.11,lng:51};
  expect(addressMatchScore('Сатпаев 12',correct.name,correct.address)).toBeGreaterThan(addressMatchScore('Сатпаев 12',wrong.name,wrong.address));
  expect(rankAddressPlaces([wrong,correct],'Сәтпаев көшесі 12',47.1,51)[0]).toBe(correct);
  expect(isRouteServiceQuery('кафе')).toBe(true);
  expect(isRouteServiceQuery('Сатпаев 12')).toBe(false);
 });
 it('deduplicates POIs across two cells and recomputes from vehicle location',()=>{
  const a={id:'a',lat:47.01,lon:51,distanceM:12};
  const result=mergeRoutePois([[a],[a,{id:'b',lat:47.02,lon:51,distanceM:1}]],47,51);
  expect(result).toHaveLength(2);
  expect(result[0].distanceM).toBeGreaterThan(1000);
 });
 it('keeps a roundabout entrance until measured crossing instead of switching prematurely',()=>{
   const coords:[number,number][]=[[47,51],[47.001,51],[47.008,51]];
   const cum=buildRouteCumulativeDistances(coords),total=cum.at(-1)!;
   const route:MapRouteResult={coords,distanceMeters:total,durationMillis:70000,nextManeuver:null,steps:[
     {type:'roundabout',label:'roundabout',streetName:'',distanceMeters:300,cumDistanceM:cum[1]},
     {type:'turn',modifier:'right',label:'turn',streetName:'',distanceMeters:380,cumDistanceM:cum[1]+300},
   ]};
   const before=snapPositionToRoute(coords,cum,47.00099,51)!;
   const after=snapPositionToRoute(coords,cum,47.0013,51)!;
   expect(computeActiveGuidance(route,before,total,[]).nextManeuver?.type).toBe('roundabout');
   expect(computeActiveGuidance(route,after,total,[]).nextManeuver?.type).toBe('turn');
 });
});
