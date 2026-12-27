import { useCallback, useMemo } from 'react';
import type {
  OsmNearbyPoi,
  OsmPoiKind,
  QuickMapAppTarget,
} from '../types/launcher';
import { t } from '../utils/i18n';
import {
  getNavigatorLabel,
  launchExternalNavigator,
  launchNavigatorSearch,
} from '../utils/navigation';

interface UsePoiNavigationParams {
  quickMapApp: QuickMapAppTarget;
  latitude: number | null;
  longitude: number | null;
  lang: string;
  restPois: OsmNearbyPoi[];
  fuelPois: OsmNearbyPoi[];
  refreshPois: (force?: boolean) => void;
}

export function usePoiNavigation({
  quickMapApp,
  latitude,
  longitude,
  lang,
  restPois,
  fuelPois,
  refreshPois,
}: UsePoiNavigationParams) {
  const navigatorLabel = useMemo(() => {
    void lang;
    return getNavigatorLabel(quickMapApp);
  }, [quickMapApp, lang]);

  const handleNavigateToPoi = useCallback(
    (poi: OsmNearbyPoi) => {
      launchExternalNavigator(quickMapApp, poi.lat, poi.lon);
    },
    [quickMapApp],
  );

  const handleSearchNavigatorPoi = useCallback(
    (kind: OsmPoiKind) => {
      const query =
        kind === 'fuel'
          ? t('АЗС')
          : kind === 'repair'
            ? t('Автосервис')
            : t('Парковка отдых');
      launchNavigatorSearch(quickMapApp, query, latitude, longitude);
    },
    [quickMapApp, latitude, longitude],
  );

  const handleFindRestStop = useCallback(() => {
    const best = restPois[0] ?? fuelPois[0];
    if (best) {
      handleNavigateToPoi(best);
      return;
    }
    handleSearchNavigatorPoi('rest');
  }, [restPois, fuelPois, handleNavigateToPoi, handleSearchNavigatorPoi]);

  const handleRefreshPois = useCallback(() => {
    refreshPois(true);
  }, [refreshPois]);

  return {
    navigatorLabel,
    handleNavigateToPoi,
    handleSearchNavigatorPoi,
    handleFindRestStop,
    handleRefreshPois,
  };
}
