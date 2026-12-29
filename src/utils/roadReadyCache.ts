/** Lightweight, bounded live cache policy; explicit offline packs are never evicted here. */
const DAY=86400_000;
export function liveTileLimit(ramMb?:number,freeMb?:number,lowMemory=false):number {
  if(typeof freeMb==='number'&&freeMb<256)return 180;
  if(lowMemory||typeof ramMb==='number'&&ramMb<=2048)return 320;
  if(typeof ramMb==='number'&&ramMb<=3072)return 600;
  return 1100;
}
export function allowLiveCache(headers:Headers,size:number):boolean {
  const control=headers.get('cache-control')??'';
  return Number.isFinite(size)&&size>0&&size<=4*1024*1024&&
    !/(?:^|,)\s*(?:no-store|private|no-cache|must-revalidate|proxy-revalidate)\b/i.test(control)&&
    !/no-cache/i.test(headers.get('pragma')??'')&&
    !/^(?:text\/html|application\/xhtml)/i.test(headers.get('content-type')??'')&&
    !/\bmax-age\s*=\s*0\b/i.test(control);
}
export function liveCacheHeaders(headers:Headers,now=Date.now()):Headers {
  const out=new Headers();
  for(const key of ['content-type','cache-control','expires','date','age']){
    const value=headers.get(key);if(value)out.set(key,value);
  }
  out.set('x-moondrive-cached-at',String(now));
  return out;
}
export function liveCacheFresh(headers:Headers,now=Date.now()):boolean {
  const at=Number(headers.get('x-moondrive-cached-at'));
  if(!at||!Number.isFinite(at)||at>now)return false;
  if(!allowLiveCache(headers,1))return false;
  const maxAge=/\bmax-age\s*=\s*(\d+)/i.exec(headers.get('cache-control')??'');
  const age=Math.max(0,Number(headers.get('age'))||0)*1000;
  const expires=Date.parse(headers.get('expires')??'');
  const ttl=maxAge?Math.min(7*DAY,Number(maxAge[1])*1000-age):
    Number.isFinite(expires)?Math.min(7*DAY,expires-at):DAY;
  return now-at<ttl;
}
export function validTileJson(value:unknown):value is Record<string,unknown>{
  if(!value||typeof value!=='object')return false;
  const tiles=(value as {tiles?:unknown}).tiles;
  return Array.isArray(tiles)&&tiles.length>0&&tiles.length<=16&&tiles.every(t=>typeof t==='string'&&
    t.length<=2000&&/^https:\/\//i.test(t)&&['{z}','{x}','{y}'].every(key=>t.includes(key)));
}
/** A stale response is usable only if the origin permits caching and no mandatory revalidation was requested. */
export function usableCachedResponse(response:Response):boolean{
  return response.ok&&allowLiveCache(response.headers,1);
}
