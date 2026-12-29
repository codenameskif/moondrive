import type { MediaSource, MediaTrack } from '../types/launcher';
import { createKvStore } from './idbStore';
const store=createKvStore({dbName:'moondrive_media_library_v1',storeName:'library'});
const INDEX='index', MAX_BYTES=80*1024*1024, MAX_TRACKS=100, MAX_FILE_BYTES=24*1024*1024;
interface Entry { track:Omit<MediaTrack,'url'>; bytes:number; at:number; }
interface MediaResume { id:string; seconds:number; at:number; }
const RESUME_KEY='moondrive:media-resume:v1';
let writeQueue=Promise.resolve();
export function mediaFileId(file:Pick<File,'name'|'size'|'lastModified'>,source:MediaSource):string {
  const key=`${source}:${file.name}:${file.size}:${file.lastModified}`;
  let hash=2166136261;
  for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
  return `file-${(hash>>>0).toString(36)}-${file.size}-${file.lastModified}`;
}
function isEntry(e:unknown):e is Entry{
  if(!e||typeof e!=='object')return false;
  const x=e as Entry;
  return typeof x.track?.id==='string'&&x.track.id.startsWith('file-')&&typeof x.track.title==='string'&&
    ['usb','local'].includes(x.track.source)&&typeof x.bytes==='number'&&x.bytes>0&&x.bytes<=MAX_FILE_BYTES&&Number.isFinite(x.at);
}
async function index():Promise<Entry[]>{
  const raw=await store.get<unknown>(INDEX);
  return Array.isArray(raw)?raw.filter(isEntry).slice(0,MAX_TRACKS):[];
}
/** Only files explicitly picked by the user are copied into app-private storage.
 * A too large or failed import remains playable in the current session. */
export function queueMediaImport(track:MediaTrack,file:File):Promise<void>{
  if(file.size<=0||file.size>MAX_FILE_BYTES||!['local','usb'].includes(track.source))return Promise.resolve();
  writeQueue=writeQueue.then(async()=>{
    if((await store.getStats()).backend!=='indexeddb')return;
    const existing=await index();
    if(existing.some(e=>e.track.id===track.id))return;
    // Do not silently evict songs the user previously imported. Large libraries
    // keep playing from the current picker session without copying more bytes.
    if(existing.length>=MAX_TRACKS||existing.reduce((sum,e)=>sum+e.bytes,0)+file.size>MAX_BYTES)return;
    const {url:_,coverArtUrl:__,...meta}=track;
    if(!await store.set('blob:'+track.id,file)){await store.delete('blob:'+track.id);return;}
    if(!await store.set(INDEX,[...existing,{track:meta,bytes:file.size,at:Date.now()}]))await store.delete('blob:'+track.id);
  }).catch(()=>{});
  return writeQueue;
}
export async function loadMediaLibrary():Promise<MediaTrack[]>{
  if((await store.getStats()).backend!=='indexeddb')return [];
  const entries=await index();
  const tracks:MediaTrack[]=[];
  for(const e of entries){
    const blob=await store.get<Blob>('blob:'+e.track.id);
    if(blob instanceof Blob&&blob.size===e.bytes){
      try{tracks.push({...e.track,url:URL.createObjectURL(blob)});}catch{/* old WebView */}
    }
  }
  return tracks;
}
export function readMediaResume(source?:'local'|'usb'):MediaResume|null{
  try{
    const v=JSON.parse(localStorage.getItem(source?RESUME_KEY+':'+source:RESUME_KEY)||'null');
    return v&&typeof v.id==='string'&&/^(file-|saf-)/.test(v.id)&&Number.isFinite(v.seconds)&&v.seconds>=0&&v.seconds<86400&&Number.isFinite(v.at)?v:null;
  }catch{return null;}
}
export function saveMediaResume(id:string,seconds:number,source?:MediaSource):void{
  if(!/^(file-|saf-)/.test(id)||!Number.isFinite(seconds)||seconds<0||seconds>=86400)return;
  try{const row=JSON.stringify({id,seconds,at:Date.now()});localStorage.setItem(RESUME_KEY,row);if(source==='local'||source==='usb')localStorage.setItem(RESUME_KEY+':'+source,row);}catch{/* storage unavailable */}
}
