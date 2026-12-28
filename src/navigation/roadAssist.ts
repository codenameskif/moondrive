import { useEffect, useMemo, useRef, useState } from 'react';
import type { GpsReading, OsmRoadMatch } from '../types/launcher';
import { computeAverageSpeedZoneReading, findClosestAheadCamera, findClosestAheadRouteCamera, updateAverageSpeedZoneState, type AverageSpeedZoneState, type RouteSnap } from '../utils/mapNavigation';
import type { MapRouteResult } from '../utils/mapRouting';
import { loadMapPreferences } from '../utils/mapPreferences';
import { playRoadHazardOnce, playSpeedLimitBeep } from '../utils/soundAlert';

export function useRoadAssist(fix: GpsReading, live: boolean, speed: number|null, road: OsmRoadMatch|undefined, route: MapRouteResult|null, cum: number[], snap: RouteSnap|null, enabled: boolean, sound: boolean) {
  const [revision,bump]=useState(0);
  const [prefs,setPrefs]=useState(loadMapPreferences);
  useEffect(()=>{
    const changed=()=>setPrefs(loadMapPreferences());
    const cache=()=>bump(n=>n+1);
    window.addEventListener('moondrive:map-preferences-updated',changed);
    window.addEventListener('moondrive:osm-cache-updated',cache);
    return ()=>{window.removeEventListener('moondrive:map-preferences-updated',changed);window.removeEventListener('moondrive:osm-cache-updated',cache);};
  },[]);
  const ready=enabled&&prefs.showHazards&&live;
  const heading=fix.headingDeg??0, lat=fix.latitude??0, lng=fix.longitude??0;
  const speedKmh=speed??fix.speedKmh??0;
  const camera=useMemo(()=>{
    void revision;
    if(!ready||speedKmh<5)return null;
    if(route&&snap&&snap.distanceM<=45)return findClosestAheadRouteCamera(route.coords,cum,snap.progressM,snap.segmentIndex,600);
    if(fix.headingDeg===null)return null;
    return findClosestAheadCamera(lat,lng,heading,500);
  },[ready,revision,route,snap,cum,lat,lng,heading,fix.headingDeg,speedKmh]);
  const zone=useRef<AverageSpeedZoneState|null>(null);
  const [average,setAverage]=useState<ReturnType<typeof computeAverageSpeedZoneReading>|null>(null);
  useEffect(()=>{
    if(!ready){zone.current=null;setAverage(null);return;}
    const refresh=()=>{
      const nowMs=Date.now();
      zone.current=updateAverageSpeedZoneState(zone.current,{nowMs,lat,lon:lng,headingDeg:heading,speedKmh,gpsLive:live,routeCoords:route?.coords??null,routeCumDist:cum.length>=2?cum:null,routeSnap:snap,speedLimitKmh:road?.speedLimitKmh??null});
      setAverage(zone.current?computeAverageSpeedZoneReading(zone.current,nowMs,snap&&snap.distanceM<=50?snap.progressM:null,lat,lng):null);
    };
    refresh();
    const timer=zone.current?setInterval(refresh,1000):null;
    return ()=>{if(timer)clearInterval(timer);};
  },[ready,revision,lat,lng,heading,speedKmh,live,route,cum,snap,road?.speedLimitKmh]);
  const canBeep=enabled&&sound&&prefs.soundAlerts&&live;
  useEffect(()=>{
    if(canBeep&&camera&&camera.distanceM<=300)playRoadHazardOnce(camera.hazard.id);
  },[canBeep,camera]);
  useEffect(()=>{
    if(canBeep&&road?.wrongWay&&speedKmh>=8)playRoadHazardOnce('wrong-way',15_000);
  },[canBeep,road?.wrongWay,speedKmh]);
  const prev=useRef(0), last=useRef(0);
  useEffect(()=>{
    const delta=road?.speedLimitKmh!=null?speedKmh-road.speedLimitKmh:0;
    const level=delta>=10?2:delta>=5?1:0;
    const now=Date.now(), prior=prev.current;
    prev.current=canBeep?level:0;
    if(canBeep&&level>0&&now-last.current>=4000&&(level>prior||level===2&&now-last.current>=15_000)){last.current=now;playSpeedLimitBeep();}
  },[canBeep,road?.speedLimitKmh,speedKmh]);
  return {upcomingCamera:camera,avgSpeedReading:average};
}
