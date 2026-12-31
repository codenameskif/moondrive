import type {CustomPidDef} from '../types/launcher';
import {evalPidFormula,obMsgs} from './obdDiagnostics';

// Require one unambiguous positive reply. A missing operand must never count as a zero bit.
export function binaryPid(raw:string,cmd:string,formula:string):number|null{
  if(!/^(?:01[0-9A-F]{2}|21[0-9A-F]{2}|22[0-9A-F]{4})$/.test(cmd))return null;
  const prefix=(parseInt(cmd.slice(0,2),16)+64).toString(16).toUpperCase()+cmd.slice(2);
  const replies=obMsgs(raw).filter(x=>x.startsWith(prefix));
  if(replies.length!==1)return null;
  const payload=replies[0].slice(prefix.length);
  if(!payload.length || payload.length%2!==0)return null;
  const bytes=payload.match(/../g)!.map(x=>parseInt(x,16));
  if([...formula.toUpperCase()].some(x=>'ABCD'.indexOf(x)>=bytes.length))return null;
  const value=evalPidFormula(formula,bytes);
  return value===0||value===1?value:null;
}

export function publishBodyPid(raw:string,cmd:string,pids?:CustomPidDef[],addressed=false){
  if(!pids?.length||typeof window==='undefined')return;
  const entries=pids.filter(p=>p.enabled&&(addressed||!p.header)&&p.cmd.replace(/\s/g,'').toUpperCase()===cmd)
    .map(p=>[p.id,binaryPid(raw,cmd,p.formula)]);
  if(entries.length)window.dispatchEvent(new CustomEvent('md:body-pid',{detail:{at:Date.now(),values:Object.fromEntries(entries)}}));
}
