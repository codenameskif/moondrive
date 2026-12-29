import type { MapRouteResult } from '../utils/mapRouting';
/** Interpolate provider travel-time offsets rather than assuming all roads take equal time per km. */
export function remainingRouteDuration(route:MapRouteResult,progressM:number):number {
  const total=route.distanceMeters, duration=route.durationMillis;
  const fallback=Math.max(0,duration*(1-Math.max(0,Math.min(1,progressM/Math.max(1,total)))));
  if(!Number.isFinite(total)||!Number.isFinite(duration)||total<=0||duration<=0)return fallback;
  const anchors:[number,number][]=[[0,0]];
  for(const step of route.steps){
    const m=step.cumDistanceM,t=step.cumDurationMs;
    if(typeof m!=='number'||typeof t!=='number'||!Number.isFinite(m)||!Number.isFinite(t)||m<=0||m>=total||t<0||t>duration)continue;
    const prev=anchors[anchors.length-1];
    if(m<prev[0]||t<prev[1])return fallback;
    if(m===prev[0])anchors[anchors.length-1]=[m,t];else anchors.push([m,t]);
  }
  if(anchors.length===1)return fallback;
  anchors.push([total,duration]);
  const position=Math.max(0,Math.min(total,progressM));
  for(let i=1;i<anchors.length;i++){
    const [x1,y1]=anchors[i],[x0,y0]=anchors[i-1];
    if(position<=x1)return Math.max(0,duration-(y0+(y1-y0)*(position-x0)/(x1-x0)));
  }
  return 0;
}

/** Uncertain fixes and time gaps cannot accumulate deviation evidence. */
export function validDeviationObservation(accuracy:number|null,age:number|undefined,speed:number|null):boolean {
  return accuracy!==null&&Number.isFinite(accuracy)&&accuracy>=0&&accuracy<=40&&
    (age===undefined||Number.isFinite(age)&&age>=0&&age<=8000)&&
    (speed===null||Number.isFinite(speed)&&speed>=0);
}
/** Offline/address matching accepts common Kazakh/Russian variants without changing the displayed name. */
export function normalizeLocalAddress(value:string):string {
  const letters:Record<string,string>={ё:'е',ә:'а',ғ:'г',қ:'к',ң:'н',ө:'о',ұ:'у',ү:'у',һ:'х',і:'и'};
  return value.normalize('NFC').toLocaleLowerCase().replace(/[ёәғқңөұүһі]/g,c=>letters[c])
    .replace(/[^0-9a-zа-я]+/gi,' ').trim().split(/\s+/)
    .filter(w=>w&&!['ул','улица','коше','кошеси','проспект','пр','дангылы','мкр','микрорайон','дом','д','house','street','avenue'].includes(w)).join(' ');
}
