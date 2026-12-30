import { useIncomingRoute } from "./connected";
import { playRoadHazardOnce } from '../utils/soundAlert';
import { measuredVisualAnchor, mayRefreshTraffic, trafficRefreshUsable, type VisualAnchor } from './precisionDrive';
import { validDeviationObservation } from './experienceRouting';
import { useHostForeground } from '../hooks/useHostForeground';
import { matchRouteContinuously, type RouteProgressAnchor } from './routeContinuity';
import { useRoadAssist } from './roadAssist';
import { haversineDistanceMeters } from '../utils/osmRoadData';
import { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback, type ReactNode, type SetStateAction } from 'react';
import type { GpsReading, OsmRoadMatch } from '../types/launcher';
import type { VectorRouteTarget } from '../components/map/OpenFreeVectorMap';
import { computeMapRoutes, type MapRouteResult } from '../utils/mapRouting';
import { appendGpsTrackPoint, loadGpsTrack, saveGpsTrack, setCachedGpsTrack } from '../utils/gpsTrack';
import { INITIAL_OFF_ROUTE_STATE, buildRouteCumulativeDistances, clearActiveRouteDestination, computeActiveGuidance, detectSharpBends, evaluateOffRoute, loadActiveRouteDestination, saveActiveRouteDestination } from '../utils/mapNavigation';
import { loadMapPreferences } from '../utils/mapPreferences';
import { EMPTY_POSITION, filterPosition, usableFix, validCoordinate } from './position';

const PROGRESS_KEY='moondrive:navigation-progress:v1';
function routeFingerprint(route: MapRouteResult|null):string {
  if(!route)return '';
  const sample=Array.from({length:9},(_,i)=>route.coords[Math.round((route.coords.length-1)*i/8)]?.map(v=>v.toFixed(5)).join(','));
  return [route.coords.length,Math.round(route.distanceMeters),...sample].join(':');
}
function restoreProgress(route:MapRouteResult|null):number {
  try{const p=JSON.parse(localStorage.getItem(PROGRESS_KEY)||'null');if(p&&route&&p.key===routeFingerprint(route)&&Number.isFinite(p.at)&&p.at<=Date.now()&&Date.now()-p.at<24*60*60*1000&&Number.isInteger(p.index)&&p.index>=0&&p.index<route.coords.length-1)return p.index;}catch{/* ignore */}
  return 0;
}
function useController(gps: GpsReading, speedKmh: number | null, online: boolean, road: OsmRoadMatch|undefined, roadEnabled:boolean, roadSound:boolean, prefetchEnabled:boolean) {
  const foreground = useHostForeground();
  const [initial] = useState(() => loadActiveRouteDestination());
  const [destination, setTarget] = useState<VectorRouteTarget | null>(initial?.destination ?? null);
  const [routes, setRoutes] = useState<MapRouteResult[]>(() => initial?.route ? [{
    ...initial.route, nextManeuver: initial.route.nextManeuver ?? null, steps: initial.route.steps ?? [],
  }] : []);
  const [selectedRouteIndex, selectIndex] = useState(0);
  const [status, setStatus] = useState<'idle' | 'waiting' | 'loading' | 'failed'>('idle');
  const [rerouting, setRerouting] = useState(false);
  const [manualLocation, setManualLocation] = useState<{lat: number; lng: number} | null>(null);
  const [routeRevision, setRevision] = useState(0);
  const [retry, setRetry] = useState(0);
  const [gpsTrack, setGpsTrack] = useState(loadGpsTrack);
  const filterRef = useRef(EMPTY_POSITION);
  const [fix, setFix] = useState(gps);
  useEffect(() => {
    const result = filterPosition(filterRef.current, gps, Date.now());
    filterRef.current = result.state;
    setFix(result.fix);
  }, [gps.available, gps.latitude, gps.longitude, gps.headingDeg, gps.speedKmh, gps.accuracyM, gps.fixAgeMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasFix = usableFix(fix) && usableFix(gps);
  const liveFixRef=useRef(hasFix);liveFixRef.current=hasFix;
  const liveOrigin = hasFix ? { lat: fix.latitude!, lng: fix.longitude! } : null;
  const origin = liveOrigin ?? manualLocation;
  const originRef = useRef(origin);
  originRef.current = origin;
  const targetRef = useRef(destination);
  targetRef.current = destination;
  const abortRef = useRef<AbortController | null>(null);
  const offRoute = useRef(INITIAL_OFF_ROUTE_STATE);
  const [initialSnapIndex] = useState(() => restoreProgress(routes[0]??null));
  const snapIndex = useRef(initialSnapIndex);
  const progressAnchor = useRef<RouteProgressAnchor|null>(null);
  const lastProgressSave = useRef(0);
  const lastMeasuredGuidance = useRef<{route:MapRouteResult;at:number;distance:number;duration:number;progress:number}|null>(null);
  const lastChecked = useRef('');
  const lastDeviationAt=useRef(0);
  const visualAnchor=useRef<VisualAnchor|null>(null);
  const lastTraffic=useRef({at:Date.now(),progress:0});
  const measuredTimestamp=useRef(0);
  const measuredFix=useRef<GpsReading|null>(null);
  const requested = useRef(false);
  const lastTrack = useRef(gpsTrack);
  useEffect(()=>{
    const clear=()=>{lastTrack.current=[];unsaved.current=0;setGpsTrack([])};
    window.addEventListener("md-discard-track",clear);
    return ()=>window.removeEventListener("md-discard-track",clear);
  },[]);
  const unsaved = useRef(0);
  const setDestination = useCallback((action: SetStateAction<VectorRouteTarget | null>) => {
    const prev = targetRef.current;
    const next = typeof action === 'function' ? action(prev) : action;
    if (next && !validCoordinate(next.lat, next.lng)) return;
    if (!next || !prev || prev.lat !== next.lat || prev.lng !== next.lng || JSON.stringify([prev.waypoints,prev.avoid]) !== JSON.stringify([next.waypoints,next.avoid])) {
      abortRef.current?.abort();
      abortRef.current = null;
      requested.current = false;
      setRoutes([]);
      selectIndex(0);
      setStatus('idle');
      setRerouting(false);
      snapIndex.current = 0;
      progressAnchor.current = null;
      visualAnchor.current=null;lastTraffic.current={at:Date.now(),progress:0};
      offRoute.current = INITIAL_OFF_ROUTE_STATE;
      lastChecked.current = '';
      try{localStorage.removeItem(PROGRESS_KEY);}catch{/* storage unavailable */}
      if (!next) clearActiveRouteDestination();
    }
    targetRef.current = next;
    setTarget(next);
  }, []);
  useEffect(()=>{
    const home=(e:Event)=>setDestination((e as CustomEvent).detail);
    window.addEventListener('moondrive:home-route',home);
    return ()=>window.removeEventListener('moondrive:home-route',home);
  },[setDestination]);
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent('moondrive:guidance-active',{detail:Boolean(destination && routes[selectedRouteIndex])}));
  },[Boolean(destination && routes[selectedRouteIndex])]);
  useIncomingRoute(foreground, originRef, setDestination);
  const activeRoute = routes[selectedRouteIndex] ?? routes[0] ?? null;
  const targetKey = destination ? JSON.stringify([destination.lat,destination.lng,destination.waypoints,destination.avoid]) : '';
  const hasOrigin = origin !== null;
  const requestRoute = useCallback(async (isReroute: boolean, trafficRefresh = false) => {
    const from = originRef.current, target = targetRef.current;
    if (!foreground || !from || !target || abortRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    requested.current = true;
    if (isReroute) setRerouting(true);
    else setStatus('loading');
    let found: MapRouteResult[] = [];
    try { found = await computeMapRoutes(from.lat, from.lng, target.lat, target.lng, { signal: controller.signal, offline: !online, waypoints: target.waypoints, avoid: target.avoid, automatic:isReroute,trafficOnly:trafficRefresh }); }
    catch { /* a failed provider must never replace a valid route */ }
    if (controller.signal.aborted || abortRef.current !== controller) return;
    abortRef.current = null;
    setRerouting(false);
    if(trafficRefresh){
      const current=originRef.current;
      if(!liveFixRef.current||!current||!found.length||!trafficRefreshUsable(found[0],[current.lat,current.lng],haversineDistanceMeters)){setStatus('idle');return;}
    }
    if (found.length) {
      lastTraffic.current={at:Date.now(),progress:0};visualAnchor.current=null;
      snapIndex.current = 0;
      progressAnchor.current = null;
      setRoutes(found);
      selectIndex(0);
      setStatus('idle');
      if (!isReroute) setRevision(n => n+1);
    } else setStatus('failed');
  }, [online,foreground]);
  useEffect(() => {
    if(foreground)return;
    abortRef.current?.abort();abortRef.current=null;requested.current=false;
    offRoute.current=INITIAL_OFF_ROUTE_STATE;lastChecked.current='';lastDeviationAt.current=0;
    setRerouting(false);setStatus(activeRoute?'idle':destination?'waiting':'idle');
  },[foreground,activeRoute,destination]);
  useEffect(() => {
    if (!foreground || !targetKey || activeRoute) return;
    if (!hasOrigin) { setStatus('waiting'); return; }
    if (!requested.current) void requestRoute(false);
  }, [targetKey, activeRoute, hasOrigin, retry, requestRoute,foreground]);
  useEffect(() => {
    if (!foreground || status !== 'failed' || !destination || activeRoute) return;
    const timer = setTimeout(() => { requested.current = false; setRetry(n => n+1); }, 30_000);
    return () => clearTimeout(timer);
  }, [status, destination, activeRoute, retry,foreground]);
  useEffect(() => {
    if (online && status === 'failed') {
      if(activeRoute) void requestRoute(true);
      else {requested.current = false;setRetry(n=>n+1);}
    }
    // retry immediately when connectivity returns, not on every failed response
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);
  useEffect(() => {
    const refresh = () => { requested.current = false; setRetry(n=>n+1); };
    window.addEventListener('moondrive:routing-graph-updated', refresh);
    return () => window.removeEventListener('moondrive:routing-graph-updated', refresh);
  }, []);
  useEffect(() => () => { abortRef.current?.abort(); abortRef.current = null; requested.current = false; }, []);
  useEffect(() => {
    if (destination) saveActiveRouteDestination(destination, selectedRouteIndex, activeRoute ?? undefined);
  }, [destination, activeRoute, selectedRouteIndex]);

  const routeCumDist = useMemo(() => activeRoute ? buildRouteCumulativeDistances(activeRoute.coords) : [], [activeRoute]);
  const sharpBends = useMemo(() => activeRoute ? detectSharpBends(activeRoute) : [], [activeRoute]);
  const routeSnap = useMemo(() => {
    if (!activeRoute || !hasFix) return null;
    return matchRouteContinuously(activeRoute.coords, routeCumDist, fix.latitude!, fix.longitude!, snapIndex.current,
      (speedKmh ?? fix.speedKmh ?? 0) >= 5 ? fix.headingDeg : null, speedKmh??fix.speedKmh,
      fix.accuracyM, progressAnchor.current, Date.now());
  }, [activeRoute, routeCumDist, hasFix, fix.latitude, fix.longitude, fix.headingDeg, speedKmh, fix.speedKmh, fix.accuracyM]);
  const reverseHeading=routeSnap && fix.headingDeg!==null && (speedKmh??fix.speedKmh??0)>=12 &&
    Math.abs(((fix.headingDeg-routeSnap.bearingDeg+540)%360)-180)>115;
  const reliableSnap = routeSnap && !reverseHeading && routeSnap.distanceM <= Math.max(45, (fix.accuracyM ?? 15) * 1.5) ? routeSnap : null;
  const prefetchBucket = reliableSnap ? Math.floor(reliableSnap.progressM/5000) : -1;
  useEffect(() => {
    if (!prefetchEnabled || !online || !foreground || !activeRoute || activeRoute.provider==='tomtom' || !hasFix || prefetchBucket<0) return;
    const abort = new AbortController();
    // Defer startup/route rendering, cancel on sleep, network change or route change.
    const timer = setTimeout(() => {
      void import('../utils/offlineMapCache').then(m => {
        if (!abort.signal.aborted) void m.prefetchRouteAhead(activeRoute.coords,routeCumDist,prefetchBucket*5000,abort.signal);
      }).catch(()=>{});
    },3000);
    return () => { clearTimeout(timer); abort.abort(); };
  },[prefetchEnabled,online,foreground,activeRoute,routeCumDist,hasFix,prefetchBucket]);
  const guidance = useMemo(() => {
    if (!activeRoute) return null;
    const computed = computeActiveGuidance(activeRoute,reliableSnap,routeCumDist[routeCumDist.length-1]??0,sharpBends,routeCumDist);
    if(!reliableSnap){
      const old=lastMeasuredGuidance.current;
      return {...computed,...(old&&old.route===activeRoute&&Date.now()-old.at<=10*60_000?{remainingDistanceM:old.distance,remainingDurationMs:old.duration,progressPct:old.progress}:{}),nextManeuver:null,followingManeuver:null,distanceToNextTurnM:null,distanceAfterNextTurnM:null,upcomingBend:null,arrived:false};
    }
    const end=activeRoute.coords[activeRoute.coords.length-1];
    const arrived=computed.arrived && (fix.accuracyM??20)<=35 && haversineDistanceMeters(fix.latitude!,fix.longitude!,end[0],end[1])<=45;
    return {...computed,arrived};
  }, [activeRoute, reliableSnap, routeCumDist, sharpBends, fix.latitude,fix.longitude,fix.accuracyM]);
  useEffect(()=>{
    if(activeRoute&&reliableSnap&&guidance&&hasFix&&foreground){
      lastMeasuredGuidance.current={route:activeRoute,at:Date.now(),distance:guidance.remainingDistanceM,duration:guidance.remainingDurationMs,progress:guidance.progressPct};
    }
    if(!foreground||!activeRoute||!reliableSnap||!hasFix||measuredFix.current===fix)return;
    measuredFix.current=fix;
    const at=Date.now()-Math.max(0,fix.fixAgeMs??0);
    if(at<=measuredTimestamp.current+200)return;
    measuredTimestamp.current=at;
    visualAnchor.current=measuredVisualAnchor(activeRoute,routeCumDist,reliableSnap,guidance,speedKmh??fix.speedKmh,fix.accuracyM,at);
  },[foreground,activeRoute,reliableSnap,routeCumDist,guidance,hasFix,fix.fixAgeMs,fix.speedKmh,fix.accuracyM,speedKmh,fix]);
  useEffect(()=>{
    if(!foreground||!hasFix||!reliableSnap||!activeRoute||!roadEnabled||!roadSound||!validDeviationObservation(fix.accuracyM,fix.fixAgeMs,speedKmh??fix.speedKmh))return;
    const prefs=loadMapPreferences(),speed=speedKmh??fix.speedKmh??0;
    if(!prefs.showSharpBends||!prefs.soundAlerts||!guidance?.upcomingBend||speed<guidance.upcomingBend.comfortSpeedKmh+10)return;
    const bend=sharpBends.find(b=>b.startM-reliableSnap.progressM>=0&&b.startM-reliableSnap.progressM<=Math.min(350,Math.max(100,speed/3.6*7)));
    if(bend)playRoadHazardOnce('curve:'+routeFingerprint(activeRoute)+':'+Math.round(bend.startM),60000);
  },[foreground,hasFix,reliableSnap,activeRoute,roadEnabled,roadSound,fix.accuracyM,fix.fixAgeMs,fix.speedKmh,speedKmh,guidance,sharpBends]);
  useEffect(()=>{
    if(!foreground||!online||!hasFix||!reliableSnap||activeRoute?.provider!=='tomtom'||abortRef.current||!loadMapPreferences().autoReroute||!validDeviationObservation(fix.accuracyM,fix.fixAgeMs,speedKmh??fix.speedKmh))return;
    if(mayRefreshTraffic(Date.now(),lastTraffic.current.at,reliableSnap.progressM,lastTraffic.current.progress,guidance,speedKmh??fix.speedKmh)){
      lastTraffic.current={at:Date.now(),progress:reliableSnap.progressM};void requestRoute(true,true);
    }
  },[foreground,online,hasFix,reliableSnap,activeRoute,guidance,speedKmh,fix.speedKmh,fix.accuracyM,fix.fixAgeMs,requestRoute]);
  useEffect(() => {
    if (reliableSnap) {
      snapIndex.current = reliableSnap.segmentIndex;
      progressAnchor.current = {progressM:reliableSnap.progressM,index:reliableSnap.segmentIndex,at:Date.now()-Math.max(0,fix.fixAgeMs??0)};
      if(activeRoute?.provider!=='tomtom'&&Date.now()-lastProgressSave.current>=15000){
        lastProgressSave.current=Date.now();
        try{localStorage.setItem(PROGRESS_KEY,JSON.stringify({key:routeFingerprint(activeRoute),index:snapIndex.current,at:Date.now()}));}catch{/* storage unavailable */}
      }
    }
    if (!foreground||!routeSnap||!hasFix||!validDeviationObservation(fix.accuracyM,fix.fixAgeMs,speedKmh??fix.speedKmh)){
      offRoute.current={...offRoute.current,strikes:0};lastChecked.current='';lastDeviationAt.current=0;return;
    }
    if (!destination || !activeRoute || !loadMapPreferences().autoReroute || abortRef.current) return;
    const now=Date.now();
    if(lastDeviationAt.current&&now-lastDeviationAt.current>15_000)offRoute.current={...offRoute.current,strikes:0};
    const key = `${fix.latitude},${fix.longitude}`;
    if (lastChecked.current === key) return;
    if(lastDeviationAt.current&&now-lastDeviationAt.current<750)return;
    lastChecked.current = key;lastDeviationAt.current=now;
    const thresholdM = Math.max(65, (fix.accuracyM ?? 15) * 2);
    const result = evaluateOffRoute(offRoute.current, reverseHeading ? Math.max(routeSnap.distanceM,thresholdM+10) : routeSnap.distanceM, speedKmh ?? fix.speedKmh, Date.now(),
      { thresholdM, severeM: Math.max(220, thresholdM*4), requiredStrikes: 3, cooldownMs: activeRoute.provider==='tomtom'?60_000:30_000 });
    offRoute.current = result.nextState;
    if (result.shouldReroute) void requestRoute(true);
  }, [routeSnap, reliableSnap, hasFix, destination, activeRoute, fix.latitude, fix.longitude, fix.accuracyM, fix.speedKmh, speedKmh, reverseHeading, requestRoute,foreground,fix.fixAgeMs]);
  useEffect(() => {
    const flushProgress = () => {
      if(destination)saveActiveRouteDestination(destination,selectedRouteIndex,activeRoute??undefined);
      if (!activeRoute || activeRoute.provider==='tomtom' || !progressAnchor.current) return;
      try { localStorage.setItem(PROGRESS_KEY,JSON.stringify({key:routeFingerprint(activeRoute),index:progressAnchor.current.index,at:Date.now()})); } catch { /* storage restricted */ }
    };
    window.addEventListener('pagehide',flushProgress);
    document.addEventListener('visibilitychange',flushProgress);
    return () => { window.removeEventListener('pagehide',flushProgress); document.removeEventListener('visibilitychange',flushProgress); };
  }, [activeRoute,destination,selectedRouteIndex]);
  // Drop reached via points without recomputing the current route. Rerouting then uses only the remaining stops.
  useEffect(() => {
    if(!destination?.waypoints?.length||!activeRoute||!reliableSnap)return;
    const via=destination.waypoints[0];
    if(haversineDistanceMeters(fix.latitude!,fix.longitude!,via.lat,via.lng)>Math.max(45,fix.accuracyM??20))return;
    const next={...destination,waypoints:destination.waypoints.slice(1)};
    targetRef.current=next;setTarget(next);
  },[destination,activeRoute,reliableSnap,fix.latitude,fix.longitude,fix.accuracyM]);
  useEffect(()=>{
    if(!guidance?.arrived||destination?.waypoints?.length)return;
    const timer=setTimeout(()=>setDestination(null),4000);
    return ()=>clearTimeout(timer);
  },[guidance?.arrived,destination,setDestination]);
  const setSelectedRouteIndex = useCallback((index: SetStateAction<number>) => {
    selectIndex(prev => {
      const next = typeof index === 'function' ? index(prev) : index;
      if (next < 0 || next >= routes.length || next === prev) return prev;
      snapIndex.current = 0;
      progressAnchor.current = null;
      visualAnchor.current=null;lastTraffic.current={at:Date.now(),progress:0};
      offRoute.current = INITIAL_OFF_ROUTE_STATE;
      lastChecked.current = '';
      return next;
    });
  }, [routes.length]);
  useEffect(() => {
    if (!hasFix) return;
    const next = appendGpsTrackPoint(lastTrack.current, { lat: fix.latitude!, lng: fix.longitude!, speedKmh: speedKmh ?? fix.speedKmh ?? 0, timestamp: Date.now() });
    if (next === lastTrack.current) return;
    lastTrack.current = next;
    setCachedGpsTrack(next);
    setGpsTrack(next);
    if (++unsaved.current >= 10) { unsaved.current = 0; saveGpsTrack(next); }
  }, [hasFix, fix.latitude, fix.longitude, fix.speedKmh, speedKmh]);
  useEffect(() => {
    const flush = () => { if (unsaved.current) { saveGpsTrack(lastTrack.current); unsaved.current = 0; } };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', flush); flush(); };
  }, []);
  const assist=useRoadAssist(fix,hasFix,speedKmh,road,activeRoute,routeCumDist,reliableSnap,roadEnabled,roadSound);
  return { ...assist, fix, hasFix, destination, setDestination, routes, selectedRouteIndex, setSelectedRouteIndex, activeRoute,
    routeCumDist, sharpBends, visualAnchor, routeSnap: reliableSnap, guidance, gpsTrack, status, rerouting, routeRevision, manualLocation, setManualLocation };
}
const NavigationContext = createContext<ReturnType<typeof useController> | null>(null);
export const useNavigation = () => useContext(NavigationContext);
export function NavigationProvider({ returnPath,gps, speedKmh, online = true, road, roadEnabled=true, roadSound=true, prefetchEnabled=false, children }: { returnPath?:ReturnType<typeof loadGpsTrack>; gps: GpsReading; speedKmh: number | null; online?: boolean; road?: OsmRoadMatch; roadEnabled?:boolean; roadSound?:boolean; prefetchEnabled?:boolean; children: ReactNode }) {
  const session = useController(gps, speedKmh, online, road, roadEnabled, roadSound, prefetchEnabled);
  return <NavigationContext.Provider value={returnPath&&!session.destination?{...session,gpsTrack:returnPath}:session}>{children}</NavigationContext.Provider>;
}
