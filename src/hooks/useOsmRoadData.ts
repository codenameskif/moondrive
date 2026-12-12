import { useEffect, useMemo, useRef, useState } from 'react';
import type { GpsReading, OsmRoadMatch } from '../types/launcher';
import {
  fetchAndCacheOsmTile,
  getCachedOsmTile,
  getOsmCacheStats,
  getRelevantTileKeys,
  matchRoadAndHazards,
  type OsmCacheStats,
  type OsmRoadTile,
} from '../utils/osmRoadData';
import { playHazardAlertBeep } from '../utils/soundAlert';

const EMPTY_ROAD_MATCH: OsmRoadMatch = {
  streetName: null,
  speedLimitKmh: null,
  highwayClass: null,
  inTunnel: false,
  upcomingHazard: null,
  tileCached: false,
};

export interface UseOsmRoadDataOptions {
  gps: GpsReading;
  speedKmh: number | null;
  enabled: boolean;
  online: boolean;
  hazardAlertsEnabled: boolean;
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
}: UseOsmRoadDataOptions): UseOsmRoadDataResult {
  const [cacheRevision, setCacheRevision] = useState(0);
  const [fetchingCount, setFetchingCount] = useState(0);
  const announcedHazardsRef = useRef<Map<string, number>>(new Map());

  const lat = gps.latitude;
  const lon = gps.longitude;
  const headingDeg = gps.headingDeg;
  const hasFix =
    enabled &&
    gps.available &&
    lat !== null &&
    lon !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001);

  useEffect(() => {
    const onCacheChange = () => setCacheRevision((v) => v + 1);
    window.addEventListener('moondrive:osm-cache-updated', onCacheChange);
    return () => window.removeEventListener('moondrive:osm-cache-updated', onCacheChange);
  }, []);

  const tileKeys = useMemo(() => {
    if (!hasFix || lat === null || lon === null) return [] as string[];
    return getRelevantTileKeys(lat, lon, headingDeg);
  }, [hasFix, lat, lon, headingDeg]);

  const tileKeysSignature = tileKeys.join('|');

  useEffect(() => {
    if (!hasFix || !online || tileKeys.length === 0) return;

    const missing = tileKeys.filter((k) => !getCachedOsmTile(k));
    if (missing.length === 0) return;

    let cancelled = false;
    setFetchingCount((c) => c + missing.length);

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

  const roadInfo = useMemo<OsmRoadMatch>(() => {
    if (!hasFix || lat === null || lon === null) return EMPTY_ROAD_MATCH;
    const loadedTiles: OsmRoadTile[] = [];
    for (const k of tileKeys) {
      const tile = getCachedOsmTile(k);
      if (tile) loadedTiles.push(tile);
    }
    return matchRoadAndHazards(lat, lon, headingDeg, speedKmh, loadedTiles);
    // cacheRevision ensures re-match when background tile completes or cache is cleared
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasFix, lat, lon, headingDeg, speedKmh, tileKeysSignature, cacheRevision]);

  const cacheStats = useMemo<OsmCacheStats>(() => {
    void cacheRevision;
    return getOsmCacheStats();
  }, [cacheRevision]);

  useEffect(() => {
    if (!enabled || !hazardAlertsEnabled || !roadInfo.upcomingHazard) return;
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
    playHazardAlertBeep();
  }, [enabled, hazardAlertsEnabled, roadInfo.upcomingHazard, speedKmh]);

  return {
    roadInfo,
    cacheStats,
    fetching: fetchingCount > 0,
  };
}
