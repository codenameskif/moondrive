import { useEffect, useRef } from 'react';
import { classifyDrivingContext, type DrivingContext } from '../utils/cockpit';
/** Only switch on a stable driving-context transition, never repeatedly override a manual choice. */
export function useCockpitAutoSwitch(enabled:boolean, blocked:boolean, speed:number|null, onSelect:(id:string)=>void) {
  const committed=useRef<DrivingContext|null>(null);
  const candidate=classifyDrivingContext(speed,committed.current);
  useEffect(()=>{
    if(!enabled) committed.current=null;
    if(!enabled || blocked || candidate===null || candidate===committed.current) return;
    const timer=window.setTimeout(()=>{
      committed.current=candidate;
      onSelect(candidate);
    },8000);
    return ()=>window.clearTimeout(timer);
  },[enabled,blocked,candidate,onSelect]);
}
