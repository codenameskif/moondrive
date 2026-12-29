import type { ObdDtcGroups } from '../types/launcher';
import { getDtcDetailedGuide } from './obdSmartDiagnostics';
const KEY='moondrive:obd-history:v1';
export interface DtcHistoryEntry { at:number; vehicle:string; stored:string[]; pending:string[]; permanent:string[]; verified?:ObdDtcGroups['verified']; }
const codes=(v:unknown)=>Array.isArray(v)?[...new Set<string>(v.filter((x):x is string=>typeof x==='string'&&/^[PCBU][0-3][0-9A-F]{3}$/i.test(x)).map(x=>x.toUpperCase()))].sort().slice(0,64):[];
export function loadDtcHistory():DtcHistoryEntry[]{
  try {
    const raw=JSON.parse(localStorage.getItem(KEY)||'[]');
    return Array.isArray(raw)?raw.filter(x=>x&&typeof x.at==='number'&&Number.isFinite(x.at)&&x.at>Date.now()-90*86400_000&&x.at<=Date.now()+60_000&&typeof x.vehicle==='string').slice(0,80)
      .map(x=>({at:x.at,vehicle:x.vehicle.slice(0,80),stored:codes(x.stored),pending:codes(x.pending),permanent:codes(x.permanent),...(x.verified?{verified:{st:x.verified.st===true,pe:x.verified.pe===true,pm:x.verified.pm===true}}:{})})):[];
  }catch{return [];}
}
export function recordDtcHistory(vehicle:string,dtc:ObdDtcGroups):void{
  const all=loadDtcHistory();
  const next={at:dtc.at,vehicle:vehicle.slice(0,80),stored:codes(dtc.st),pending:codes(dtc.pe),permanent:codes(dtc.pm),verified:dtc.verified};
  const prev=all.find(x=>x.vehicle===next.vehicle);
  if(prev&&JSON.stringify([prev.stored,prev.pending,prev.permanent,prev.verified])===JSON.stringify([next.stored,next.pending,next.permanent,next.verified])&&next.at-prev.at<24*3600_000)return;
  try{localStorage.setItem(KEY,JSON.stringify([next,...all].slice(0,80)));}catch{/* quota */}
}
export function buildDtcHistoryReport():string{
  return loadDtcHistory().map(row=>[
    new Date(row.at).toISOString(),row.vehicle,
    ...(['stored','pending','permanent'] as const).map((key,i)=>key+': '+(row[key].join(', ')||'—')+(row.verified&&!row.verified[(['st','pe','pm'] as const)[i]]?' (not verified at this read)':'')),
    ...[...new Set([...row.stored,...row.pending,...row.permanent])].map(c=>{
      const d=getDtcDetailedGuide(c);
      return `${c}: ${d.title}; ${d.plainExplanation}; ${d.whatToCheck.join('; ')}`;
    })
  ].join('\n')).join('\n\n');
}

const VOLT_KEY='moondrive:battery-observations:v1';
interface VoltageObservation {day:string;vehicle:string;voltage:number;at:number}
function readVoltages():VoltageObservation[]{
  try{
    const raw=JSON.parse(localStorage.getItem(VOLT_KEY)||'[]');
    return Array.isArray(raw)?raw.filter(x=>x&&typeof x.day==='string'&&typeof x.vehicle==='string'&&Number.isFinite(x.at)&&Date.now()-x.at<90*86400_000&&Number.isFinite(x.voltage)&&x.voltage>=8&&x.voltage<=18).slice(0,180):[];
  }catch{return [];}
}
export function recordParkedVoltage(vehicle:string,voltage:number,rpm:number,speed:number,now=Date.now()):void{
  if(!Number.isFinite(voltage)||voltage<8||voltage>18||rpm!==0||speed>1||speed<0)return;
  const day=new Date(now).toISOString().slice(0,10),name=vehicle.slice(0,80);
  const previous=readVoltages();
  // Daily single comparable observed reading; not battery capacity, SOH or a diagnosis.
  if(previous.some(v=>v.day===day&&v.vehicle===name))return;
  try{localStorage.setItem(VOLT_KEY,JSON.stringify([{day,vehicle:name,voltage,at:now},...previous].slice(0,180)));}catch{/* storage */}
}
export function parkedVoltageReport():string{
  const observations=readVoltages();
  return observations.map(x=>`${x.day} | ${x.vehicle} | ${x.voltage.toFixed(2)} V`).join('\n');
}

const FREEZE_KEY='moondrive:freeze-history:v1';
interface FreezeHistory {vehicle:string;at:number;code:string;vals:Array<[string,string]>}
function readFreezeHistory():FreezeHistory[]{
  try{
    const rows=JSON.parse(localStorage.getItem(FREEZE_KEY)||'[]');
    return Array.isArray(rows)?rows.filter(r=>r&&typeof r.vehicle==='string'&&typeof r.code==='string'&&/^[PCBU][0-3][0-9A-F]{3}$/.test(r.code)&&Number.isFinite(r.at)&&r.at<=Date.now()+60000&&r.at>Date.now()-90*86400_000&&Array.isArray(r.vals))
      .slice(0,60).map(r=>({...r,vehicle:r.vehicle.slice(0,80),vals:r.vals.filter((v:unknown)=>Array.isArray(v)&&v.length===2&&v.every(x=>typeof x==='string')).slice(0,20).map((v:string[])=>[v[0].slice(0,100),v[1].slice(0,100)])})):[];
  }catch{return [];}
}
export function recordFreezeHistory(vehicle:string,frame:import('../types/launcher').ObdFreezeFrame):void{
  if(!frame.at||!Number.isFinite(frame.at)||Date.now()-frame.at>60000||!frame.code||!frame.vals?.length||!codes([frame.code]).length)return;
  const rows=readFreezeHistory(), name=vehicle.slice(0,80);
  if(rows.some(r=>r.vehicle===name&&r.code===frame.code&&r.at===frame.at))return;
  try{localStorage.setItem(FREEZE_KEY,JSON.stringify([{vehicle:name,at:frame.at,code:frame.code,vals:frame.vals.slice(0,20)},...rows].slice(0,60)));}catch{/* full storage */}
}
export function freezeHistoryReport():string{
  return readFreezeHistory().map(r=>[new Date(r.at).toISOString(),r.vehicle,r.code,...r.vals.map(v=>v.join(': '))].join('\n')).join('\n\n');
}
