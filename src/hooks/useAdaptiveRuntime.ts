import { setLiveCacheStoragePressure, updateLiveCacheBudget } from '../utils/resourceBudget';
import { useEffect, useMemo, useRef, useState } from 'react';
import { advanceAdaptiveState, initialAdaptiveState, normalizeDevicePerformance, probeWebGL, readWebFeatures, visualPolicy, type AdaptiveSample, type DevicePerformanceInfo, type PerformanceMode } from '../utils/adaptive';
import { getNativeBridge, parseBridgePayload } from '../utils/nativeBridge';

import { useHostForeground } from './useHostForeground';

const EMPTY_SAMPLE:AdaptiveSample={fps:null,longFrames:0,totalFrames:0};
function readDevice():DevicePerformanceInfo {
  try {
    const native=normalizeDevicePerformance(parseBridgePayload(getNativeBridge()?.getPerformanceInfo?.()));
    if(Object.keys(native).some(k=>native[k as keyof DevicePerformanceInfo]!==undefined)) return native;
  } catch { /* Older bridges naturally use browser hints. */ }
  const nav=typeof navigator==='undefined'?null:navigator as Navigator&{deviceMemory?:number};
  return {totalRamMb:typeof nav?.deviceMemory==='number'?nav.deviceMemory*1024:undefined,cpuCores:nav?.hardwareConcurrency};
}
export function useAdaptiveRuntime(mode:PerformanceMode, allowSampling:boolean) {
  const [device,setDevice]=useState<DevicePerformanceInfo>(readDevice);
  const [web,setWeb]=useState(readWebFeatures);
  const [state,setState]=useState(()=>initialAdaptiveState(mode,device,web));
  const [sample,setSample]=useState(EMPTY_SAMPLE);
  const foreground=useHostForeground();
  const [startupMs,setStartupMs]=useState<number|null>(null);
  // Keep device and WebView probes bounded. No continuous frame loop or per-frame React updates.
  const modeRef=useRef(mode);modeRef.current=mode;
  const webRef=useRef(web);webRef.current=web;
  useEffect(()=>{
    let raf=0,second=0;
    const ready=()=>{
      setStartupMs(Math.round(performance.now()));
      try {getNativeBridge()?.notifyUiReady?.();} catch { /* optional native acknowledgement */ }
    };
    if(typeof requestAnimationFrame==='function'){
      raf=requestAnimationFrame(()=>{second=requestAnimationFrame(ready);});
    }else ready();
    return ()=>{if(raf)cancelAnimationFrame(raf);if(second)cancelAnimationFrame(second);};
  },[]);
  useEffect(()=>{
    const pressure=()=>{
      setDevice(d=>({...d,lowMemory:true}));
      setState(s=>({...s,effective:'lite',slowStreak:0,fastStreak:0}));
    };
    window.addEventListener('moondrive:memory-pressure',pressure);
    return ()=>window.removeEventListener('moondrive:memory-pressure',pressure);
  },[]);
  useEffect(()=>{
    setState(initialAdaptiveState(mode,device,web));
    // Explicit mode changes apply immediately, independently of auto governor sampling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mode]);
  useEffect(()=>{
    if(!allowSampling||!foreground||import.meta.env.MODE==='test')return;
    let timer:number|undefined,raf=0,disposed=false;
    let start=0,last=0,frames=0,longFrames=0;
    const run=()=>{
      if(disposed||document.hidden)return;
      const currentDevice=readDevice();
      setDevice(prev => Object.keys({...prev,...currentDevice}).every(key => prev[key as keyof DevicePerformanceInfo] === currentDevice[key as keyof DevicePerformanceInfo]) ? prev : currentDevice);
      const shouldProbe=webRef.current.bigInt;
      const currentWeb=webRef.current.webgl===null && shouldProbe ?{...webRef.current,webgl:probeWebGL()}:webRef.current;
      setWeb(currentWeb);
      start=0;last=0;frames=0;longFrames=0;
      const frame=(now:number)=>{
        if(disposed||document.hidden)return;
        if(!start){start=now;last=now;}
        else {frames++;if(now-last>50)longFrames++;last=now;}
        if(now-start>=1500){
          const s={fps:Math.round(frames*1000/(now-start)),longFrames,totalFrames:frames};
          setSample(s);
          setState(prev=>advanceAdaptiveState(prev,modeRef.current,currentDevice,currentWeb,s));
          timer=window.setTimeout(run,25_000);
        }else raf=requestAnimationFrame(frame);
      };
      raf=requestAnimationFrame(frame);
    };
    timer=window.setTimeout(run,4000);
    return ()=>{disposed=true;if(timer!==undefined)clearTimeout(timer);if(raf)cancelAnimationFrame(raf);};
  },[allowSampling,foreground]);
  const lowStorage=device.freeStorageMb!==undefined&&device.freeStorageMb<256;
  useEffect(()=>{
    if(!foreground||(!lowStorage&&!device.lowMemory&&(device.thermalStatus??0)<3))return;
    // Import only on capable WebViews; preserve every downloaded pack.
    if(web.bigInt)void import('../utils/offlineMapCache').then(m=>m.pruneLiveMapCache(lowStorage?180:400)).catch(()=>{});
    void import('../utils/coverArt').then(m=>m.trimCoverArtMemory()).catch(()=>{});
  },[foreground,lowStorage,device.lowMemory,device.thermalStatus,web.bigInt]);
  useEffect(()=>{
    setLiveCacheStoragePressure(lowStorage);
    updateLiveCacheBudget(device.totalRamMb,device.freeStorageMb,!!device.lowMemory);
  },[lowStorage,device.totalRamMb,device.freeStorageMb,device.lowMemory]);
  const policy=useMemo(()=>visualPolicy(state.effective,web),[state.effective,web]);
  return useMemo(()=>({mode,effective:state.effective,device,web,sample,foreground,startupMs,lowStorage,...policy}),[mode,state.effective,device,web,sample,foreground,startupMs,lowStorage,policy]);
}
export type AdaptiveRuntime = ReturnType<typeof useAdaptiveRuntime>;
