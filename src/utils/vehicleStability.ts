import type { BluetoothDevice, ObdDiagnosticsState } from '../types/launcher';
import { parseMilAndReadiness } from './obdDiagnostics';

export function isDiagnosticAdapter(device?: Pick<BluetoothDevice, 'type' | 'name'>) {
  return device?.type === 'obd' ||
    /(?:^|[^a-z0-9])(?:obd(?:[- ]?(?:ii|2|link|check|scan))?|elm[- ]?327|v[- ]?link(?:er)?|vgate|konnwei|bluedriver)(?:[^a-z]|$)/i.test(device?.name ?? '');
}

export function errorCounter(message: string) {
  if (/\bCAN[\s_-]*(?:BUS[\s_-]*)?ERROR\b/i.test(message)) return 'canErrors';
  return /time[\s_-]*out|timed out|тайм[\s-]*аут/i.test(message) ? 'timeouts' : 'otherErrors';
}

// Only retry the read-only status request, once the DTC queries have completed.
export async function resolveMonitorStatus(
  raw: string, valid: () => boolean, retry: () => Promise<string>,
) {
  const parsed = parseMilAndReadiness(raw);
  if (parsed || /NO\s*DATA|REJECTED|NOT_CONNECTED|UNSUPPORTED/i.test(raw)) return parsed;
  if (!valid()) return null;
  await new Promise(resolve => setTimeout(resolve, 350));
  if (!valid()) return null;
  const result = await retry();
  return valid() ? parseMilAndReadiness(result) : null;
}

const pidTTL: Record<string, number> = {
  spd: 5000, rpm: 5000, volt: 12000, tmp: 12000, thr: 5000, load: 12000,
  stft: 12000, ltft: 12000, adv: 12000, knockRetard: 12000, fuelRate: 12000,
  maf: 12000, iat: 30000, fuel: 60000, out: 60000, oil: 60000, map: 30000, baro: 60000,
};

export function reportSamples(state: ObdDiagnosticsState, connected: boolean, now = Date.now()) {
  return Object.fromEntries(Object.entries(pidTTL).map(([key, ttl]) => {
    const sample = state.lastSamples?.[key];
    if (!sample || !Number.isFinite(sample.v) || !Number.isFinite(sample.t) || sample.t > now) {
      return [key, { status: 'missing' }];
    }
    const ageMs = now - sample.t;
    return [key, { value: sample.v, ageMs, status: connected && ageMs <= ttl ? 'fresh' : 'stale' }];
  }));
}
