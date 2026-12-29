import type { Avoid } from '../navigation/offlineGraph';
import type { MapRouteResult, RouteLaneItem, RouteManeuver, RouteThroughLaneSection } from './mapRouting';
import { getLang } from './i18n';
import { haversineDistanceMeters } from './osmRoadData';
import { normalizeTomTomKey } from './tomTomKey';

type Point={lat:number;lng:number};
type JsonObject=Record<string,unknown>;
export type TomTomStatus='ok'|'invalid-key'|'limit'|'unavailable'|'no-route'|'aborted';
export type TomTomResponse={status:TomTomStatus;routes:MapRouteResult[]};
const object=(v:unknown):JsonObject|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as JsonObject:null;
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const string=(v:unknown):string=>typeof v==='string'?v.slice(0,300):'';
function point(v:unknown):[number,number]|null {
  const p=object(v);return p&&number(p.latitude)&&number(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180?[p.latitude,p.longitude]:null;
}
const avoidMap:Record<Avoid,string>={toll:'tollRoads',ferry:'ferries',motorway:'motorways',unpaved:'unpavedRoads'};
const directions:Record<string,string>={STRAIGHT:'straight',SLIGHT_RIGHT:'slight right',RIGHT:'right',SHARP_RIGHT:'sharp right',RIGHT_U_TURN:'uturn',SLIGHT_LEFT:'slight left',LEFT:'left',SHARP_LEFT:'sharp left',LEFT_U_TURN:'uturn'};
const maneuvers: Record<string,[string,string?]>={
  ARRIVE:['arrive'],ARRIVE_LEFT:['arrive'],ARRIVE_RIGHT:['arrive'],DEPART:['depart'],STRAIGHT:['continue','straight'],FOLLOW:['continue'],
  KEEP_RIGHT:['fork','slight right'],BEAR_RIGHT:['turn','slight right'],TURN_RIGHT:['turn','right'],SHARP_RIGHT:['turn','sharp right'],
  KEEP_LEFT:['fork','slight left'],BEAR_LEFT:['turn','slight left'],TURN_LEFT:['turn','left'],SHARP_LEFT:['turn','sharp left'],
  MAKE_UTURN:['turn','uturn'],TRY_MAKE_UTURN:['turn','uturn'],ENTER_MOTORWAY:['on ramp'],ENTER_FREEWAY:['on ramp'],ENTER_HIGHWAY:['on ramp'],
  TAKE_EXIT:['off ramp'],MOTORWAY_EXIT_LEFT:['off ramp','slight left'],MOTORWAY_EXIT_RIGHT:['off ramp','slight right'],TAKE_FERRY:['continue'],
  ROUNDABOUT_CROSS:['roundabout','straight'],ROUNDABOUT_RIGHT:['roundabout','right'],ROUNDABOUT_LEFT:['roundabout','left'],ROUNDABOUT_BACK:['roundabout','uturn'],
  SWITCH_PARALLEL_ROAD:['continue'],SWITCH_MAIN_ROAD:['continue'],ENTRANCE_RAMP:['on ramp'],
  WAYPOINT_LEFT:['continue'],WAYPOINT_RIGHT:['continue'],WAYPOINT_REACHED:['continue'],
};
export function buildTomTomRouteUrl(key:string,points:Point[],avoid:Avoid[]=[],test=false,automatic=false):string|null {
  const validKey=normalizeTomTomKey(key);
  if(!validKey||points.length<2||points.length>12||points.some(p=>!number(p.lat)||!number(p.lng)||Math.abs(p.lat)>90||Math.abs(p.lng)>180))return null;
  const base='https://api.tomtom.com/routing/1/calculateRoute/'+points.map(p=>`${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join(':')+'/json';
  const url=new URL(base);
  const params=url.searchParams;
  params.set('key',validKey);
  params.set('routeType','fastest');params.set('travelMode','car');
  params.set('traffic','true');params.set('routeRepresentation','polyline');
  params.set('instructionsType','text');params.set('language',getLang()==='en'?'en-GB':'ru-RU');
  params.set('maxAlternatives',!test&&!automatic&&points.length===2?'2':'0');
  params.append('sectionType','lanes');
  for(const a of new Set(avoid))if(avoidMap[a])params.append('avoid',avoidMap[a]);
  return url.toString();
}
function parseLanes(v:unknown):RouteLaneItem[]|undefined {
  if(!Array.isArray(v)||!v.length||v.length>8)return;
  const lanes:RouteLaneItem[]=[];
  for(const item of v) {
    const l=object(item);
    if(!l||!Array.isArray(l.directions))return;
    const indications=[...new Set(l.directions.map(d=>typeof d==='string'?directions[d]:undefined).filter((d):d is string=>!!d))];
    // Missing/unknown directions must not shift the sequence of lanes.
    if(!indications.length)return;
    const follow=typeof l.follow==='string'?directions[l.follow]:undefined;
    if(l.follow!==undefined&&(!follow||!indications.includes(follow)))return;
    lanes.push({indications,valid:Boolean(follow),...(follow?{validIndication:follow}:{})});
  }
  return lanes.some(l=>l.valid)?lanes:undefined;
}
/** Converts documented TomTom v1 responses to our existing navigation model.
 * Offsets refer to route distance, not to distance between two instructions. */
export function parseTomTomRoutes(raw:unknown,expectedLegs?:number):MapRouteResult[] {
  const root=object(raw);if(!root||!Array.isArray(root.routes))return [];
  const result:MapRouteResult[]=[];
  for(const item of root.routes.slice(0,3)){
    const r=object(item),summary=object(r?.summary);
    if(!r||!summary||!number(summary.lengthInMeters)||summary.lengthInMeters<=0||!number(summary.travelTimeInSeconds)||summary.travelTimeInSeconds<=0||!Array.isArray(r.legs)||!r.legs.length||r.legs.length>11||(expectedLegs!==undefined&&r.legs.length!==expectedLegs))continue;
    const total=summary.lengthInMeters;
    const coords:[number,number][]=[];
    let valid=true;
    for(const leg of r.legs){
      const l=object(leg);
      if(!l||!Array.isArray(l.points)||l.points.length<2||coords.length+l.points.length>200_000){valid=false;break;}
      for(const p of l.points){const c=point(p);if(!c){valid=false;break;}coords.push(c);}
      if(!valid)break;
    }
    if(!valid||coords.length<2)continue;
    const cum=[0];
    for(let i=1;i<coords.length;i++)cum.push(cum[i-1]+haversineDistanceMeters(...coords[i-1],...coords[i]));
    if(cum[cum.length-1]<=0)continue;
    const guidance=object(r.guidance);
    if(!Array.isArray(guidance?.instructions)||!guidance.instructions.length||guidance.instructions.length>3000)continue;
    let lastOffset=-1;
    const steps:RouteManeuver[]=[];
    for(const rawStep of guidance.instructions){
      const s=object(rawStep);
      if(!s||!number(s.routeOffsetInMeters)||s.routeOffsetInMeters<lastOffset||s.routeOffsetInMeters<0||s.routeOffsetInMeters>total+2){valid=false;break;}
      const offset=Math.min(total,s.routeOffsetInMeters);
      lastOffset=offset;
      const code=string(s.maneuver);
      const mapping=maneuvers[code];
      const label=string(s.message);
      // Do not fabricate a turn on unknown or missing provider instructions.
      if(!mapping&&!label){valid=false;break;}
      const [type,modifier]=mapping??['continue'];
      const loc=point(s.point);
      if(!loc){valid=false;break;}
      // Intermediate arrival is a via point, not the final destination.
      const safeType=type==='arrive'&&offset<total-2?'continue':type;
      const streetName=string(s.street)|| (Array.isArray(s.roadNumbers)?s.roadNumbers.filter(x=>typeof x==='string').slice(0,3).join('/').slice(0,160):'');
      steps.push({type:safeType,modifier,streetName,location:loc,cumDistanceM:offset,...(number(s.travelTimeInSeconds)&&s.travelTimeInSeconds>=0&&s.travelTimeInSeconds<=summary.travelTimeInSeconds?{cumDurationMs:s.travelTimeInSeconds*1000}:{}),distanceMeters:0,label});
    }
    if(!valid||!steps.length)continue;
    // An arrival at the end must actually be supplied by the routing service.
    if(steps[steps.length-1].type!=='arrive')continue;
    for(let i=0;i<steps.length-1;i++)steps[i].distanceMeters=Math.max(0,steps[i+1].cumDistanceM!-steps[i].cumDistanceM!);
    const throughLanes:RouteThroughLaneSection[]=[];
    // For one-leg routes, point indexes correspond exactly to the returned polyline.
    // On multiple legs do not guess shared-boundary indexes.
    if(r.legs.length===1&&Array.isArray(r.sections)){
      for(const rawSection of r.sections.slice(0,3000)){
        const s=object(rawSection);
        if(!s||s.sectionType!=='LANES'||!number(s.startPointIndex)||!number(s.endPointIndex)||!Number.isInteger(s.startPointIndex)||!Number.isInteger(s.endPointIndex)||s.startPointIndex<0||s.endPointIndex<=s.startPointIndex||s.endPointIndex>=coords.length)continue;
        const lanes=parseLanes(s.lanes);if(!lanes)continue;
        const scale=total/cum[cum.length-1];
        const startM=cum[s.startPointIndex]*scale,endM=cum[s.endPointIndex]*scale;
        throughLanes.push({startM,endM,location:coords[s.endPointIndex],lanes});
        const turn=steps.find(step=>step.type!=='depart'&&step.type!=='arrive'&&step.cumDistanceM!>=startM&&Math.abs(step.cumDistanceM!-endM)<=35);
        if(turn&&!turn.lanes)turn.lanes=lanes;
      }
      throughLanes.sort((a,b)=>a.endM-b.endM);
    }
    const first=steps.find(s=>s.type!=='depart')??null;
    result.push({provider:'tomtom',coords,distanceMeters:total,durationMillis:summary.travelTimeInSeconds*1000,steps,nextManeuver:first,...(throughLanes.length?{throughLanes}:{})});
  }
  return result.sort((a,b)=>a.durationMillis-b.durationMillis);
}

const empty=(status:TomTomStatus):TomTomResponse=>({status,routes:[]});
/** No retries or persistent HTTP cache: each calculation consumes the user's quota.
 * A caller cancellation aborts the response body too. Raw errors/URLs never escape. */
export async function requestTomTomRoutes(key:string,points:Point[],avoid:Avoid[]=[],external?:AbortSignal,test=false,automatic=false):Promise<TomTomResponse>{
  if(external?.aborted)return empty('aborted');
  const url=buildTomTomRouteUrl(key,points,avoid,test,automatic);
  if(!url)return empty('invalid-key');
  const controller=new AbortController();
  const abort=()=>controller.abort();
  external?.addEventListener('abort',abort,{once:true});
  const timeout=setTimeout(abort,9000);
  try{
    const response=await fetch(url,{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
    if(external?.aborted)return empty('aborted');
    if(response.status===401||response.status===403)return empty('invalid-key');
    if(response.status===429)return empty('limit');
    if(response.status===404)return empty('no-route');
    if(!response.ok)return empty('unavailable');
    const size=Number(response.headers.get('Content-Length'));
    if(size>12_000_000)return empty('unavailable');
    const raw=await response.text();
    if(external?.aborted)return empty('aborted');
    if(raw.length>12_000_000)return empty('unavailable');
    const data=JSON.parse(raw);
    const routes=parseTomTomRoutes(data,points.length-1);
    return routes.length?{status:'ok',routes}:empty(Array.isArray(data?.routes)&&data.routes.length===0?'no-route':'unavailable');
  }catch{return empty(external?.aborted?'aborted':'unavailable');}
  finally{clearTimeout(timeout);external?.removeEventListener('abort',abort);}
}
export function testTomTomConnection(key:string,signal?:AbortSignal):Promise<TomTomResponse>{
  // Public road coordinates in Berlin, never the user's current location.
  return requestTomTomRoutes(key,[{lat:52.50931,lng:13.42936},{lat:52.50274,lng:13.43872}],[],signal,true);
}
