import { normalizeLocalAddress } from './experienceRouting';
import { haversineDistanceMeters } from '../utils/osmRoadData';

/** Prefer exact house-number/letter tokens over substring matches without translating proper names. */
export function addressMatchScore(query:string,name:string,address=''):number {
  const q=normalizeLocalAddress(query).split(' ').filter(Boolean);
  const candidate=normalizeLocalAddress(name+' '+address).split(' ').filter(Boolean);
  if(!q.length)return 0;
  let score=0;
  for(const token of q){
    const isHouse=/^\d+[a-zа-я]?$/.test(token);
    if(candidate.includes(token))score+=isHouse?12:3;
    else if(!isHouse&&candidate.some(t=>t.startsWith(token)))score+=1;
    else score-=isHouse?20:2;
  }
  return score;
}
export function rankAddressPlaces<T extends {name:string;address?:string;lat:number;lng:number}>(items:T[],query:string,lat:number,lon:number):T[]{
  const addressLike=/\d/.test(query)||/\b(?:street|avenue)\b|улица|проспект|көшесі|даңғылы|микрорайон/i.test(query);
  return [...items].map((item,index)=>({item,index,score:addressLike?addressMatchScore(query,item.name,item.address):0,
    distance:Number.isFinite(lat)&&Number.isFinite(lon)?haversineDistanceMeters(lat,lon,item.lat,item.lng):0}))
    .sort((a,b)=>b.score-a.score||a.distance-b.distance||a.index-b.index).map(x=>x.item);
}
export function isRouteServiceQuery(query:string):boolean{
  return /(?:^|\s)(?:азс|парковка|паркинг|кафе|заправка|автосервис|fuel|parking|cafe|restaurant|жанармай|тұрақ|дәмхана)(?:\s|$)/i.test(query.trim());
}
