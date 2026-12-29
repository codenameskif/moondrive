import { obBytes, obCode, obMsgs } from './obdDiagnostics';
/** Read mode 02 only with a matching frame index; mode 01/live data must never be used as freeze frame. */
export function freezeFrameBytes(raw:string,pid:string,frame=0):number[]|null {
  if(!/^[0-9A-F]{2}$/i.test(pid)||!Number.isInteger(frame)||frame<0||frame>255)return null;
  const prefix='42'+pid.toUpperCase()+frame.toString(16).padStart(2,'0').toUpperCase();
  const msg=obMsgs(raw).find(m=>m.startsWith(prefix)&&m.length>=prefix.length+2&&m.length%2===0);
  return msg?obBytes(msg.slice(prefix.length)):null;
}
export function freezeFrameCode(raw:string):{code:string|null;confirmed:boolean}{
  const bytes=freezeFrameBytes(raw,'02');
  if(!bytes||bytes.length<2)return {code:null,confirmed:false};
  if(bytes[0]===0&&bytes[1]===0)return {code:null,confirmed:true};
  return {code:obCode(bytes.slice(0,2).map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()),confirmed:true};
}
