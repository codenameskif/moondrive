import type { GpsReading } from '../types/launcher';
import { loadParkingSpot, saveParkingSpot } from './parking';
export interface ParkingObservation {lat:number;lng:number;at:number}
export function verifiedStop(gps:GpsReading,speed:number|null,now:number):ParkingObservation|null{
  if(!gps.available||gps.accuracyM===null||!Number.isFinite(gps.accuracyM)||gps.accuracyM>25||gps.accuracyM<0||gps.latitude===null||gps.longitude===null||!Number.isFinite(gps.latitude)||!Number.isFinite(gps.longitude)||Math.abs(gps.latitude)>90||Math.abs(gps.longitude)>180||speed===null||!Number.isFinite(speed)||speed<0||speed>3)return null;
  const age=gps.fixAgeMs??0;if(!Number.isFinite(age)||age<0||age>10000)return null;
  return {lat:gps.latitude,lng:gps.longitude,at:now-age};
}
export function saveAutomaticParking(observation:ParkingObservation|null,lastDriving:number,now=Date.now()){
  if(!observation||now-observation.at>15000||observation.at>now||!lastDriving||now-lastDriving>15*60_000||lastDriving>observation.at)return false;
  const existing=loadParkingSpot();
  if(existing&&!existing.automatic)return false; // preserve paid/manual timer and notes
  saveParkingSpot({parkedAt:now,note:'',paidMinutes:null,lat:observation.lat,lng:observation.lng,streetLabel:null,automatic:true});
  return true;
}
