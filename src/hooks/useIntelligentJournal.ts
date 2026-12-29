import { useEffect, useRef } from 'react';
import type { CarTelemetry, CanBusStatus, GpsReading, ObdDiagnosticsState } from '../types/launcher';
import { usableFix } from '../navigation/position';
import { subscribeHostForeground } from './useHostForeground';
import { finishTrip, loadTripJournal, observeTrip, persistTripJournal } from '../utils/tripJournal';
import { recordDtcHistory, recordParkedVoltage, recordFreezeHistory } from '../utils/diagnosticHistory';

interface Input {
  gps:GpsReading; telemetry:CarTelemetry; can:CanBusStatus; obd:ObdDiagnosticsState;
  demo:boolean; fuelPrice:number; currency:string; vehicle:string; accOff:boolean;
}
export function useIntelligentJournal(input:Input):void {
  const latest=useRef(input);latest.current=input;
  useEffect(()=>{
    let journal=loadTripJournal();
    let timer:ReturnType<typeof setInterval>|null=null;
    let lastSaveAt=0,lastBatterySampleAt=0;
    const save=()=>{if(persistTripJournal(journal))lastSaveAt=Date.now();};
    const sample=()=>{
      const p=latest.current,now=Date.now();
      if(p.demo||p.obd.demo||p.can.source==='demo-emu')return;
      if(p.accOff){if(journal.active){journal=finishTrip(journal);save();}return;}
      const live=p.can.connected&&p.can.source!=='disconnected'&&p.can.lastFrameAt!==null&&now-p.can.lastFrameAt>=0&&now-p.can.lastFrameAt<=12000;
      const goodGps=usableFix(p.gps)&&(p.gps.accuracyM??Infinity)<=35;
      const speed=live&&typeof p.telemetry.speedKmh==='number'?p.telemetry.speedKmh:goodGps?p.gps.speedKmh:null;
      if(typeof speed!=='number'||!Number.isFinite(speed)||speed<0||speed>350)return;
      if(live&&typeof p.telemetry.voltage12v==='number'&&p.telemetry.rpm===0&&speed<=1&&now-lastBatterySampleAt>=60000){
        lastBatterySampleAt=now;
        recordParkedVoltage(p.vehicle,p.telemetry.voltage12v,p.telemetry.rpm,speed,now);
      }
      const point:[number,number]|null=goodGps?[p.gps.latitude!,p.gps.longitude!]:null;
      const next=observeTrip(journal,{at:now,speedKmh:speed,point,fuelCounterL:live&&Number.isFinite(p.telemetry.tripFuelLiters)&&(Number.isFinite(p.obd.values.fuelRate)||Number.isFinite(p.obd.values.maf)||Number.isFinite(p.obd.values.cons)||p.can.source==='can-ws')?p.telemetry.tripFuelLiters:null,
        fuelPrice:p.fuelPrice,currency:p.currency});
      if(next!==journal){journal=next;if(now-lastSaveAt>=15000)save();}
    };
    const unsub=subscribeHostForeground(active=>{
      if(timer!==null){clearInterval(timer);timer=null;}
      if(active){journal=loadTripJournal();sample();timer=setInterval(sample,5000);}
      else save();
    });
    const onClear=()=>{journal={completed:[],active:null};};
    window.addEventListener('moondrive:trip-journal-cleared',onClear);
    const onPageHide=()=>save();
    window.addEventListener('pagehide',onPageHide);
    return()=>{if(timer!==null)clearInterval(timer);unsub();window.removeEventListener('pagehide',onPageHide);window.removeEventListener('moondrive:trip-journal-cleared',onClear);save();};
  },[]);
  useEffect(()=>{
    if(input.demo||input.obd.demo||!input.can.connected||input.can.source==='demo-emu'||!input.obd.dtc||Date.now()-input.obd.dtc.at>60_000)return;
    recordDtcHistory(input.vehicle,input.obd.dtc);
  },[input.obd.dtc,input.obd.demo,input.can.connected,input.can.source,input.demo,input.vehicle]);
  useEffect(()=>{
    if(!input.demo&&!input.obd.demo&&input.can.connected&&input.can.source!=='demo-emu'&&input.obd.ff)recordFreezeHistory(input.vehicle,input.obd.ff);
  },[input.obd.ff,input.obd.demo,input.can.connected,input.can.source,input.demo,input.vehicle]);
}
