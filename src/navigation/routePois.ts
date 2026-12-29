import { snapPositionToRoute, type RouteSnap } from '../utils/mapNavigation';
import type { MapRouteResult } from '../utils/mapRouting';
import { haversineDistanceMeters } from '../utils/osmRoadData';

/** Distances are approximate detours, not network-route times. Search only the
 * upcoming corridor so a distant parallel road or returning loop cannot win. */
export function prioritizeRoutePois<T extends {lat:number;lon:number;distanceM:number}>(items:T[],route:MapRouteResult|null,cum:number[],snap:RouteSnap|null):T[]{
  if(!route||!snap||cum.length<2||cum.length!==route.coords.length)return items.slice().sort((a,b)=>a.distanceM-b.distanceM);
  let first=Math.max(0,Math.min(cum.length-2,snap.segmentIndex));
  while(first>0&&cum[first]>snap.progressM-50)first--;
  let last=first+1;
  while(last<cum.length-1&&cum[last]<snap.progressM+20_000)last++;
  const coords=route.coords.slice(first,last+1), offsets=cum.slice(first,last+1);
  const rank=items.map(item=>{
    const projection=snapPositionToRoute(coords,offsets,item.lat,item.lon,0,null);
    const ahead=projection?projection.progressM-snap.progressM:-Infinity;
    const near=projection&&ahead>=-50&&ahead<=20_000&&projection.distanceM<=1500;
    return {item,score:near?Math.max(0,ahead)+projection!.distanceM*4:100_000+item.distanceM};
  });
  return rank.sort((a,b)=>a.score-b.score).map(r=>r.item);
}
export function mergeRoutePois<T extends {id:string;lat:number;lon:number;distanceM:number}>(sets:T[][],lat:number,lon:number):T[]{
  const unique=new Map<string,T>();
  for(const list of sets)for(const item of list){
    if(!Number.isFinite(item.lat)||!Number.isFinite(item.lon)||Math.abs(item.lat)>90||Math.abs(item.lon)>180)continue;
    unique.set(item.id,{...item,distanceM:Math.round(haversineDistanceMeters(lat,lon,item.lat,item.lon))});
  }
  return [...unique.values()];
}
