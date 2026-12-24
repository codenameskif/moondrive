import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Briefcase,
  Camera,
  Clock,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CornerUpLeft,
  CornerUpRight,
  Disc3,
  Droplets,
  Flag,
  Fuel,
  HardDrive,
  Home,
  LayoutGrid,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Pencil,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Search,
  SlidersHorizontal,
  Snowflake,
  SquareParking,
  Trash2,
  Undo2,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { ToggleTrack } from '../ToggleSwitch';
import {
  OpenFreeVectorMap,
  type VectorRouteTarget,
  type VectorSearchPin,
  type VectorSearchPinKind,
} from '../map/OpenFreeVectorMap';
import { LaneGuidanceStrip } from '../map/LaneGuidanceStrip';
import { NavigatorAppIcon } from '../map/NavigatorAppIcon';
import { OfflinePacksDialog } from '../map/OfflinePacksDialog';
import {
  OFFLINE_PACKS_EVENT,
  isBrowserOffline,
  loadOfflinePacks,
  type ActivePmtilesArchive,
} from '../../utils/offlineMapCache';
import { renderWeatherGlyph } from '../weather/WeatherIcon';
import {
  clearRecentDestinations,
  computeMapRoutes,
  formatRouteDistance,
  formatRouteDuration,
  loadMapShortcuts,
  loadRecentDestinations,
  removeRecentDestination,
  resolveLaneGuidanceForManeuver,
  reverseGeocodeMapPlace,
  saveMapShortcuts,
  saveRecentDestination,
  searchMapPlaces,
  type MapPlaceResult,
  type MapRouteResult,
  type MapShortcutItem,
  type RecentDestinationItem,
  type RouteManeuver,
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
  buildRouteCumulativeDistances,
  clearActiveRouteDestination,
  computeActiveGuidance,
  computeDynamicCameraTarget,
  computeNextTurnArrow,
  detectSharpBends,
  evaluateOffRoute,
  findClosestAheadCamera,
  findClosestAheadRouteCamera,
  findUpcomingSpeedLimitChange,
  formatEtaTime,
  saveActiveRouteDestination,
  snapPositionToRoute,
  type OffRouteState,
} from '../../utils/mapNavigation';
import { playHazardAlertBeep, playSpeedLimitBeep } from '../../utils/soundAlert';
import {
  DEFAULT_MAP_PREFERENCES,
  loadMapPreferences,
  saveMapPreferences,
  type MapMarkerOffset,
  type MapMarkerSize,
  type MapMarkerStyle,
  type MapPerfMode,
  type MapPreferences,
} from '../../utils/mapPreferences';
import { getNavigatorLabel, launchExternalNavigator } from '../../utils/navigation';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { convertSpeedValue, speedUnitLabel } from '../../utils/units';
import {
  evaluateRoadWeatherAlert,
  fetchDestinationHourlyForecast,
  pickForecastForTimestamp,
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

const DEFAULT_CENTER_RU = { lat: 55.751244, lng: 37.618423 };
const DEFAULT_CENTER_KK = { lat: 43.238949, lng: 76.889709 };

function ManeuverGlyph({ maneuver }: { maneuver: RouteManeuver | null }) {
  const cls = 'w-6 h-6 text-white';
  if (!maneuver) return <ArrowUp className={cls} />;
  if (maneuver.type === 'arrive') return <Flag className={cls} />;
  if (maneuver.type === 'roundabout' || maneuver.type === 'rotary') {
    return <RotateCw className={cls} />;
  }
  switch (maneuver.modifier) {
    case 'left':
    case 'sharp left':
    case 'slight left':
      return <CornerUpLeft className={cls} />;
    case 'right':
    case 'sharp right':
    case 'slight right':
      return <CornerUpRight className={cls} />;
    case 'uturn':
      return <Undo2 className={cls} />;
    default:
      return <ArrowUp className={cls} />;
  }
}

function ShortcutGlyph({ kind }: { kind: MapShortcutItem['kind'] }) {
  const cls = 'w-4 h-4 shrink-0';
  switch (kind) {
    case 'home':
      return <Home className={cls} />;
    case 'work':
      return <Briefcase className={cls} />;
    case 'fuel':
      return <Fuel className={cls} />;
    case 'repair':
      return <Wrench className={cls} />;
    case 'parking':
      return <SquareParking className={cls} />;
    case 'car_wash':
      return <Droplets className={cls} />;
    case 'tyres':
      return <Disc3 className={cls} />;
    case 'custom':
      return <Bookmark className={cls} />;
    default:
      return <MapPin className={cls} />;
  }
}

function getShortcutDisplayLabel(item: MapShortcutItem): string {
  switch (item.id) {
    case 'home':
      return t('Дом');
    case 'work':
      return t('Работа');
    case 'fuel':
      return t('АЗС');
    case 'repair':
      return t('СТО');
    case 'parking':
      return t('Парковка');
    case 'car_wash':
      return t('Мойка');
    case 'tyres':
      return t('Шиномонтаж');
    default:
      return item.label;
  }
}

function getRoadWeatherAlertCopy(kind: RoadWeatherAlertKind): { title: string; hint: string } {
  switch (kind) {
    case 'ice':
      return {
        title: t('Возможен гололёд'),
        hint: t('Снизьте скорость и держите увеличенную дистанцию'),
      };
    case 'storm':
      return {
        title: t('Гроза и осадки'),
        hint: t('Ухудшена видимость — соблюдайте дистанцию'),
      };
    case 'fog':
      return {
        title: t('Туман на дороге'),
        hint: t('Включите ближний свет и противотуманные фары'),
      };
    case 'snow':
      return {
        title: t('Снегопад'),
        hint: t('Избегайте резких манёвров и торможений'),
      };
    case 'rain':
    default:
      return {
        title: t('Дождь'),
        hint: t('Мокрый асфальт — тормозной путь увеличен'),
      };
  }
}

type SignToastKind = 'camera';

interface SignToastState {
  kind: SignToastKind;
  label: string;
  distanceM?: number;
}

function SignToastGlyph({ kind: _kind }: { kind: SignToastKind }) {
  return (
    <div className="w-5 h-5 rounded-full border-2 border-[#e53935] bg-white flex items-center justify-center shrink-0">
      <Camera className="w-3 h-3 text-zinc-950" />
    </div>
  );
}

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

  // Always start clean with quick buttons (clear any stale route from previous sessions)
  const [destination, setDestination] = useState<VectorRouteTarget | null>(null);
  const [routes, setRoutes] = useState<MapRouteResult[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  useEffect(() => {
    clearActiveRouteDestination();
  }, []);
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

  const rawSpeedKmh = telemetry.speedKmh ?? gps.speedKmh ?? 0;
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

      setRouteError(null);
      prevSnapIdxRef.current = 0;
      setRoutes(found);
      setSelectedRouteIndex(0);
      if (!isReroute) {
        setFitRouteSignal((s) => s + 1);
      }
    },
    [],
  );

  // Persist active route destination & selected alternative for reload restoration
  useEffect(() => {
    if (!destination) return;
    saveActiveRouteDestination(destination, selectedRouteIndex);
  }, [destination, selectedRouteIndex]);

  // Fetch initial routes whenever destination changes
  useEffect(() => {
    if (!destination) return;
    void fetchRoutesForTarget(activeLat, activeLon, destination, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination]);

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
                    : item.searchQuery;
        skipNextDebounceRef.current = true;
        setSearchQuery(q);
        setSearchOpen(true);
        if (
          item.kind === 'fuel' ||
          item.kind === 'repair' ||
          item.kind === 'parking' ||
          item.kind === 'car_wash' ||
          item.kind === 'tyres'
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
  const allPoiShortcuts = useMemo(
    () => shortcuts.filter((item) => Boolean(item.searchQuery)),
    [shortcuts],
  );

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
    'bg-white/94 dark:bg-[#19202d]/92 text-zinc-900 dark:text-zinc-100 shadow-[0_8px_28px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_34px_rgba(0,0,0,0.52)] backdrop-blur-md';

  const controlBtnCls =
    'w-11 h-11 rounded-2xl flex items-center justify-center car-transition cursor-pointer active:scale-95';

  return (
    <section
      aria-label={t('Встроенная карта')}
      className="relative w-full h-full overflow-hidden bg-[#eef1f6] dark:bg-[#181b22]"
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
      />

      {/* Top-Left: Search OR Active Route Guidance Card */}
      <div
        ref={searchContainerRef}
        data-gesture-ignore="true"
        style={{
          left: 12 + insetLeft,
          width: `min(${destination && !searchOpen && !assigningShortcutId ? 460 : 416}px, calc(100% - ${176 + insetLeft + insetRight}px))`,
        }}
        className="pointer-events-none absolute top-3 z-10 flex flex-col gap-1.5"
      >
        {/* Search Input (collapses into the route card while a route is active) */}
        {(!destination || searchOpen || Boolean(assigningShortcutId)) && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(searchQuery);
            }}
            className={`pointer-events-auto relative flex items-center gap-2 rounded-2xl px-3 h-12 ${surfaceCls}`}
          >
            <Search className="w-5 h-5 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => {
                setSearchFocused(true);
                if (searchResults.length > 0 || searchPerformed || recentDestinations.length > 0) {
                  setSearchOpen(true);
                }
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setSearchOpen(false);
                  setSearchResults([]);
                  setSearchPerformed(false);
                }
              }}
              placeholder={t('Поиск адреса или места...')}
              aria-label={t('Поиск адреса или места...')}
              className="flex-1 min-w-0 bg-transparent text-sm font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 outline-none"
            />
            {searchLoading && (
              <Loader2 className="w-4 h-4 text-[var(--accent-color)] animate-spin shrink-0" />
            )}
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setSearchPerformed(false);
                  setSearchOpen(false);
                }}
                aria-label={t('Очистить поиск')}
                className="w-8 h-8 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>
        )}

        {/* Quick Nearby Category Chips (appear directly under the focused search bar) */}
        {searchFocused && !searchQuery.trim() && allPoiShortcuts.length > 0 && (!destination || searchOpen || Boolean(assigningShortcutId)) && (
          <div className={`pointer-events-auto rounded-2xl p-1.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto car-scroll ${surfaceCls}`}>
            {allPoiShortcuts.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSearchFocused(false);
                  handleShortcutClick(item);
                }}
                className="flex-auto h-9 px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-200/60 dark:bg-white/8 hover:bg-zinc-300/75 dark:hover:bg-white/15 car-transition cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
              >
                <ShortcutGlyph kind={item.kind} />
                <span>{getShortcutDisplayLabel(item)}</span>
              </button>
            ))}
          </div>
        )}

        {/* Search Results / Recent Destinations Dropdown */}
        {searchOpen && !searchQuery.trim() && recentDestinations.length > 0 && (
          <div className={`pointer-events-auto rounded-2xl p-1.5 max-h-[42vh] overflow-y-auto car-scroll flex flex-col gap-0.5 ${surfaceCls}`}>
            <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                {t('Недавние поездки')}
              </span>
              <button
                type="button"
                onClick={() => {
                  clearRecentDestinations();
                  setRecentDestinations([]);
                  setSearchOpen(false);
                }}
                className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
              >
                {t('Очистить')}
              </button>
            </div>
            {recentDestinations.map((place, idx) => (
              <div
                key={`recent-${place.lat}-${place.lng}-${idx}`}
                className="flex items-center gap-1 rounded-xl hover:bg-zinc-200/70 dark:hover:bg-zinc-700/60 car-transition"
              >
                <button
                  type="button"
                  onClick={() => handleSelectPlace(place)}
                  className="flex-1 min-w-0 min-h-[48px] px-3 py-2 flex items-start gap-2.5 text-left cursor-pointer"
                >
                  <Clock className="w-4 h-4 mt-0.5 text-zinc-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {place.name}
                    </div>
                    {place.address && (
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                        {place.address}
                      </div>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRecentDestinations(removeRecentDestination(place.lat, place.lng))}
                  aria-label={t('Удалить из истории')}
                  className="w-9 h-9 mr-1 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-100 hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {searchOpen && (searchResults.length > 0 || (searchPerformed && !searchLoading)) && (
          <div className={`pointer-events-auto rounded-2xl p-1.5 max-h-[42vh] overflow-y-auto car-scroll flex flex-col gap-0.5 ${surfaceCls}`}>
            {searchResults.length === 0 ? (
              <div className="px-3 py-3 text-sm text-zinc-500 dark:text-zinc-400 text-center">
                {t('Ничего не найдено')}
              </div>
            ) : (
              searchResults.map((place, idx) => (
                <button
                  key={`${place.lat}-${place.lng}-${idx}`}
                  type="button"
                  onClick={() => handleSelectPlace(place)}
                  className="w-full min-h-[48px] px-3 py-2 rounded-xl flex items-start gap-2.5 text-left hover:bg-zinc-200/70 dark:hover:bg-zinc-700/60 car-transition cursor-pointer"
                >
                  <MapPin className="w-4 h-4 mt-0.5 text-[var(--accent-color)] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {place.name}
                    </div>
                    {place.address && (
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                        {place.address}
                      </div>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* Wrong-Way One-Way Road Warning Banner */}
        {osmRoadInfo?.wrongWay && (
          <div
            role="alert"
            className="pointer-events-auto rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 bg-red-600 text-white shadow-xl animate-pulse"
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

        {/* Unobtrusive Road Weather Advisory (Rain / Fog / Snow / Storm / Black Ice) */}
        {roadWeatherAlert &&
          roadWeatherAlert.kind !== dismissedWeatherKind &&
          !osmRoadInfo?.wrongWay &&
          !pickMode && (
            <div
              role="status"
              className={`pointer-events-auto rounded-2xl px-3 py-2 flex items-center gap-2.5 backdrop-blur-md shadow-[0_6px_22px_rgba(15,23,42,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.4)] ${
                roadWeatherAlert.kind === 'ice'
                  ? 'bg-sky-500/20 dark:bg-sky-500/24 text-sky-950 dark:text-sky-100 ring-1 ring-inset ring-sky-400/45'
                  : roadWeatherAlert.kind === 'storm'
                    ? 'bg-indigo-500/20 dark:bg-indigo-500/24 text-indigo-950 dark:text-indigo-100 ring-1 ring-inset ring-indigo-400/40'
                    : roadWeatherAlert.kind === 'fog'
                      ? 'bg-amber-500/18 dark:bg-amber-500/22 text-amber-950 dark:text-amber-100 ring-1 ring-inset ring-amber-400/35'
                      : 'bg-white/88 dark:bg-[#1f232c]/88 text-zinc-800 dark:text-zinc-100 ring-1 ring-inset ring-zinc-300/60 dark:ring-white/10'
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
                <CloudRain className="w-4 h-4 shrink-0 text-sky-500 dark:text-sky-300" />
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

        {/* Pick / Assign Shortcut Mode Banner */}
        {pickMode && (
          <div className="pointer-events-auto rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--accent-color)] text-white shadow-lg">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MapPin className="w-4 h-4 shrink-0" />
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

        {/* Active Route Guidance Card */}
        {destination && (
          <div className={`pointer-events-auto rounded-2xl px-3.5 py-3 flex flex-col gap-2 ${surfaceCls}`}>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent-color)] flex items-center justify-center shrink-0 shadow-md">
                <ManeuverGlyph maneuver={guidance?.nextManeuver ?? activeRoute?.nextManeuver ?? null} />
              </div>
              <div className="flex-1 min-w-0 leading-snug">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  {guidance?.distanceToNextTurnM !== null && guidance?.distanceToNextTurnM !== undefined && !guidance.arrived && (
                    <span className="text-sm font-extrabold text-[var(--accent-color)] font-mono-tabular shrink-0">
                      {t('через {}', formatRouteDistance(guidance.distanceToNextTurnM))}
                    </span>
                  )}
                  <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {guidance?.arrived
                      ? t('Вы прибываете в пункт назначения')
                      : guidance?.nextManeuver
                        ? guidance.nextManeuver.label
                        : destination.name}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300 font-mono-tabular min-w-0">
                  {rerouting ? (
                    <span className="font-sans text-[var(--accent-color)] flex items-center gap-1 truncate">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      {t('Перестроение маршрута...')}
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
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeRoute && (
                  <button
                    type="button"
                    onClick={handleToggleGuidanceView}
                    aria-label={followCar ? t('Обзор') : t('Вести')}
                    title={followCar ? t('Обзор') : t('Вести')}
                    className={`w-10 h-10 rounded-full flex items-center justify-center car-transition cursor-pointer shrink-0 active:scale-95 ${
                      followCar
                        ? 'bg-zinc-200/80 dark:bg-white/12 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-300/80 dark:hover:bg-white/18'
                        : 'bg-[var(--accent-color)] text-white hover:opacity-92'
                    }`}
                  >
                    {followCar ? (
                      <Route className="w-5 h-5" />
                    ) : (
                      <Navigation className="w-5 h-5" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleBookmarkDraft}
                  aria-label={t('В закладки')}
                  title={t('В закладки')}
                  aria-expanded={bookmarkDraftOpen}
                  className={`w-10 h-10 rounded-full flex items-center justify-center car-transition cursor-pointer shrink-0 active:scale-95 ${
                    isDestinationBookmarked || bookmarkDraftOpen
                      ? 'bg-[var(--accent-color)]/16 text-[var(--accent-color)] hover:bg-[var(--accent-color)]/24'
                      : 'bg-zinc-200/80 dark:bg-white/12 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-300/80 dark:hover:bg-white/18'
                  }`}
                >
                  {isDestinationBookmarked ? (
                    <BookmarkCheck className="w-5 h-5" />
                  ) : (
                    <BookmarkPlus className="w-5 h-5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleClearRoute}
                  aria-label={t('Сбросить маршрут')}
                  title={t('Сбросить маршрут')}
                  className="w-10 h-10 rounded-full bg-zinc-200/80 dark:bg-white/12 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-300/80 dark:hover:bg-white/18 flex items-center justify-center car-transition cursor-pointer shrink-0 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {bookmarkDraftOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveBookmarkDraft();
                }}
                className="flex items-center gap-1.5 pt-0.5"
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
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-zinc-200/75 dark:bg-white/10 text-xs font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 outline-none"
                />
                <button
                  type="submit"
                  disabled={!bookmarkDraftName.trim()}
                  className="h-9 px-3 rounded-xl bg-[var(--accent-color)] text-white text-xs font-bold disabled:opacity-45 cursor-pointer shrink-0 active:scale-95"
                >
                  {t('Сохранить')}
                </button>
              </form>
            )}

            {/* Lane Guidance (from OSRM intersections[].lanes within 500 m) */}
            {(() => {
              const activeLanes = resolveLaneGuidanceForManeuver(
                guidance?.nextManeuver ?? activeRoute?.nextManeuver ?? null,
                guidance?.distanceToNextTurnM ?? null,
                500,
              );
              return activeLanes ? <LaneGuidanceStrip lanes={activeLanes} /> : null;
            })()}

            {/* Route Progress Bar */}
            {activeRoute && guidance && guidance.progressPct > 0 && (
              <div className="h-1 w-full rounded-full bg-zinc-200/80 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent-color)] transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.max(2, guidance.progressPct))}%` }}
                />
              </div>
            )}

            {/* Sharp Bend Warning Banner */}
            {mapPrefs.showSharpBends && guidance?.upcomingBend && (
              <div className="flex items-center gap-2 px-2 py-1 rounded-xl bg-amber-500/18 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                <span className="flex-1 min-w-0 truncate">
                  {t('Опасный поворот')} · {guidance.upcomingBend.comfortSpeedKmh} {speedUnitText}
                </span>
                <span className="font-mono-tabular shrink-0">
                  {formatRouteDistance(guidance.upcomingBend.distanceM)}
                </span>
              </div>
            )}

            {/* Alternative Routes Selector */}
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
          </div>
        )}
      </div>

      {/* Top-Right Horizontal Layer & Offline Strip */}
      <div
        data-gesture-ignore="true"
        style={{ right: 64 + insetRight }}
        className="absolute top-3 z-10 flex items-center gap-2"
      >
        <button
          type="button"
          onClick={() => updateMapPrefs({ showWeatherRadar: !mapPrefs.showWeatherRadar })}
          aria-label={t('Радар осадков')}
          title={t('Радар осадков')}
          aria-pressed={mapPrefs.showWeatherRadar}
          className={`${controlBtnCls} ${
            mapPrefs.showWeatherRadar ? 'bg-sky-500 text-white shadow-lg' : surfaceCls
          }`}
        >
          <CloudRain className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            setOfflineOpen((o) => !o);
            setPrefsOpen(false);
          }}
          aria-label={t('Офлайн-пакеты регионов')}
          title={t('Офлайн-пакеты регионов')}
          aria-pressed={offlineOpen}
          className={`${controlBtnCls} relative ${
            offlineOpen
              ? 'bg-[var(--accent-color)] text-white shadow-lg'
              : isOffline
                ? 'bg-amber-500 text-white shadow-lg'
                : surfaceCls
          }`}
        >
          {isOffline ? <WifiOff className="w-4 h-4" /> : <HardDrive className="w-4 h-4" />}
          {!offlineOpen && !isOffline && (savedPackCount > 0 || activePmtiles !== null) && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
          )}
        </button>
      </div>

      {/* Right Control Rail */}
      <div
        data-gesture-ignore="true"
        style={{ right: 12 + insetRight }}
        className="absolute top-3 z-10 flex flex-col gap-2"
      >
        <button
          type="button"
          onClick={() => setView3D((v) => !v)}
          aria-label={t('Переключить 2D/3D')}
          title={view3D ? t('Режим 3D') : t('Режим 2D')}
          aria-pressed={view3D}
          className={`${controlBtnCls} font-mono-tabular text-xs font-extrabold tracking-tight ${
            view3D ? 'bg-[var(--accent-color)] text-white shadow-lg' : surfaceCls
          }`}
        >
          {view3D ? '3D' : '2D'}
        </button>

        <div className={`rounded-2xl overflow-hidden flex flex-col ${surfaceCls}`}>
          <button
            type="button"
            onClick={() => handleZoom(1)}
            aria-label={t('Увеличить')}
            title={t('Увеличить')}
            className="w-11 h-11 flex items-center justify-center hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 cursor-pointer active:scale-95"
          >
            <Plus className="w-5 h-5" />
          </button>
          <div className="h-px mx-2.5 bg-zinc-300/60 dark:bg-white/10" />
          <button
            type="button"
            onClick={() => handleZoom(-1)}
            aria-label={t('Уменьшить')}
            title={t('Уменьшить')}
            className="w-11 h-11 flex items-center justify-center hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 cursor-pointer active:scale-95"
          >
            <Minus className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleRecenter}
          disabled={locating}
          aria-label={t('Моё местоположение')}
          title={t('Моё местоположение')}
          aria-pressed={followCar && hasGpsFix}
          className={`${controlBtnCls} ${
            followCar && hasGpsFix ? 'bg-[var(--accent-color)] text-white shadow-lg' : surfaceCls
          } ${locating ? 'opacity-90' : ''}`}
        >
          {locating ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <LocateFixed className="w-5 h-5" />
          )}
        </button>

        <button
          type="button"
          onClick={handleOpenExternal}
          aria-label={t('Открыть в {}', navigatorLabel)}
          title={t('Открыть в {}', navigatorLabel)}
          className={`${controlBtnCls} ${surfaceCls}`}
        >
          <NavigatorAppIcon target={quickMapApp} size="md" />
        </button>

        <button
          type="button"
          onClick={() => {
            setPrefsOpen((o) => !o);
            setOfflineOpen(false);
          }}
          aria-label={t('Вид и производительность')}
          title={t('Вид и производительность')}
          aria-pressed={prefsOpen}
          className={`${controlBtnCls} relative ${
            prefsOpen ? 'bg-[var(--accent-color)] text-white shadow-lg' : surfaceCls
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          {!prefsOpen && mapPrefs.perfMode === 'eco' && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
          )}
        </button>
      </div>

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

      {/* Floating Marker & Performance Customization Panel */}
      {prefsOpen && (
        <div
          data-gesture-ignore="true"
          role="dialog"
          aria-label={t('Вид и производительность')}
          style={{
            right: 64 + insetRight,
            maxWidth: `calc(100% - ${80 + insetLeft + insetRight}px)`,
          }}
          className={`absolute top-[64px] z-20 w-[316px] max-h-[calc(100%-140px)] overflow-y-auto car-scroll rounded-2xl p-3.5 flex flex-col gap-3.5 ${surfaceCls}`}
        >
          <div className="shrink-0 flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {t('Вид и производительность')}
            </span>
            <button
              type="button"
              onClick={() => setPrefsOpen(false)}
              aria-label={t('Закрыть')}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Performance Section */}
          <div className="shrink-0 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
                {t('Производительность')}
              </span>
              {mapPrefs.perfMode === 'eco' && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {t('Эконом-режим')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8">
              {(
                [
                  ['auto', t('Авто')],
                  ['eco', t('Эконом')],
                  ['max', t('Макс')],
                ] as Array<[MapPerfMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateMapPrefs({ perfMode: mode })}
                  aria-pressed={mapPrefs.perfMode === mode}
                  className={`h-9 rounded-lg text-xs font-semibold car-transition cursor-pointer ${
                    mapPrefs.perfMode === mode
                      ? 'bg-[var(--accent-color)] text-white shadow-sm'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-col rounded-xl bg-zinc-200/60 dark:bg-white/8 divide-y divide-zinc-300/60 dark:divide-white/10 overflow-hidden">
              <button
                type="button"
                role="switch"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ show3dBuildings: !mapPrefs.show3dBuildings })}
                aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.show3dBuildings}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span>{t('3D-здания')}</span>
                <ToggleTrack
                  checked={mapPrefs.perfMode !== 'eco' && mapPrefs.show3dBuildings}
                  size="sm"
                  disabled={mapPrefs.perfMode === 'eco'}
                />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ showHouseNumbers: !mapPrefs.showHouseNumbers })}
                aria-checked={mapPrefs.showHouseNumbers}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Номера домов')}</span>
                <ToggleTrack
                  checked={mapPrefs.showHouseNumbers}
                  size="sm"
                />
              </button>
              <button
                type="button"
                role="switch"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ smoothAnimations: !mapPrefs.smoothAnimations })}
                aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.smoothAnimations}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span>{t('Анимации')}</span>
                <ToggleTrack
                  checked={mapPrefs.perfMode !== 'eco' && mapPrefs.smoothAnimations}
                  size="sm"
                  disabled={mapPrefs.perfMode === 'eco'}
                />
              </button>
            </div>
          </div>

          <div className="shrink-0 h-px bg-zinc-300/60 dark:bg-white/10" />

          {/* Vehicle Marker Section */}
          <div className="shrink-0 flex flex-col gap-2.5">
            <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
              {t('Маркер авто')}
            </span>

            {/* Style */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8">
              {(
                [
                  ['prism', t('Призма')],
                  ['arrow', t('Стрелка')],
                  ['car', t('Авто')],
                  ['dot', t('Точка')],
                ] as Array<[MapMarkerStyle, string]>
              ).map(([style, label]) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => updateMapPrefs({ markerStyle: style })}
                  aria-pressed={mapPrefs.markerStyle === style}
                  className={`h-9 rounded-lg text-[11px] font-semibold car-transition cursor-pointer ${
                    mapPrefs.markerStyle === style
                      ? 'bg-[var(--accent-color)] text-white shadow-sm'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Size */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-zinc-600 dark:text-zinc-300">{t('Размер')}</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8 w-36">
                {(
                  [
                    ['sm', 'S'],
                    ['md', 'M'],
                    ['lg', 'L'],
                  ] as Array<[MapMarkerSize, string]>
                ).map(([sz, label]) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => updateMapPrefs({ markerSize: sz })}
                    aria-pressed={mapPrefs.markerSize === sz}
                    className={`h-8 rounded-lg text-xs font-bold car-transition cursor-pointer ${
                      mapPrefs.markerSize === sz
                        ? 'bg-[var(--accent-color)] text-white shadow-sm'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Offset */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-600 dark:text-zinc-300">
                {t('Позиция маркера')}
              </span>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8">
                {(
                  [
                    ['center', t('Центр')],
                    ['bottom', t('Ниже')],
                    ['left', t('Левее')],
                    ['right', t('Правее')],
                  ] as Array<[MapMarkerOffset, string]>
                ).map(([off, label]) => (
                  <button
                    key={off}
                    type="button"
                    onClick={() => updateMapPrefs({ markerOffset: off })}
                    aria-pressed={mapPrefs.markerOffset === off}
                    className={`h-9 rounded-lg text-[11px] font-semibold car-transition cursor-pointer ${
                      mapPrefs.markerOffset === off
                        ? 'bg-[var(--accent-color)] text-white shadow-sm'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Effects toggles */}
            <div className="flex flex-col rounded-xl bg-zinc-200/60 dark:bg-white/8 divide-y divide-zinc-300/60 dark:divide-white/10 overflow-hidden">
              <button
                type="button"
                role="switch"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ markerGlow: !mapPrefs.markerGlow })}
                aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.markerGlow}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span>{t('Свечение')}</span>
                <ToggleTrack
                  checked={mapPrefs.perfMode !== 'eco' && mapPrefs.markerGlow}
                  size="sm"
                  disabled={mapPrefs.perfMode === 'eco'}
                />
              </button>
              <button
                type="button"
                role="switch"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ headlightBeam: !mapPrefs.headlightBeam })}
                aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.headlightBeam}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span>{t('Луч фар')}</span>
                <ToggleTrack
                  checked={mapPrefs.perfMode !== 'eco' && mapPrefs.headlightBeam}
                  size="sm"
                  disabled={mapPrefs.perfMode === 'eco'}
                />
              </button>
              <button
                type="button"
                role="switch"
                disabled={mapPrefs.perfMode === 'eco' || !mapPrefs.headlightBeam}
                onClick={() =>
                  updateMapPrefs({ headlightBeamNightOnly: !mapPrefs.headlightBeamNightOnly })
                }
                aria-checked={
                  mapPrefs.perfMode !== 'eco' &&
                  mapPrefs.headlightBeam &&
                  mapPrefs.headlightBeamNightOnly
                }
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span>{t('Луч фар только ночью')}</span>
                <ToggleTrack
                  checked={
                    mapPrefs.perfMode !== 'eco' &&
                    mapPrefs.headlightBeam &&
                    mapPrefs.headlightBeamNightOnly
                  }
                  size="sm"
                  disabled={mapPrefs.perfMode === 'eco' || !mapPrefs.headlightBeam}
                />
              </button>
            </div>
          </div>

          <div className="shrink-0 h-px bg-zinc-300/60 dark:bg-white/10" />

          {/* Navigation & Safety Layers Section */}
          <div className="shrink-0 flex flex-col gap-2">
            <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
              {t('Навигация и безопасность')}
            </span>
            <div className="flex flex-col rounded-xl bg-zinc-200/60 dark:bg-white/8 divide-y divide-zinc-300/60 dark:divide-white/10 overflow-hidden">
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ showHazards: !mapPrefs.showHazards })}
                aria-checked={mapPrefs.showHazards}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Камеры и переезды')}</span>
                <ToggleTrack checked={mapPrefs.showHazards} size="sm" />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ showSharpBends: !mapPrefs.showSharpBends })}
                aria-checked={mapPrefs.showSharpBends}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Опасные повороты')}</span>
                <ToggleTrack checked={mapPrefs.showSharpBends} size="sm" />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ autoReroute: !mapPrefs.autoReroute })}
                aria-checked={mapPrefs.autoReroute}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Автоперестроение')}</span>
                <ToggleTrack checked={mapPrefs.autoReroute} size="sm" />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ autoZoom: !mapPrefs.autoZoom })}
                aria-checked={mapPrefs.autoZoom}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Авто-зум по скорости')}</span>
                <ToggleTrack checked={mapPrefs.autoZoom} size="sm" />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ flattenAtTurns: !mapPrefs.flattenAtTurns })}
                aria-checked={mapPrefs.flattenAtTurns}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('2D перед манёвром')}</span>
                <ToggleTrack checked={mapPrefs.flattenAtTurns} size="sm" />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ showWeatherRadar: !mapPrefs.showWeatherRadar })}
                aria-checked={mapPrefs.showWeatherRadar}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Радар осадков')}</span>
                <ToggleTrack checked={mapPrefs.showWeatherRadar} size="sm" />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ showWeatherAlerts: !mapPrefs.showWeatherAlerts })}
                aria-checked={mapPrefs.showWeatherAlerts}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Погодные подсказки')}</span>
                <ToggleTrack checked={mapPrefs.showWeatherAlerts} size="sm" />
              </button>
              <button
                type="button"
                role="switch"
                onClick={() => updateMapPrefs({ soundAlerts: !mapPrefs.soundAlerts })}
                aria-checked={mapPrefs.soundAlerts}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
              >
                <span>{t('Звук знаков и лимитов')}</span>
                <ToggleTrack checked={mapPrefs.soundAlerts} size="sm" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMapPrefs(DEFAULT_MAP_PREFERENCES);
              saveMapPreferences(DEFAULT_MAP_PREFERENCES);
            }}
            className="shrink-0 w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs font-bold text-zinc-800 dark:text-zinc-100 bg-zinc-200/75 dark:bg-white/10 ring-1 ring-inset ring-zinc-300/70 dark:ring-white/12 hover:bg-zinc-300/75 dark:hover:bg-white/16 active:scale-[0.98] car-transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>{t('Сбросить вид карты')}</span>
          </button>
        </div>
      )}

      {/* Bottom Floating HUD: Speedometer + Limit + Street + Quick Destinations */}
      <div
        data-gesture-ignore="true"
        style={{
          left: 12 + insetLeft,
          right: 12 + insetRight,
          bottom: 12 + insetBottom,
        }}
        className="pointer-events-none absolute z-10 flex items-end justify-between gap-2.5 flex-wrap sm:flex-nowrap"
      >
        <div className="flex flex-col items-start gap-2 shrink-0">
          {signToast && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-auto rounded-2xl px-3 py-1.5 flex items-center gap-2 text-xs font-bold ${surfaceCls}`}
            >
              <SignToastGlyph kind={signToast.kind} />
              <span className="truncate max-w-[180px]">{signToast.label}</span>
              {signToast.distanceM !== undefined && (
                <span className="font-mono-tabular text-[11px] opacity-75 shrink-0">
                  {formatRouteDistance(signToast.distanceM)}
                </span>
              )}
            </div>
          )}

          {/* Overlapping Circular Speed & Limit Badges + Camera Pill + Backgroundless Weather */}
          <div className="flex flex-col items-start gap-2 shrink-0">
            <div className="flex items-center gap-3.5 shrink-0">
              <div className="pointer-events-auto flex items-center shrink-0 select-none">
                <div
                  title={`${displaySpeed} ${speedUnitText}`}
                  className="w-16 h-16 rounded-full bg-white text-zinc-950 shadow-[0_8px_24px_rgba(0,0,0,0.22)] dark:shadow-[0_8px_26px_rgba(0,0,0,0.48)] flex items-center justify-center font-display text-[26px] font-black leading-none font-mono-tabular shrink-0 relative z-0"
                >
                  {displaySpeed}
                </div>

                {displaySpeedLimit !== null && (
                  <div
                    title={t('лимит')}
                    data-speed-zone={speedLimitZone}
                    className={`-ml-3 relative z-10 w-16 h-16 rounded-full flex items-center justify-center font-mono-tabular text-[24px] font-black leading-none shrink-0 transition-[background-color,border-color,color,box-shadow] duration-300 ${
                      speedLimitZone === 'crit'
                        ? 'bg-[#e53935] text-white border-[5px] border-[#d32f2f] shadow-[0_0_26px_rgba(229,57,53,0.82),0_6px_18px_rgba(0,0,0,0.28)] motion-safe:animate-pulse'
                        : speedLimitZone === 'warn'
                          ? 'bg-amber-400 text-zinc-950 border-[5px] border-amber-500 shadow-[0_0_22px_rgba(245,158,11,0.68),0_6px_18px_rgba(0,0,0,0.24)]'
                          : 'bg-white text-zinc-950 border-[5px] border-[#e53935] shadow-[0_8px_22px_rgba(0,0,0,0.22)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
                    }`}
                  >
                    {displaySpeedLimit}
                  </div>
                )}
              </div>

              {(formattedCurrentTemp || osmRoadInfo?.streetName) && (
                <div className="flex flex-col items-start gap-0.5 text-zinc-900 dark:text-zinc-100 drop-shadow-[0_1px_6px_rgba(255,255,255,0.85)] dark:drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] select-none min-w-0">
                  {formattedCurrentTemp && (
                    <div
                      title={weather ? describeWmoCode(weather.weatherCode) : t('Температура')}
                      className="flex items-center gap-1.5 shrink-0"
                    >
                      {weather && renderWeatherGlyph(weather.weatherCode, weather.isDay, 'w-5 h-5 shrink-0 opacity-90')}
                      <span className="font-mono-tabular text-lg font-bold leading-none">
                        {formattedCurrentTemp}
                      </span>
                    </div>
                  )}
                  {osmRoadInfo?.streetName && (
                    <span className="hidden md:block max-w-[180px] text-xs font-semibold opacity-85 truncate">
                      {osmRoadInfo.streetName}
                    </span>
                  )}
                </div>
              )}
            </div>

            {(upcomingCamera !== null || (upcomingLimitSign !== null && displayUpcomingLimit !== null)) && (
              <div className="pointer-events-auto flex items-center gap-2 shrink-0 select-none">
                {upcomingCamera !== null && (
                  <div
                    title={t('Камера')}
                    className="rounded-full bg-white text-zinc-950 pl-2 pr-3.5 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.22)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center gap-2 shrink-0"
                  >
                    <div className="w-7 h-7 rounded-full border-[2.5px] border-[#e53935] bg-white flex items-center justify-center shrink-0">
                      <Camera className="w-3.5 h-3.5 text-zinc-950" />
                    </div>
                    <span className="font-mono-tabular text-base font-bold leading-none whitespace-nowrap">
                      {formatRouteDistance(upcomingCamera.distanceM)}
                    </span>
                  </div>
                )}

                {upcomingLimitSign !== null && displayUpcomingLimit !== null && (
                  <div
                    title={t('Следующий лимит скорости')}
                    className="rounded-full bg-white text-zinc-950 pl-2 pr-3 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.22)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center gap-1.5 shrink-0"
                  >
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <div className="w-7 h-7 rounded-full bg-white text-zinc-950 border-[2.5px] border-[#e53935] flex items-center justify-center font-mono-tabular text-[11px] font-black shrink-0">
                      {displayUpcomingLimit}
                    </div>
                    <span className="font-mono-tabular text-sm font-bold leading-none whitespace-nowrap">
                      {formatRouteDistance(upcomingLimitSign.distanceM)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Compact Quick-Destination Pill + Expandable Places Popover */}
        <div ref={placesMenuRef} className="pointer-events-auto relative shrink-0">
          {placesMenuOpen && (
            <div
              role="dialog"
              aria-label={t('Места и точки')}
              className={`absolute bottom-full right-0 mb-2 w-[300px] max-w-[calc(100vw-32px)] rounded-2xl p-2.5 flex flex-col gap-2.5 ${surfaceCls}`}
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
                  <Bookmark className="w-3.5 h-3.5 shrink-0" />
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
                            <div className="w-7 h-7 rounded-lg bg-zinc-200/75 dark:bg-white/10 flex items-center justify-center shrink-0">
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
                              <Bookmark className="w-3.5 h-3.5" />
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

          <div className={`flex items-center gap-0.5 p-1 rounded-2xl ${surfaceCls}`}>
            {primaryBarShortcuts.map((item) => {
              const hasSavedCoords =
                item.lat !== null &&
                item.lng !== null &&
                Number.isFinite(item.lat) &&
                Number.isFinite(item.lng);
              const isAssigningThis = assigningShortcutId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleShortcutClick(item)}
                  className={`h-10 px-2.5 sm:px-3 rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap car-transition cursor-pointer active:scale-95 shrink-0 ${
                    isAssigningThis
                      ? 'bg-[var(--accent-color)] text-white ring-2 ring-white/60'
                      : 'text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200/75 dark:hover:bg-white/10'
                  }`}
                >
                  <ShortcutGlyph kind={item.kind} />
                  <span>{getShortcutDisplayLabel(item)}</span>
                  {!isAssigningThis && hasSavedCoords && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0" />
                  )}
                </button>
              );
            })}

            <span
              aria-hidden="true"
              className="w-px h-5 mx-0.5 bg-zinc-300/70 dark:bg-white/12 shrink-0"
            />

            <button
              type="button"
              onClick={() => setPlacesMenuOpen((o) => !o)}
              aria-label={t('Ещё места')}
              title={t('Ещё места')}
              aria-expanded={placesMenuOpen}
              className={`h-10 px-2.5 rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap car-transition cursor-pointer active:scale-95 shrink-0 ${
                placesMenuOpen
                  ? 'bg-[var(--accent-color)] text-white'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/75 dark:hover:bg-white/10'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span>{t('Ещё')}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
