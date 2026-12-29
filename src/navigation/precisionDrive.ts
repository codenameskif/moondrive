import type { MapRouteResult } from '../utils/mapRouting';
import { interpolatePointOnRoute, type ActiveRouteGuidance, type RouteSnap } from '../utils/mapNavigation';

export interface VisualAnchor {route:MapRouteResult; at:number; progressM:number; speedKmh:number; stopM:number; point:[number,number]}
export function measuredVisualAnchor(route:MapRouteResult,cum:number[],snap:RouteSnap,guidance:ActiveRouteGuidance|null,speed:number|null,accuracy:number|null,at:number):VisualAnchor|null{
  if(accuracy===null||accuracy>25||accuracy<0||speed===null||!Number.isFinite(speed)||speed<5||speed>180||snap.distanceM>25||!Number.isFinite(at))return null;
  const total=cum[cum.length-1];
  if(!Number.isFinite(total)||total<=0)return null;
  let stopM=total-45;
  if(guidance?.distanceToNextTurnM!=null&&route.distanceMeters>0)stopM=Math.min(stopM,snap.progressM+guidance.distanceToNextTurnM*total/route.distanceMeters-25);
  return {route,at,progressM:snap.progressM,speedKmh:speed,stopM:Math.max(snap.progressM,stopM),point:snap.point};
}
/** Visual estimate only. Never used for arrivals, telemetry, routing or road warnings. */
export function estimateVisualPoint(anchor:VisualAnchor|null,route:MapRouteResult|null,cum:number[],now:number,live:boolean):[number,number]|null{
  if(!anchor||anchor.route!==route||!route||!Number.isFinite(now)||now<anchor.at)return null;
  const age=now-anchor.at;
  const elapsed=Math.min(age,live?1500:8000)/1000;
  const advance=Math.min(live?30:100,anchor.speedKmh/3.6*elapsed);
  return interpolatePointOnRoute(route.coords,cum,Math.min(anchor.stopM,anchor.progressM+advance));
}
export const TRAFFIC_INTERVAL_MS=5*60_000;
export function mayRefreshTraffic(now:number,lastAt:number,progress:number,lastProgress:number,guidance:ActiveRouteGuidance|null,speed:number|null){
  return now-lastAt>=TRAFFIC_INTERVAL_MS&&progress-lastProgress>=1000&&speed!==null&&speed>=10&&
    !!guidance&&!guidance.arrived&&guidance.remainingDistanceM>=1500&&(guidance.distanceToNextTurnM??Infinity)>300;
}
/** Reject stale/late recalculations that already start behind the moving car. */
export function trafficRefreshUsable(route:MapRouteResult,current:[number,number],distance:(a:number,b:number,c:number,d:number)=>number){
  const start=route.coords[0];
  return route.provider==='tomtom'&&!!start&&distance(start[0],start[1],current[0],current[1])<=180;
}
