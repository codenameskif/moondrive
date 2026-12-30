import {useEffect,useState,type RefObject} from 'react';
import {getNativeBridge} from '../utils/nativeBridge';
import {parseCoordinateRoute, searchMapPlaces,type MapPlaceResult,type RouteManeuver} from '../utils/mapRouting';
import {useHostForeground} from '../hooks/useHostForeground';

type Point={lat:number;lng:number};
export function decodeShare(input:string):MapPlaceResult|string|null {
  if(!input || input.length>4096)return null;
  let q=input.trim().replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ');
  const url=q.match(/https?:\/\/\S+/i)?.[0];
  let via:string[]=[];
  try {
    if(url){
      const u=new URL(url), h=u.hostname, p=u.searchParams, path=decodeURIComponent(u.pathname);
      if(u.username||u.password||u.port)return null;
      if(/^(?:(?:www|maps)\.)?google\.(?:com|kz|ru)$/.test(h)&& (h.startsWith('maps.')||path.startsWith('/maps'))){
        q=p.get('destination')||p.get('daddr')||p.get('query')||p.get('q')||'';
        via=p.get('waypoints')?.split('|')??[];
        if(!q && path.startsWith('/maps/dir/')){
          const parts=path.slice(10).split('/').slice(1).filter(v=>v&&!/^(@|data=)/.test(v));
          q=parts.pop()||'';via=parts;
        }
        if(!q)q=path.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/)?.slice(1).join(',')||path.match(/\/place\/([^/]+)/)?.[1]||'';
        q=q.replace(/\+/g,' ');
      }else if(/^(?:www\.)?yandex\.(ru|kz|com)$/.test(h)&&path.startsWith('/maps')){
        const r=p.get('rtext')?.split('~').slice(1);
        if(r?.length){q=r.pop()!;via=r}
        else q=p.get('pt')?.split(',').slice(0,2).reverse().join(',')||p.get('text')||'';
      }else if(/^2gis\.(ru|kz|com)$/.test(h)){
        const pts=(p.get('points')||path.split('/directions/points/')[1]?.split('/')[0]||path.split('/route/')[1]||'').split('|');
        const flip=(v:string)=>v.match(/^(-?[\d.]+),(-?[\d.]+)/)?.slice(1).reverse().join(',')||'';
        if(pts.length>1){q=flip(pts.pop()!);via=pts.slice(1).map(flip)}
        else q=flip(p.get('point')||path.match(/\/geo\/(-?[\d.]+,-?[\d.]+)/)?.[1]||'');
      }else return null;
    }else if(/^(geo:|google\.navigation:)/i.test(q)){
      const body=q.slice(q.indexOf(':')+1), [xy,params]=body.split('?');
      q=new URLSearchParams(params||body).get('q')||xy;
      q=q.replace(/\s*\([^()]*\)$/,'');
    }
  }catch{return null}
  q=q.trim();
  if(!q||q.length>500||/^[a-z][\w.+-]*:|[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/i.test(q))return null;
  const route=parseCoordinateRoute([...via,q].join('>'));
  return route??(via.length||/^[\d.,+\s>-]+$/.test(q)||/[>!]/.test(q)?null:q);
}

export function parseNotice({pkg,lines}:{pkg:string;lines:string[]}){
  const all=lines.join(' · ').replace(/\s+/g,' ');
  const dist=/(\d+(?:[.,]\d+)?)\s*(км|м|km|m)(?![a-zа-я/])/ig;
  const ds=Array.from(all.matchAll(dist));
  const turn=lines.find(v=>/направо|налево|вправо|влево|прямо|разворот|turn (?:slight )?(?:left|right)|keep (left|right)|straight|u-turn|оңға|солға|тура жүр/i.test(v));
  if(!turn||!ds.length)return null;
  const direction=turn.match(/направо|налево|вправо|влево|прямо|разворот|turn (?:slight )?(?:left|right)|keep (?:left|right)|straight|u-turn|оңға|солға|тура жүр/i)![0];
  const modifier=/разворот|u-turn/i.test(direction)?'uturn':/право|right|оңға/i.test(direction)?'right':/лево|left|солға/i.test(direction)?'left':'straight';
  const street=lines.find(v=>v!==turn&&!/\d:\d|мин|прибыт|остал|arrival|eta|км|km| min|^\d+ м\b/i.test(v)&&!v.match(dist))||'';
  const turnDistance=Array.from(turn.matchAll(dist))[0]??ds[0];
  const maneuver:RouteManeuver={type:'turn',modifier,streetName:street,label:turn,
    distanceMeters:Number(turnDistance[1].replace(',','.'))*(turnDistance[2].length===2?1000:1)};
  const eta=all.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/)?.[0];
  const duration=all.match(/(?:\d+\s*(?:ч|h)\s*)?\d+\s*(?:мин|min)/i)?.[0];
  return {pkg,maneuver,street,eta,metrics:[duration,ds.find(d=>d[0]!==turnDistance[0])?.[0]].filter(Boolean).join(' · '),
    cue:turn.match(dist)?turn:turnDistance[0]+' · '+turn};
}
export function useExternalTurn(enabled:boolean){
  const foreground=useHostForeground();
  const [turn,set]=useState<ReturnType<typeof parseNotice>>(null);
  useEffect(()=>{
    const bridge=getNativeBridge();
    if(!foreground||!enabled||!bridge?.externalGuidance){set(null);return}
    let last='';
    const sync=()=>{
      try{
        const json=bridge.externalGuidance!();
        if(last===json)return;
        last=json;
        set(JSON.parse(json).map(parseNotice).find(Boolean)??null);
      }catch{set(null)}
    };
    sync();const timer=setInterval(sync,1500);
    return ()=>clearInterval(timer);
  },[foreground,enabled]);
  return enabled?turn:null;
}
let sequence=0;
export function useIncomingRoute(foreground:boolean,origin:RefObject<Point|null>,select:(p:MapPlaceResult)=>void){
  useEffect(()=>{
    const bridge=getNativeBridge();
    if(!foreground||!bridge?.takeNavigation)return;
    let rows:MapPlaceResult[]=[], id=0, request:AbortController|undefined;
    let address='';
    const choose=async(e:Event)=>{
      const detail=(e as CustomEvent).detail;
      if(detail?.id!==id||!Number.isInteger(detail.index))return;
      if(address&&detail.index===0){
        const query=address;
        address='';id=++sequence;
        const pos=origin.current;
        const signal=request!.signal;
        const found=await searchMapPlaces(query,pos?.lat??NaN,pos?.lng??NaN,{signal}).catch(()=>[]);
        if(!signal.aborted)show(found,query);
        return;
      }
      if(!rows[detail.index])return;
      select(rows[detail.index]);rows=[];
      window.dispatchEvent(new Event('moondrive:open-route'));
    };
    const sync=()=>{
      const raw=bridge.takeNavigation!();
      if(!raw)return;
      request?.abort(); request=new AbortController();
      address='';
      rows=[]; id=++sequence;
      const data=decodeShare(raw);
      if(!data){bridge.chooseRoute?.(id,JSON.stringify(['⚠ '+raw.slice(0,120)]));return}
      if(typeof data==='string'){
        address=data;
        bridge.chooseRoute?.(id,JSON.stringify(['🔎 '+address.slice(0,290)]));
      }else show([data],raw);
    };
    const show=(found:MapPlaceResult[],data:string)=>{
      rows=found.slice(0,6);
      bridge.chooseRoute?.(id,JSON.stringify(rows.length?rows.map(r=>'➜ '+[r.name,r.address].filter(Boolean).join(' · ').slice(0,290)):['∅ '+String(data).slice(0,120)]));
    };
    window.addEventListener('moondrive:choice',choose);
    window.addEventListener('moondrive:incoming',sync);
    void sync();
    return ()=>{window.removeEventListener('moondrive:incoming',sync);request?.abort();window.removeEventListener('moondrive:choice',choose)};
  },[foreground,origin,select]);
}
