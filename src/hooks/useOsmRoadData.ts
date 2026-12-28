import { useEffect, useMemo, useRef, useState } from 'react';
import type { GpsReading, OsmRoadMatch } from '../types/launcher';
import {
  fetchAndCacheOsmTile,
  getCachedOsmTile,
  getOsmCacheStats,
  getRelevantTileKeys,
  haversineDistanceMeters,
  matchRoadAndHazards,
  type OsmCacheStats,
  type OsmRoadTile,
} from '../utils/osmRoadData';
import { playRoadHazardOnce } from '../utils/soundAlert';

const EMPTY_ROAD_MATCH: OsmRoadMatch = {
  streetName: null,
  speedLimitKmh: null,
  lastKnownSpeedLimitKmh: null,
  highwayClass: null,
  inTunnel: false,
  upcomingHazard: null,
  tileCached: false,
};

const LAST_LIMIT_MAX_AGE_MS = 3 * 60 * 1000;
const LAST_LIMIT_MAX_DIST_M = 1500;

export interface UseOsmRoadDataOptions {
  gps: GpsReading;
  speedKmh: number | null;
  enabled: boolean;
  online: boolean;
  hazardAlertsEnabled: boolean;
  soundEnabled?: boolean;
}

export interface UseOsmRoadDataResult {
  roadInfo: OsmRoadMatch;
  cacheStats: OsmCacheStats;
  fetching: boolean;
}

export function useOsmRoadData({
  gps,
  speedKmh,
  enabled,
  online,
  hazardAlertsEnabled,
  soundEnabled = true,
}: UseOsmRoadDataOptions): UseOsmRoadDataResult {
  const [cacheRevision, setCacheRevision] = useState(0);
  const [fetchingCount, setFetchingCount] = useState(0);
  const announcedHazardsRef = useRef<Map<string, number>>(new Map());
  const lastReliableHeadingRef = useRef<{
    headingDeg: number;
    lat: number;
    lon: number;
    at: number;
  } | null>(null);
  const lastKnownLimitRef = useRef<{
    limitKmh: number;
    streetName: string | null;
    lat: number;
    lon: number;
    at: number;
  } | null>(null);

  const lat = gps.latitude;
  const lon = gps.longitude;
  const headingDeg = gps.headingDeg;
  const hasFix =
    enabled &&
    gps.available && (gps.accuracyM === null || gps.accuracyM <= 65) &&
    lat !== null &&
    lon !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001);

  if (!enabled) {
    lastReliableHeadingRef.current = null;
    lastKnownLimitRef.current = null;
  }

  let matchHeading = headingDeg;
  let forceHeadingReliable = false;
  if (hasFix && lat !== null && lon !== null) {
    const movingFastEnough = speedKmh === null || speedKmh >= 6;
    if (headingDeg !== null && Number.isFinite(headingDeg) && movingFastEnough) {
      lastReliableHeadingRef.current = { headingDeg, lat, lon, at: Date.now() };
    } else if (lastReliableHeadingRef.current) {
      const held = lastReliableHeadingRef.current;
      const ageOk = Date.now() - held.at <= 5 * 60 * 1000;
      const distOk = haversineDistanceMeters(lat, lon, held.lat, held.lon) <= 60;
      if (ageOk && distOk) {
        matchHeading = held.headingDeg;
        forceHeadingReliable = true;
      } else {
        lastReliableHeadingRef.current = null;
      }
    }
  }

  useEffect(() => {
    const onCacheChange = () => setCacheRevision((v) => v + 1);
    window.addEventListener('moondrive:osm-cache-updated', onCacheChange);
    return () => window.removeEventListener('moondrive:osm-cache-updated', onCacheChange);
  }, []);

  const tileKeys = useMemo(() => {
    if (!hasFix || lat === null || lon === null) return [] as string[];
    return getRelevantTileKeys(lat, lon, matchHeading);
  }, [hasFix, lat, lon, matchHeading]);

  const tileKeysSignature = tileKeys.join('|');

  useEffect(() => {
    if (!hasFix || !online || tileKeys.length === 0) {
      setFetchingCount(0);
      return;
    }

    const missing = tileKeys.filter((k) => !getCachedOsmTile(k));
    setFetchingCount(missing.length);
    if (missing.length === 0) return;

    let cancelled = false;

    Promise.all(
      missing.map((key) =>
        fetchAndCacheOsmTile(key).finally(() => {
          if (!cancelled) {
            setFetchingCount((c) => Math.max(0, c - 1));
          }
        }),
      ),
    ).then((results) => {
      if (!cancelled && results.some(Boolean)) {
        setCacheRevision((v) => v + 1);
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasFix, online, tileKeysSignature]);

  const rawRoadInfo = useMemo<OsmRoadMatch>(() => {
    if (!hasFix || lat === null || lon === null) return EMPTY_ROAD_MATCH;
    const loadedTiles: OsmRoadTile[] = [];
    for (const k of tileKeys) {
      const tile = getCachedOsmTile(k);
      if (tile) loadedTiles.push(tile);
    }
    return matchRoadAndHazards(
      lat,
      lon,
      matchHeading,
      speedKmh,
      loadedTiles,
      forceHeadingReliable,
    );
    // cacheRevision ensures re-match when background tile completes or cache is cleared
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasFix, lat, lon, matchHeading, speedKmh, forceHeadingReliable, tileKeysSignature, cacheRevision]);

  const roadInfo = useMemo<OsmRoadMatch>(() => {
    if (!hasFix || lat === null || lon === null) {
      return EMPTY_ROAD_MATCH;
    }

    const nowTs = Date.now();
    if (rawRoadInfo.speedLimitKmh !== null) {
      lastKnownLimitRef.current = {
        limitKmh: rawRoadInfo.speedLimitKmh,
        streetName: rawRoadInfo.streetName,
        lat,
        lon,
        at: nowTs,
      };
      return {
        ...rawRoadInfo,
        lastKnownSpeedLimitKmh: rawRoadInfo.speedLimitKmh,
      };
    }

    let fallbackLastKnown: number | null = null;
    const prev = lastKnownLimitRef.current;
    if (prev) {
      const withinAge = nowTs - prev.at <= LAST_LIMIT_MAX_AGE_MS;
      const withinDist = haversineDistanceMeters(lat, lon, prev.lat, prev.lon) <= LAST_LIMIT_MAX_DIST_M;
      const sameOrUnnamedStreet =
        !rawRoadInfo.streetName ||
        !prev.streetName ||
        rawRoadInfo.streetName === prev.streetName;
      if (withinAge && withinDist && sameOrUnnamedStreet) {
        fallbackLastKnown = prev.limitKmh;
      } else {
        lastKnownLimitRef.current = null;
      }
    }

    return {
      ...rawRoadInfo,
      lastKnownSpeedLimitKmh: fallbackLastKnown,
    };
  }, [hasFix, lat, lon, rawRoadInfo]);

  const cacheStats = useMemo<OsmCacheStats>(() => {
    void cacheRevision;
    return getOsmCacheStats();
  }, [cacheRevision]);

  useEffect(() => {
    if (!enabled || !hazardAlertsEnabled || !soundEnabled || !roadInfo.upcomingHazard) return;
    const hz = roadInfo.upcomingHazard;
    const triggerDist = hz.kind === 'tunnel' ? 240 : 450;
    if (hz.distanceM > triggerDist) return;
    if (speedKmh !== null && speedKmh < 8) return;

    const now = Date.now();
    const lastBeepAt = announcedHazardsRef.current.get(hz.id) ?? 0;
    if (now - lastBeepAt < 90_000) return;

    announcedHazardsRef.current.set(hz.id, now);
    if (announcedHazardsRef.current.size > 40) {
      const oldestKey = announcedHazardsRef.current.keys().next().value;
      if (oldestKey) announcedHazardsRef.current.delete(oldestKey);
    }
    playRoadHazardOnce(hz.id);
  }, [enabled, hazardAlertsEnabled, soundEnabled, roadInfo.upcomingHazard, speedKmh]);

  return {
    roadInfo,
    cacheStats,
    fetching: fetchingCount > 0,
  };
}
