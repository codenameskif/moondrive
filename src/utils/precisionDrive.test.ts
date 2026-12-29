// @vitest-environment jsdom
import { beforeEach,describe,it,expect } from 'vitest';
import { estimateVisualPoint, measuredVisualAnchor, mayRefreshTraffic,trafficRefreshUsable } from '../navigation/precisionDrive';
import { buildRouteCumulativeDistances, interpolatePointOnRoute, snapPositionToRoute, computeActiveGuidance } from './mapNavigation';
import type { MapRouteResult } from './mapRouting';
import { haversineDistanceMeters } from './osmRoadData';
import { createInitialObdState } from './obdDiagnostics';
import { freshObdMetric, observeStartVoltage, recordPrecisionDiagnostic, precisionDiagnosticReport } from './precisionDiagnostics';
import { loadParkingSpot,saveParkingSpot } from './parking';
import { verifiedStop,saveAutomaticParking } from './precisionParking';
import { storageDigest,validCheckpoint } from './storageIntegrity';
import { parseNativeMusicTrack } from './nativeMusic';
import type { GpsReading } from '../types/launcher';

const route:MapRouteResult={provider:'tomtom',coords:[[47,51],[47,51.01],[47,51.02]],distanceMeters:1600,durationMillis:100000,nextManeuver:null,steps:[]};
const cum=buildRouteCumulativeDistances(route.coords);
const now=Date.now();
const gps:GpsReading={available:true,latitude:47,longitude:51,headingDeg:90,speedKmh:0,accuracyM:8,altitudeM:null,error:null,fixAgeMs:500};
describe('Precision Drive',()=>{
 beforeEach(()=>localStorage.clear());
 it('bounds between-fix marker movement and stops after eight seconds without touching route progress',()=>{
   const snap=snapPositionToRoute(route.coords,cum,47,51,0,90)!;
   const guidance=computeActiveGuidance(route,snap,cum.at(-1)!,[]);
   const anchor=measuredVisualAnchor(route,cum,snap,guidance,45,7,now)!;
   const p=estimateVisualPoint(anchor,route,cum,now+2000,true)!;
   expect(haversineDistanceMeters(...snap.point,...p)).toBeLessThan(31);
   const lost=estimateVisualPoint(anchor,route,cum,now+8000,false)!;
   expect(haversineDistanceMeters(...snap.point,...lost)).toBeLessThanOrEqual(101);
   expect(estimateVisualPoint(anchor,route,cum,now+30000,false)).toEqual(lost);
   expect(snap.progressM).toBe(0);
   expect(estimateVisualPoint(anchor,{...route},cum,now+1000,false)).toBeNull();
 });
 it('does not predict through a turn, a stopped car, or inaccurate GPS',()=>{
   const snap=snapPositionToRoute(route.coords,cum,47,51,0,90)!;
   const guidance={...computeActiveGuidance(route,snap,cum.at(-1)!,[]),distanceToNextTurnM:12};
   const anchor=measuredVisualAnchor(route,cum,snap,guidance,60,8,now)!;
   expect(estimateVisualPoint(anchor,route,cum,now+7000,false)).toEqual(snap.point);
   expect(measuredVisualAnchor(route,cum,snap,guidance,0,8,now)).toBeNull();
   expect(measuredVisualAnchor(route,cum,snap,guidance,60,45,now)).toBeNull();
 });
 it('retains the first lane instruction until measured passage at consecutive turns',()=>{
   const r:MapRouteResult={...route,steps:[
     {type:'turn',modifier:'right',streetName:'A',label:'A',distanceMeters:60,cumDistanceM:100,lanes:[{valid:true,indications:['right']}]},
     {type:'turn',modifier:'left',streetName:'B',label:'B',distanceMeters:1440,cumDistanceM:160,lanes:[{valid:true,indications:['left']}]}
   ]};
   const total=cum.at(-1)!;
   const mk=(m:number)=>({distanceM:0,segmentIndex:0,progressM:m*total/r.distanceMeters,point:[47,51] as [number,number],bearingDeg:90});
   expect(computeActiveGuidance(r,mk(97),total,[]).nextManeuver?.label).toBe('A');
   expect(computeActiveGuidance(r,mk(105),total,[]).nextManeuver?.label).toBe('B');
 });
 it('limits traffic updates to a moving route, safely away from maneuvers',()=>{
   const guide={...computeActiveGuidance(route,null,cum.at(-1)!,[]),remainingDistanceM:5000,distanceToNextTurnM:700};
   expect(mayRefreshTraffic(now,now-300000,2200,1000,guide,40)).toBe(true);
   expect(mayRefreshTraffic(now,now-299999,2200,1000,guide,40)).toBe(false);
   expect(mayRefreshTraffic(now,now-300000,1200,1000,guide,40)).toBe(false);
   expect(mayRefreshTraffic(now,now-300000,2200,1000,{...guide,distanceToNextTurnM:99},40)).toBe(false);
   expect(trafficRefreshUsable(route,[47,51],haversineDistanceMeters)).toBe(true);
   expect(trafficRefreshUsable(route,[47.05,51],haversineDistanceMeters)).toBe(false);
   expect(trafficRefreshUsable({...route,provider:undefined},[47,51],haversineDistanceMeters)).toBe(false);
 });
 it('stores only independent fresh PID values, avoids double-counting and demo samples',()=>{
   const obd=createInitialObdState();obd.driftHistory={stft:[{t:now-1000,v:4}],ltft:[{t:now-30000,v:88}],tmp:[{t:now-500,v:85}]};
   expect(freshObdMetric(obd,'ltft',now)).toBeNull();
   recordPrecisionDiagnostic('trip-1','car',obd,null,now);
   recordPrecisionDiagnostic('trip-1','car',obd,null,now);
   recordPrecisionDiagnostic('trip-2','car',{...obd,demo:true},null,now);
   const report=precisionDiagnosticReport();
   expect(report).toContain('stft: n=1');
   expect(report).toContain('tmp: n=1');
   expect(report).not.toContain('ltft:');
   expect(report).not.toContain('trip-2');
 });
 it('recognizes observed RPM rise but does not invent a starter minimum',()=>{
   expect(observeStartVoltage({rpm:0,voltage:12.5,at:now-1000},{rpm:800,voltage:14.1,at:now})).toEqual({before:12.5,after:14.1,at:now});
   expect(observeStartVoltage({rpm:900,voltage:14,at:now-1000},{rpm:800,voltage:14.1,at:now})).toBeNull();
   expect(observeStartVoltage({rpm:0,voltage:12.5,at:now-50000},{rpm:800,voltage:14.1,at:now})).toBeNull();
 });
 it('auto parking requires a fresh stationary fix and recent motion; preserves the manual timer',()=>{
   const stop=verifiedStop(gps,0,now)!;
   expect(verifiedStop({...gps,fixAgeMs:15000},0,now)).toBeNull();
   expect(verifiedStop(gps,30,now)).toBeNull();
   expect(saveAutomaticParking(stop,now-50000,now)).toBe(true);
   expect(loadParkingSpot()).toMatchObject({automatic:true,lat:47,lng:51});
   saveParkingSpot({parkedAt:now,note:'manual',paidMinutes:30,lat:47,lng:51,streetLabel:null});
   expect(saveAutomaticParking(stop,now-50000,now)).toBe(false);
   expect(loadParkingSpot()?.note).toBe('manual');
 });
 it('rejects checksum mismatch, future and expired checkpoints, accepts legacy',()=>{
   const backup={settings:{vehicleName:'car'}};
   const full={schema:2,createdAt:now,backup,checksum:storageDigest(JSON.stringify(backup))};
   expect(validCheckpoint(JSON.stringify(full),now)).toEqual(backup);
   expect(validCheckpoint(JSON.stringify({...full,backup:{settings:{vehicleName:'changed'}}}),now)).toBeNull();
   expect(validCheckpoint(JSON.stringify({...full,createdAt:now+100000}),now)).toBeNull();
   expect(validCheckpoint(JSON.stringify({createdAt:now,backup}),now)).toEqual(backup);
 });
 it('retains bounded embedded tags from native library without exporting URI',()=>{
   const item=parseNativeMusicTrack({id:'saf-'+'b'.repeat(32),source:'usb',title:'My file',genre:'Rock',lyrics:'test field',uri:'content://local'});
   expect(item).toMatchObject({genre:'Rock',lyrics:'test field'});
   expect(item).not.toHaveProperty('uri');
 });
});
