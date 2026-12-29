import { obMsgs } from './obdDiagnostics';
export type PidPages=Readonly<Record<number,number>>;
/** Positive 41 xx response, union masks from all responding ECUs.
 * Unknown/missing pages are never treated as unsupported. */
export function parsePidPage(raw:string,page:number):number|null{
  const prefix='41'+page.toString(16).padStart(2,'0').toUpperCase();
  let mask=0,found=false;
  for(const line of obMsgs(raw)){
    if(!line.startsWith(prefix)||line.length<12)continue;
    const payload=line.slice(4,12);
    if(!/^[0-9A-F]{8}$/.test(payload))continue;
    mask=(mask|Number.parseInt(payload,16))>>>0;found=true;
  }
  return found&&mask!==0?mask:null;
}
export function pidSupported(pages:PidPages,pid:string|null):boolean{
  if(!pid||!/^[0-9A-F]{2}$/i.test(pid))return true;
  const n=Number.parseInt(pid,16);
  if(!n)return true;
  const page=Math.floor((n-1)/32)*32;
  const mask=pages[page];
  return mask===undefined||((mask>>>(32-(n-page)))&1)===1;
}
export async function discoverPidPages(send:(cmd:string)=>Promise<string>,active:()=>boolean=()=>true):Promise<PidPages>{
  const pages:Record<number,number>={};
  // Only query extension pages announced by the preceding response.
  for(let page=0;page<=0x40;page+=0x20){
    if(!active())break;
    try{
      const raw=await send('01'+page.toString(16).padStart(2,'0').toUpperCase());
      const mask=parsePidPage(raw,page);
      if(mask===null)break;
      pages[page]=mask;
      if((mask&1)===0)break;
    }catch{break;}
  }
  return pages;
}
