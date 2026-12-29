// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTomTomRouteUrl, parseTomTomRoutes, requestTomTomRoutes, testTomTomConnection } from './tomTomRouting';
import { normalizeTomTomKey, readTomTomKey, saveTomTomKey } from './tomTomKey';
import { computeMapRoutes } from './mapRouting';
import { ACTIVE_ROUTE_STORAGE_KEY, clearActiveRouteDestination, loadActiveRouteDestination, saveActiveRouteDestination } from './mapNavigation';
import { noteRouteProviderResult } from './navigationProviders';
import { buildBackupPayload } from './backup';
import { DEFAULT_SETTINGS } from '../data/defaults';

const key='test-key-0123456789';
const points=[{lat:47,lng:51},{lat:47.001,lng:51.001}];
const geo=[{latitude:47,longitude:51},{latitude:47.001,longitude:51},{latitude:47.001,longitude:51.001}];
const route={summary:{lengthInMeters:190,travelTimeInSeconds:58,trafficDelayInSeconds:12},legs:[{points:geo}],guidance:{instructions:[
  {routeOffsetInMeters:0,point:geo[0],maneuver:'DEPART',message:'Depart'},
  {routeOffsetInMeters:111,point:geo[1],maneuver:'TURN_RIGHT',street:'Avenue',message:'Turn right'},
  {routeOffsetInMeters:190,point:geo[2],maneuver:'ARRIVE',message:'Arrive'}
]},sections:[{sectionType:'LANES',startPointIndex:0,endPointIndex:1,lanes:[{directions:['STRAIGHT']},{directions:['RIGHT'],follow:'RIGHT'}]}]};
const osrm={routes:[{distance:200,duration:60,geometry:{coordinates:[[51,47],[51.001,47.001]]},legs:[{steps:[]}]}]};
const good=()=>new Response(JSON.stringify({routes:[route]}));
beforeEach(()=>{localStorage.clear();noteRouteProviderResult('tomtom',true);noteRouteProviderResult('https://router.project-osrm.org/route/v1/driving',true);});
afterEach(()=>{clearActiveRouteDestination();localStorage.clear();vi.restoreAllMocks();vi.unstubAllGlobals();delete window.MoonDriveBridge;});
describe('optional TomTom routing',()=>{
  it('uses only fixed HTTPS API, correct lat/lon, avoid options and no injected parameters',()=>{
    expect(normalizeTomTomKey(' abc&key=evil ')).toBeNull();
    const url=new URL(buildTomTomRouteUrl(key,points,['toll','ferry','unpaved','motorway'])!);
    expect(url.origin).toBe('https://api.tomtom.com');
    expect(url.pathname).toBe('/routing/1/calculateRoute/47.000000,51.000000:47.001000,51.001000/json');
    expect(url.searchParams.get('traffic')).toBe('true');
    expect(url.searchParams.get('maxAlternatives')).toBe('2');
    expect(url.searchParams.getAll('avoid')).toEqual(['tollRoads','ferries','unpavedRoads','motorways']);
    expect(url.searchParams.get('key')).toBe(key);
  });
  it('converts ETA, geometry, maneuver offsets and actually recommended lanes',()=>{
    const [r]=parseTomTomRoutes({routes:[route]},1);
    expect(r).toMatchObject({provider:'tomtom',distanceMeters:190,durationMillis:58000,coords:[[47,51],[47.001,51],[47.001,51.001]]});
    expect(r.steps[1]).toMatchObject({type:'turn',modifier:'right',cumDistanceM:111,distanceMeters:79,lanes:[{indications:['straight'],valid:false},{indications:['right'],valid:true,validIndication:'right'}]});
    expect(r.nextManeuver?.modifier).toBe('right');
  });
  it('rejects malformed geometry, offsets, missing instruction data and wrong number of legs',()=>{
    expect(parseTomTomRoutes({routes:[{...route,legs:[{points:[geo[0],{latitude:999,longitude:51}]}]}]})).toEqual([]);
    expect(parseTomTomRoutes({routes:[{...route,guidance:{instructions:[]}}]})).toEqual([]);
    expect(parseTomTomRoutes({routes:[route]},2)).toEqual([]);
  });
  it('does not send a TomTom request without a key',async()=>{
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify(osrm)));
    expect((await computeMapRoutes(47,51,47.001,51.001))[0].provider).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain('router.project-osrm.org');
  });
  it('uses TomTom first when a key is saved and falls back on authentication errors',async()=>{
    expect(saveTomTomKey(key)).toBe(true);
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(good())
      .mockResolvedValueOnce(new Response('',{status:403})).mockResolvedValueOnce(new Response(JSON.stringify(osrm)))
      .mockResolvedValueOnce(new Response(JSON.stringify(osrm)));
    expect((await computeMapRoutes(47,51,47.001,51.001))[0].provider).toBe('tomtom');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((await computeMapRoutes(47,51,47.001,51.001))[0].provider).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect((await computeMapRoutes(47,51,47.001,51.001))[0].provider).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(String(fetcher.mock.calls[3][0])).toContain('router.project-osrm.org');
  });
  it('does not query TomTom or OSRM when offline, and respects avoid flags during fallback',async()=>{
    saveTomTomKey(key);
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response('',{status:429}));
    expect(await computeMapRoutes(47,51,47.001,51.001,{offline:true})).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await computeMapRoutes(47,51,47.001,51.001,{avoid:['toll']})).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain('api.tomtom.com');
  });
  it('falls back on malformed replies instead of treating broken routes as valid',async()=>{
    saveTomTomKey(key);
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({routes:[{summary:{lengthInMeters:999}}]})))
      .mockResolvedValueOnce(new Response(JSON.stringify(osrm)));
    expect((await computeMapRoutes(47,51,47.001,51.001))[0].provider).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('returns quota status and aborts without sending another request',async()=>{
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response('',{status:429}));
    expect((await requestTomTomRoutes(key,points)).status).toBe('limit');
    const c=new AbortController();c.abort();
    expect((await requestTomTomRoutes(key,points,[],c.signal)).status).toBe('aborted');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('connection check uses fixed public route, not the driver GPS',async()=>{
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(good());
    expect((await testTomTomConnection(key)).status).toBe('ok');
    const url=new URL(String(fetcher.mock.calls[0][0]));
    expect(url.pathname).toContain('52.509310,13.429360');
    expect(url.searchParams.get('maxAlternatives')).toBe('0');
  });
  it('stores native keys only via bridge, no browser fallback on bridge failures',()=>{
    let stored='';
    window.MoonDriveBridge={getTomTomApiKey:()=>stored,setTomTomApiKey:(k:string)=>{stored=k;return true;}};
    expect(saveTomTomKey(key)).toBe(true);
    expect(readTomTomKey()).toBe(key);
    expect(JSON.stringify(localStorage)).not.toContain(key);
    expect(JSON.stringify(buildBackupPayload(DEFAULT_SETTINGS))).not.toContain(key);
    expect(saveTomTomKey('')).toBe(true);
    expect(readTomTomKey()).toBeNull();
    window.MoonDriveBridge={setTomTomApiKey:()=>false};
    expect(saveTomTomKey(key)).toBe(false);
    expect(JSON.stringify(localStorage)).not.toContain(key);
  });
  it('stores only the destination, not the proprietary route payload',()=>{
    const [r]=parseTomTomRoutes({routes:[route]});
    saveActiveRouteDestination({name:'Destination',...points[1]},0,r);
    const disk=JSON.parse(localStorage.getItem(ACTIVE_ROUTE_STORAGE_KEY)!);
    expect(disk.route).toBeUndefined();
    expect(loadActiveRouteDestination()?.route?.provider).toBe('tomtom');
    expect(disk.destination.name).toBe('Destination');
  });
});
