import { warmupReport } from './roadReadyDiagnostics';
import type { ObdDiagnosticsState } from '../types/launcher';
const KEY='moondrive:precision-diagnostics:v1';
const LIMIT=60, AGE=90*86400_000;
const metrics={stft:[-100,100],ltft:[-100,100],tmp:[-50,180],volt:[5,20]} as const;
type Metric=keyof typeof metrics;
interface Stat { n:number; min:number; max:number; sum:number; firstAt:number; lastAt:number; first:number; last:number }
interface Row { id:string; vehicle:string; at:number; samples:Partial<Record<Metric,Stat>>; startVoltage?:{before:number;after:number;at:number} }
const finite=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
function rows(now=Date.now()):Row[]{
  try {
    const list=JSON.parse(localStorage.getItem(KEY)||'[]');
    if(!Array.isArray(list))return [];
    return list.filter((r:Row)=>r&&typeof r.id==='string'&&typeof r.vehicle==='string'&&finite(r.at,now-AGE,now+1000)&&r.samples&&typeof r.samples==='object').slice(0,LIMIT).map((r:Row)=>{
      const samples:Row['samples']={};
      for(const m of Object.keys(metrics) as Metric[]){
        const s=r.samples[m], [a,b]=metrics[m];
        if(s&&finite(s.n,1,1e7)&&finite(s.min,a,b)&&finite(s.max,s.min,b)&&finite(s.sum,s.n*a,s.n*b)&&finite(s.first,a,b)&&finite(s.last,a,b)&&finite(s.firstAt,now-AGE,now+1000)&&finite(s.lastAt,s.firstAt,now+1000))samples[m]=s;
      }
      const v=r.startVoltage;
      return {id:r.id.slice(0,100),vehicle:r.vehicle.slice(0,80),at:r.at,samples,...(v&&finite(v.before,5,20)&&finite(v.after,5,20)&&finite(v.at,now-AGE,now+1000)?{startVoltage:v}:{})};
    });
  }catch{return [];}
}
export function freshObdMetric(obd:ObdDiagnosticsState,key:string,now:number,maxAge=12000){
  const values=obd.driftHistory?.[key];const v=obd.lastSamples?obd.lastSamples[key]:values?.[values.length-1];
  return v&&finite(v.t,now-maxAge,now)&&Number.isFinite(v.v)?v:null;
}
export interface StartVoltage {before:number;after:number;at:number}
export function observeStartVoltage(previous:{rpm:number;voltage:number;at:number}|null,current:{rpm:number;voltage:number;at:number}):StartVoltage|null{
  if(!previous||current.at<=previous.at||current.at-previous.at>12000||previous.rpm!==0||current.rpm<300||!finite(previous.voltage,5,20)||!finite(current.voltage,5,20))return null;
  return {before:previous.voltage,after:current.voltage,at:current.at};
}
/** Only actual fresh PID observations. No synthetic estimates or threshold diagnosis. */
export function recordPrecisionDiagnostic(id:string,vehicle:string,obd:ObdDiagnosticsState,start:StartVoltage|null,now=Date.now()){
  if(obd.demo)return;
  const list=rows(now),existing=list.find(r=>r.id===id&&r.vehicle===vehicle);
  const row:Row=existing??{id:id.slice(0,100),vehicle:vehicle.slice(0,80),at:now,samples:{}};
  let changed=false;
  for(const key of Object.keys(metrics) as Metric[]){
    const v=freshObdMetric(obd,key,now),[a,b]=metrics[key],prior=row.samples[key];
    if(!v||!finite(v.v,a,b)||prior&&v.t<=prior.lastAt)continue;
    row.samples[key]=prior?{...prior,n:prior.n+1,min:Math.min(prior.min,v.v),max:Math.max(prior.max,v.v),sum:prior.sum+v.v,lastAt:v.t,last:v.v}:{n:1,min:v.v,max:v.v,sum:v.v,firstAt:v.t,lastAt:v.t,first:v.v,last:v.v};
    changed=true;
  }
  if(start&&!row.startVoltage){row.startVoltage=start;changed=true;}
  if(changed)try{localStorage.setItem(KEY,JSON.stringify([row,...list.filter(x=>x!==existing)].slice(0,LIMIT)));}catch{/* retain existing history */}
}
export function precisionDiagnosticReport():string{
  const precision=rows().map(r=>[
    new Date(r.at).toISOString()+' | '+r.vehicle+' | '+r.id,
    ...Object.entries(r.samples).map(([k,s])=>k+': n='+s.n+' min='+s.min.toFixed(2)+' max='+s.max.toFixed(2)+' mean='+(s.sum/s.n).toFixed(2)+' first='+s.first.toFixed(2)+' last='+s.last.toFixed(2)),
    ...(r.startVoltage?['Observed voltage around RPM rise (V, not cranking minimum): '+r.startVoltage.before.toFixed(2)+' -> '+r.startVoltage.after.toFixed(2)]:[])
  ].join('\n')).join('\n\n');
  const warmups=warmupReport();return [precision,warmups?'Observed warm-up (70 C threshold, not a readiness recommendation):\n'+warmups:''].filter(Boolean).join('\n\n');
}
