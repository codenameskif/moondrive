import type { ObdDiagnosticsState } from '../types/launcher';
export const prefix = 'moondrive:fuel-check:1:';
export const metrics = ['rpm', 'stft', 'ltft', 'adv', 'knockRetard', 'fuelRate'] as const;
type Metric = (typeof metrics)[number];
type Point = { at: number; bin: string } & Partial<Record<Metric, number>>;
type WindowData = { rows: Point[]; codes: string[] };
export type Check = {
  mark: number;
  before: WindowData;
  after: WindowData;
  vin: string;
  seen: Record<string, number>;
};
const empty = (): WindowData => ({ rows: [], codes: [] });
export const fresh = (): Check => ({ mark: 0, before: empty(), after: empty(), vin: '', seen: {} });
const age = 14 * 86400_000;
export function readCheck(vehicle: string, now = Date.now()): Check {
  try {
    const c: Check = JSON.parse(localStorage.getItem(prefix + vehicle) || 'null');
    if (!c || !Number.isFinite(c.mark) || !c.seen || typeof c.seen !== 'object' || typeof c.vin !== 'string')
      return fresh();
    for (const w of [c.before, c.after]) {
      w.rows = w.rows
        .filter(
          (p) =>
            p &&
            Number.isFinite(p.at) &&
            p.at >= (w === c.before ? c.mark : now) - age &&
            p.at <= now &&
            typeof p.bin === 'string',
        )
        .slice(-360);
      w.codes = w.codes.filter(misfire).slice(0, 13);
    }
    return c;
  } catch {
    return fresh();
  }
}
export function saveCheck(vehicle: string, c: Check) {
  try {
    localStorage.setItem(prefix + vehicle, JSON.stringify(c));
    window.dispatchEvent(new Event('md-fuel-check'));
    return true;
  } catch {
    return false;
  }
}
export function refuel(c: Check, now: number): Check {
  return { ...fresh(), vin: c.vin, mark: now, before: c.after };
}
function misfire(code: string) {
  return typeof code === 'string' && /^P03(?:0\d|1[0-2])$/.test(code);
}
export function collect(
  c: Check,
  state: Pick<ObdDiagnosticsState, 'demo' | 'lastSamples' | 'dtc' | 'vin'>,
  now: number,
  start: number,
) {
  if (state.demo) return false;
  const vin = state.vin?.trim().toUpperCase();
  let changed = false;
  if (/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) && vin !== c.vin) {
    if (c.vin) Object.assign(c, fresh());
    c.vin = vin;
    changed = true;
  }
  const cutoff = Math.max(start, c.mark);
  const d = state.dtc;
  if (d && d.at > cutoff && d.at <= now && now - d.at < 60000) {
    for (const group of ['st', 'pe'] as const) {
      if (d.verified?.[group] === false) continue;
      for (const code of d[group])
        if (misfire(code) && !c.after.codes.includes(code)) {
          c.after.codes.push(code);
          changed = true;
        }
    }
  }
  const s = state.lastSamples || {};
  function val(k: string, ttl = 12000) {
    const x = s[k];
    return x && x.t > cutoff && x.t <= now && now - x.t <= ttl && Number.isFinite(x.v) ? x.v : undefined;
  }
  const rpm = val('rpm', 5000),
    speed = val('spd', 5000),
    temp = val('tmp'),
    load = val('load');
  if (
    rpm == null ||
    speed == null ||
    temp == null ||
    temp < 75 ||
    temp > 110 ||
    rpm < 550 ||
    s.rpm.t <= (c.seen.rpm || 0)
  )
    return changed;
  const idle = speed <= 2 && rpm <= 1100;
  if (!idle && (speed < 30 || rpm < 1100 || load == null || load < 10 || load > 85)) return changed;
  if (Math.abs(s.rpm.t - s.spd.t) > 2000) return changed;
  if (!idle && Math.abs(s.rpm.t - s.load.t) > 10000) return changed;
  const point: Point = {
    at: now,
    bin: idle ? 'idle' : [Math.floor(speed / 10), Math.floor(rpm / 400), Math.floor(load! / 15)].join('/'),
  };
  for (const k of metrics) {
    // Do not reuse a reading from another engine regime.
    const v = val(k, 5000);
    if (v != null && Math.abs(s[k].t - s.rpm.t) > 4500) continue;
    if (v == null || s[k].t <= (c.seen[k] || 0)) continue;
    c.seen[k] = s[k].t;
    if (k === 'rpm' && !idle) continue;
    if (k === 'fuelRate' && v <= 0) continue;
    point[k] = k === 'fuelRate' && !idle ? (v * 100) / speed : v;
  }
  if (Object.keys(point).length <= 2) return changed;
  c.after.rows.push(point);
  if (c.after.rows.length > 360) c.after.rows.shift();
  return true;
}
function median(v: number[]) {
  const a = [...v].sort((a, b) => a - b),
    i = Math.floor(a.length / 2);
  return (a[i] + a[a.length - 1 - i]) / 2;
}
function summary(k: Metric, a: number[]) {
  const m = median(a);
  return k === 'rpm' ? median(a.map((x) => Math.abs(x - m))) : m;
}
export function compare(c: Check) {
  const result: { metric: Metric; bin: string; from: number; to: number; repeat: boolean; count: number }[] = [];
  if (!c.mark) return result;
  const group = (w: WindowData) => {
    const g = new Map<string, Point[]>();
    for (const p of w.rows) {
      if (!g.has(p.bin)) g.set(p.bin, []);
      g.get(p.bin)!.push(p);
    }
    return g;
  };
  const a = group(c.before),
    b = group(c.after);
  for (const metric of metrics) {
    for (const idle of [true, false]) {
      let best: (typeof result)[number] | undefined;
      for (const [bin, rows] of a) {
        if ((bin === 'idle') !== idle || !b.has(bin)) continue;
        const values = (r: Point[]) =>
          r.map((p) => p[metric]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        const x = values(rows),
          y = values(b.get(bin)!),
          count = Math.min(x.length, y.length);
        if (count < 12 || y.length < 24 || (best && best.count >= count)) continue;
        const from = summary(metric, x),
          to = summary(metric, y),
          mid = Math.floor(y.length / 2);
        const limit = {
          rpm: 20,
          stft: 5,
          ltft: 5,
          adv: 5,
          knockRetard: 3,
          fuelRate: Math.max(idle ? 0.15 : 1, from * 0.2),
        }[metric];
        const repeat = [y.slice(0, mid), y.slice(mid)].every(
          (v) => (summary(metric, v) - from) * Math.sign(to - from) >= limit,
        );
        best = { metric, bin, from, to, repeat, count };
      }
      if (best) result.push(best);
    }
  }
  return result;
}
