import {useEffect,useState,useMemo} from 'react';
import {useHostForeground} from './useHostForeground';
import {useVehicleBus} from '../contexts/VehicleBusContext';
import type {CarTelemetry,GpsReading,TireReading,ObdLogEntry} from '../types/launcher';

function coordinate(value:string,dir:string,lat:boolean){
  if(!(lat?/^\d{4}(?:\.\d+)?$/:/^\d{5}(?:\.\d+)?$/).test(value)||!(lat?/^[NS]$/:/^[EW]$/).test(dir))return NaN;
  const n=Number(value),d=Math.floor(n/100),minutes=n-d*100;
  if(minutes>=60||d+minutes/60>(lat?90:180))return NaN;
  return (d+minutes/60)*(/[SW]/.test(dir)?-1:1);
}
export function nmea(line:string):GpsReading|'lost'|null{
  const m=line.match(/^\$([A-Z]{2}(RMC|GGA),[^*]{1,111})\*([0-9a-fA-F]{2})$/);
  if(!m||Array.from(m[1]).reduce((a,c)=>a^c.charCodeAt(0),0)!==parseInt(m[3],16))return null;
  const a=m[1].split(','),rmc=m[2]==='RMC',i=rmc?3:2;
  if(!/^\d{6}(\.\d+)?$/.test(a[1]))return null;
  if(rmc?a[2]!=='A':!['1','2','4','5'].includes(a[6]))return 'lost';
  const latitude=coordinate(a[i],a[i+1],true),longitude=coordinate(a[i+2],a[i+3],false);
  if(!Number.isFinite(latitude+longitude))return null;
  const number=(s:string,max:number,min=0)=>s&&Number(s)>=min&&Number(s)<=max?Number(s):null;
  const knots=rmc?number(a[7],200):null;
  return {available:true,latitude,longitude,fixAgeMs:0,accuracyM:null,error:null,
    speedKmh:knots===null?null:knots*1.852,headingDeg:rmc?number(a[8],360):null,
    altitudeM:!rmc&&a[10]==='M'?number(a[9],10000,-500):null,satellites:rmc?null:number(a[7],99)};
}
export function slcan(line:string){
  const frame=line.match(/^([tT])([0-9a-fA-F]+)$/);
  if(!frame)return null;
  const extended=frame[1]==='T',n=extended?8:3,id=frame[2].slice(0,n),len=Number(frame[2][n]),body=frame[2].slice(n+1);
  if(parseInt(id,16)>(extended?0x1fffffff:0x7ff)||!Number.isInteger(len)||len>8||![len*2,len*2+4].includes(body.length))return null;
  return {id,extended,data:body.slice(0,len*2)};
}
export function readSensor(line:string){
  const m=line.match(/^(TEMP|VOLT|TPMS,(?:FL|FR|RL|RR)),(-?\d+(?:\.\d+)?)(?:,(-?\d+(?:\.\d+)?))?$/);
  if(!m)return null;
  const value=Number(m[2]);
  if(m[1]==='TEMP')return !m[3]&&value>=-60&&value<=125?{kind:'outsideTemp' as const,value}:null;
  if(m[1]==='VOLT')return !m[3]&&value>=5&&value<=32?{kind:'batteryVolts' as const,value}:null;
  const tempC=m[3]?Number(m[3]):null;
  if(value>10||value<0||(tempC!==null&&(tempC< -60||tempC>150)))return null;
  return {kind:'tyres' as const,key:m[1].slice(5).toLowerCase() as keyof CarTelemetry['tiresBar'],value:{bar:value,tempC}};
}
type Sample<T>={value:T;at:number};
type Hub={fix?:Sample<GpsReading>;outsideTemp?:Sample<number>;batteryVolts?:Sample<number>;tyres:Partial<Record<keyof CarTelemetry['tiresBar'],Sample<TireReading>>>};
const source={id:'usb-rx',kind:'mcu' as const,label:'USB'};
export function useHardwareHub(base:CarTelemetry,gps:GpsReading,enabled:boolean,location:boolean,log:(k:ObdLogEntry['kind'],s:string)=>void){
  const bus=useVehicleBus(),foreground=useHostForeground();
  const [storage,setStorage]=useState<boolean|null>(null);
  const [ports,setPorts]=useState<Record<string,string>>({})
  useEffect(()=>{
    if(!enabled||!foreground){setPorts({});return}
    const samples=new Map<string,{at:number,valid:boolean}>()
    const accept=(e:Event)=>{
      const {mode,line,at,lost}=(e as CustomEvent).detail
      const key=mode.startsWith('55AA')?'TPMS ASCII':mode
      if(lost){samples.delete(key);return}
      const last=samples.get(key)
      if(last&&at-last.at<500)return
      const valid=mode==='SLCAN RX'?!!slcan(line):mode.startsWith('NMEA')?!!nmea(line):!!readSensor(line)
      samples.set(key,{at,valid})
    }
    const update=(e:Event)=>{
      const next={...(e as CustomEvent<Record<string,string>>).detail}
      for(const mode in next){
        const sample=samples.get(mode.startsWith('55AA')?'TPMS ASCII':mode)
        if(sample&&next[mode]==='waiting'){
          const limit=mode.startsWith('NMEA')?4500:mode.includes('TPMS')||mode.startsWith('55AA')?90000:15000
          next[mode]=Date.now()-sample.at>limit?'stale':sample.valid?'live':'protocol'
        }
      }
      setPorts(p=>JSON.stringify(p)===JSON.stringify(next)?p:next)
    }
    window.addEventListener('md-ports',update)
    window.addEventListener('moondrive:usb',accept)
    return ()=>{window.removeEventListener('md-ports',update);window.removeEventListener('moondrive:usb',accept)}
  },[enabled,foreground])
  const [data,set]=useState<Hub>({tyres:{}});
  useEffect(()=>{
    if(!foreground)return;
    const storageEvent=(e:Event)=>setStorage((e as CustomEvent).detail.connected===true);
    window.addEventListener('moondrive:storage',storageEvent);
    return ()=>window.removeEventListener('moondrive:storage',storageEvent);
  },[foreground]);
  useEffect(()=>{
    if(!enabled||!foreground)return;
    let timer=0,lastCan=0,lastGga=0,lastRmc=0;
    const d:Hub={tyres:{}};
    const sync=()=>{
      window.clearTimeout(timer);
      const now=Date.now();
      if(d.fix&&now-d.fix.at>=4500)delete d.fix;
      for(const k of ['outsideTemp','batteryVolts'] as const)if(d[k]&&now-d[k]!.at>=15000)delete d[k];
      for(const k of Object.keys(d.tyres) as (keyof typeof d.tyres)[])if(now-d.tyres[k]!.at>=90000)delete d.tyres[k];
      set({...d,tyres:{...d.tyres}});
      if(d.fix||d.outsideTemp||d.batteryVolts||Object.keys(d.tyres).length)timer=window.setTimeout(sync,1000);
    };
    const receive=(e:Event)=>{
      const {mode,line,at,lost}=(e as CustomEvent).detail;
      if(lost){
        if(mode.startsWith('NMEA'))delete d.fix;
        if(mode==='TPMS ASCII'||mode.startsWith('55AA'))d.tyres={};
        if(mode==='SENSOR ASCII'){delete d.outsideTemp;delete d.batteryVolts}
        sync();return;
      }
      if(!Number.isFinite(at)||Date.now()-at>3000||at>Date.now()+1000)return;
      if(mode==='SLCAN RX'){
        const f=slcan(line);
        if(f&&at-lastCan>=500){log('rx','CAN RX '+f.id+' '+f.data);lastCan=at}
        return;
      }
      if(mode.startsWith('NMEA')&&location){
        const fix=nmea(line);
        if(!fix)return;
        if(fix==='lost')delete d.fix;
        else{
          const prev=d.fix&&at-d.fix.at<1500?d.fix.value:null;
          if(line.slice(3,6)==='GGA'){
            lastGga=at;
            if(prev&&at-lastRmc<1500){fix.speedKmh=prev.speedKmh;fix.headingDeg=prev.headingDeg}
          }
          if(line.slice(3,6)==='RMC'){
            lastRmc=at;
            if(prev&&at-lastGga<1500){fix.altitudeM=prev.altitudeM;fix.satellites=prev.satellites}
          }
          d.fix={value:fix,at};
        }
      }else{
        const s=readSensor(line);
        if(!s)return;
        if(s.kind==='tyres'&&mode==='TPMS ASCII')d.tyres[s.key]={at,value:s.value};
        else if(s.kind!=='tyres'&&mode==='SENSOR ASCII')d[s.kind]={at,value:s.value};
        else return;
      }
      sync();
    };
    window.addEventListener('moondrive:usb',receive);
    return ()=>{window.removeEventListener('moondrive:usb',receive);window.clearTimeout(timer);set({tyres:{}})};
  },[foreground,enabled,location,log]);
  const telemetry=useMemo(()=>{
    if(!data.outsideTemp&&!data.batteryVolts&&!Object.keys(data.tyres).length)return base;
    const tiresBar={...base.tiresBar};
    for(const k of Object.keys(data.tyres) as (keyof typeof data.tyres)[])tiresBar[k]=data.tyres[k]!.value;
    return {...base,tiresBar,voltage12v:data.batteryVolts?.value??base.voltage12v,outsideTempC:data.outsideTemp?.value??base.outsideTempC};
  },[base,data]);
  useEffect(()=>{
    for(const key of ['outsideTemp','batteryVolts'] as const){
      const s=data[key];
      if(s)bus.publish(source,key,s.value,{quality:'good',nowMs:Date.now()});else bus.clearSourceKey(source.id,key,Date.now());
    }
    if(Object.keys(data.tyres).length)bus.publish(source,'tyres',telemetry.tiresBar,{quality:'good',nowMs:Date.now()});
    else bus.clearSourceKey(source.id,'tyres',Date.now());
  },[bus,data,telemetry.tiresBar]);
  useEffect(()=>()=>bus.clearSource(source.id,Date.now()),[bus]);
  const selected=useMemo(()=>data.fix&&location&&enabled&&foreground?{...data.fix.value,fixAgeMs:Math.max(0,Date.now()-data.fix.at)}:gps,[data,gps,location,enabled,foreground]);
  return {telemetry,gps:selected,storage,ports,usbTyres:Object.keys(data.tyres).length,usbGps:selected!==gps};
}
