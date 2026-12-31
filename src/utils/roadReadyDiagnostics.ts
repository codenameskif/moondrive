import type { ObdDriftSample } from '../types/launcher';
const ranges:Record<string,[number,number]>={map:[0,255],baro:[0,255],adv:[-64,64],knockRetard:[0,90],spd:[0,350],rpm:[0,15000],tmp:[-50,180],volt:[5,20],stft:[-100,100],ltft:[-100,100],maf:[0,1000],fuelRate:[0,300],cons:[0,200],fuel:[0,100],oil:[-50,200],oilp:[0,100],thr:[0,100],load:[0,100],iat:[-40,215],out:[-40,215]};
export function mergeFreshSamples(previous:Record<string,ObdDriftSample>,samples:Record<string,number|null>,at:number){
  const next={...previous};
  for(const [key,value] of Object.entries(samples)){
    if(!Object.prototype.hasOwnProperty.call(ranges,key))continue;
    const [min,max]=ranges[key];
    if(value===null||!Number.isFinite(value)||value<min||value>max){delete next[key];continue;}
    next[key]={t:at,v:value};
  }
  return next;
}
export interface WarmupState { vehicle:string; startedAt:number; startC:number; latestC:number; lastAt:number }
export interface WarmupObservation {vehicle:string;rpm:ObdDriftSample|null;coolant:ObdDriftSample|null;now:number}
const KEY='moondrive:roadready-warmup:v1',LIMIT=60,AGE=90*86400_000;
export interface WarmupRecord {vehicle:string;startedAt:number;reachedAt:number;startC:number;endC:number}
export function observeWarmup(previous:WarmupState|null,priorRpm:ObdDriftSample|null,input:WarmupObservation):{state:WarmupState|null;completed?:WarmupRecord}{
  const {vehicle,rpm,coolant,now}=input;
  if(!rpm||!coolant||Math.abs(rpm.t-coolant.t)>12_000||now-rpm.t>12_000||now-coolant.t>12_000||rpm.t>now||coolant.t>now)return {state:previous&&now-previous.lastAt<=60_000?previous:null};
  if(previous&&(previous.vehicle!==vehicle||now-previous.lastAt>60_000||rpm.v<300||now-previous.startedAt>3600_000))previous=null;
  if(!previous){
    if(!priorRpm||priorRpm.v!==0||rpm.v<400||rpm.t<=priorRpm.t||rpm.t-priorRpm.t>15_000||coolant.v>=45||coolant.v< -50)return {state:null};
    return {state:{vehicle,startedAt:rpm.t,startC:coolant.v,latestC:coolant.v,lastAt:coolant.t}};
  }
  if(coolant.t<=previous.lastAt)return {state:previous};
  if(coolant.v>=70)return {state:null,completed:{vehicle,startedAt:previous.startedAt,reachedAt:coolant.t,startC:previous.startC,endC:coolant.v}};
  return {state:{...previous,latestC:coolant.v,lastAt:coolant.t}};
}
export function readWarmups(now=Date.now()):WarmupRecord[]{
  try{const rows=JSON.parse(localStorage.getItem(KEY)||'[]');
    return Array.isArray(rows)?rows.filter(r=>r&&typeof r.vehicle==='string'&&Number.isFinite(r.startedAt)&&r.startedAt>=now-AGE&&Number.isFinite(r.reachedAt)&&r.reachedAt>=r.startedAt&&r.reachedAt<=now&&r.reachedAt-r.startedAt<=3600_000&&Number.isFinite(r.startC)&&r.startC>=-50&&r.startC<45&&Number.isFinite(r.endC)&&r.endC>=70&&r.endC<=180).slice(0,LIMIT):[];
  }catch{return [];}
}
export function saveWarmup(row:WarmupRecord){
  try{const old=readWarmups();if(!old.some(r=>r.vehicle===row.vehicle&&r.startedAt===row.startedAt))localStorage.setItem(KEY,JSON.stringify([row,...old].slice(0,LIMIT)));}catch{/* restricted storage */}
}
export function warmupReport():string{return readWarmups().map(r=>`${new Date(r.startedAt).toISOString()} | observed coolant ${r.startC.toFixed(1)} -> ${r.endC.toFixed(1)} C | ${((r.reachedAt-r.startedAt)/60000).toFixed(1)} min`).join('\n');}
