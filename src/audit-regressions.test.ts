// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS, EMPTY_TELEMETRY, INITIAL_CAN_STATUS } from './data/defaults';
import { normalizeNativeGpsPatch } from './hooks/useHeadUnitHardware';
import { usableFix } from './navigation/position';
import { applyTelemetryPatchWithTrip, createInitialTripTracker } from './hooks/useObdState';
import { publishTelemetryToBus } from './utils/vehicleBusAdapters';
import { VehicleBus } from './utils/vehicleBus';
import { createInitialObdState } from './utils/obdDiagnostics';
import { persistProfile, PROFILE_KEY, recoverProfile } from './utils/profileRecovery';
import { appendTelemetryLog, queryTelemetryLogs } from './utils/localDb';
import { observeTrip, emptyTripJournal } from './utils/tripJournal';
const fix={available:true,latitude:47.1,longitude:51.9,headingDeg:180,altitudeM:20,speedKmh:20,accuracyM:5,satellites:9,error:null};
it('GPS: expired timestamp must reach NavigationCore',()=>{
  const result=normalizeNativeGpsPatch(fix,{...fix,fixAgeMs:20_000});
  expect(usableFix(result)).toBe(false);
});
it('OBD: 60 one-second samples at 10 km/h must accumulate 0.167 km',()=>{
  const tracker=createInitialTripTracker();
  let row=EMPTY_TELEMETRY;
  for(let i=0;i<=60;i++)row=applyTelemetryPatchWithTrip(row,{speedKmh:10},tracker,100_000+1000*i);
  expect(row.tripKm).toBeCloseTo(10/60,2);
});
it('OBD: other new frames must not renew stale speed',()=>{
  const bus=new VehicleBus();
  const now=100_000;
  const can={...INITIAL_CAN_STATUS,connected:true,source:'obd-ble' as const,lastFrameAt:now};
  const obd={...createInitialObdState(),values:{spd:82,tmp:88},lastSamples:{spd:{v:82,t:now-60_000},tmp:{v:88,t:now}}};
  publishTelemetryToBus(bus,{...EMPTY_TELEMETRY,speedKmh:82,coolantTempC:88},can,obd,null,now);
  expect(bus.resolve('speed',now)).toBeNull();
});
it('profile: damaged partial principal record must preserve intact journal',()=>{
  localStorage.clear();
  const custom={...DEFAULT_SETTINGS,vehicleName:'Audit car',themeSettings:{...DEFAULT_SETTINGS.themeSettings,backgroundStyle:'kitsune' as const}};
  expect(persistProfile(custom)).toBe(true);
  localStorage.setItem(PROFILE_KEY,JSON.stringify({vehicleName:'Audit car'}));
  const recovered=recoverProfile(localStorage);
  expect(recovered.settings.themeSettings.backgroundStyle).toBe('kitsune');
});
it('database: concurrent appends should not lose a row in fallback',async()=>{
  await Promise.all([appendTelemetryLog({ts:1001,source:'obd',speedKmh:10}),appendTelemetryLog({ts:1002,source:'obd',speedKmh:20})]);
  const rows=await queryTelemetryLogs({sinceMs:1000,untilMs:1003});
  expect(rows).toHaveLength(2);
});
it('journal: invalid GPS jump must not become accepted track on next sample',()=>{
  const obs=(at:number,point:[number,number])=>({at,point,speedKmh:36,fuelCounterL:null,fuelPrice:250,currency:'KZT'});
  let journal=observeTrip(emptyTripJournal(),obs(100_000,[47,51]));
  journal=observeTrip(journal,obs(105_000,[48,52]));
  journal=observeTrip(journal,obs(110_000,[48.0001,52]));
  expect(journal.active?.route).toEqual([[47,51]]);
});

import { computeVehicleHealth } from './utils/vehicleHealth';
it('DTC: unread stored codes must not produce OK/100',()=>{
  const obd={...createInitialObdState(),dtc:{st:[],pe:[],pm:[],at:Date.now(),verified:{st:false,pe:true,pm:false}}};
  const health=computeVehicleHealth({obdState:obd});
  const dtc=health.checks.find(c=>c.id==='dtc');
  expect(dtc?.status).not.toBe('ok');
});

import { clearTelemetryLogs, getLocalDbStats } from './utils/localDb';
import { publishGpsToBus } from './utils/vehicleBusAdapters';
import { mergeFreshSamples } from './utils/roadReadyDiagnostics';
it('OBD: high frequency preserves fractional fuel and distance',()=>{
  const tracker=createInitialTripTracker();
  tracker.lastFuelRateLh=0.6;
  let row=EMPTY_TELEMETRY;
  for(let i=0;i<=300;i++)row=applyTelemetryPatchWithTrip(row,{speedKmh:10},tracker,100_000+200*i);
  expect(row.tripKm).toBeCloseTo(10/60,8);
  expect(row.tripFuelLiters).toBeCloseTo(0.6/60,8);
});
it('OBD: unchanged speed retains original expiry and live GPS wins after expiry',()=>{
  const bus=new VehicleBus();
  const now=100_000;
  const can={...INITIAL_CAN_STATUS,connected:true,source:'obd-ble' as const};
  const state=createInitialObdState();
  const row={...EMPTY_TELEMETRY,speedKmh:82};
  const first=mergeFreshSamples({},{spd:82,rpm:800,thr:5,oilp:2},now);
  publishTelemetryToBus(bus,row,can,{...state,lastSamples:first},null,now);
  publishTelemetryToBus(bus,row,can,{...state,lastSamples:mergeFreshSamples(first,{tmp:88},now+2000)},null,now+2000);
  expect(bus.resolve('speed',now+2000)?.updatedAt).toBe(now);
  expect(bus.resolve('throttle',now+2000)?.value).toBe(5);
  expect(bus.resolve('oilPressure',now+2000)?.value).toBe(2);
  publishGpsToBus(bus,{...fix,fixAgeMs:0},now+3000);
  expect(bus.resolve('speed',now+3000)?.value).toBe(20);
  expect(bus.resolve('engineRunning',now+3000)).toBeNull();
});
it('GPS: malformed age rejected, status patch cannot reset age',()=>{
  expect(usableFix(normalizeNativeGpsPatch(fix,{...fix,fixAgeMs:-10}))).toBe(false);
  const aged=normalizeNativeGpsPatch(fix,{...fix,fixAgeMs:20000});
  expect(normalizeNativeGpsPatch(aged,{satellites:10}).fixAgeMs).toBe(20000);
  expect(usableFix(normalizeNativeGpsPatch(fix,{...fix,fixAgeMs:0}))).toBe(true);
});
it('database: 100 queued telemetry rows and clear preserve ordering and unique IDs',async()=>{
  await clearTelemetryLogs();
  await Promise.all(Array.from({length:100},(_,i)=>appendTelemetryLog({ts:5000+i,source:'obd',speedKmh:i})));
  const rows=await queryTelemetryLogs({sinceMs:5000,untilMs:5100,limit:100});
  expect(rows).toHaveLength(100);
  expect(new Set(rows.map(r=>r.id)).size).toBe(100);
  expect((await getLocalDbStats()).telemetryCount).toBe(100);
  await Promise.all([appendTelemetryLog({ts:6000,source:'obd'}),clearTelemetryLogs(),appendTelemetryLog({ts:6001,source:'obd'})]);
  expect((await queryTelemetryLogs()).map(r=>r.ts)).toEqual([6001]);
});
it('DTC: verified clean data and known positive codes still produce correct status',()=>{
  const state=createInitialObdState();
  const verify={st:true,pe:true,pm:true};
  const good=computeVehicleHealth({obdState:{...state,dtc:{st:[],pe:[],pm:[],at:Date.now(),verified:verify}}});
  expect(good.checks.find(c=>c.id==='dtc')?.status).toBe('ok');
  const bad=computeVehicleHealth({obdState:{...state,dtc:{st:['P0300'],pe:[],pm:[],at:Date.now(),verified:{...verify,pe:false}}}});
  expect(bad.checks.find(c=>c.id==='dtc')?.status).toBe('crit');
});
it('journal: valid route resumes after repeated outliers near original anchor',()=>{
  const sample={at:100000,speedKmh:36,point:[47,51] as [number,number],fuelCounterL:null,fuelPrice:250,currency:'KZT'};
  let j=observeTrip(emptyTripJournal(),sample);
  j=observeTrip(j,{...sample,at:105000,point:[48,52]});
  j=observeTrip(j,{...sample,at:110000,point:[48.0001,52]});
  j=observeTrip(j,{...sample,at:115000,point:[47.001,51]});
  expect(j.active?.route).toEqual([[47,51],[47.001,51]]);
  expect(j.active?.distanceKm).toBeLessThan(0.2);
});
