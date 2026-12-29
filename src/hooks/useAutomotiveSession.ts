import { useEffect, useRef } from 'react';
import type { ActiveScreen } from '../types/launcher';
import { checkpointScreen } from '../utils/automotiveCore';
import { getNativeBridge } from '../utils/nativeBridge';
import { isHostForeground, subscribeHostForeground } from './useHostForeground';

/** Keep a recent checkpoint on selection, sleep and wake; never force a startup screen. */
export function useAutomotiveSession(screen: ActiveScreen): void {
  const screenRef = useRef(screen);
  screenRef.current = screen;
  useEffect(()=>{
    if(getNativeBridge()?.getAutomotiveCore)try{checkpointScreen(localStorage,screen);}catch{/* restricted storage */}
  },[screen]);
  useEffect(() => {
    const bridge = getNativeBridge();
    if (!bridge?.getAutomotiveCore) return;
    let timer: number | undefined;
    const pulse = () => {
      try { bridge.notifyUiHeartbeat?.(); } catch { /* optional OEM bridge */ }
    };
    const stop = () => { if (timer !== undefined) window.clearInterval(timer); timer = undefined; };
    const checkpoint=()=>{try{checkpointScreen(localStorage,screenRef.current);}catch{/* storage unavailable */}};
    window.addEventListener('pagehide',checkpoint);
    const probe=()=>{if(isHostForeground())pulse();};
    window.addEventListener('moondrive:heartbeat-probe',probe);
    const unsubscribe = subscribeHostForeground(active => {
      stop();
      if (active) {
        checkpoint();
        if (bridge.notifyUiHeartbeat) {
          pulse();
          timer = window.setInterval(pulse,30_000);
        }
      } else {
        checkpoint();
      }
    });
    return () => { stop(); unsubscribe(); window.removeEventListener('pagehide',checkpoint); window.removeEventListener('moondrive:heartbeat-probe',probe); };
  }, []);
}
