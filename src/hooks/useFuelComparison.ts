import { useEffect, useRef } from 'react';
import type { ObdDiagnosticsState } from '../types/launcher';
import { collect, prefix, readCheck, saveCheck } from '../utils/fuelComparison';
import { isHostForeground, subscribeHostForeground } from './useHostForeground';
export function useFuelComparison(vehicle: string, state: ObdDiagnosticsState, active: boolean) {
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    let start = Date.now();
    function clear() {
      start = Date.now();
      for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) localStorage.removeItem(k);
      window.dispatchEvent(new Event('md-fuel-check'));
    }
    window.addEventListener('md-discard-track', clear);
    const unsubscribe = subscribeHostForeground(() => { start = Date.now(); });
    const id = active
      ? window.setInterval(() => {
          if (!isHostForeground()) {
            start = Date.now();
            return;
          }
          const now = Date.now(),
            c = readCheck(vehicle, now);
          if (collect(c, latest.current, now, start)) saveCheck(vehicle, c);
        }, 5000)
      : undefined;
    return () => {
      unsubscribe();
      clearInterval(id);
      window.removeEventListener('md-discard-track', clear);
    };
  }, [vehicle, active]);
}
