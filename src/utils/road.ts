import { haversineMeters, type GpsTrackPoint as Point } from './gpsTrack';
import { getNativeBridge } from './nativeBridge';
import { t } from './i18n';
export const BOX = 'moondrive:road:events',
  TRACE = 'moondrive:road:trace';
export function read<T>(key: string, fallback: T): T {
  try {
    let v = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (key === TRACE && v?.format === 'chunks') {
      const count = v.count;
      if (!Number.isInteger(count) || count < 1 || count > 10000) return fallback;
      const list: Point[] = [];
      for (let i = 0; i < Math.ceil(count / PART); i++) {
        const part = JSON.parse(localStorage.getItem(partKey(i)) ?? 'null');
        const length = Math.min(PART, count - list.length);
        if (!Array.isArray(part) || part.length < length || part.length > PART) return fallback;
        list.push(...part.slice(0, length));
      }
      v = list;
    }
    if (!Array.isArray(v)) return fallback;
    if (
      key === TRACE &&
      (v.length > 20000 ||
        !v.every(
          (p) =>
            p &&
            Number.isFinite(p.lat) &&
            Number.isFinite(p.lng) &&
            Math.abs(p.lat) <= 90 &&
            Math.abs(p.lng) <= 180,
        ))
    )
      return fallback;
    if (
      key === BOX &&
      !v.every(
        (e) =>
          e &&
          Number.isFinite(e.at) &&
          Array.isArray(e.reasons) &&
          Array.isArray(e.rows) &&
          e.rows.every((r: unknown) => r && typeof r === 'object'),
      )
    )
      return fallback;
    return v as T;
  } catch {
    return fallback;
  }
}
export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    if (key === TRACE) clearTrackParts();
    return true;
  } catch {
    return false;
  }
}
export function exportRoad(name: string, data: string) {
  const b = getNativeBridge();
  if (b?.saveDiagnosticFile) {
    const result = b.saveDiagnosticFile(name, data);
    const res = typeof result === 'string' ? JSON.parse(result) : result;
    if (res?.status !== 'success') throw Error();
    return res.message as string;
  }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return t('Файл передан браузеру');
}
export function toGPX(points: Point[]) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MoonDrive" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>\n' +
    points.map((p) => '<trkpt lat="' + p.lat + '" lon="' + p.lng + '"/>').join('\n') +
    '\n</trkseg></trk></gpx>'
  );
}
export function parseGPX(xml: string): Point[][] {
  if (xml.length > 4000000 || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.documentElement.localName !== 'gpx' || doc.querySelector('parsererror')) throw Error();
  const groups = Array.from(doc.getElementsByTagNameNS('*', 'trkseg'));
  if (!groups.length) groups.push(...Array.from(doc.getElementsByTagNameNS('*', 'rte')));
  let count = 0;
  const tracks = groups
    .map((group) =>
      Array.from(group.children)
        .filter((e) => e.localName === (group.localName === 'rte' ? 'rtept' : 'trkpt'))
        .map((e) => {
          const num = (key: string) => {
            const v = e.getAttribute(key)?.trim();
            if (!v || !/^[-+]?\d+(\.\d+)?$/.test(v)) throw Error();
            return Number(v);
          };
          const lat = num('lat'),
            lng = num('lon');
          if (++count > 20000 || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw Error();
          return { lat, lng, speedKmh: 0, timestamp: Date.now() };
        }),
    )
    .filter((g) => g.length > 1);
  if (!tracks.length) throw Error();
  return tracks;
}
export function buildTrail(points: Point[]) {
  const path = points.slice().reverse(),
    remaining = path.map(() => 0);
  for (let i = path.length - 2; i >= 0; i--) {
    const a = path[i],
      b = path[i + 1];
    remaining[i] = remaining[i + 1] + haversineMeters(a.lat, a.lng, b.lat, b.lng);
  }
  return { path, remaining };
}
// Project on segments, avoiding jumps to later branches of a loop.
export function locate(trail: ReturnType<typeof buildTrail>, lat: number, lng: number, previous?: number) {
  const { path, remaining } = trail;
  let best = Infinity,
    index = 0,
    left = 0,
    target = path[0];
  const scale = 111195 * Math.cos((lat * Math.PI) / 180);
  const xy = (p: Point) => [(((p.lng - lng + 540) % 360) - 180) * scale, (p.lat - lat) * 111195];
  function scan(start: number, end: number) {
    for (let i = start; i < end; i++) {
      const [x, y] = xy(path[i]),
        [u, v] = xy(path[i + 1]),
        dx = u - x,
        dy = v - y;
      const part = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x + part * dx, y + part * dy);
      if (d >= best) continue;
      best = d;
      index = i;
      left = remaining[i] + part * (remaining[i + 1] - remaining[i]);
      target = {
        ...path[i],
        lat: lat + (y + part * dy) / 111195,
        lng: scale > 0.001 ? lng + (x + part * dx) / scale : lng,
      };
    }
  }
  if (previous != null) scan(Math.max(0, previous - 5), Math.min(path.length - 1, previous + 35));
  if (best > 75) scan(0, path.length - 1);
  return { index, left, distance: best, target };
}
export type Sample = {
  at: number;
  speed: number | null;
  coolant: number | null;
  voltage: number | null;
  codes: string[] | null;
  [key: string]: unknown;
};
export type Incident = { at: number; until: number; reasons: string[]; rows: Sample[] };
export function detect(a: Sample | undefined, b: Sample) {
  const out: string[] = [];
  if (b.codes?.some((c) => !a?.codes?.includes(c))) out.push('DTC');
  if (b.coolant != null && b.coolant >= 110 && (a?.coolant ?? 0) < 110) out.push('TEMP');
  if (b.voltage != null && b.voltage > 0 && b.voltage < 11 && (a?.voltage ?? 12) >= 11) out.push('VOLT');
  if (
    a &&
    b.at - a.at >= 500 &&
    b.at - a.at <= 1800 &&
    a.speed != null &&
    b.speed != null &&
    a.speed >= 25 &&
    ((a.speed - b.speed) * 1000) / (b.at - a.at) >= 16
  )
    out.push('BRAKE');
  return out;
}
export class Recorder {
  ring: Sample[] = [];
  event?: Incident;
  last?: Sample;
  push(row: Sample, manual = false) {
    if (this.event && row.at > this.event.until) this.event = undefined;
    const reasons = manual ? ['MANUAL'] : detect(this.last, row);
    this.last = row;
    this.ring = this.ring.filter((r) => r.at >= row.at - 60000).slice(-60);
    if (reasons.length) {
      if (!this.event)
        this.event = { at: row.at, until: row.at + 30000, reasons: [], rows: this.ring.slice() };
      this.event.reasons = Array.from(new Set([...this.event.reasons, ...reasons]));
    }
    this.ring.push(row);
    if (this.event && this.event.rows.length < 96) this.event.rows.push(row);
    return this.event;
  }
}
export function csv(e: Incident) {
  const keys = Object.keys(e.rows[0]);
  return [
    keys.join(','),
    ...e.rows.map((row) =>
      keys
        .map((k) => {
          const v = row[k];
          if (v == null) return '';
          if (typeof v === 'number') return String(v);
          return '"' + JSON.stringify(v).replace(/"/g, '""') + '"';
        })
        .join(','),
    ),
  ].join('\r\n');
}

// Publish the new length only after all touched parts have been written.
// An interrupted append leaves the previously committed prefix readable.
const PART = 256;
const partKey = (i: number) => TRACE + ':part:' + i;
export function clearTrackParts() {
  for (let i = 0; i < Math.ceil(10000 / PART); i++) {
    try {
      localStorage.removeItem(partKey(i));
    } catch {
      break;
    }
  }
}
export function appendTrack(points: Point[], committed: number): boolean {
  if (points.length === committed) return true;
  if (!points.length || points.length > 10000 || committed < 0 || committed > points.length) return false;
  try {
    const prior = JSON.parse(localStorage.getItem(TRACE) ?? 'null');
    const start = prior?.format === 'chunks' && prior.count === committed ? Math.floor(committed / PART) : 0;
    for (let i = start; i * PART < points.length; i++) {
      localStorage.setItem(partKey(i), JSON.stringify(points.slice(i * PART, (i + 1) * PART)));
    }
    localStorage.setItem(TRACE, JSON.stringify({ format: 'chunks', count: points.length }));
    return true;
  } catch {
    return false;
  }
}
