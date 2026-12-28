import { snapPositionToRoute, type RouteSnap } from '../utils/mapNavigation';
import type { MapRouteResult } from '../utils/mapRouting';
// Prefer POIs ahead of the vehicle and near the route, without claiming actual detour time.
export function prioritizeRoutePois<T extends {lat:number;lon:number;distanceM:number}>(items:T[],route:MapRouteResult|null,cum:number[],snap:RouteSnap|null):T[]{
  if(!route||!snap||cum.length<2)return items.slice().sort((a,b)=>a.distanceM-b.distanceM);
  const rank=items.map(item=>{
    const projection=snapPositionToRoute(route.coords,cum,item.lat,item.lon,snap.segmentIndex,null);
    const ahead=projection?projection.progressM-snap.progressM:-Infinity;
    const near=projection&&ahead>=-50&&ahead<=20_000&&projection.distanceM<=1500;
    return {item,score:near?Math.max(0,ahead)+projection!.distanceM*3:100_000+item.distanceM};
  });
  return rank.sort((a,b)=>a.score-b.score).map(r=>r.item);
}
