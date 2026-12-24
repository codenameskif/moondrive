import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_CENTER_KK, DEFAULT_CENTER_RU } from '../components/map/mapViewHelpers';
import type { CanBusStatus, GpsReading, LanguageCode } from '../types/launcher';
import {
  buildRouteCumulativeDistances,
  computeSegmentBearingDeg,
  interpolatePointOnRoute,
  loadActiveRouteDestination,
} from '../utils/mapNavigation';

const DEMO_TICK_MS = 500;
const FALLBACK_LOOP_SPEED_KMH = 46;
const LOOP_RADIUS_DEG_LAT = 0.0042; // ~465 m radius (~2.9 km city loop)
const LOOP_PERIOD_SEC = 180;

export function advanceDemoRouteProgress(
  currentProgressM: number,
  totalMeters: number,
  speedKmh: number | null | undefined,
  dtSec: number,
): number {
  if (!Number.isFinite(totalMeters) || totalMeters <= 0) return 0;
  const effectiveSpeedKmh =
    typeof speedKmh === 'number' && Number.isFinite(speedKmh) && speedKmh > 2
      ? speedKmh
      : FALLBACK_LOOP_SPEED_KMH;
  const deltaM = (effectiveSpeedKmh / 3.6) * Math.max(0, dtSec);
  const next = currentProgressM + deltaM;
  return next >= totalMeters ? next % totalMeters : next;
}

export function computeLoopDemoGps(
  elapsedSec: number,
  anchorLat: number,
  anchorLon: number,
  speedKmh: number | null | undefined,
): GpsReading {
  const effectiveSpeedKmh =
    typeof speedKmh === 'number' && Number.isFinite(speedKmh) && speedKmh >= 0
      ? Math.round(speedKmh)
      : FALLBACK_LOOP_SPEED_KMH;
  const omega = (2 * Math.PI) / LOOP_PERIOD_SEC;
  const theta = elapsedSec * omega;
  const cosLat = Math.max(0.25, Math.cos((anchorLat * Math.PI) / 180));
  const rx = LOOP_RADIUS_DEG_LAT / cosLat;
  const ry = LOOP_RADIUS_DEG_LAT;

  // Rounded-diamond city loop so heading changes smoothly along straightaways and corners
  const lat = anchorLat + ry * Math.sin(theta) + ry * 0.14 * Math.sin(2 * theta);
  const lon = anchorLon + rx * Math.cos(theta);

  const nextTheta = theta + 0.03;
  const nextLat = anchorLat + ry * Math.sin(nextTheta) + ry * 0.14 * Math.sin(2 * nextTheta);
  const nextLon = anchorLon + rx * Math.cos(nextTheta);

  const headingDeg = Math.round(computeSegmentBearingDeg(lat, lon, nextLat, nextLon));

  return {
    available: true,
    latitude: Number(lat.toFixed(5)),
    longitude: Number(lon.toFixed(5)),
    headingDeg,
    altitudeM: 342,
    speedKmh: effectiveSpeedKmh,
    accuracyM: 4,
    satellites: 12,
    error: null,
  };
}

interface UseDemoTripOptions {
  canStatus: CanBusStatus;
  telemetrySpeedKmh: number | null;
  language: LanguageCode;
  realGps: GpsReading;
  startDemoObd: () => Promise<void>;
  disconnectCan: () => Promise<void>;
}

export function useDemoTrip({
  canStatus,
  telemetrySpeedKmh,
  language,
  realGps,
  startDemoObd,
  disconnectCan,
}: UseDemoTripOptions) {
  const [demoTripActive, setDemoTripActive] = useState(false);
  const [demoGps, setDemoGps] = useState<GpsReading | null>(null);

  const routeProgressRef = useRef<number>(0);
  const lastRouteKeyRef = useRef<string>('');
  const loopElapsedRef = useRef<number>(0);
  const speedRef = useRef<number | null>(telemetrySpeedKmh);
  speedRef.current = telemetrySpeedKmh;

  const anchorRef = useRef<{ lat: number; lng: number }>({
    lat: DEFAULT_CENTER_RU.lat,
    lng: DEFAULT_CENTER_RU.lng,
  });

  const demoObdStartedRef = useRef<boolean>(false);

  const stopDemoTrip = useCallback(async () => {
    setDemoTripActive(false);
    setDemoGps(null);
    routeProgressRef.current = 0;
    loopElapsedRef.current = 0;
    demoObdStartedRef.current = false;
    if (canStatus.source === 'demo-emu') {
      await disconnectCan();
    }
  }, [canStatus.source, disconnectCan]);

  const startDemoTrip = useCallback(async () => {
    const hasRealFix =
      realGps.available &&
      typeof realGps.latitude === 'number' &&
      typeof realGps.longitude === 'number';
    anchorRef.current = hasRealFix
      ? { lat: realGps.latitude as number, lng: realGps.longitude as number }
      : language === 'kk'
        ? { ...DEFAULT_CENTER_KK }
        : { ...DEFAULT_CENTER_RU };

    routeProgressRef.current = 0;
    loopElapsedRef.current = 0;
    lastRouteKeyRef.current = '';
    demoObdStartedRef.current = canStatus.source === 'demo-emu';
    setDemoTripActive(true);

    if (canStatus.source !== 'demo-emu') {
      await startDemoObd();
    }
  }, [canStatus.source, language, realGps.available, realGps.latitude, realGps.longitude, startDemoObd]);

  const toggleDemoTrip = useCallback(async () => {
    if (demoTripActive) {
      await stopDemoTrip();
    } else {
      await startDemoTrip();
    }
  }, [demoTripActive, startDemoTrip, stopDemoTrip]);

  // If user manually stops demo OBD elsewhere, stop simulated GPS trip cleanly too
  useEffect(() => {
    if (!demoTripActive) return;
    if (canStatus.source === 'demo-emu') {
      demoObdStartedRef.current = true;
      return;
    }
    if (demoObdStartedRef.current) {
      setDemoTripActive(false);
      setDemoGps(null);
      demoObdStartedRef.current = false;
    }
  }, [canStatus.source, demoTripActive]);

  useEffect(() => {
    if (!demoTripActive) return;

    const tick = () => {
      const dtSec = DEMO_TICK_MS / 1000;
      const spd = speedRef.current;
      const persisted = loadActiveRouteDestination();
      const coords = persisted?.route?.coords;

      if (coords && coords.length >= 2) {
        const routeKey = `${persisted.destination.lat.toFixed(5)},${persisted.destination.lng.toFixed(5)}:${coords.length}`;
        if (lastRouteKeyRef.current !== routeKey) {
          lastRouteKeyRef.current = routeKey;
          routeProgressRef.current = 0;
        }
        const cumDist = buildRouteCumulativeDistances(coords);
        const totalM = cumDist[cumDist.length - 1] ?? 0;
        if (totalM > 1) {
          routeProgressRef.current = advanceDemoRouteProgress(
            routeProgressRef.current,
            totalM,
            spd,
            dtSec,
          );
          const pos = interpolatePointOnRoute(coords, cumDist, routeProgressRef.current);
          const ahead = interpolatePointOnRoute(
            coords,
            cumDist,
            Math.min(totalM, routeProgressRef.current + 18),
          );
          const hasAhead = Math.abs(ahead[0] - pos[0]) > 1e-6 || Math.abs(ahead[1] - pos[1]) > 1e-6;
          const behind = interpolatePointOnRoute(
            coords,
            cumDist,
            Math.max(0, routeProgressRef.current - 18),
          );
          const headingDeg = hasAhead
            ? Math.round(computeSegmentBearingDeg(pos[0], pos[1], ahead[0], ahead[1]))
            : Math.round(computeSegmentBearingDeg(behind[0], behind[1], pos[0], pos[1]));

          setDemoGps({
            available: true,
            latitude: Number(pos[0].toFixed(5)),
            longitude: Number(pos[1].toFixed(5)),
            headingDeg,
            altitudeM: 345,
            speedKmh:
              typeof spd === 'number' && Number.isFinite(spd)
                ? Math.round(spd)
                : FALLBACK_LOOP_SPEED_KMH,
            accuracyM: 4,
            satellites: 12,
            error: null,
          });
          return;
        }
      }

      loopElapsedRef.current += dtSec;
      setDemoGps(
        computeLoopDemoGps(
          loopElapsedRef.current,
          anchorRef.current.lat,
          anchorRef.current.lng,
          spd,
        ),
      );
    };

    tick();
    const timer = window.setInterval(tick, DEMO_TICK_MS);
    return () => window.clearInterval(timer);
  }, [demoTripActive]);

  return {
    demoTripActive,
    demoGps,
    startDemoTrip,
    stopDemoTrip,
    toggleDemoTrip,
  };
}
