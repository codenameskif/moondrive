import { liveTileLimit } from './roadReadyCache';
let liveStoragePressure=false;
let liveLimit=1100;
export function setLiveCacheStoragePressure(low:boolean){liveStoragePressure=low;}
export function hasLiveCacheStoragePressure(){return liveStoragePressure;}
export function updateLiveCacheBudget(ram?:number,free?:number,lowMemory=false){liveLimit=liveTileLimit(ram,free,lowMemory);}
export function liveCacheEntryLimit(){return liveStoragePressure?Math.min(180,liveLimit):liveLimit;}
