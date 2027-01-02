import { createContext, useEffect, useState } from 'react';
import { BodyMonitor, type BodyConfig, type BodyValues } from '../utils/bodySignals';
import { getNativeBridge } from '../utils/nativeBridge';
import { slcan } from './useHardwareHub';
import type { CustomPidDef } from '../types/launcher';

const empty: BodyValues = {};
export const BodyAlerts = createContext<import('../utils/driverBriefing').DetectedProblem[]>([]);
export const BodyContext = createContext<BodyValues>({});
export function useBody(
  config: BodyConfig | undefined,
  active: boolean,
  connected: boolean,
  vehicle: string,
  pids: CustomPidDef[],
) {
  const [values, set] = useState<BodyValues>({});
  useEffect(() => {
    set(empty);
    if (!active || !config?.enabled) return;
    const monitor = new BodyMonitor(config);
    const ids = [
      ...new Set(
        Object.values(config.rules)
          .filter((r) => r?.source === 'can')
          .map((r) => r!.id),
      ),
    ];
    const filter = (ids: string[]) => getNativeBridge()?.cockpitPanel?.('canFilter', 0, JSON.stringify(ids));
    const sync = () => {
      const next = monitor.snapshot();
      set((prev) => {
        const keys = Object.keys(next) as (keyof BodyValues)[];
        return Object.keys(prev).length === keys.length && keys.every((k) => prev[k] === next[k])
          ? prev
          : next;
      });
    };
    const receive = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (!d || typeof d !== 'object') return;
      if (e.type === 'moondrive:usb' && d.mode === 'SLCAN RX' && d.lost) monitor.forget('can');
      if (e.type === 'moondrive:body-can' && typeof d.line === 'string') {
        const frame = slcan(d.line);
        if (frame) monitor.observe('can', d.at, { id: frame.id.toUpperCase(), data: frame.data });
      }
      if (e.type === 'moondrive:body-mcu') monitor.observe('mcu', d.at, d);
      if (e.type === 'md:body-pid' && connected && d.values) {
        const allowed: Record<string, unknown> = {};
        for (const p of pids)
          if (p.enabled && Object.prototype.hasOwnProperty.call(d.values, p.id))
            allowed[p.id] = d.values[p.id];
        monitor.observe('pid', d.at, allowed);
      }
    };
    const types = ['moondrive:usb', 'moondrive:body-can', 'moondrive:body-mcu', 'md:body-pid'];
    types.forEach((name) => window.addEventListener(name, receive));
    filter(ids);
    const timer = window.setInterval(sync, 350);
    return () => {
      clearInterval(timer);
      filter([]);
      types.forEach((name) => window.removeEventListener(name, receive));
    };
  }, [config, active, connected, vehicle, pids]);
  return active && config?.enabled ? values : empty;
}
