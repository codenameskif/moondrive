import { snapPositionToRoute, type RouteSnap } from '../utils/mapNavigation';
export interface RouteProgressAnchor { progressM:number; at:number; index:number; }
export function matchRouteContinuously(
  coords:[number,number][], cumulative:number[], lat:number, lon:number, index:number,
  heading:number|null, speed:number|null, accuracy:number|null, anchor:RouteProgressAnchor|null, now:number,
): RouteSnap|null {
  const candidate = snapPositionToRoute(coords,cumulative,lat,lon,index,heading);
  if (!candidate || !anchor || now<anchor.at || now-anchor.at>30_000) return candidate;
  const elapsed = Math.max(1,(now-anchor.at)/1000);
  const allowance = Math.max(100, (Math.max(0,speed??0)/3.6+12)*elapsed + Math.max(10,accuracy??20)*2);
  const expected=anchor.progressM+Math.max(0,speed??0)/3.6*elapsed;
  const reachable=snapPositionToRoute(coords,cumulative,lat,lon,index,heading,anchor.progressM+allowance,Math.max(0,anchor.progressM-allowance),expected);
  if(reachable&&reachable.distanceM<=Math.max(25,(accuracy??15)*1.5)&&Math.abs(reachable.progressM-expected)<Math.abs(candidate.progressM-expected)+20)return reachable;
  if (Math.abs(candidate.progressM-anchor.progressM)<=allowance) return candidate;
  // Near crossings and parallel return legs, prefer only physically reachable
  // progress. If that corridor is far away, report deviation, not a future turn.
  return snapPositionToRoute(coords,cumulative,lat,lon,index,heading,anchor.progressM+allowance,Math.max(0,anchor.progressM-allowance));
}
