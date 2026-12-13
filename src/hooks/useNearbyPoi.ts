import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GpsReading, OsmNearbyPoi, OsmPoiKind } from '../types/launcher';
import {
  fetchNearbyOsmPois,
  getCachedOsmPoiCell,
  rankNearbyPois,
  type OsmRawPoi,
} from '../utils/osmPoiSearch';

export interface UseNearbyPoiOptions {
  gps: GpsReading;
  enabled: boolean;
  online: boolean;
  autoTrigger: boolean;
}

export interface UseNearbyPoiResult {
  hasGpsFix: boolean;
  loading: boolean;
  error: boolean;
  fuelPois: OsmNearbyPoi[];
  repairPois: OsmNearbyPoi[];
  restPois: OsmNearbyPoi[];
  refreshPois: (force?: boolean) => void;
  getPoisByKind: (kind: OsmPoiKind) => OsmNearbyPoi[];
}

export function useNearbyPoi({
  gps,
  enabled,
  online,
  autoTrigger,
}: UseNearbyPoiOptions): UseNearbyPoiResult {
  const lat = gps.latitude;
  const lon = gps.longitude;
  const hasGpsFix =
    gps.available &&
    lat !== null &&
    lon !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001);

  const [rawItems, setRawItems] = useState<OsmRawPoi[]>(() => {
    if (!hasGpsFix || lat === null || lon === null) return [];
    return getCachedOsmPoiCell(lat, lon)?.items ?? [];
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);

  const loadPois = useCallback(
    (force: boolean = false) => {
      if (!enabled || !hasGpsFix || lat === null || lon === null) return;
      const cached = !force ? getCachedOsmPoiCell(lat, lon) : null;
      if (cached) {
        setRawItems(cached.items);
        setError(false);
        return;
      }
      if (!online) {
        setError(true);
        return;
      }
      let cancelled = false;
      setLoading(true);
      setError(false);
      fetchNearbyOsmPois(lat, lon, force)
        .then((cell) => {
          if (cancelled) return;
          if (cell) {
            setRawItems(cell.items);
            setError(false);
          } else {
            setError(true);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [enabled, hasGpsFix, lat, lon, online],
  );

  // Sync cached cell if GPS moves into an already-cached cell
  useEffect(() => {
    if (!enabled || !hasGpsFix || lat === null || lon === null) return;
    const cached = getCachedOsmPoiCell(lat, lon);
    if (cached) {
      setRawItems(cached.items);
    } else if (autoTrigger && online) {
      return loadPois(false);
    }
  }, [enabled, hasGpsFix, lat, lon, autoTrigger, online, loadPois]);

  const fuelPois = useMemo(() => {
    if (!hasGpsFix || lat === null || lon === null) return [];
    return rankNearbyPois(rawItems, lat, lon, 'fuel', 3);
  }, [hasGpsFix, lat, lon, rawItems]);

  const repairPois = useMemo(() => {
    if (!hasGpsFix || lat === null || lon === null) return [];
    return rankNearbyPois(rawItems, lat, lon, 'repair', 3);
  }, [hasGpsFix, lat, lon, rawItems]);

  const restPois = useMemo(() => {
    if (!hasGpsFix || lat === null || lon === null) return [];
    return rankNearbyPois(rawItems, lat, lon, 'rest', 3);
  }, [hasGpsFix, lat, lon, rawItems]);

  const refreshPois = useCallback(
    (force: boolean = true) => {
      loadPois(force);
    },
    [loadPois],
  );

  const getPoisByKind = useCallback(
    (kind: OsmPoiKind) => {
      if (kind === 'fuel') return fuelPois;
      if (kind === 'repair') return repairPois;
      return restPois;
    },
    [fuelPois, repairPois, restPois],
  );

  return {
    hasGpsFix,
    loading,
    error,
    fuelPois,
    repairPois,
    restPois,
    refreshPois,
    getPoisByKind,
  };
}
