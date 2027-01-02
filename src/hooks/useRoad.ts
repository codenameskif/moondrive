import { isHostForeground } from './useHostForeground';
import { createContext } from 'react';
export const RoadContext = createContext({
  recording: false,
  progress: '',
  blocked: false,
  usbGps: false,
  usbTyres: 0,
  ports: {} as Record<string, string>,
});
import { useEffect, useRef, useState } from 'react';
import { appendTrack,buildTrail, locate, BOX, TRACE, read, write, Recorder, type Incident } from '../utils/road';
import { type GpsTrackPoint as Point, haversineMeters } from '../utils/gpsTrack';
import type { CarTelemetry, GpsReading, LauncherSettings } from '../types/launcher';
import { usableFix } from '../navigation/position';
import { getNativeBridge } from '../utils/nativeBridge';
import { t } from '../utils/i18n';
import { formatDistanceValue } from '../utils/units';

type Options = {
  profile: LauncherSettings;
  gps: GpsReading;
  car: CarTelemetry;
  speed: number | null;
  values: Record<string, number | null>;
  codes: string[] | null;
  simulate: boolean;
  action: (id: string) => void;
};
export const roadCommand = (detail: string) => window.dispatchEvent(new CustomEvent('md-road', { detail }));
export function useRoad(options: Options) {
  const current = useRef(options);
  current.current = options;
  const [notice, show] = useState('');
  const [recording, setRecording] = useState(false);
  const [trail, setTrail] = useState<ReturnType<typeof buildTrail>>();
  const [progress, setProgress] = useState('');
  const wheel = JSON.stringify(options.profile.wheel ?? {});
  useEffect(() => {
    const bind = () => getNativeBridge()?.wheelKeys?.(wheel, false);
    bind();
    window.addEventListener('pageshow', bind);
    return () => window.removeEventListener('pageshow', bind);
  }, [wheel]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => show(''), 5000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    let box = new Recorder(),
      lastSave = 0,
      armed = false;
    const save = () => {
      const e = box.event;
      if (!e) return;
      const past = read<Incident[]>(BOX, []).filter((x) => x?.at !== e.at);
      if (!write(BOX, [e, ...past].slice(0, 6))) show(t('Недостаточно места для записи'));
      lastSave = Date.now();
    };
    function sample(manual = false) {
      const { car, profile, speed, gps, values, codes, simulate } = current.current;
      if (!profile.recorder || simulate || !isHostForeground()) {
        if (manual) show(t('Запись выключена или включена симуляция'));
        if (armed) {
          save();
          box = new Recorder();
          armed = false;
        }
        return;
      }
      armed = true;
      const at = Date.now();
      if (box.event && at > box.event.until) save();
      const event = box.push(
        {
          at,
          speed,
          codes,
          coolant: car.coolantTempC,
          voltage: car.voltage12v,
          rpm: car.rpm,
          fuel: car.fuelLevelPct,
          tyres: car.tiresBar,
          outside: car.outsideTempC,
          gear: car.gear,
          gps: usableFix(gps) ? [gps.latitude, gps.longitude, gps.headingDeg, gps.accuracyM] : null,
          obd: Object.fromEntries(
            Object.entries(values)
              .filter(([, v]) => Number.isFinite(v))
              .slice(0, 40),
          ),
        },
        manual,
      );
      if (event && (manual || event.at === at || at - lastSave >= 5000)) {
        save();
        if (event.at === at || manual) show(t('Событие записано'));
      }
    }
    function command(e: Event) {
      const key = (e as CustomEvent<string>).detail;
      if (key === 'record') sample(true);
      if (key === 'clear') {
        box = new Recorder();
        localStorage.removeItem(BOX);
      }
      if (key === 'capture') {
        setRecording(true);
        setTrail(undefined);
        setProgress('');
      }
      if (key === 'pause') setRecording(false);
      if (key === 'end-guidance') {
        setTrail(undefined);
        setProgress('');
      }
      if (key === 'stop') {
        setRecording(false);
        setTrail(undefined);
        setProgress('');
      }
      if (key === 'back') {
        const points = read<Point[]>(TRACE, []);
        if (points.length < 2 || current.current.simulate) {
          show(t('Нет трека или включена симуляция'));
          return;
        }
        setRecording(false);
        setTrail(buildTrail(points));
        setProgress(t('Ожидание GPS'));
        current.current.action('map');
      }
    }
    function wheelEvent(e: Event) {
      const id = current.current.profile.wheel?.[(e as CustomEvent<string>).detail];
      if (id === 'record') sample(true);
      else if (id) current.current.action(id);
    }
    const tick = setInterval(() => sample(), 1000);
    window.addEventListener('md-road', command);
    window.addEventListener('md-wheel', wheelEvent);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      clearInterval(tick);
      save();
      window.removeEventListener('md-road', command);
      window.removeEventListener('md-wheel', wheelEvent);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', save);
    };
  }, []);
  useEffect(() => {
    if (!recording && !trail) return;
    const points = recording ? read<Point[]>(TRACE, []) : [];
    let index: number | undefined,
      last = 0;
    let committed=points.length;
    let cancelled = false;
    const discard = () => {
      cancelled = true;
    };
    window.addEventListener('md-discard-track', discard);
    const flush = () => {
      if(cancelled || !recording || points.length===committed)return;
      if(appendTrack(points,committed))committed=points.length;
      else {
        show(t('Недостаточно места для записи'));
        setRecording(false);
      }
    };
    const tick = setInterval(() => {
      const { gps, simulate, speed, profile } = current.current;
      if (simulate || !isHostForeground() || !usableFix(gps) || (gps.accuracyM ?? 0) > 60) {
        if (trail) setProgress(t('Ожидание GPS'));
        return;
      }
      const lat = gps.latitude!,
        lng = gps.longitude!,
        now = Date.now();
      if (recording) {
        const prev = points[points.length - 1];
        if (prev) {
          const d = haversineMeters(lat, lng, prev.lat, prev.lng);
          if (d > 500 || points.length >= 10000) {
            show(t('Запись трека остановлена'));
            setRecording(false);
            return;
          }
          if (d < Math.max(8, gps.accuracyM ?? 0)) return;
        }
        points.push({ lat, lng, timestamp: now, speedKmh: speed ?? 0 });
        if (now - last >= 15000) {
          flush();
          last = now;
        }
      }
      if (trail) {
        const hit = locate(trail, lat, lng, index);
        index = hit.index;
        const dist = (m: number) =>
          formatDistanceValue(
            m / 1000,
            profile.vehicleSettings.distanceUnit,
            profile.vehicleSettings.speedUnit,
            profile.systemSettings.language,
            2,
          );
        if (hit.left < 25 && hit.distance < 25) {
          show(t('Начало трека достигнуто'));
          setTrail(undefined);
          setProgress('');
          return;
        }
        const off = hit.distance > Math.max(50, (gps.accuracyM ?? 0) * 2);
        const target = off ? hit.target : trail.path[Math.min(index + 2, trail.path.length - 1)];
        const angle =
          ((Math.atan2((target.lng - lng) * Math.cos((lat * Math.PI) / 180), target.lat - lat) * 180) / Math.PI +
            360) %
          360;
        setProgress(
          (off ? t('До следа') : t('До начала')) +
            ' ' +
            dist(off ? hit.distance : hit.left) +
            ' · ' +
            Math.round(angle) +
            '°',
        );
      }
    }, 1000);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('md-discard-track', discard);
      clearInterval(tick);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      flush();
    };
  }, [recording, trail]);
  return { notice, show, progress, recording, path: trail?.path };
}
