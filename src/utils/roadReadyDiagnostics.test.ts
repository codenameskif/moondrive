// @vitest-environment jsdom
import { afterEach,describe,expect,it } from 'vitest';
import { mergeFreshSamples,observeWarmup,saveWarmup,readWarmups,warmupReport } from './roadReadyDiagnostics';
import { freshObdMetric } from './precisionDiagnostics';
import { createInitialObdState } from './obdDiagnostics';
import { readMediaResume,saveMediaResume } from './mediaLibrary';
import { recordDtcHistory,buildDtcHistoryReport } from './diagnosticHistory';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { recoverProfile,PROFILE_KEY,PROFILE_RECOVERY_KEY } from './profileRecovery';
describe('RoadReady observed data and recovery',()=>{
 afterEach(()=>localStorage.clear());
 it('keeps per-PID freshness separate from display history, removes invalid samples',()=>{
  const first=mergeFreshSamples({},{rpm:0,stft:2,tmp:40},1000);
  const second=mergeFreshSamples(first,{rpm:800,stft:Number.NaN},6000);
  expect(second).toEqual({rpm:{t:6000,v:800},tmp:{t:1000,v:40}});
  const state={...createInitialObdState(),lastSamples:second,driftHistory:{stft:[{t:6000,v:4}]}};
  expect(freshObdMetric(state,'rpm',7000)?.v).toBe(800);
  expect(freshObdMetric(state,'stft',7000)).toBeNull();
  expect(freshObdMetric(state,'tmp',14000)).toBeNull();
 });
 it('records an observed cold start to 70 C only with a continuous measured sequence',()=>{
  const now=Date.now()-120000;
  const start=observeWarmup(null,{t:now-5000,v:0},{vehicle:'Car',rpm:{t:now,v:850},coolant:{t:now,v:27},now});
  expect(start.state?.startC).toBe(27);
  const middle=observeWarmup(start.state,null,{vehicle:'Car',rpm:{t:now+30000,v:800},coolant:{t:now+30000,v:48},now:now+30000});
  const end=observeWarmup(middle.state,null,{vehicle:'Car',rpm:{t:now+60000,v:900},coolant:{t:now+60000,v:70},now:now+60000});
  expect(end.completed?.reachedAt).toBe(now+60000);
  saveWarmup(end.completed!);saveWarmup(end.completed!);
  expect(readWarmups()).toHaveLength(1);
  expect(warmupReport()).toContain('1.0 min');
  expect(observeWarmup(start.state,null,{vehicle:'Car',rpm:{t:now+90000,v:900},coolant:{t:now+90000,v:70},now:now+90000}).completed).toBeUndefined();
  expect(observeWarmup(null,null,{vehicle:'Car',rpm:{t:now,v:900},coolant:{t:now,v:27},now}).state).toBeNull();
 });
 it('isolates local and USB resume positions without starting playback',()=>{
   saveMediaResume('file-a',42,'local');saveMediaResume('file-b',15,'usb');
   expect(readMediaResume('local')).toMatchObject({id:'file-a',seconds:42});
   expect(readMediaResume('usb')).toMatchObject({id:'file-b',seconds:15});
   expect(readMediaResume()).toMatchObject({id:'file-b'});
 });
 it('labels pending and permanent codes as unverified when ECU fails to respond',()=>{
   recordDtcHistory('Car',{st:['P0300'],pe:[],pm:[],at:Date.now(),verified:{st:true,pe:false,pm:false}});
   const report=buildDtcHistoryReport();
   expect(report).toContain('stored: P0300');
   expect(report).toContain('pending: — (not verified at this read)');
 });
 it('recovers from the journal even when an isolated primary read throws',()=>{
   expect(recoverProfile({getItem:key=>{if(key===PROFILE_KEY)throw new Error('read failed');return key===PROFILE_RECOVERY_KEY?JSON.stringify({...DEFAULT_SETTINGS,vehicleName:'RoadReady'}):null;}})).toMatchObject({source:'journal',settings:{vehicleName:'RoadReady'}});
 });
});
