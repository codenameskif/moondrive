// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routeProviderReady, noteRouteProviderResult, validRoutePayload } from './navigationProviders';
import { computeMapRoutes } from './mapRouting';
import { buildRouteCumulativeDistances } from './mapNavigation';
import { matchRouteContinuously } from '../navigation/routeContinuity';
import { discoverPidPages, parsePidPage, pidSupported } from './obdPidSupport';
import { emptyTripJournal, finishTrip, observeTrip, loadTripJournal, persistTripJournal, tripJournalCsv } from './tripJournal';
import { loadDtcHistory, recordDtcHistory, recordParkedVoltage, parkedVoltageReport } from './diagnosticHistory';
import { mediaFileId, readMediaResume, saveMediaResume } from './mediaLibrary';
import { makeUpdateCheckpoint } from './updateCheckpoint';
import { persistProfile, PROFILE_KEY, PROFILE_RECOVERY_KEY, recoverProfile } from './profileRecovery';
import { DEFAULT_SETTINGS } from '../data/defaults';

afterEach(()=>{localStorage.clear();vi.restoreAllMocks();vi.unstubAllEnvs();});
const route={distance:1200,duration:120,geometry:{coordinates:[[51,47],[51.01,47.01]]},legs:[{steps:[]}]};
describe('Intelligent navigation',()=>{
  it('rejects corrupt provider data',()=>{
    expect(validRoutePayload({routes:[route]})).toBe(true);
    expect(validRoutePayload({routes:[{...route,geometry:{coordinates:[[181,47],[51,47]]}}]})).toBe(false);
    expect(validRoutePayload({routes:[{...route,legs:[null]}]})).toBe(false);
  });
  it('isolates provider cooldowns and retries after 45 seconds',()=>{
    noteRouteProviderResult('test-A',false,1000);
    expect(routeProviderReady('test-A',45999)).toBe(false);
    expect(routeProviderReady('test-B',45999)).toBe(true);
    expect(routeProviderReady('test-A',46000)).toBe(true);
    noteRouteProviderResult('test-A',true,46000);
  });
  it('uses built-in OSRM without any key or server configuration',async()=>{
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({routes:[route]})));
    const routes=await computeMapRoutes(47,51,47.01,51.01);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain('router.project-osrm.org');
    expect(routes[0].distanceMeters).toBe(1200);
  });
  it('keeps route progress near last reliable position on parallel return legs',()=>{
    const coords:[number,number][]=[[47,51],[47.015,51],[47.015,51.0002],[47,51.0002]];
    const cumulative=buildRouteCumulativeDistances(coords);
    const result=matchRouteContinuously(coords,cumulative,47.001,51.00019,0,null,30,10,{progressM:110,at:1000,index:0},2000);
    expect(result?.segmentIndex).toBe(0);
    expect(result?.progressM).toBeLessThan(250);
  });
});
describe('vehicle data and local history',()=>{
  it('discovers advertised standard PID pages without assuming missing ones are unsupported',async()=>{
    const command=vi.fn(async(cmd:string)=>cmd==='0100'?'41 00 00 18 00 01\r41 00 80 00 00 00':'NO DATA');
    const pages=await discoverPidPages(command);
    expect(command.mock.calls.map(x=>x[0])).toEqual(['0100','0120']);
    expect(pidSupported(pages,'01')).toBe(true);
    expect(pidSupported(pages,'0C')).toBe(true);
    expect(pidSupported(pages,'0D')).toBe(true);
    expect(pidSupported(pages,'05')).toBe(false);
    expect(pidSupported(pages,'42')).toBe(true);
    expect(parsePidPage('41 00 00 00 00 00',0)).toBeNull();
  });
  it('records continuous real observations and omits unknown fuel / rejects GPS jumps',()=>{
    const now=Date.now();
    const sample={at:now,speedKmh:36,point:null,fuelCounterL:null,fuelPrice:250,currency:'KZT'};
    let state=observeTrip(emptyTripJournal(),{...sample,speedKmh:0});
    expect(state.active).toBeNull();
    state=observeTrip(state,sample);
    for(let i=1;i<=3;i++)state=observeTrip(state,{...sample,at:now+i*5000});
    expect(state.active?.distanceKm).toBeCloseTo(0.15);
    expect(state.active?.fuelLiters).toBeNull();
    state=finishTrip(state);
    expect(persistTripJournal(state)).toBe(true);
    expect(loadTripJournal().completed).toHaveLength(1);
    expect(tripJournalCsv(state)).toContain('"0.150"');
    let jump=observeTrip(emptyTripJournal(),{...sample,point:[47,51]});
    jump=observeTrip(jump,{...sample,point:[48,52],at:now+5000});
    expect(jump.active?.distanceKm).toBe(0);
    expect(jump.active?.route).toEqual([[47,51]]);
  });
  it('deduplicates unchanged DTCs and accepts parked battery voltage only',()=>{
    const now=Date.now();
    recordDtcHistory('Car',{st:['P0300'],pe:[],pm:[],at:now});
    recordDtcHistory('Car',{st:['P0300'],pe:[],pm:[],at:now+1});
    recordDtcHistory('Car',{st:[],pe:[],pm:['P0300'],at:now+2});
    expect(loadDtcHistory()).toHaveLength(2);
    recordParkedVoltage('Car',14.6,800,0,now);
    expect(parkedVoltageReport()).toBe('');
    recordParkedVoltage('Car',12.4,0,0,now);
    expect(parkedVoltageReport()).toContain('12.40 V');
  });
});
describe('recovery',()=>{
  it('restores explicitly checkpointed profile without restoring other stores',()=>{
    expect(persistProfile({...DEFAULT_SETTINGS,vehicleName:'My car'})).toBe(true);
    expect(makeUpdateCheckpoint('2.0.0')).toBe(true);
    localStorage.setItem(PROFILE_KEY,'broken');
    localStorage.setItem(PROFILE_RECOVERY_KEY,'broken');
    expect(recoverProfile(localStorage)).toMatchObject({source:'pre-update',settings:{vehicleName:'My car'}});
  });
  it('does not treat damaged settings as a safe default checkpoint',()=>{
    localStorage.setItem(PROFILE_KEY,'broken');
    expect(makeUpdateCheckpoint('2.0.0')).toBe(false);
  });
  it('uses stable local media IDs and stores a valid resume position only',()=>{
    const file={name:'song.mp3',size:1234,lastModified:12345};
    const id=mediaFileId(file,'usb');
    expect(mediaFileId(file,'usb')).toBe(id);
    expect(mediaFileId(file,'local')).not.toBe(id);
    saveMediaResume(id,42);
    expect(readMediaResume()).toMatchObject({id,seconds:42});
    saveMediaResume(id,NaN);
    expect(readMediaResume()?.seconds).toBe(42);
  });
});
