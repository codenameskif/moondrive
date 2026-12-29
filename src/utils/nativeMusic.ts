import type { MediaTrack } from '../types/launcher';
import { getNativeBridge } from './nativeBridge';
export const NATIVE_MUSIC_LIMIT = 8000;
export const isNativeMusic = (track: Pick<MediaTrack,'id'> | null | undefined) => /^saf-[a-f0-9]{32}$/.test(track?.id ?? '');
const parse = (raw: unknown): Record<string,unknown> | null => {
  try { const v=typeof raw==='string'?JSON.parse(raw):raw; return v&&typeof v==='object'&&!Array.isArray(v)?v:null; } catch {return null;}
};
const text=(v:unknown)=>typeof v==='string'?v.slice(0,250):'';
const time=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=86400?v:0;
export function parseNativeMusicTrack(value:unknown): MediaTrack|null {
  const o=parse(value);
  if(!o||typeof o.id!=='string'||!isNativeMusic({id:o.id})||(o.source!=='local'&&o.source!=='usb')||typeof o.title!=='string')return null;
  const art=typeof o.coverArtUrl==='string'&&o.coverArtUrl.length<=225_000&&/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(o.coverArtUrl)?o.coverArtUrl:undefined;
  return {id:o.id,title:text(o.title),artist:text(o.artist),album:text(o.album),source:o.source,durationSec:time(o.durationSec),coverTint:'#18181B',...(typeof o.genre==='string'?{genre:text(o.genre)}:{}),...(typeof o.lyrics==='string'?{lyrics:o.lyrics.slice(0,16000)}:{}),...(art?{coverArtUrl:art}:{})};
}
export function parseNativeMusicState(value:unknown) {
  const o=parse(value);
  if(!o||typeof o.id!=='string'||typeof o.playing!=='boolean')return null;
  const track=parseNativeMusicTrack(o.track);
  return {id:o.id,playing:o.playing,armed:o.armed===true,positionSec:time(o.positionSec),error:o.error===true,track};
}
export function readNativeMusicResume(source?:'local'|'usb'){
  const bridge=getNativeBridge();
  const o=parse(source?bridge?.getNativeMusicResumeForSource?.(source):bridge?.getNativeMusicResume?.());
  return o&&typeof o.id==='string'&&isNativeMusic({id:o.id})&&typeof o.at==='number'&&Number.isFinite(o.at)&&typeof o.seconds==='number'?{id:o.id,at:o.at,seconds:time(o.seconds)}:null;
}
export function readNativeMusicProgress(){
  const o=parse(getNativeBridge()?.getNativeMusicProgress?.());
  return o&&typeof o.id==='string'&&typeof o.playing==='boolean'?{id:o.id,playing:o.playing,positionSec:time(o.positionSec)}:null;
}
export async function readNativeMusicLibrary(signal:AbortSignal):Promise<MediaTrack[]|null>{
  const bridge=getNativeBridge();
  if(!bridge?.getNativeMusicPage)return null;
  let revision:unknown, total=0;
  const list:MediaTrack[]=[];
  for(let offset=0;offset< NATIVE_MUSIC_LIMIT;offset+=200){
    if(signal.aborted)return null;
    const page=parse(bridge.getNativeMusicPage(offset,200));
    if(!page||!Array.isArray(page.tracks)||!Number.isInteger(page.total)||typeof page.total!=='number'||page.total<0||page.total>NATIVE_MUSIC_LIMIT||page.tracks.length!==Math.min(200,Math.max(0,page.total-offset)))return null;
    if(offset===0){revision=page.revision;total=page.total;}
    else if(page.revision!==revision||page.total!==total)return null;
    for(const row of page.tracks){const track=parseNativeMusicTrack(row);if(!track)return null;list.push(track);}
    if(list.length===total)return new Set(list.map(t=>t.id)).size===list.length?list:null;
    await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  return null;
}
export function commandNativeMusic(action:string,id='',seconds=0,play=false):boolean {
  try{return getNativeBridge()?.nativeMusicCommand?.(action,id,seconds,play)===true;}catch{return false;}
}
export const MUSIC_PREFS='moondrive:music-prefs:v1';
export function readMusicPrefs(){
  try{
    const p=parse(localStorage.getItem(MUSIC_PREFS));
    return {shuffle:p?.shuffle===true,repeat:p?.repeat!==false,likedIds:Array.isArray(p?.likedIds)?[...new Set(p.likedIds.filter((id):id is string=>typeof id==='string'&&id.length<=180))].slice(0,NATIVE_MUSIC_LIMIT):[]};
  }catch{return {shuffle:false,repeat:true,likedIds:[] as string[]};}
}
