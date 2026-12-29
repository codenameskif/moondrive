import { observeWarmup, saveWarmup, type WarmupState } from '../utils/roadReadyDiagnostics';
import type { ObdDriftSample } from '../types/launcher';
import { freshObdMetric, observeStartVoltage, recordPrecisionDiagnostic, type StartVoltage } from '../utils/precisionDiagnostics';
import { verifiedStop, saveAutomaticParking, type ParkingObservation } from '../utils/precisionParking';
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
  const finalizeAccRef=useRef<()=>void>(()=>{});
  const parking=useRef<{movingAt:number;stop:ParkingObservation|null;off:boolean}>({movingAt:0,stop:null,off:input.accOff});
  useEffect(()=>{
    const p=parking.current,now=Date.now();
    if(input.demo||input.obd.demo||input.can.source==='demo-emu'){parking.current={movingAt:0,stop:null,off:input.accOff};return;}
    if(input.accOff&&!p.off)saveAutomaticParking(p.stop,p.movingAt,now);
    p.off=input.accOff;
    if(input.accOff)return;
    const speed=input.gps.speedKmh;
    if(usableFix(input.gps)&&(input.gps.accuracyM??Infinity)<=25&&speed!==null&&speed>=5){p.movingAt=now;p.stop=null;}
    else {const stop=verifiedStop(input.gps,speed,now);if(stop)p.stop=stop;}
  },[input.gps,input.accOff,input.demo,input.obd.demo,input.can.source]);
  useEffect(()=>{
    let journal=loadTripJournal();
    let timer:ReturnType<typeof setInterval>|null=null;
    let lastSaveAt=0,lastBatterySampleAt=0,lastDiagAt=0;
    let warmup:WarmupState|null=null,priorRpm:ObdDriftSample|null=null;
    let previousStart:{rpm:number;voltage:number;at:number}|null=null, startVoltage:StartVoltage|null=null, previousVehicle='';
    const save=()=>{if(persistTripJournal(journal))lastSaveAt=Date.now();};
    finalizeAccRef.current=()=>{if(journal.active){journal=finishTrip(journal);save();}};
    const sample=()=>{
      const p=latest.current,now=Date.now();
      if(p.demo||p.obd.demo||p.can.source==='demo-emu'){previousStart=null;startVoltage=null;warmup=null;priorRpm=null;return;}
      if(p.accOff){previousStart=null;startVoltage=null;warmup=null;priorRpm=null;if(journal.active){journal=finishTrip(journal);save();}return;}
      const live=p.can.connected&&p.can.source!=='disconnected'&&p.can.lastFrameAt!==null&&now-p.can.lastFrameAt>=0&&now-p.can.lastFrameAt<=12000;
      if(previousVehicle!==p.vehicle){previousVehicle=p.vehicle;previousStart=null;startVoltage=null;warmup=null;priorRpm=null;}
      const liveObd=live&&(p.can.source.startsWith('obd')||p.can.source==='android-bridge');
      if(liveObd){
        const rpm=freshObdMetric(p.obd,'rpm',now),volt=freshObdMetric(p.obd,'volt',now);
        const observed=observeWarmup(warmup,priorRpm,{vehicle:p.vehicle,rpm,coolant:freshObdMetric(p.obd,'tmp',now),now});
        warmup=observed.state;if(observed.completed)saveWarmup(observed.completed);
        if(rpm&&(!priorRpm||rpm.t>priorRpm.t))priorRpm=rpm;
        if(rpm&&volt&&Math.abs(rpm.t-volt.t)<=5000){
          const current={rpm:rpm.v,voltage:volt.v,at:Math.max(rpm.t,volt.t)};
          const captured=observeStartVoltage(previousStart,current);if(captured){startVoltage=captured;recordPrecisionDiagnostic("start-"+captured.at,p.vehicle,p.obd,captured,now);}
          if(!previousStart||current.at>previousStart.at)previousStart=current;
        }
        if(now-lastDiagAt>=15000){
          lastDiagAt=now;
          const id=journal.active?.id??'park-'+new Date(now).toISOString().slice(0,10);
          recordPrecisionDiagnostic(id,p.vehicle,p.obd,startVoltage,now);
          if(journal.active)startVoltage=null;
        }
      }else {previousStart=null;warmup=null;priorRpm=null;}
      const goodGps=usableFix(p.gps)&&(p.gps.accuracyM??Infinity)<=35;
      const obdSpeed=liveObd?freshObdMetric(p.obd,'spd',now)?.v:null;
      const speed=obdSpeed??(live&&p.can.source==='can-ws'&&typeof p.telemetry.speedKmh==='number'?p.telemetry.speedKmh:goodGps?p.gps.speedKmh:null);
      if(typeof speed!=='number'||!Number.isFinite(speed)||speed<0||speed>350)return;
      const parkedVolt=liveObd?freshObdMetric(p.obd,'volt',now):null,parkedRpm=liveObd?freshObdMetric(p.obd,'rpm',now):null;
      if(parkedVolt&&parkedRpm?.v===0&&speed<=1&&now-lastBatterySampleAt>=60000){
        lastBatterySampleAt=now;
        recordParkedVoltage(p.vehicle,parkedVolt.v,parkedRpm.v,speed,now);
      }
      const point:[number,number]|null=goodGps?[p.gps.latitude!,p.gps.longitude!]:null;
      const next=observeTrip(journal,{at:now,speedKmh:speed,point,fuelCounterL:live&&Number.isFinite(p.telemetry.tripFuelLiters)&&(Boolean(freshObdMetric(p.obd,'fuelRate',now,30000)||freshObdMetric(p.obd,'maf',now,30000)||freshObdMetric(p.obd,'cons',now,30000))||p.can.source==='can-ws')?p.telemetry.tripFuelLiters:null,
        fuelPrice:p.fuelPrice,currency:p.currency});
      if(next!==journal){journal=next;if(now-lastSaveAt>=15000)save();}
    };
    const unsub=subscribeHostForeground(active=>{
      if(timer!==null){clearInterval(timer);timer=null;}
      if(active){journal=loadTripJournal();sample();timer=setInterval(sample,5000);}
      else {save();previousStart=null;warmup=null;priorRpm=null;}
    });
    const onClear=()=>{journal={completed:[],active:null};};
    window.addEventListener('moondrive:trip-journal-cleared',onClear);
    const onPageHide=()=>save();
    window.addEventListener('pagehide',onPageHide);
    return()=>{if(timer!==null)clearInterval(timer);unsub();window.removeEventListener('pagehide',onPageHide);window.removeEventListener('moondrive:trip-journal-cleared',onClear);save();};
  },[]);
  useEffect(()=>{
    if(input.accOff&&!input.demo&&!input.obd.demo)finalizeAccRef.current();
  },[input.accOff,input.demo,input.obd.demo]);
  useEffect(()=>{
    if(input.demo||input.obd.demo||!input.can.connected||input.can.source==='demo-emu'||!input.obd.dtc||Date.now()-input.obd.dtc.at>60_000)return;
    recordDtcHistory(input.vehicle,input.obd.dtc);
  },[input.obd.dtc,input.obd.demo,input.can.connected,input.can.source,input.demo,input.vehicle]);
  useEffect(()=>{
    if(!input.demo&&!input.obd.demo&&input.can.connected&&input.can.source!=='demo-emu'&&input.obd.ff)recordFreezeHistory(input.vehicle,input.obd.ff);
  },[input.obd.ff,input.obd.demo,input.can.connected,input.can.source,input.demo,input.vehicle]);
}
