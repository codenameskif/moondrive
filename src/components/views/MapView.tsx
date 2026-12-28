import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Camera,
  Clock,
  CloudFog,
  CloudLightning,
  CloudSnow,
  Gauge,
  LayoutGrid,
  Loader2,
  MapPinCheck,
  MapPinPlus,
  Navigation,
  Pencil,
  Plus,
  Route,
  SlidersHorizontal,
  Snowflake,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  OpenFreeVectorMap,
  type VectorRouteTarget,
  type VectorSearchPin,
  type VectorSearchPinKind,
} from '../map/OpenFreeVectorMap';
import { BriefcaseSolid, CloudRainSolid, HomeSolid, MapPinSolid } from '../icons/SolidIcons';
import { LaneGuidanceStrip } from '../map/LaneGuidanceStrip';
import { MapControlsRail } from '../map/MapControlsRail';
import { MapCustomizePanel } from '../map/MapCustomizePanel';
import { MapSearchCard } from '../map/MapSearchCard';
import {
  DEFAULT_CENTER_KK,
  DEFAULT_CENTER_RU,
  ManeuverGlyph,
  ShortcutGlyph,
  SignToastGlyph,
  getRoadWeatherAlertCopy,
  getShortcutBadgeBgClass,
  getShortcutDisplayLabel,
  type SignToastState,
} from '../map/mapViewHelpers';
import { OfflinePacksDialog } from '../map/OfflinePacksDialog';
import {
  appendGpsTrackPoint,
  loadGpsTrack,
  saveGpsTrack,
  setCachedGpsTrack,
  type GpsTrackPoint,
} from '../../utils/gpsTrack';
import {
  OFFLINE_PACKS_EVENT,
  isBrowserOffline,
  loadOfflinePacks,
  type ActivePmtilesArchive,
} from '../../utils/offlineMapCache';
import { renderWeatherFilledGlyph } from '../weather/WeatherIcon';
import { resolveSmartLaneGuidance } from '../../utils/laneChoice';
import {
  clearRecentDestinations,
  computeMapRoutes,
  formatRouteDistance,
  formatRouteDuration,
  loadMapShortcuts,
  loadRecentDestinations,
  removeRecentDestination,
  reverseGeocodeMapPlace,
  saveMapShortcuts,
  saveRecentDestination,
  searchMapPlaces,
  type MapPlaceResult,
  type MapRouteResult,
  type MapShortcutItem,
  type RecentDestinationItem,
} from '../../utils/mapRouting';
import {
  fetchNearbyOsmPois,
  fetchQuickMapPois,
  formatPoiDistance,
  rankNearbyPois,
  type MapQuickPoiKind,
} from '../../utils/osmPoiSearch';
import {
  INITIAL_OFF_ROUTE_STATE,
  buildLaneGuidanceOverlay,
  buildRouteCumulativeDistances,
  clearActiveRouteDestination,
  computeActiveGuidance,
  computeAverageSpeedZoneReading,
  computeDynamicCameraTarget,
  computeNextTurnArrow,
  detectSharpBends,
  evaluateOffRoute,
  findClosestAheadCamera,
  findClosestAheadRouteCamera,
  findUpcomingSpeedLimitChange,
  formatEtaTime,
  loadActiveRouteDestination,
  saveActiveRouteDestination,
  snapPositionToRoute,
  updateAverageSpeedZoneState,
  type AverageSpeedZoneReading,
  type AverageSpeedZoneState,
  type OffRouteState,
} from '../../utils/mapNavigation';
import { playHazardAlertBeep, playSpeedLimitBeep } from '../../utils/soundAlert';
import {
  DEFAULT_MAP_PREFERENCES,
  loadMapPreferences,
  saveMapPreferences,
  type MapPreferences,
} from '../../utils/mapPreferences';
import { haversineDistanceMeters } from '../../utils/osmRoadData';
import { getNavigatorLabel, launchExternalNavigator } from '../../utils/navigation';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { convertSpeedValue, speedUnitLabel } from '../../utils/units';
import {
  evaluateRoadWeatherAlert,
  fetchDestinationHourlyForecast,
  type DestinationHourlyPoint,
  type RoadWeatherAlertKind,
} from '../../utils/mapWeather';
import { describeWmoCode, type WeatherData } from '../../hooks/useWeather';
import { t, useLang } from '../../utils/i18n';
import type {
  CarTelemetry,
  GpsReading,
  LanguageCode,
  MapColorMode,
  OsmRoadMatch,
  QuickMapAppTarget,
  SpeedUnitMode,
  TempUnit,
} from '../../types/launcher';

export interface MapViewProps {
  isDark: boolean;
  mapColorMode?: MapColorMode;
  defaultView3D?: boolean;
  defaultAutoFollow?: boolean;
  gps: GpsReading;
  telemetry: CarTelemetry;
  osmRoadInfo?: OsmRoadMatch;
  weather?: WeatherData | null;
  tempUnit?: TempUnit;
  quickMapApp: QuickMapAppTarget;
  speedUnit?: SpeedUnitMode;
  language?: LanguageCode;
  contentInset?: {
    left?: number;
    right?: number;
    bottom?: number;
  };
}

interface CachedRouteSession {
  destination: VectorRouteTarget;
  routes: MapRouteResult[];
  selectedRouteIndex: number;
}

let cachedRouteSession: CachedRouteSession | null = null;

export const MapView: React.FC<MapViewProps> = ({
  isDark,
  mapColorMode = 'auto',
  defaultView3D = true,
  defaultAutoFollow = true,
  gps,
  telemetry,
  osmRoadInfo,
  weather = null,
  tempUnit = 'c',
  quickMapApp,
  speedUnit,
  language,
  contentInset,
}) => {
  const insetLeft = contentInset?.left ?? 0;
  const insetRight = contentInset?.right ?? 0;
  const insetBottom = contentInset?.bottom ?? 0;
  useLang();

  const [view3D, setView3D] = useState(defaultView3D);
  const [followCar, setFollowCar] = useState(defaultAutoFollow);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<{ seq: number; delta: 1 | -1 } | null>(null);
  const [pickMode, setPickMode] = useState(false);

  const [shortcuts, setShortcuts] = useState<MapShortcutItem[]>(() => loadMapShortcuts());
  const [placesMenuOpen, setPlacesMenuOpen] = useState(false);
  const [placesMenuTab, setPlacesMenuTab] = useState<'bookmarks' | 'history'>('bookmarks');
  const [addingBookmark, setAddingBookmark] = useState(false);
  const [newBookmarkName, setNewBookmarkName] = useState('');
  const [bookmarkDraftOpen, setBookmarkDraftOpen] = useState(false);
  const [bookmarkDraftName, setBookmarkDraftName] = useState('');
  const bookmarkDraftDirtyRef = useRef(false);
  const pickGeocodeSeqRef = useRef(0);
  const [assigningShortcutId, setAssigningShortcutId] = useState<string | null>(null);
  const [shortcutNotice, setShortcutNotice] = useState<string | null>(null);
  const placesMenuRef = useRef<HTMLDivElement | null>(null);
  const suppressNextMapPickRef = useRef(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MapPlaceResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchPerformed, setSearchPerformed] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const [activePinKind, setActivePinKind] = useState<VectorSearchPinKind>('search');
  const [recentDestinations, setRecentDestinations] = useState<RecentDestinationItem[]>(() =>
    loadRecentDestinations(),
  );
  const skipNextDebounceRef = useRef(false);

  // Restore active route across screen switches (instant from memory) and reloads (localStorage, 24h TTL)
  const initialRouteRef = useRef<{
    destination: VectorRouteTarget | null;
    routes: MapRouteResult[];
    selectedRouteIndex: number;
    fromMemoryWithRoutes: boolean;
  } | null>(null);
  if (initialRouteRef.current === null) {
    if (cachedRouteSession) {
      initialRouteRef.current = {
        destination: cachedRouteSession.destination,
        routes: cachedRouteSession.routes,
        selectedRouteIndex: cachedRouteSession.selectedRouteIndex,
        fromMemoryWithRoutes: cachedRouteSession.routes.length > 0,
      };
    } else {
      const persisted = loadActiveRouteDestination();
      initialRouteRef.current = persisted
        ? {
            destination: persisted.destination,
            routes: [],
            selectedRouteIndex: persisted.selectedRouteIndex,
            fromMemoryWithRoutes: false,
          }
        : {
            destination: null,
            routes: [],
            selectedRouteIndex: 0,
            fromMemoryWithRoutes: false,
          };
    }
  }
  const [destination, setDestination] = useState<VectorRouteTarget | null>(
    () => initialRouteRef.current!.destination,
  );
  const [routes, setRoutes] = useState<MapRouteResult[]>(
    () => initialRouteRef.current!.routes,
  );
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(
    () => initialRouteRef.current!.selectedRouteIndex,
  );
  const skipNextRouteFetchRef = useRef(initialRouteRef.current!.fromMemoryWithRoutes);
  const preferredRouteIndexRef = useRef(
    initialRouteRef.current!.fromMemoryWithRoutes
      ? 0
      : initialRouteRef.current!.selectedRouteIndex,
  );
  const [routeError, setRouteError] = useState<string | null>(null);
  const [rerouting, setRerouting] = useState(false);
  const [fitRouteSignal, setFitRouteSignal] = useState(0);
  const [manualLocation, setManualLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [mapPrefs, setMapPrefs] = useState<MapPreferences>(() => loadMapPreferences());
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(() => isBrowserOffline());
  const [savedPackCount, setSavedPackCount] = useState(() => loadOfflinePacks().length);
  const [activePmtiles, setActivePmtiles] = useState<ActivePmtilesArchive | null>(null);
  const [flyToBoundsRequest, setFlyToBoundsRequest] = useState<{
    seq: number;
    bbox: [number, number, number, number];
  } | null>(null);
  const [osmCacheTick, setOsmCacheTick] = useState(0);
  const [destHourlyPoints, setDestHourlyPoints] = useState<DestinationHourlyPoint[]>([]);
  const [dismissedWeatherKind, setDismissedWeatherKind] = useState<RoadWeatherAlertKind | null>(
    null,
  );
  const [signToast, setSignToast] = useState<SignToastState | null>(null);

  const updateMapPrefs = useCallback((patch: Partial<MapPreferences>) => {
    setMapPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveMapPreferences(next);
      return next;
    });
  }, []);

  const searchAbortSeqRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const signToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zoomSeqRef = useRef(0);
  const flyBoundsSeqRef = useRef(0);
  const routeSeqRef = useRef(0);
  const offRouteRef = useRef<OffRouteState>(INITIAL_OFF_ROUTE_STATE);
  const prevSnapIdxRef = useRef(0);
  const reroutingRef = useRef(false);
  const wrongWayBeepAtRef = useRef(0);
  const softChimeAtRef = useRef(0);
  const softChimeSeenRef = useRef<Set<string>>(new Set());

  const resolvedTheme: 'dark' | 'light' =
    mapColorMode === 'auto' ? (isDark ? 'dark' : 'light') : mapColorMode;

  const hasLiveGpsFix =
    gps.available &&
    gps.latitude !== null &&
    gps.longitude !== null &&
    Number.isFinite(gps.latitude) &&
    Number.isFinite(gps.longitude);

  const hasGpsFix = hasLiveGpsFix || manualLocation !== null;

  const fallbackCenter = useMemo(() => {
    const saved = shortcuts.find(
      (s) => s.lat !== null && s.lng !== null && Number.isFinite(s.lat) && Number.isFinite(s.lng),
    );
    if (saved && saved.lat !== null && saved.lng !== null) {
      return { lat: saved.lat, lng: saved.lng };
    }
    return language === 'kk' ? DEFAULT_CENTER_KK : DEFAULT_CENTER_RU;
  }, [language, shortcuts]);

  const activeLat = hasLiveGpsFix
    ? (gps.latitude as number)
    : (manualLocation?.lat ?? fallbackCenter.lat);
  const activeLon = hasLiveGpsFix
    ? (gps.longitude as number)
    : (manualLocation?.lng ?? fallbackCenter.lng);
  const heading = Number.isFinite(gps.headingDeg) ? (gps.headingDeg as number) : 0;

  const [mapBearingDeg, setMapBearingDeg] = useState(0);
  const [resetNorthSignal, setResetNorthSignal] = useState(0);
  const [gpsTrack, setGpsTrack] = useState<GpsTrackPoint[]>(() => loadGpsTrack());
  const gpsTrackLatestRef = useRef<GpsTrackPoint[]>(gpsTrack);
  const gpsTrackUnsavedCountRef = useRef(0);
  gpsTrackLatestRef.current = gpsTrack;

  const rawSpeedKmh = telemetry.speedKmh ?? gps.speedKmh ?? 0;

  useEffect(() => {
    if (!hasLiveGpsFix) return;
    const lat = gps.latitude as number;
    const lng = gps.longitude as number;
    setGpsTrack((prev) => {
      const next = appendGpsTrackPoint(prev, {
        lat,
        lng,
        speedKmh: rawSpeedKmh,
        timestamp: Date.now(),
      });
      if (next !== prev) {
        setCachedGpsTrack(next);
        gpsTrackUnsavedCountRef.current += 1;
        if (gpsTrackUnsavedCountRef.current >= 10) {
          gpsTrackUnsavedCountRef.current = 0;
          saveGpsTrack(next);
        }
      }
      return next;
    });
  }, [hasLiveGpsFix, gps.latitude, gps.longitude, rawSpeedKmh]);

  useEffect(() => {
    return () => {
      saveGpsTrack(gpsTrackLatestRef.current);
    };
  }, []);

  const handleResetNorth = useCallback(() => {
    setResetNorthSignal((s) => s + 1);
  }, []);
  const displaySpeed = convertSpeedValue(rawSpeedKmh, speedUnit, language) ?? 0;
  const speedUnitText = speedUnitLabel(speedUnit, language);
  const speedLimitKmh = osmRoadInfo?.speedLimitKmh ?? null;
  const displaySpeedLimit =
    speedLimitKmh !== null ? convertSpeedValue(speedLimitKmh, speedUnit, language) : null;
  const speedLimitDelta = speedLimitKmh !== null ? rawSpeedKmh - speedLimitKmh : null;
  const speedLimitZone: 'none' | 'ok' | 'warn' | 'crit' =
    speedLimitDelta === null
      ? 'none'
      : speedLimitDelta >= 10
        ? 'crit'
        : speedLimitDelta >= 5
          ? 'warn'
          : 'ok';

  const navigatorLabel = useMemo(() => getNavigatorLabel(quickMapApp), [quickMapApp]);

  const showNotice = useCallback((text: string) => {
    setShortcutNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setShortcutNotice(null);
      noticeTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    const onCacheChange = () => setOsmCacheTick((v) => v + 1);
    const onPacksChange = () => setSavedPackCount(loadOfflinePacks().length);
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('moondrive:osm-cache-updated', onCacheChange);
    window.addEventListener(OFFLINE_PACKS_EVENT, onPacksChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('moondrive:osm-cache-updated', onCacheChange);
      window.removeEventListener(OFFLINE_PACKS_EVENT, onPacksChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (signToastTimerRef.current) clearTimeout(signToastTimerRef.current);
    };
  }, []);

  // Audible alert when driving against one-way traffic (15s cooldown)
  useEffect(() => {
    if (!osmRoadInfo?.wrongWay) return;
    const now = Date.now();
    if (now - wrongWayBeepAtRef.current < 15_000) return;
    wrongWayBeepAtRef.current = now;
    playHazardAlertBeep();
  }, [osmRoadInfo?.wrongWay]);

  const roadWeatherAlert = useMemo(() => {
    if (!mapPrefs.showWeatherAlerts) return null;
    return evaluateRoadWeatherAlert(weather, telemetry.outsideTempC);
  }, [mapPrefs.showWeatherAlerts, weather, telemetry.outsideTempC]);

  // Reset dismissal when weather condition clears or changes to another hazard
  useEffect(() => {
    if (!roadWeatherAlert || roadWeatherAlert.kind !== dismissedWeatherKind) {
      if (dismissedWeatherKind !== null && !roadWeatherAlert) {
        setDismissedWeatherKind(null);
      }
    }
  }, [roadWeatherAlert, dismissedWeatherKind]);

  // Fetch hourly forecast for destination point (cached per ~2 km grid for 10 min)
  useEffect(() => {
    if (!destination) {
      setDestHourlyPoints([]);
      return;
    }
    let cancelled = false;
    void fetchDestinationHourlyForecast(destination.lat, destination.lng).then((pts) => {
      if (!cancelled) setDestHourlyPoints(pts);
    });
    return () => {
      cancelled = true;
    };
  }, [destination]);

  const runSearch = useCallback(
    async (query: string) => {
      const q = query.trim();
      if (!q) {
        setSearchResults([]);
        setSearchPerformed(false);
        setSearchLoading(false);
        return;
      }
      const seq = ++searchAbortSeqRef.current;
      setActivePinKind('search');
      setSearchLoading(true);
      setSearchOpen(true);
      try {
        const rows = await searchMapPlaces(q, activeLat, activeLon);
        if (seq !== searchAbortSeqRef.current) return;
        setSearchResults(rows);
        setSearchPerformed(true);
      } finally {
        if (seq === searchAbortSeqRef.current) {
          setSearchLoading(false);
        }
      }
    },
    [activeLat, activeLon],
  );

  const runNearbyPoiSearch = useCallback(
    async (kind: MapQuickPoiKind, fallbackQuery: string) => {
      const seq = ++searchAbortSeqRef.current;
      setActivePinKind(kind);
      setSearchLoading(true);
      setSearchOpen(true);
      try {
        if (kind === 'fuel' || kind === 'repair') {
          const cell = await fetchNearbyOsmPois(activeLat, activeLon);
          if (seq !== searchAbortSeqRef.current) return;
          const ranked = cell ? rankNearbyPois(cell.items, activeLat, activeLon, kind, 10) : [];
          if (ranked.length > 0) {
            setSearchResults(
              ranked.map((poi) => ({
                name: poi.name,
                address: poi.is24h
                  ? `${formatPoiDistance(poi.distanceM)} · 24/7`
                  : formatPoiDistance(poi.distanceM),
                lat: poi.lat,
                lng: poi.lon,
              })),
            );
            setSearchPerformed(true);
            return;
          }
        } else {
          const items = await fetchQuickMapPois(activeLat, activeLon, kind);
          if (seq !== searchAbortSeqRef.current) return;
          if (items.length > 0) {
            setSearchResults(
              items.map((poi) => ({
                name: poi.name,
                address: poi.is24h
                  ? `${formatPoiDistance(poi.distanceM)} · 24/7`
                  : formatPoiDistance(poi.distanceM),
                lat: poi.lat,
                lng: poi.lon,
              })),
            );
            setSearchPerformed(true);
            return;
          }
        }
        const rows = await searchMapPlaces(fallbackQuery, activeLat, activeLon);
        if (seq !== searchAbortSeqRef.current) return;
        setSearchResults(rows);
        setSearchPerformed(true);
      } finally {
        if (seq === searchAbortSeqRef.current) {
          setSearchLoading(false);
        }
      }
    },
    [activeLat, activeLon],
  );

  // Debounced live autocomplete when typing
  useEffect(() => {
    const q = searchQuery.trim();
    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false;
      return;
    }
    if (q.length < 2) {
      if (!q) {
        setSearchResults([]);
        setSearchPerformed(false);
        setSearchLoading(false);
      }
      return;
    }
    const timer = setTimeout(() => {
      void runSearch(q);
    }, 360);
    return () => clearTimeout(timer);
  }, [runSearch, searchQuery]);

  const updateShortcuts = useCallback((next: MapShortcutItem[]) => {
    setShortcuts(next);
    saveMapShortcuts(next);
  }, []);

  const assigningShortcut = useMemo(
    () => (assigningShortcutId ? shortcuts.find((s) => s.id === assigningShortcutId) ?? null : null),
    [assigningShortcutId, shortcuts],
  );

  const saveAssignedShortcut = useCallback(
    (shortcutId: string, lat: number, lng: number, address?: string) => {
      const target = shortcuts.find((s) => s.id === shortcutId);
      const next = shortcuts.map((s) =>
        s.id === shortcutId ? { ...s, lat, lng, address } : s,
      );
      updateShortcuts(next);
      setAssigningShortcutId(null);
      setPlacesMenuOpen(false);
      setPickMode(false);
      setSearchOpen(false);
      setSearchQuery('');
      setSearchResults([]);
      setSearchPerformed(false);
      if (target) {
        showNotice(t('Точка «{}» сохранена', getShortcutDisplayLabel(target)));
      } else {
        showNotice(t('Сохранена текущая точка'));
      }
    },
    [shortcuts, showNotice, updateShortcuts],
  );

  const handleSelectPlace = useCallback(
    (place: MapPlaceResult) => {
      pickGeocodeSeqRef.current += 1;
      setBookmarkDraftOpen(false);
      bookmarkDraftDirtyRef.current = false;
      if (assigningShortcutId) {
        saveAssignedShortcut(assigningShortcutId, place.lat, place.lng, place.address ?? place.name);
        return;
      }
      setRecentDestinations(saveRecentDestination(place));
      setDestination({
        name: place.name,
        address: place.address,
        lat: place.lat,
        lng: place.lng,
      });
      setSearchOpen(false);
      setPickMode(false);
      setFollowCar(false);
    },
    [assigningShortcutId, saveAssignedShortcut],
  );

  const searchPins = useMemo<VectorSearchPin[]>(() => {
    if (!searchOpen || destination || searchResults.length === 0) return [];
    return searchResults.slice(0, 12).map((place, idx) => ({
      id: `${place.lat.toFixed(5)}-${place.lng.toFixed(5)}-${idx}`,
      name: place.name,
      address: place.address,
      lat: place.lat,
      lng: place.lng,
      kind: activePinKind,
    }));
  }, [activePinKind, destination, searchOpen, searchResults]);

  const handleSelectSearchPin = useCallback(
    (pin: VectorSearchPin) => {
      handleSelectPlace({
        name: pin.name,
        address: pin.address,
        lat: pin.lat,
        lng: pin.lng,
      });
    },
    [handleSelectPlace],
  );

  const handlePickLocation = useCallback(
    (lat: number, lng: number, label?: string) => {
      if (suppressNextMapPickRef.current) {
        suppressNextMapPickRef.current = false;
        return;
      }
      const trimmedLabel = label?.trim() || '';
      const coordsLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      if (assigningShortcutId) {
        saveAssignedShortcut(assigningShortcutId, lat, lng, trimmedLabel || coordsLabel);
        return;
      }
      const seq = ++pickGeocodeSeqRef.current;
      setBookmarkDraftOpen(false);
      bookmarkDraftDirtyRef.current = false;
      setDestination({
        name: trimmedLabel || t('Точка на карте'),
        address: coordsLabel,
        lat,
        lng,
      });
      setPickMode(false);
      setFollowCar(false);

      void reverseGeocodeMapPlace(lat, lng).then((resolved) => {
        if (pickGeocodeSeqRef.current !== seq || !resolved) return;
        const resolvedName = trimmedLabel || resolved.name;
        setDestination((prev) => {
          if (!prev) return prev;
          if (Math.abs(prev.lat - lat) > 0.00005 || Math.abs(prev.lng - lng) > 0.00005) {
            return prev;
          }
          return {
            ...prev,
            name: resolvedName,
            address: resolved.address ?? prev.address,
          };
        });
        if (!bookmarkDraftDirtyRef.current) {
          setBookmarkDraftName((prev) => (prev.trim() ? prev : resolvedName));
        }
      });
    },
    [assigningShortcutId, saveAssignedShortcut],
  );

  const handleClearRoute = useCallback(() => {
    routeSeqRef.current += 1;
    pickGeocodeSeqRef.current += 1;
    setBookmarkDraftOpen(false);
    bookmarkDraftDirtyRef.current = false;
    cachedRouteSession = null;
    skipNextRouteFetchRef.current = false;
    preferredRouteIndexRef.current = 0;
    clearActiveRouteDestination();
    setDestination(null);
    setRoutes([]);
    setSelectedRouteIndex(0);
    setRouteError(null);
    setRerouting(false);
    reroutingRef.current = false;
    prevSnapIdxRef.current = 0;
    offRouteRef.current = INITIAL_OFF_ROUTE_STATE;
    setFollowCar(true);
  }, []);

  const fetchRoutesForTarget = useCallback(
    async (
      originLat: number,
      originLng: number,
      target: VectorRouteTarget,
      isReroute: boolean,
      preferredIndex = 0,
    ) => {
      const seq = ++routeSeqRef.current;
      if (isReroute) {
        setRerouting(true);
        reroutingRef.current = true;
      } else {
        setRouteError(null);
        setRoutes([]);
        setSelectedRouteIndex(0);
        prevSnapIdxRef.current = 0;
        offRouteRef.current = INITIAL_OFF_ROUTE_STATE;
        setFitRouteSignal((s) => s + 1);
      }

      const found = await computeMapRoutes(originLat, originLng, target.lat, target.lng);
      if (seq !== routeSeqRef.current) return;

      reroutingRef.current = false;
      setRerouting(false);

      if (found.length === 0) {
        if (!isReroute) {
          setRouteError(t('Маршрут по прямой (нет связи с сервером)'));
        }
        return;
      }

      const nextIdx =
        preferredIndex >= 0 && preferredIndex < found.length ? preferredIndex : 0;
      setRouteError(null);
      prevSnapIdxRef.current = 0;
      setRoutes(found);
      setSelectedRouteIndex(nextIdx);
      if (!isReroute) {
        setFitRouteSignal((s) => s + 1);
      }
    },
    [],
  );

  // Persist active route destination, computed geometry & selected alternative
  useEffect(() => {
    if (!destination) return;
    cachedRouteSession = {
      destination,
      routes,
      selectedRouteIndex,
    };
    const selectedRoute = routes[selectedRouteIndex] ?? routes[0] ?? null;
    saveActiveRouteDestination(
      destination,
      selectedRouteIndex,
      selectedRoute && selectedRoute.coords.length >= 2
        ? {
            coords: selectedRoute.coords,
            distanceMeters: selectedRoute.distanceMeters,
            durationMillis: selectedRoute.durationMillis,
            nextManeuver: selectedRoute.nextManeuver,
            steps: selectedRoute.steps,
            ...(selectedRoute.throughLanes ? { throughLanes: selectedRoute.throughLanes } : {}),
          }
        : undefined,
    );
  }, [destination, routes, selectedRouteIndex]);

  // Fetch initial routes whenever destination coordinates change (skip when restored from memory)
  const destinationKey = destination ? `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}` : '';
  useEffect(() => {
    if (!destination) return;
    if (skipNextRouteFetchRef.current) {
      skipNextRouteFetchRef.current = false;
      return;
    }
    const preferredIdx = preferredRouteIndexRef.current;
    preferredRouteIndexRef.current = 0;
    void fetchRoutesForTarget(activeLat, activeLon, destination, false, preferredIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destinationKey]);

  const activeRoute = routes[selectedRouteIndex] ?? routes[0] ?? null;

  const routeCumDist = useMemo(() => {
    if (!activeRoute || activeRoute.coords.length < 2) return [];
    return buildRouteCumulativeDistances(activeRoute.coords);
  }, [activeRoute]);

  const totalPolylineDistM = routeCumDist.length > 0 ? routeCumDist[routeCumDist.length - 1] : 0;

  const sharpBends = useMemo(() => {
    if (!activeRoute) return [];
    return detectSharpBends(activeRoute);
  }, [activeRoute]);

  const routeSnap = useMemo(() => {
    if (!hasGpsFix || !activeRoute || routeCumDist.length < 2) return null;
    const snap = snapPositionToRoute(
      activeRoute.coords,
      routeCumDist,
      activeLat,
      activeLon,
      prevSnapIdxRef.current,
      hasLiveGpsFix && rawSpeedKmh >= 5 ? heading : null,
    );
    return snap;
  }, [hasGpsFix, hasLiveGpsFix, activeRoute, routeCumDist, activeLat, activeLon, heading, rawSpeedKmh]);

  useEffect(() => {
    if (routeSnap && routeSnap.distanceM <= 65) {
      prevSnapIdxRef.current = routeSnap.segmentIndex;
    }
  }, [routeSnap]);

  // Automatic off-route detection & rerouting during live GPS tracking
  useEffect(() => {
    if (
      !mapPrefs.autoReroute ||
      !hasLiveGpsFix ||
      !destination ||
      !activeRoute ||
      !routeSnap ||
      reroutingRef.current
    ) {
      return;
    }
    const { nextState, shouldReroute } = evaluateOffRoute(
      offRouteRef.current,
      routeSnap.distanceM,
      rawSpeedKmh,
      Date.now(),
    );
    offRouteRef.current = nextState;
    if (shouldReroute) {
      void fetchRoutesForTarget(activeLat, activeLon, destination, true);
    }
  }, [
    mapPrefs.autoReroute,
    hasLiveGpsFix,
    destination,
    activeRoute,
    routeSnap,
    rawSpeedKmh,
    activeLat,
    activeLon,
    fetchRoutesForTarget,
  ]);

  const guidance = useMemo(() => {
    if (!activeRoute) return null;
    return computeActiveGuidance(activeRoute, routeSnap, totalPolylineDistM, sharpBends);
  }, [activeRoute, routeSnap, totalPolylineDistM, sharpBends]);

  const displayTempUnit = tempUnitLabel(tempUnit);
  const currentTempSource =
    weather && Number.isFinite(weather.temperatureC)
      ? weather.temperatureC
      : Number.isFinite(telemetry.outsideTempC)
        ? telemetry.outsideTempC
        : null;
  const formattedCurrentTemp =
    currentTempSource !== null
      ? `${Math.round(convTemp(currentTempSource, tempUnit)) > 0 && tempUnit === 'c' ? '+' : ''}${Math.round(convTemp(currentTempSource, tempUnit))}${displayTempUnit}`
      : null;

  // Automatically close the active route card shortly after arrival
  useEffect(() => {
    if (!destination || !guidance?.arrived) return;
    showNotice(t('Вы прибыли в пункт назначения'));
    const timer = window.setTimeout(() => {
      handleClearRoute();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [destination, guidance?.arrived, handleClearRoute, showNotice]);

  const nextTurnArrow = useMemo(
    () => computeNextTurnArrow(activeRoute, routeCumDist, guidance),
    [activeRoute, routeCumDist, guidance],
  );

  const laneOverlay = useMemo(
    () =>
      buildLaneGuidanceOverlay(
        activeRoute,
        routeCumDist,
        guidance,
        500,
        routeSnap?.progressM ?? null,
      ),
    [activeRoute, routeCumDist, guidance, routeSnap?.progressM],
  );

  const upcomingLimitSign = useMemo(() => {
    if (!activeRoute || !routeSnap || routeCumDist.length < 2) return null;
    void osmCacheTick;
    return findUpcomingSpeedLimitChange(
      activeRoute.coords,
      routeCumDist,
      routeSnap.progressM,
      speedLimitKmh,
    );
  }, [activeRoute, routeSnap, routeCumDist, speedLimitKmh, osmCacheTick]);

  const upcomingCamera = useMemo(() => {
    if (!mapPrefs.showHazards || !hasLiveGpsFix) return null;
    void osmCacheTick;
    if (activeRoute && routeSnap && routeSnap.distanceM <= 45 && routeCumDist.length >= 2) {
      return findClosestAheadRouteCamera(
        activeRoute.coords,
        routeCumDist,
        routeSnap.progressM,
        routeSnap.segmentIndex,
        600,
      );
    }
    if (rawSpeedKmh < 5) return null;
    return findClosestAheadCamera(activeLat, activeLon, heading, 500);
  }, [
    mapPrefs.showHazards,
    hasLiveGpsFix,
    osmCacheTick,
    activeRoute,
    routeSnap,
    routeCumDist,
    rawSpeedKmh,
    activeLat,
    activeLon,
    heading,
  ]);

  // Average speed check zone tracking between consecutive speed cameras
  const avgZoneStateRef = useRef<AverageSpeedZoneState | null>(null);
  const [avgSpeedZoneActive, setAvgSpeedZoneActive] = useState(false);
  const [avgSpeedTick, setAvgSpeedTick] = useState(0);

  const avgSpeedReading: AverageSpeedZoneReading | null = useMemo(() => {
    void osmCacheTick;
    void avgSpeedTick;
    if (!mapPrefs.showHazards) {
      avgZoneStateRef.current = null;
      return null;
    }
    const nowMs = Date.now();
    const nextState = updateAverageSpeedZoneState(avgZoneStateRef.current, {
      nowMs,
      lat: activeLat,
      lon: activeLon,
      headingDeg: heading,
      speedKmh: rawSpeedKmh,
      gpsLive: hasLiveGpsFix,
      routeCoords: activeRoute?.coords ?? null,
      routeCumDist: routeCumDist.length >= 2 ? routeCumDist : null,
      routeSnap,
      speedLimitKmh,
    });
    avgZoneStateRef.current = nextState;
    if (!nextState) return null;
    return computeAverageSpeedZoneReading(
      nextState,
      nowMs,
      routeSnap && routeSnap.distanceM <= 50 ? routeSnap.progressM : null,
      activeLat,
      activeLon,
    );
  }, [
    mapPrefs.showHazards,
    hasLiveGpsFix,
    osmCacheTick,
    avgSpeedTick,
    activeLat,
    activeLon,
    heading,
    rawSpeedKmh,
    activeRoute,
    routeCumDist,
    routeSnap,
    speedLimitKmh,
  ]);

  useEffect(() => {
    setAvgSpeedZoneActive(avgSpeedReading !== null);
  }, [avgSpeedReading]);

  useEffect(() => {
    if (!avgSpeedZoneActive) return;
    const id = window.setInterval(() => setAvgSpeedTick((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [avgSpeedZoneActive]);

  const displayAvgSpeed =
    avgSpeedReading !== null
      ? convertSpeedValue(avgSpeedReading.avgSpeedKmh, speedUnit, language)
      : null;
  const displayAvgSpeedLimit =
    avgSpeedReading?.limitKmh !== null && avgSpeedReading?.limitKmh !== undefined
      ? convertSpeedValue(avgSpeedReading.limitKmh, speedUnit, language)
      : null;

  // Sound alerts strictly for speed cameras and overspeed (fixed +5 yellow / +10 red)
  const overspeedAlertAtRef = useRef(0);
  const prevSpeedZoneRef = useRef<'none' | 'ok' | 'warn' | 'crit'>('none');

  useEffect(() => {
    if (!mapPrefs.soundAlerts || !hasLiveGpsFix || !upcomingCamera) return;
    if (upcomingCamera.distanceM > 300) return;
    const now = Date.now();
    const triggerKey = `cam:${upcomingCamera.hazard.id}`;
    if (softChimeSeenRef.current.has(triggerKey) || now - softChimeAtRef.current < 8_000) return;
    softChimeSeenRef.current.add(triggerKey);
    if (softChimeSeenRef.current.size > 80) {
      const first = softChimeSeenRef.current.values().next().value;
      if (first) softChimeSeenRef.current.delete(first);
    }
    softChimeAtRef.current = now;
    playHazardAlertBeep();
    setSignToast({
      kind: 'camera',
      label: t('Камера'),
      distanceM: upcomingCamera.distanceM,
    });
    if (signToastTimerRef.current) clearTimeout(signToastTimerRef.current);
    signToastTimerRef.current = setTimeout(() => {
      setSignToast(null);
      signToastTimerRef.current = null;
    }, 4000);
  }, [mapPrefs.soundAlerts, hasLiveGpsFix, upcomingCamera]);

  useEffect(() => {
    const prevZone = prevSpeedZoneRef.current;
    prevSpeedZoneRef.current = speedLimitZone;
    if (!mapPrefs.soundAlerts || !hasLiveGpsFix) return;
    const enteredWarn = speedLimitZone === 'warn' && prevZone !== 'warn' && prevZone !== 'crit';
    const enteredCrit = speedLimitZone === 'crit' && prevZone !== 'crit';
    const now = Date.now();
    const repeatCrit =
      speedLimitZone === 'crit' && now - overspeedAlertAtRef.current >= 15_000;
    if (!enteredWarn && !enteredCrit && !repeatCrit) return;
    if (now - overspeedAlertAtRef.current < 4_000) return;
    overspeedAlertAtRef.current = now;
    playSpeedLimitBeep();
  }, [mapPrefs.soundAlerts, hasLiveGpsFix, speedLimitZone]);

  const displayUpcomingLimit =
    upcomingLimitSign !== null
      ? convertSpeedValue(upcomingLimitSign.limitKmh, speedUnit, language)
      : null;

  const dynamicCameraTarget = useMemo(() => {
    if (!mapPrefs.autoZoom && !mapPrefs.flattenAtTurns) return null;
    const fallbackZoom = destination ? (view3D ? 16.0 : 15.0) : view3D ? 15.6 : 14.5;
    return computeDynamicCameraTarget(
      view3D,
      rawSpeedKmh,
      guidance,
      mapPrefs.autoZoom,
      mapPrefs.flattenAtTurns,
      fallbackZoom,
    );
  }, [view3D, rawSpeedKmh, guidance, mapPrefs.autoZoom, mapPrefs.flattenAtTurns, destination]);

  const visualSnappedPoint: [number, number] | null =
    routeSnap && routeSnap.distanceM <= 45 ? routeSnap.point : null;
  const visualSnappedHeading: number | null =
    routeSnap && routeSnap.distanceM <= 45 && followCar ? routeSnap.bearingDeg : null;

  const handleSelectRouteIndex = useCallback((idx: number) => {
    setSelectedRouteIndex((prev) => {
      if (prev === idx) return prev;
      prevSnapIdxRef.current = 0;
      offRouteRef.current = INITIAL_OFF_ROUTE_STATE;
      return idx;
    });
  }, []);

  const handleToggleGuidanceView = useCallback(() => {
    if (followCar) {
      setFollowCar(false);
      setFitRouteSignal((s) => s + 1);
    } else {
      setFollowCar(true);
      setRecenterSignal((s) => s + 1);
    }
  }, [followCar]);

  const handleRecenter = useCallback(() => {
    if (hasGpsFix) {
      setFollowCar(true);
      setRecenterSignal((s) => s + 1);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showNotice(t('Не удалось определить местоположение'));
      return;
    }

    setLocating(true);
    showNotice(t('Определение местоположения...'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          showNotice(t('Не удалось определить местоположение'));
          return;
        }
        setManualLocation({ lat, lng });
        setFollowCar(true);
        setRecenterSignal((s) => s + 1);
        showNotice(t('Местоположение найдено'));
      },
      (err) => {
        setLocating(false);
        if (err.code === 1) {
          showNotice(t('Доступ к геолокации запрещён'));
        } else {
          showNotice(t('Не удалось определить местоположение'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  }, [hasGpsFix, showNotice]);

  const handleZoom = useCallback((delta: 1 | -1) => {
    zoomSeqRef.current += 1;
    setZoomRequest({ seq: zoomSeqRef.current, delta });
  }, []);

  const handleFlyToBounds = useCallback((bbox: [number, number, number, number]) => {
    setFollowCar(false);
    flyBoundsSeqRef.current += 1;
    setFlyToBoundsRequest({ seq: flyBoundsSeqRef.current, bbox });
  }, []);

  const handleOpenExternal = useCallback(() => {
    const targetLat = destination ? destination.lat : hasGpsFix ? activeLat : null;
    const targetLon = destination ? destination.lng : hasGpsFix ? activeLon : null;
    launchExternalNavigator(quickMapApp, targetLat, targetLon);
  }, [activeLat, activeLon, destination, hasGpsFix, quickMapApp]);

  const startAssigningShortcut = useCallback((item: MapShortcutItem) => {
    setAssigningShortcutId(item.id);
    setPlacesMenuOpen(false);
    setPickMode(true);
    setSearchOpen(false);
  }, []);

  const handleShortcutClick = useCallback(
    (item: MapShortcutItem) => {
      setPlacesMenuOpen(false);
      if (assigningShortcutId === item.id) {
        setAssigningShortcutId(null);
        setPickMode(false);
        return;
      }

      if (item.lat !== null && item.lng !== null && Number.isFinite(item.lat) && Number.isFinite(item.lng)) {
        setAssigningShortcutId(null);
        setDestination({
          name: getShortcutDisplayLabel(item),
          address: item.address,
          lat: item.lat,
          lng: item.lng,
        });
        setSearchOpen(false);
        setPickMode(false);
        setFollowCar(false);
        return;
      }

      if (item.searchQuery) {
        setAssigningShortcutId(null);
        const q =
          item.id === 'fuel'
            ? t('АЗС')
            : item.id === 'repair'
              ? t('Автосервис')
              : item.id === 'parking'
                ? t('Парковка')
                : item.id === 'car_wash'
                  ? t('Автомойка')
                  : item.id === 'tyres'
                    ? t('Шиномонтаж')
                    : item.id === 'pharmacy'
                      ? t('Аптека')
                      : item.id === 'hospital'
                        ? t('Больница')
                        : item.searchQuery;
        skipNextDebounceRef.current = true;
        setSearchQuery(q);
        setSearchOpen(true);
        if (
          item.kind === 'fuel' ||
          item.kind === 'repair' ||
          item.kind === 'parking' ||
          item.kind === 'car_wash' ||
          item.kind === 'tyres' ||
          item.kind === 'pharmacy' ||
          item.kind === 'hospital'
        ) {
          void runNearbyPoiSearch(item.kind, q);
        } else {
          void runSearch(q);
        }
        return;
      }

      startAssigningShortcut(item);
    },
    [assigningShortcutId, runNearbyPoiSearch, runSearch, startAssigningShortcut],
  );

  useEffect(() => {
    if (!placesMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (placesMenuRef.current && !placesMenuRef.current.contains(e.target as Node)) {
        suppressNextMapPickRef.current = true;
        window.setTimeout(() => {
          suppressNextMapPickRef.current = false;
        }, 400);
        setPlacesMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlacesMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [placesMenuOpen]);

  useEffect(() => {
    if (!searchFocused) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [searchFocused]);

  const savedPlaceShortcuts = useMemo(
    () => shortcuts.filter((item) => !item.searchQuery),
    [shortcuts],
  );
  const primaryBarShortcuts = useMemo(
    () => shortcuts.filter((item) => item.id === 'home' || item.id === 'work'),
    [shortcuts],
  );
  const quickSearchPoiShortcuts = useMemo(() => {
    const order = ['fuel', 'repair', 'car_wash', 'parking', 'pharmacy', 'hospital'] as const;
    return order
      .map((id) => shortcuts.find((item) => item.id === id))
      .filter((item): item is MapShortcutItem => Boolean(item));
  }, [shortcuts]);

  const handleClearShortcutCoord = useCallback(
    (id: string) => {
      const next = shortcuts.map((s) =>
        s.id === id ? { ...s, lat: null, lng: null, address: undefined } : s,
      );
      updateShortcuts(next);
      showNotice(t('Точка очищена'));
    },
    [shortcuts, showNotice, updateShortcuts],
  );

  const handleDeleteCustomShortcut = useCallback(
    (id: string) => {
      const next = shortcuts.filter((s) => s.id !== id);
      updateShortcuts(next);
      showNotice(t('Точка очищена'));
    },
    [shortcuts, showNotice, updateShortcuts],
  );

  const handleStartNewBookmark = useCallback(() => {
    const label = newBookmarkName.trim();
    if (!label) return;
    const newItem: MapShortcutItem = {
      id: `custom-${Date.now()}`,
      label,
      kind: 'custom',
      lat: null,
      lng: null,
    };
    updateShortcuts([...shortcuts, newItem]);
    setNewBookmarkName('');
    setAddingBookmark(false);
    setAssigningShortcutId(newItem.id);
    setPlacesMenuOpen(false);
    setPickMode(true);
    setSearchOpen(false);
  }, [newBookmarkName, shortcuts, updateShortcuts]);

  const handleBookmarkRecent = useCallback(
    (place: Pick<RecentDestinationItem, 'name' | 'lat' | 'lng' | 'address'>) => {
      const exists = shortcuts.some(
        (s) =>
          s.lat !== null &&
          s.lng !== null &&
          Math.abs(s.lat - place.lat) < 0.0002 &&
          Math.abs(s.lng - place.lng) < 0.0002,
      );
      if (exists) {
        showNotice(t('Точка «{}» сохранена', place.name));
        return;
      }
      const newItem: MapShortcutItem = {
        id: `custom-${Date.now()}`,
        label: place.name,
        kind: 'custom',
        lat: place.lat,
        lng: place.lng,
        address: place.address,
      };
      updateShortcuts([...shortcuts, newItem]);
      showNotice(t('Точка «{}» сохранена', place.name));
    },
    [shortcuts, showNotice, updateShortcuts],
  );

  const savedBookmarkForDestination = useMemo(() => {
    if (!destination) return null;
    return (
      shortcuts.find(
        (s) =>
          s.lat !== null &&
          s.lng !== null &&
          Math.abs(s.lat - destination.lat) < 0.0002 &&
          Math.abs(s.lng - destination.lng) < 0.0002,
      ) ?? null
    );
  }, [destination, shortcuts]);

  const isDestinationBookmarked = Boolean(savedBookmarkForDestination);

  const handleToggleBookmarkDraft = useCallback(() => {
    if (!destination) return;
    if (bookmarkDraftOpen) {
      setBookmarkDraftOpen(false);
      return;
    }
    bookmarkDraftDirtyRef.current = false;
    const initialName =
      savedBookmarkForDestination?.label ||
      (destination.name !== t('Точка на карте') ? destination.name : '');
    setBookmarkDraftName(initialName);
    setBookmarkDraftOpen(true);
  }, [bookmarkDraftOpen, destination, savedBookmarkForDestination]);

  const handleSaveBookmarkDraft = useCallback(() => {
    if (!destination) return;
    const name = bookmarkDraftName.trim();
    if (!name) return;
    if (savedBookmarkForDestination && savedBookmarkForDestination.kind === 'custom') {
      const next = shortcuts.map((s) =>
        s.id === savedBookmarkForDestination.id
          ? { ...s, label: name, address: destination.address ?? s.address }
          : s,
      );
      updateShortcuts(next);
    } else if (
      savedBookmarkForDestination &&
      savedBookmarkForDestination.label.trim().toLowerCase() === name.toLowerCase()
    ) {
      // Already saved as Home/Work with this label — do not create a duplicate.
    } else {
      const newItem: MapShortcutItem = {
        id: `custom-${Date.now()}`,
        label: name,
        kind: 'custom',
        lat: destination.lat,
        lng: destination.lng,
        address: destination.address,
      };
      updateShortcuts([...shortcuts, newItem]);
    }
    setBookmarkDraftOpen(false);
    bookmarkDraftDirtyRef.current = false;
    showNotice(t('Точка «{}» сохранена', name));
  }, [bookmarkDraftName, destination, savedBookmarkForDestination, shortcuts, showNotice, updateShortcuts]);

  const handleUserDrag = useCallback(() => {
    setFollowCar(false);
  }, []);

  const surfaceCls =
    'bg-white text-zinc-900 shadow-[0_8px_28px_rgba(15,23,42,0.12),0_1px_3px_rgba(15,23,42,0.06)] dark:bg-[#0d1118]/82 dark:text-zinc-100 dark:shadow-[0_10px_30px_rgba(0,0,0,0.42)] dark:backdrop-blur-md';

  const controlBtnCls =
    'w-12 h-12 rounded-2xl flex items-center justify-center car-transition cursor-pointer active:scale-95';

  return (
    <section
      aria-label={t('Встроенная карта')}
      className="vision-map relative w-full h-full overflow-hidden bg-[#eef1f6] dark:bg-[#181b22]"
    >
      <OpenFreeVectorMap
        theme={resolvedTheme}
        view3D={view3D}
        activeLat={activeLat}
        activeLon={activeLon}
        heading={heading}
        speedKmh={rawSpeedKmh}
        gpsLive={hasGpsFix}
        followCar={followCar}
        onUserDrag={handleUserDrag}
        recenterSignal={recenterSignal}
        zoomRequest={zoomRequest}
        destination={destination}
        routes={routes}
        selectedRouteIndex={selectedRouteIndex}
        onSelectRouteIndex={handleSelectRouteIndex}
        sharpBends={sharpBends}
        nextTurnArrow={nextTurnArrow}
        laneOverlay={laneOverlay}
        upcomingLimitSign={upcomingLimitSign}
        dynamicCameraTarget={dynamicCameraTarget}
        snappedPoint={visualSnappedPoint}
        snappedHeading={visualSnappedHeading}
        splitSegmentIndex={visualSnappedPoint && routeSnap ? routeSnap.segmentIndex : 0}
        fitRouteSignal={fitRouteSignal}
        routeFallbackLine={Boolean(routeError && !activeRoute)}
        pickMode={pickMode}
        preferences={mapPrefs}
        activePmtiles={activePmtiles}
        flyToBoundsRequest={flyToBoundsRequest}
        onPickLocation={handlePickLocation}
        searchPins={searchPins}
        onSelectSearchPin={handleSelectSearchPin}
        gpsTrack={gpsTrack}
        onBearingChange={setMapBearingDeg}
        resetNorthSignal={resetNorthSignal}
      />

      {/* Top-Left: Speedometer + Status Banners */}
      <div
        data-gesture-ignore="true"
        style={{
          left: 8 + insetLeft,
          width: `min(372px, calc(100% - ${60 + insetLeft + insetRight}px))`,
        }}
        className="pointer-events-none absolute top-2 z-10 flex flex-col gap-1.5"
      >
        {/* Wrong-Way One-Way Road Warning Banner */}
        {osmRoadInfo?.wrongWay && (
          <div
            role="alert"
            className="pointer-events-auto rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 bg-red-600 text-white shadow-xl md-speed-crit-pulse"
          >
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-sm font-black tracking-wide uppercase">
                {t('Встречная полоса')}
              </div>
              <div className="text-[11px] font-semibold opacity-90">
                {t('Одностороннее движение — развернитесь')}
              </div>
            </div>
          </div>
        )}

        {/* Subtle Offline Mode Indicator */}
        {isOffline && !osmRoadInfo?.wrongWay && (
          <div
            role="status"
            className="pointer-events-auto rounded-2xl px-3 py-1.5 flex items-center gap-2 bg-amber-500/90 text-white text-xs font-bold shadow-md"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('Офлайн-режим · кэш карт')}</span>
          </div>
        )}

        {/* Pick / Assign Shortcut Mode Banner */}
        {pickMode && (
          <div className="pointer-events-auto rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--accent-color)] text-white shadow-lg">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MapPinSolid className="w-4 h-4 shrink-0" />
              <span className="text-xs font-semibold leading-snug">
                {assigningShortcut
                  ? t('{}: нажмите на карту или выберите в поиске', getShortcutDisplayLabel(assigningShortcut))
                  : t('Нажмите на карту, чтобы выбрать точку')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {assigningShortcut && hasGpsFix && (
                <button
                  type="button"
                  onClick={() =>
                    saveAssignedShortcut(
                      assigningShortcut.id,
                      activeLat,
                      activeLon,
                      osmRoadInfo?.streetName || `${activeLat.toFixed(5)}, ${activeLon.toFixed(5)}`,
                    )
                  }
                  className="px-2.5 py-1 rounded-xl bg-white text-[var(--accent-color)] hover:bg-white/90 text-xs font-bold cursor-pointer shrink-0"
                >
                  {t('Текущее GPS')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPickMode(false);
                  setAssigningShortcutId(null);
                }}
                className="px-2.5 py-1 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold cursor-pointer shrink-0"
              >
                {t('Отменить')}
              </button>
            </div>
          </div>
        )}

        {/* Shortcut Notice */}
        {shortcutNotice && !pickMode && (
          <div className={`pointer-events-auto rounded-2xl px-3 py-1.5 text-xs font-semibold ${surfaceCls}`}>
            {shortcutNotice}
          </div>
        )}

        {/* Compact Top-Left Speed & Limit Badges + Street + Camera/Next Limit */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <div className="pointer-events-auto flex items-center shrink-0 select-none">
              <div
                title={`${displaySpeed} ${speedUnitText}`}
                className="w-11 h-11 sm:w-[48px] sm:h-[48px] rounded-full bg-white text-zinc-950 shadow-[0_6px_18px_rgba(0,0,0,0.2)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.44)] flex items-center justify-center font-display text-[18px] sm:text-[20px] font-black leading-none font-mono-tabular shrink-0 relative z-0"
              >
                {displaySpeed}
              </div>

              {displaySpeedLimit !== null && (
                <div
                  title={t('лимит')}
                  data-speed-zone={speedLimitZone}
                  className={`-ml-2.5 relative z-10 w-11 h-11 sm:w-[48px] sm:h-[48px] rounded-full flex items-center justify-center font-mono-tabular text-[17px] sm:text-[18px] font-black leading-none shrink-0 transition-[background-color,border-color,color,box-shadow] duration-300 ${
                    speedLimitZone === 'crit'
                      ? 'bg-[#e53935] text-white border-[3.5px] border-[#d32f2f] md-speed-crit-pulse'
                      : speedLimitZone === 'warn'
                        ? 'bg-amber-400 text-zinc-950 border-[3.5px] border-amber-500 shadow-[0_0_18px_rgba(245,158,11,0.68),0_4px_14px_rgba(0,0,0,0.24)]'
                        : 'bg-white text-zinc-950 border-[3.5px] border-[#e53935] shadow-[0_6px_18px_rgba(0,0,0,0.2)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.42)]'
                  }`}
                >
                  {displaySpeedLimit}
                </div>
              )}
            </div>

            {osmRoadInfo?.streetName && (
              <span
                title={osmRoadInfo.streetName}
                className="hidden md:block max-w-[min(240px,36vw)] rounded-full bg-white text-zinc-900 px-3 py-1 shadow-[0_4px_12px_rgba(15,23,42,0.12)] text-[11px] font-semibold truncate select-none dark:bg-black/55 dark:text-white/95 dark:backdrop-blur-md dark:shadow-[0_4px_12px_rgba(0,0,0,0.28)]"
              >
                {osmRoadInfo.streetName}
              </span>
            )}

            {avgSpeedReading !== null && displayAvgSpeed !== null && (
              <div
                role="status"
                aria-label={t('Зона средней скорости')}
                data-avg-speed-status={avgSpeedReading.status}
                className={`pointer-events-auto rounded-2xl pl-1.5 pr-2.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.2)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.42)] flex flex-col gap-0.5 shrink-0 overflow-hidden bg-white text-zinc-950 dark:bg-[#1a1f28]/95 dark:text-white select-none ${
                  avgSpeedReading.status === 'crit'
                    ? 'ring-2 ring-[#e53935]/80'
                    : avgSpeedReading.status === 'warn'
                      ? 'ring-2 ring-amber-400/80'
                      : ''
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                      avgSpeedReading.status === 'crit'
                        ? 'bg-[#e53935] text-white md-speed-crit-pulse'
                        : avgSpeedReading.status === 'warn'
                          ? 'bg-amber-400 text-zinc-950'
                          : 'bg-[#2563eb] text-white'
                    }`}
                  >
                    <Gauge className="w-3 h-3" />
                  </div>
                  <div className="flex items-baseline gap-0.5 leading-none">
                    <span className="text-[9px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                      {t('Средняя')}
                    </span>
                    <span
                      className={`font-mono-tabular text-sm font-black leading-none ${
                        avgSpeedReading.status === 'crit'
                          ? 'text-[#e53935]'
                          : avgSpeedReading.status === 'warn'
                            ? 'text-amber-600 dark:text-amber-400'
                            : ''
                      }`}
                    >
                      {displayAvgSpeed}
                    </span>
                    {displayAvgSpeedLimit !== null && (
                      <span className="font-mono-tabular text-[10px] font-bold text-zinc-400 dark:text-zinc-500">
                        /{displayAvgSpeedLimit}
                      </span>
                    )}
                  </div>
                  <span className="h-3.5 w-px bg-zinc-200 dark:bg-white/15 shrink-0" />
                  <span className="font-mono-tabular text-[11px] font-bold leading-none whitespace-nowrap text-zinc-700 dark:text-zinc-200">
                    {formatRouteDistance(avgSpeedReading.remainingM)}
                  </span>
                </div>
                <div className="w-full h-1 rounded-full bg-zinc-200/90 dark:bg-white/12 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ${
                      avgSpeedReading.status === 'crit'
                        ? 'bg-[#e53935]'
                        : avgSpeedReading.status === 'warn'
                          ? 'bg-amber-400'
                          : 'bg-[#2563eb]'
                    }`}
                    style={{ width: `${avgSpeedReading.progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {!destination && upcomingCamera !== null && (
              <div
                title={t('Камера')}
                className="pointer-events-auto rounded-full bg-white text-zinc-950 pl-1.5 pr-2.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.2)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.42)] flex items-center gap-1.5 shrink-0 select-none"
              >
                <div className="w-6 h-6 rounded-full border-[2px] border-[#e53935] bg-white flex items-center justify-center shrink-0">
                  <Camera className="w-3 h-3 text-zinc-950" />
                </div>
                <span className="font-mono-tabular text-xs font-bold leading-none whitespace-nowrap">
                  {formatRouteDistance(upcomingCamera.distanceM)}
                </span>
              </div>
            )}

            {upcomingLimitSign !== null && displayUpcomingLimit !== null && (
              <div
                title={t('Следующий лимит скорости')}
                className="pointer-events-auto rounded-full bg-white text-zinc-950 pl-1.5 pr-2.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.2)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.42)] flex items-center gap-1 shrink-0 select-none"
              >
                <ArrowRight className="w-3 h-3 text-zinc-500 shrink-0" />
                <div className="w-6 h-6 rounded-full bg-white text-zinc-950 border-[2px] border-[#e53935] flex items-center justify-center font-mono-tabular text-[10px] font-black shrink-0">
                  {displayUpcomingLimit}
                </div>
                <span className="font-mono-tabular text-xs font-bold leading-none whitespace-nowrap">
                  {formatRouteDistance(upcomingLimitSign.distanceM)}
                </span>
              </div>
            )}
          </div>
      </div>

      <MapControlsRail
        insetRight={insetRight}
        controlBtnCls={controlBtnCls}
        surfaceCls={surfaceCls}
        offlineOpen={offlineOpen}
        isOffline={isOffline}
        savedPackCount={savedPackCount}
        hasActivePmtiles={activePmtiles !== null}
        view3D={view3D}
        locating={locating}
        followCar={followCar}
        hasGpsFix={hasGpsFix}
        mapBearingDeg={mapBearingDeg}
        headingDeg={heading}
        quickMapApp={quickMapApp}
        navigatorLabel={navigatorLabel}
        onResetNorth={handleResetNorth}
        onToggleOffline={() => {
          setOfflineOpen((o) => !o);
          setPrefsOpen(false);
        }}
        onToggleView3D={() => setView3D((v) => !v)}
        onZoom={handleZoom}
        onRecenter={handleRecenter}
        onOpenExternal={handleOpenExternal}
      />

      {/* Offline Region Packs & PMTiles Dialog */}
      <OfflinePacksDialog
        isOpen={offlineOpen}
        onClose={() => setOfflineOpen(false)}
        centerLat={activeLat}
        centerLon={activeLon}
        routeCoords={activeRoute?.coords}
        routeName={destination?.name}
        isOffline={isOffline}
        activePmtiles={activePmtiles}
        onSelectPmtiles={setActivePmtiles}
        onFlyToBounds={handleFlyToBounds}
        surfaceCls={surfaceCls}
      />

      {prefsOpen && (
        <MapCustomizePanel
          insetLeft={insetLeft}
          insetRight={insetRight}
          insetBottom={insetBottom}
          surfaceCls={surfaceCls}
          mapPrefs={mapPrefs}
          onUpdateMapPrefs={updateMapPrefs}
          onResetMapPrefs={() => {
            setMapPrefs(DEFAULT_MAP_PREFERENCES);
            saveMapPreferences(DEFAULT_MAP_PREFERENCES);
          }}
          onClose={() => setPrefsOpen(false)}
        />
      )}

      {/* Bottom Floating HUD: Speedometer + Limit + Street + Quick Destinations */}
      <div
        data-gesture-ignore="true"
        style={{
          left: 8 + insetLeft,
          right: 8 + insetRight,
          bottom: 8 + insetBottom,
        }}
        className="pointer-events-none absolute z-10 flex items-end justify-between gap-2 flex-wrap sm:flex-nowrap"
      >
        <div
          ref={searchContainerRef}
          className="flex flex-col items-start gap-1.5 min-w-0 flex-1 max-w-[430px]"
        >
          {signToast && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-auto rounded-2xl px-2.5 py-1 flex items-center gap-2 text-xs font-bold ${surfaceCls}`}
            >
              <SignToastGlyph kind={signToast.kind} />
              <span className="truncate max-w-[160px]">{signToast.label}</span>
              {signToast.distanceM !== undefined && (
                <span className="font-mono-tabular text-[11px] opacity-75 shrink-0">
                  {formatRouteDistance(signToast.distanceM)}
                </span>
              )}
            </div>
          )}

          {/* Unobtrusive Road Weather Advisory (docked bottom-left above search / route card) */}
          {roadWeatherAlert &&
            roadWeatherAlert.kind !== dismissedWeatherKind &&
            !osmRoadInfo?.wrongWay &&
            !pickMode && (
              <div
                role="status"
                data-testid="road-weather-alert"
                className={`pointer-events-auto w-full rounded-xl px-3 py-2 flex items-center gap-2.5 shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:backdrop-blur-md dark:shadow-[0_10px_28px_rgba(0,0,0,0.38)] ${
                  roadWeatherAlert.kind === 'ice'
                    ? 'bg-sky-50/95 text-sky-950 dark:bg-sky-950/85 dark:text-sky-100'
                    : roadWeatherAlert.kind === 'storm'
                      ? 'bg-indigo-50/95 text-indigo-950 dark:bg-indigo-950/85 dark:text-indigo-100'
                      : roadWeatherAlert.kind === 'fog'
                        ? 'bg-amber-50/95 text-amber-950 dark:bg-amber-950/85 dark:text-amber-100'
                        : 'bg-white text-zinc-900 dark:bg-[#0d1118]/85 dark:text-zinc-100'
                }`}
              >
                {roadWeatherAlert.kind === 'ice' ? (
                  <Snowflake className="w-4 h-4 shrink-0 text-sky-500 dark:text-sky-300" />
                ) : roadWeatherAlert.kind === 'storm' ? (
                  <CloudLightning className="w-4 h-4 shrink-0 text-indigo-500 dark:text-indigo-300" />
                ) : roadWeatherAlert.kind === 'fog' ? (
                  <CloudFog className="w-4 h-4 shrink-0 text-amber-500 dark:text-amber-300" />
                ) : roadWeatherAlert.kind === 'snow' ? (
                  <CloudSnow className="w-4 h-4 shrink-0 text-sky-500 dark:text-sky-300" />
                ) : (
                  <CloudRainSolid className="w-4 h-4 shrink-0 text-sky-500 dark:text-sky-300" />
                )}
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-xs font-bold truncate">
                    {getRoadWeatherAlertCopy(roadWeatherAlert.kind).title}
                  </div>
                  <div className="text-[11px] opacity-80 truncate">
                    {getRoadWeatherAlertCopy(roadWeatherAlert.kind).hint}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedWeatherKind(roadWeatherAlert.kind)}
                  aria-label={t('Скрыть предупреждение')}
                  className="w-7 h-7 rounded-lg flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

          {/* Unified Search Card (docked bottom-left, expands upward above pill) */}
          {(!destination || searchOpen || Boolean(assigningShortcutId)) && (
            <MapSearchCard
              expandDirection="up"
              searchQuery={searchQuery}
              searchFocused={searchFocused}
              searchOpen={searchOpen}
              searchLoading={searchLoading}
              searchPerformed={searchPerformed}
              searchResults={searchResults}
              recentDestinations={recentDestinations}
              poiShortcuts={quickSearchPoiShortcuts}
              weatherTemp={formattedCurrentTemp}
              weatherTitle={weather ? describeWmoCode(weather.weatherCode) : t('Температура')}
              weatherIcon={
                weather
                  ? renderWeatherFilledGlyph(
                      weather.weatherCode,
                      weather.isDay,
                      'w-[20px] h-[20px] shrink-0',
                    )
                  : null
              }
              onQueryChange={(value) => {
                setSearchQuery(value);
                if (!value.trim()) {
                  setSearchOpen(false);
                  setSearchResults([]);
                  setSearchPerformed(false);
                }
              }}
              onSubmit={(query) => {
                void runSearch(query);
              }}
              onFocus={() => {
                setSearchFocused(true);
                if (searchResults.length > 0 || searchPerformed) {
                  setSearchOpen(true);
                }
              }}
              onToggleExpand={() => {
                const trimmed = searchQuery.trim();
                const isExpanded =
                  (searchFocused && !trimmed) ||
                  (searchOpen &&
                    Boolean(trimmed) &&
                    (searchResults.length > 0 || (searchPerformed && !searchLoading)));
                if (isExpanded) {
                  setSearchFocused(false);
                  setSearchOpen(false);
                } else {
                  setSearchFocused(true);
                  if (trimmed && (searchResults.length > 0 || searchPerformed)) {
                    setSearchOpen(true);
                  }
                }
              }}
              onClearQuery={() => {
                setSearchQuery('');
                setSearchResults([]);
                setSearchPerformed(false);
                setSearchOpen(false);
                setSearchFocused(true);
              }}
              onShortcutClick={(item) => {
                setSearchFocused(false);
                handleShortcutClick(item);
              }}
              onSelectPlace={(place) => {
                setSearchFocused(false);
                handleSelectPlace(place);
              }}
              onClearRecent={() => {
                clearRecentDestinations();
                setRecentDestinations([]);
              }}
              onRemoveRecent={(lat, lng) => {
                setRecentDestinations(removeRecentDestination(lat, lng));
              }}
            />
          )}

          {/* Standalone Larger Lane Guidance Card above the Route Guidance Card */}
          {destination && (() => {
            const laneResolution = resolveSmartLaneGuidance({
              maneuver: guidance?.nextManeuver ?? activeRoute?.nextManeuver ?? null,
              distanceToTurnM: guidance?.distanceToNextTurnM ?? null,
              throughLanes: activeRoute?.throughLanes,
              progressM: routeSnap?.progressM ?? null,
              maxShowDistanceM: 500,
            });
            return laneResolution ? (
              <LaneGuidanceStrip lanes={laneResolution.lanes} source={laneResolution.source} />
            ) : null;
          })()}

          {/* Active Route Guidance Card (docked bottom-left so forward road stays clear) */}
          {destination && (
            <div className={`pointer-events-auto w-full rounded-xl px-2.5 py-2 flex flex-col gap-1.5 ${surfaceCls}`}>
              {/* Alternative Routes Selector (expands upward above guidance row) */}
              {routes.length > 1 && (
                <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {routes.map((r, idx) => {
                    const isActive = idx === selectedRouteIndex;
                    const deltaMin = Math.round((r.durationMillis - routes[0].durationMillis) / 60_000);
                    return (
                      <button
                        key={`${r.distanceMeters}-${r.durationMillis}-${idx}`}
                        type="button"
                        onClick={() => handleSelectRouteIndex(idx)}
                        aria-pressed={isActive}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-bold font-mono-tabular flex items-center gap-1 shrink-0 car-transition cursor-pointer active:scale-95 ${
                          isActive
                            ? 'bg-[var(--accent-color)] text-white shadow-sm'
                            : 'bg-zinc-200/70 dark:bg-white/8 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300/70 dark:hover:bg-white/14'
                        }`}
                      >
                        <span>{formatRouteDuration(r.durationMillis)}</span>
                        {idx > 0 && deltaMin > 0 && (
                          <span className={isActive ? 'opacity-85' : 'text-amber-600 dark:text-amber-400'}>
                            +{deltaMin}
                          </span>
                        )}
                        <span className="opacity-70">· {formatRouteDistance(r.distanceMeters)}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Sharp Bend Warning Banner */}
              {mapPrefs.showSharpBends && guidance?.upcomingBend && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-500/18 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                  <span className="flex-1 min-w-0 truncate">
                    {t('Опасный поворот')} · {guidance.upcomingBend.comfortSpeedKmh} {speedUnitText}
                  </span>
                  <span className="font-mono-tabular shrink-0">
                    {formatRouteDistance(guidance.upcomingBend.distanceM)}
                  </span>
                </div>
              )}

              {/* Integrated Speed Camera Warning Strip */}
              {upcomingCamera !== null && (
                <div
                  role="status"
                  aria-label={upcomingCamera.hazard.isRedLight ? t('Камера красного света') : t('Камера')}
                  className="hud-card-in flex items-center gap-2 px-2 py-1 rounded-lg bg-zinc-900/[0.06] dark:bg-black/35 text-zinc-900 dark:text-white text-[11px] font-bold"
                >
                  <span className="w-4.5 h-4.5 rounded-full bg-white border-[2px] border-[#e53935] flex items-center justify-center shrink-0">
                    <Camera className="w-2.5 h-2.5 text-zinc-950" />
                  </span>
                  <span className="flex-1 min-w-0 truncate">
                    {upcomingCamera.hazard.isRedLight
                      ? t('Камера красного света через {}', formatRouteDistance(upcomingCamera.distanceM))
                      : t('Камера через {}', formatRouteDistance(upcomingCamera.distanceM))}
                  </span>
                  {upcomingCamera.hazard.maxspeed !== null && (
                    <span className="w-5 h-5 rounded-full bg-white text-zinc-950 border-[2px] border-[#e53935] flex items-center justify-center font-mono-tabular text-[9px] font-black leading-none shrink-0">
                      {convertSpeedValue(upcomingCamera.hazard.maxspeed, speedUnit, language)}
                    </span>
                  )}
                </div>
              )}

              {bookmarkDraftOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveBookmarkDraft();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    value={bookmarkDraftName}
                    onChange={(e) => {
                      bookmarkDraftDirtyRef.current = true;
                      setBookmarkDraftName(e.target.value);
                    }}
                    placeholder={t('Название закладки')}
                    aria-label={t('Название закладки')}
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-zinc-200/75 dark:bg-white/10 text-xs font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!bookmarkDraftName.trim()}
                    className="h-8 px-2.5 rounded-lg bg-[var(--accent-color)] text-white text-xs font-bold disabled:opacity-45 cursor-pointer shrink-0 active:scale-95"
                  >
                    {t('Сохранить')}
                  </button>
                </form>
              )}

              {/* Route Progress Bar with Navigation Arrow */}
              {activeRoute && guidance && (() => {
                const progressPct = Math.min(100, Math.max(0, guidance.progressPct));
                const clampedArrowPct = `clamp(8px, ${progressPct}%, calc(100% - 8px))`;
                return (
                  <div className="relative h-2.5 flex items-center" aria-hidden="true">
                    <div className="h-[3px] w-full rounded-full bg-blue-500/14 dark:bg-white/12 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-500 transition-[width] duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-blue-500/20 dark:bg-blue-400/25 flex items-center justify-center transition-[left] duration-300"
                      style={{ left: clampedArrowPct }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="w-2.5 h-2.5 text-blue-500 dark:text-blue-400 translate-x-[0.5px]"
                        fill="currentColor"
                      >
                        <path d="M4 4.5 20.5 12 4 19.5l3.2-7.5L4 4.5Z" />
                      </svg>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center gap-2.5">
                <div className="w-12 h-12 rounded-full bg-[var(--accent-color)] flex items-center justify-center shrink-0 shadow-[0_6px_16px_-2px_rgba(0,0,0,0.32)]">
                  <ManeuverGlyph
                    maneuver={guidance?.nextManeuver ?? activeRoute?.nextManeuver ?? null}
                    className="w-7 h-7 text-white"
                  />
                </div>
                <div className="flex-1 min-w-0 leading-tight">
                  {guidance?.distanceToNextTurnM !== null && guidance?.distanceToNextTurnM !== undefined && !guidance.arrived && (
                    <div
                      data-testid="route-turn-distance"
                      className="text-[14px] font-black text-[var(--accent-color)] font-mono-tabular leading-tight"
                    >
                      {t('через {}', formatRouteDistance(guidance.distanceToNextTurnM))}
                    </div>
                  )}
                  <div
                    data-testid="route-turn-label"
                    className="text-[14px] font-normal text-zinc-900 dark:text-zinc-100 leading-snug break-words"
                  >
                    {guidance?.arrived
                      ? t('Вы прибываете в пункт назначения')
                      : guidance?.nextManeuver
                        ? guidance.nextManeuver.label
                        : destination.name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[12px] font-normal text-zinc-600 dark:text-zinc-300 font-mono-tabular min-w-0">
                    {rerouting ? (
                      <span className="font-sans text-[var(--accent-color)] flex items-center gap-1 min-w-0">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span className="truncate">{t('Перестроение маршрута...')}</span>
                      </span>
                    ) : activeRoute && guidance ? (
                      <div className="flex items-center gap-1 whitespace-nowrap shrink-0">
                        <span>{formatRouteDuration(guidance.remainingDurationMs)}</span>
                        <span className="opacity-50">·</span>
                        <span>{formatRouteDistance(guidance.remainingDistanceM)}</span>
                        {!guidance.arrived && formatEtaTime(guidance.remainingDurationMs) && (
                          <>
                            <span className="opacity-50">·</span>
                            <span>{formatEtaTime(guidance.remainingDurationMs)}</span>
                          </>
                        )}
                      </div>
                    ) : routeError ? (
                      <span className="text-amber-600 dark:text-amber-400 font-sans truncate">
                        {routeError}
                      </span>
                    ) : (
                      <span className="font-sans opacity-80 truncate">{t('Загрузка маршрута...')}</span>
                    )}
                    {guidance?.followingManeuver &&
                      !guidance.arrived &&
                      guidance.followingManeuver.type !== 'arrive' &&
                      (guidance.distanceAfterNextTurnM ?? Number.POSITIVE_INFINITY) <= 400 && (
                        <span
                          title={guidance.followingManeuver.label}
                          className="ml-auto hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-200/75 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 font-sans text-[11px] font-bold shrink-0"
                        >
                          <span className="opacity-70">{t('затем')}</span>
                          <ManeuverGlyph
                            maneuver={guidance.followingManeuver}
                            className="w-3.5 h-3.5 text-current shrink-0"
                          />
                        </span>
                      )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {activeRoute && (
                    <button
                      type="button"
                      onClick={handleToggleGuidanceView}
                      aria-label={followCar ? t('Обзор') : t('Вести')}
                      title={followCar ? t('Обзор') : t('Вести')}
                      className={`w-9 h-9 rounded-full flex items-center justify-center car-transition cursor-pointer shrink-0 active:scale-95 ${
                        followCar
                          ? 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200/80 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/16'
                          : 'bg-blue-500 text-white hover:bg-blue-600 shadow-sm'
                      }`}
                    >
                      {followCar ? (
                        <Route className="w-5 h-5" />
                      ) : (
                        <Navigation className="w-5 h-5" fill="currentColor" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleBookmarkDraft}
                    aria-label={t('В закладки')}
                    title={t('В закладки')}
                    aria-expanded={bookmarkDraftOpen}
                    className={`w-9 h-9 rounded-full flex items-center justify-center car-transition cursor-pointer shrink-0 active:scale-95 ${
                      isDestinationBookmarked || bookmarkDraftOpen
                        ? 'bg-blue-500/20 text-blue-600 hover:bg-blue-500/28 dark:bg-blue-400/24 dark:text-blue-300 dark:hover:bg-blue-400/32'
                        : 'bg-blue-500/12 text-blue-600 hover:bg-blue-500/20 dark:bg-blue-400/16 dark:text-blue-400 dark:hover:bg-blue-400/24'
                    }`}
                  >
                    {isDestinationBookmarked ? (
                      <MapPinCheck className="w-5 h-5" />
                    ) : (
                      <MapPinPlus className="w-5 h-5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    aria-label={t('Сбросить маршрут')}
                    title={t('Сбросить маршрут')}
                    className="w-9 h-9 rounded-full bg-[#E53935] text-white hover:bg-[#D32F2F] shadow-sm flex items-center justify-center car-transition cursor-pointer shrink-0 active:scale-95"
                  >
                    <X className="w-5 h-5" strokeWidth={2.4} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Compact Quick-Destination Pill + Expandable Places Popover */}
        <div ref={placesMenuRef} className="pointer-events-auto relative shrink-0">
          {placesMenuOpen && (
            <div
              role="dialog"
              aria-label={t('Места и точки')}
              className={`absolute bottom-full right-0 mb-1.5 w-[290px] max-w-[calc(100vw-32px)] rounded-2xl p-2.5 flex flex-col gap-2.5 ${surfaceCls}`}
            >
              {/* Top 2-button Tab Switcher: Закладки | История */}
              <div
                role="tablist"
                className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-zinc-200/70 dark:bg-white/8"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={placesMenuTab === 'bookmarks'}
                  onClick={() => setPlacesMenuTab('bookmarks')}
                  className={`h-8 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 car-transition cursor-pointer ${
                    placesMenuTab === 'bookmarks'
                      ? 'bg-[var(--accent-color)] text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5 shrink-0" fill="currentColor" />
                  <span>{t('Закладки')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={placesMenuTab === 'history'}
                  onClick={() => {
                    setPlacesMenuTab('history');
                    setAddingBookmark(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 car-transition cursor-pointer ${
                    placesMenuTab === 'history'
                      ? 'bg-[var(--accent-color)] text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('История')}</span>
                </button>
              </div>

              {placesMenuTab === 'bookmarks' ? (
                <>
                  <div className="flex flex-col gap-1 max-h-[210px] overflow-y-auto car-scroll">
                    {savedPlaceShortcuts.map((item) => {
                      const hasSavedCoords =
                        item.lat !== null &&
                        item.lng !== null &&
                        Number.isFinite(item.lat) &&
                        Number.isFinite(item.lng);
                      const label = getShortcutDisplayLabel(item);
                      const isCustom = item.kind === 'custom';
                      return (
                        <div
                          key={item.id}
                          className="flex items-center gap-2 px-1.5 py-1 rounded-xl hover:bg-zinc-200/45 dark:hover:bg-white/6"
                        >
                          <button
                            type="button"
                            onClick={() => handleShortcutClick(item)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${getShortcutBadgeBgClass(item.kind)}`}>
                              <ShortcutGlyph kind={item.kind} />
                            </div>
                            <div className="min-w-0 flex-1 leading-tight">
                              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {label}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {hasSavedCoords
                                  ? item.address || `${item.lat!.toFixed(4)}, ${item.lng!.toFixed(4)}`
                                  : t('Не задана')}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => startAssigningShortcut(item)}
                            aria-label={t('Изменить {}', label)}
                            title={t('Изменить {}', label)}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300/75 dark:hover:bg-white/14 cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {(hasSavedCoords || isCustom) && (
                            <button
                              type="button"
                              onClick={() =>
                                isCustom
                                  ? handleDeleteCustomShortcut(item.id)
                                  : handleClearShortcutCoord(item.id)
                              }
                              aria-label={t('Очистить точку')}
                              title={t('Очистить точку')}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-red-500 hover:bg-red-500/15 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {addingBookmark ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleStartNewBookmark();
                      }}
                      className="flex items-center gap-1.5 pt-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={newBookmarkName}
                        onChange={(e) => setNewBookmarkName(e.target.value)}
                        placeholder={t('Название закладки')}
                        aria-label={t('Название закладки')}
                        className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-zinc-200/75 dark:bg-white/10 text-xs font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newBookmarkName.trim()}
                        className="h-9 px-2.5 rounded-xl bg-[var(--accent-color)] text-white text-xs font-bold disabled:opacity-45 cursor-pointer shrink-0"
                      >
                        {t('Сохранить')}
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingBookmark(true)}
                      className="h-9 px-2.5 rounded-xl bg-zinc-200/55 dark:bg-white/7 hover:bg-zinc-300/70 dark:hover:bg-white/14 text-xs font-semibold text-zinc-800 dark:text-zinc-100 flex items-center justify-center gap-1.5 car-transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('Добавить закладку')}</span>
                    </button>
                  )}
                </>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {recentDestinations.length === 0 ? (
                    <div className="py-6 text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {t('История поездок пуста')}
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col gap-1 max-h-[240px] overflow-y-auto car-scroll">
                        {recentDestinations.map((place, idx) => (
                          <div
                            key={`hist-${place.lat}-${place.lng}-${idx}`}
                            className="flex items-center gap-1.5 px-1.5 py-1 rounded-xl hover:bg-zinc-200/45 dark:hover:bg-white/6"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                handleSelectPlace(place);
                                setPlacesMenuOpen(false);
                              }}
                              className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="w-7 h-7 rounded-lg bg-zinc-200/75 dark:bg-white/10 flex items-center justify-center text-zinc-500 dark:text-zinc-300 shrink-0">
                                <Clock className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0 flex-1 leading-tight">
                                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                  {place.name}
                                </div>
                                {place.address && (
                                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                    {place.address}
                                  </div>
                                )}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBookmarkRecent(place)}
                              aria-label={t('В закладки')}
                              title={t('В закладки')}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-300 hover:bg-zinc-300/75 dark:hover:bg-white/14 cursor-pointer shrink-0"
                            >
                              <Bookmark className="w-3.5 h-3.5" fill="currentColor" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setRecentDestinations(removeRecentDestination(place.lat, place.lng))
                              }
                              aria-label={t('Удалить из истории')}
                              title={t('Удалить из истории')}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-red-500 hover:bg-red-500/12 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          clearRecentDestinations();
                          setRecentDestinations([]);
                        }}
                        className="h-8 rounded-xl text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:text-red-500 hover:bg-red-500/10 car-transition cursor-pointer"
                      >
                        {t('Очистить историю')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div className={`flex items-center p-1 rounded-full ${surfaceCls}`}>
            {primaryBarShortcuts.map((item, idx) => {
              const hasSavedCoords =
                item.lat !== null &&
                item.lng !== null &&
                Number.isFinite(item.lat) &&
                Number.isFinite(item.lng);
              const isAssigningThis = assigningShortcutId === item.id;
              const distanceM = hasSavedCoords
                ? haversineDistanceMeters(activeLat, activeLon, item.lat!, item.lng!)
                : null;
              return (
                <React.Fragment key={item.id}>
                  {idx > 0 && (
                    <span
                      aria-hidden="true"
                      className="w-px h-5 mx-0.5 bg-zinc-200 dark:bg-white/12 shrink-0"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleShortcutClick(item)}
                    className={`min-h-[36px] px-2.5 py-0.5 rounded-full flex items-center gap-1.5 whitespace-nowrap car-transition cursor-pointer active:scale-95 shrink-0 ${
                      isAssigningThis
                        ? 'bg-[var(--accent-color)] text-white'
                        : 'text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-white/10'
                    }`}
                  >
                    {item.kind === 'home' ? (
                      <HomeSolid
                        className={`w-4 h-4 shrink-0 ${
                          isAssigningThis ? 'text-white' : 'text-blue-500 dark:text-blue-400'
                        }`}
                      />
                    ) : item.kind === 'work' ? (
                      <BriefcaseSolid
                        className={`w-4 h-4 shrink-0 ${
                          isAssigningThis ? 'text-white' : 'text-amber-500 dark:text-amber-400'
                        }`}
                      />
                    ) : (
                      <ShortcutGlyph
                        kind={item.kind}
                        colored={!isAssigningThis}
                        className="w-4 h-4 shrink-0"
                      />
                    )}
                    <span className="flex flex-col items-start leading-tight text-left">
                      <span className="text-[12px] font-semibold">
                        {getShortcutDisplayLabel(item)}
                      </span>
                      {distanceM !== null && Number.isFinite(distanceM) && (
                        <span
                          className={`text-[10px] leading-none font-medium font-mono-tabular ${
                            isAssigningThis
                              ? 'text-white/85'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {formatRouteDistance(distanceM)}
                        </span>
                      )}
                    </span>
                  </button>
                </React.Fragment>
              );
            })}

            <span
              aria-hidden="true"
              className="w-px h-5 mx-0.5 bg-zinc-200 dark:bg-white/12 shrink-0"
            />

            <button
              type="button"
              onClick={() => {
                setPlacesMenuOpen((o) => !o);
                setPrefsOpen(false);
              }}
              aria-label={t('Ещё места')}
              title={t('Ещё места')}
              aria-expanded={placesMenuOpen}
              className={`h-[36px] px-2.5 rounded-full flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap car-transition cursor-pointer active:scale-95 shrink-0 ${
                placesMenuOpen
                  ? 'bg-[var(--accent-color)] text-white'
                  : 'text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-white/10'
              }`}
            >
              <LayoutGrid
                className={`w-[15px] h-[15px] shrink-0 ${
                  placesMenuOpen ? 'text-white' : 'text-blue-500 dark:text-blue-400'
                }`}
              />
              <span>{t('Ещё')}</span>
            </button>

            <span
              aria-hidden="true"
              className="w-px h-5 mx-0.5 bg-zinc-200 dark:bg-white/12 shrink-0"
            />

            <button
              type="button"
              onClick={() => {
                setPrefsOpen((o) => !o);
                setOfflineOpen(false);
                setPlacesMenuOpen(false);
              }}
              aria-label={t('Вид и производительность')}
              title={t('Вид и производительность')}
              aria-pressed={prefsOpen}
              className={`relative h-[36px] w-[36px] rounded-full flex items-center justify-center car-transition cursor-pointer active:scale-95 shrink-0 ${
                prefsOpen
                  ? 'bg-[var(--accent-color)] text-white'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              {!prefsOpen && mapPrefs.perfMode === 'eco' && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
