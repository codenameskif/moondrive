import { haversineDistanceMeters } from './osmRoadData';

const KEY='moondrive:trip-journal:v1';
const MAX_TRIPS=30, MAX_POINTS=500, MAX_AGE=90*86400_000;
const STOP_MS=5*60_000, SESSION_GAP=20*60_000;
export interface TripObservation {
  at:number; speedKmh:number; point:[number,number]|null; fuelCounterL:number|null;
  fuelPrice:number; currency:string;
}
export interface RecordedTrip {
  id:string; startedAt:number; endedAt:number; movingMs:number; observedMs:number;
  distanceKm:number; maxSpeedKmh:number; fuelLiters:number|null; fuelPrice:number; currency:string;
  route:[number,number][];
}
export interface ActiveTrip extends RecordedTrip { last:TripObservation; lastMovingAt:number; lastAccepted?: {point:[number,number];at:number}; }
export interface TripJournal { completed:RecordedTrip[]; active:ActiveTrip|null; }
export const emptyTripJournal=():TripJournal=>({completed:[],active:null});
const validNum=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const validPoint=(p:unknown):p is [number,number]=>Array.isArray(p)&&p.length===2&&validNum(p[0],-90,90)&&validNum(p[1],-180,180);
const validObservation=(o:unknown):o is TripObservation=>{
  if(!o||typeof o!=='object')return false;
  const x=o as TripObservation;
  return validNum(x.at,1,Number.MAX_SAFE_INTEGER)&&validNum(x.speedKmh,0,350)&&
    (x.point===null||validPoint(x.point))&&(x.fuelCounterL===null||validNum(x.fuelCounterL,0,10000))&&
    validNum(x.fuelPrice,0,1e7)&&typeof x.currency==='string'&&/^[A-Z]{3}$/.test(x.currency);
};
function validTrip(x:unknown,now:number):x is RecordedTrip {
  if(!x||typeof x!=='object')return false;
  const t=x as RecordedTrip;
  return typeof t.id==='string'&&t.id.length<=90&&validNum(t.startedAt,now-MAX_AGE,now+60_000)&&
    validNum(t.endedAt,t.startedAt,now+60_000)&&validNum(t.distanceKm,0,20000)&&
    validNum(t.movingMs,0,MAX_AGE)&&validNum(t.observedMs,t.movingMs,MAX_AGE)&&
    validNum(t.maxSpeedKmh,0,350)&&(t.fuelLiters===null||validNum(t.fuelLiters,0,10000))&&
    validNum(t.fuelPrice,0,1e7)&&typeof t.currency==='string'&&/^[A-Z]{3}$/.test(t.currency)&&
    Array.isArray(t.route)&&t.route.length<=MAX_POINTS&&t.route.every(validPoint);
}
export function finishTrip(state:TripJournal):TripJournal {
  const active=state.active;
  if(!active)return state;
  const {last:_,lastMovingAt:__,lastAccepted:___,...candidate}=active;
  // Ignore false starts and parked GPS noise.
  return {active:null,completed:candidate.distanceKm>=0.1
    ? [candidate,...state.completed.filter(x=>x.id!==candidate.id)].slice(0,MAX_TRIPS) : state.completed};
}
export function observeTrip(state:TripJournal,s:TripObservation):TripJournal {
  if(!validObservation(s))return state;
  let active=state.active;
  if(active && s.at<=active.last.at)return state;
  if(active && (s.at-active.last.at>SESSION_GAP || s.at-active.lastMovingAt>STOP_MS)){
    state=finishTrip(state);active=null;
  }
  if(!active){
    if(s.speedKmh<5)return state;
    return {...state,active:{id:`trip-${s.at}`,startedAt:s.at,endedAt:s.at,movingMs:0,observedMs:0,
      distanceKm:0,maxSpeedKmh:s.speedKmh,fuelLiters:null,fuelPrice:s.fuelPrice,currency:s.currency,
      route:s.point?[s.point]:[],last:s,lastMovingAt:s.at,lastAccepted:s.point?{point:s.point,at:s.at}:undefined}};
  }
  const dt=s.at-active.last.at;
  const continuous=dt<=15_000;
  const moving=s.speedKmh>=3||active.last.speedKmh>=3;
  const speedDistance=(s.speedKmh+active.last.speedKmh)/2*dt/3_600_000;
  let distance=continuous&&moving?speedDistance:0;
  let acceptPoint=Boolean(s.point);
  // Retain the last verified coordinate even after rejecting a sample. A second
  // point from the same spurious jump must not establish a new route anchor.
  const anchor=active.lastAccepted??(active.last.point?{point:active.last.point,at:active.last.at}:undefined);
  if(s.point&&anchor){
    const measured=haversineDistanceMeters(...anchor.point,...s.point)/1000;
    const elapsed=s.at-anchor.at;
    const maxM=Math.max(35, (s.speedKmh+active.last.speedKmh)/2*elapsed/3600*2.5+25);
    if(measured*1000>maxM){distance=0;acceptPoint=false;}
    else if(continuous&&active.last.point&&anchor.at===active.last.at) distance=moving?measured:0;
  }
  let fuel=active.fuelLiters;
  if(continuous&&s.fuelCounterL!==null&&active.last.fuelCounterL!==null){
    const d=s.fuelCounterL-active.last.fuelCounterL;
    if(d>=0&&d<=Math.max(.05,dt/1000*.035))fuel=(fuel??0)+d;
  }
  let route=active.route;
  const lastPoint=route[route.length-1];
  if(acceptPoint&&s.point&&moving&&(!lastPoint||haversineDistanceMeters(...lastPoint,...s.point)>100)){
    // Maintain bounded route samples, compress older points rather than
    // silently dropping the start of a long trip.
    const kept=route.length>=MAX_POINTS ? route.filter((_,i)=>i%2===0||i===route.length-1) : route;
    route=[...kept,s.point];
  }
  return {...state,active:{...active,endedAt:s.at,observedMs:active.observedMs+(continuous?dt:0),
    movingMs:active.movingMs+(continuous&&moving?dt:0),distanceKm:active.distanceKm+distance,
    maxSpeedKmh:Math.max(active.maxSpeedKmh,s.speedKmh),fuelLiters:fuel,route,
    lastAccepted:acceptPoint&&s.point?{point:s.point,at:s.at}:anchor,
    last:{...s,point:acceptPoint?s.point:null},lastMovingAt:s.speedKmh>=3?s.at:active.lastMovingAt}};
}
export function loadTripJournal(now=Date.now()):TripJournal {
  try{
    const raw=JSON.parse(localStorage.getItem(KEY)||'null');
    if(!raw||!Array.isArray(raw.completed))return emptyTripJournal();
    const completed=raw.completed.filter((x:unknown)=>validTrip(x,now)).slice(0,MAX_TRIPS);
    const a=raw.active;
    const active=validTrip(a,now)&&validObservation((a as ActiveTrip).last)&&validNum((a as ActiveTrip).lastMovingAt,a.startedAt,a.endedAt)?a as ActiveTrip:null;
    if(active?.lastAccepted&&(!validPoint(active.lastAccepted.point)||!validNum(active.lastAccepted.at,active.startedAt,active.endedAt)))delete active.lastAccepted;
    const state={completed,active};
    return active&&now-active.last.at>SESSION_GAP?finishTrip(state):state;
  }catch{return emptyTripJournal();}
}
export function persistTripJournal(state:TripJournal,now=Date.now()):boolean {
  try{
    localStorage.setItem(KEY,JSON.stringify({active:state.active,completed:state.completed.filter(x=>validTrip(x,now)).slice(0,MAX_TRIPS)}));
    return true;
  }catch{return false;}
}
export function clearTripJournal():void { try{localStorage.removeItem(KEY);window.dispatchEvent(new Event('moondrive:trip-journal-cleared'));}catch{/* unavailable */} }
const csvCell=(v:unknown)=>'"'+String(v??'').replace(/"/g,'""')+'"';
export function tripJournalCsv(state:TripJournal):string {
  const rows=[...(state.active?[state.active]:[]),...state.completed];
  const header=['started_at','ended_at','distance_km','observed_min','moving_min','average_kmh','max_kmh','estimated_fuel_l','estimated_l_per_100km','estimated_cost','currency','route_lat_lon'];
  return '\uFEFF'+[header,...rows.map(t=>[
    new Date(t.startedAt).toISOString(),new Date(t.endedAt).toISOString(),
    t.distanceKm.toFixed(3),(t.observedMs/60000).toFixed(1),(t.movingMs/60000).toFixed(1),
    t.observedMs>0?(t.distanceKm/(t.observedMs/3600000)).toFixed(1):'',t.maxSpeedKmh.toFixed(1),
    t.fuelLiters===null?'':t.fuelLiters.toFixed(3),t.fuelLiters===null||t.distanceKm<0.1?'':(100*t.fuelLiters/t.distanceKm).toFixed(2),t.fuelLiters===null?'':(t.fuelLiters*t.fuelPrice).toFixed(2),
    t.currency,JSON.stringify(t.route),
  ])].map(r=>r.map(csvCell).join(',')).join('\r\n');
}
