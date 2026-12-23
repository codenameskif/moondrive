import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Briefcase,
  Check,
  CornerUpLeft,
  CornerUpRight,
  ExternalLink,
  Flag,
  Fuel,
  Home,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Pencil,
  Plus,
  RotateCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import {
  OpenFreeVectorMap,
  type VectorRouteTarget,
} from '../map/OpenFreeVectorMap';
import {
  formatRouteDistance,
  formatRouteDuration,
  loadMapShortcuts,
  saveMapShortcuts,
  searchMapPlaces,
  type MapPlaceResult,
  type MapRouteResult,
  type MapShortcutItem,
  type RouteManeuver,
} from '../../utils/mapRouting';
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
import { convertSpeedValue, speedUnitLabel } from '../../utils/units';
import { t, useLang } from '../../utils/i18n';
import type {
  CarTelemetry,
  GpsReading,
  LanguageCode,
  MapColorMode,
  OsmRoadMatch,
  QuickMapAppTarget,
  SpeedUnitMode,
} from '../../types/launcher';

export interface MapViewProps {
  isDark: boolean;
  mapColorMode?: MapColorMode;
  defaultView3D?: boolean;
  defaultAutoFollow?: boolean;
  gps: GpsReading;
  telemetry: CarTelemetry;
  osmRoadInfo?: OsmRoadMatch;
  quickMapApp: QuickMapAppTarget;
  speedUnit?: SpeedUnitMode;
  language?: LanguageCode;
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
    default:
      return item.label;
  }
}

export const MapView: React.FC<MapViewProps> = ({
  isDark,
  mapColorMode = 'auto',
  defaultView3D = true,
  defaultAutoFollow = true,
  gps,
  telemetry,
  osmRoadInfo,
  quickMapApp,
  speedUnit,
  language,
}) => {
  useLang();

  const [view3D, setView3D] = useState(defaultView3D);
  const [followCar, setFollowCar] = useState(defaultAutoFollow);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<{ seq: number; delta: 1 | -1 } | null>(null);
  const [pickMode, setPickMode] = useState(false);

  const [shortcuts, setShortcuts] = useState<MapShortcutItem[]>(() => loadMapShortcuts());
  const [editingShortcuts, setEditingShortcuts] = useState(false);
  const [shortcutNotice, setShortcutNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MapPlaceResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchPerformed, setSearchPerformed] = useState(false);

  const [destination, setDestination] = useState<VectorRouteTarget | null>(null);
  const [routeResult, setRouteResult] = useState<MapRouteResult | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [manualLocation, setManualLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [mapPrefs, setMapPrefs] = useState<MapPreferences>(() => loadMapPreferences());
  const [prefsOpen, setPrefsOpen] = useState(false);

  const updateMapPrefs = useCallback((patch: Partial<MapPreferences>) => {
    setMapPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveMapPreferences(next);
      return next;
    });
  }, []);

  const searchAbortSeqRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zoomSeqRef = useRef(0);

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
  const isOverSpeed = speedLimitKmh !== null && rawSpeedKmh > speedLimitKmh + 5;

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
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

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

  // Debounced live autocomplete when typing
  useEffect(() => {
    const q = searchQuery.trim();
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

  const handleSelectPlace = useCallback((place: MapPlaceResult) => {
    setDestination({
      name: place.name,
      address: place.address,
      lat: place.lat,
      lng: place.lng,
    });
    setSearchOpen(false);
    setPickMode(false);
    setFollowCar(false);
  }, []);

  const handlePickLocation = useCallback((lat: number, lng: number) => {
    setDestination({
      name: t('Точка на карте'),
      address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
    });
    setPickMode(false);
    setFollowCar(false);
  }, []);

  const handleClearRoute = useCallback(() => {
    setDestination(null);
    setRouteResult(null);
    setRouteError(null);
    setFollowCar(true);
  }, []);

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

  const handleOpenExternal = useCallback(() => {
    const targetLat = destination ? destination.lat : hasGpsFix ? activeLat : null;
    const targetLon = destination ? destination.lng : hasGpsFix ? activeLon : null;
    launchExternalNavigator(quickMapApp, targetLat, targetLon);
  }, [activeLat, activeLon, destination, hasGpsFix, quickMapApp]);

  const updateShortcuts = useCallback((next: MapShortcutItem[]) => {
    setShortcuts(next);
    saveMapShortcuts(next);
  }, []);

  const handleShortcutClick = useCallback(
    (item: MapShortcutItem) => {
      if (editingShortcuts) {
        if (item.searchQuery) return;
        const targetLat = destination ? destination.lat : hasGpsFix ? activeLat : null;
        const targetLng = destination ? destination.lng : hasGpsFix ? activeLon : null;
        if (targetLat === null || targetLng === null) {
          showNotice(t('Нажмите на карту или задайте точку в поиске'));
          return;
        }
        const next = shortcuts.map((s) =>
          s.id === item.id
            ? {
                ...s,
                lat: targetLat,
                lng: targetLng,
                address: destination?.address ?? destination?.name,
              }
            : s,
        );
        updateShortcuts(next);
        showNotice(t('Сохранена текущая точка'));
        return;
      }

      if (item.lat !== null && item.lng !== null && Number.isFinite(item.lat) && Number.isFinite(item.lng)) {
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
        const q = item.id === 'fuel' ? t('АЗС') : item.id === 'repair' ? t('Автосервис') : item.searchQuery;
        setSearchQuery(q);
        setSearchOpen(true);
        void runSearch(q);
        return;
      }

      setEditingShortcuts(true);
      setPickMode(true);
      showNotice(t('Нажмите на карту или задайте точку в поиске'));
    },
    [activeLat, activeLon, destination, editingShortcuts, hasGpsFix, runSearch, shortcuts, showNotice, updateShortcuts],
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

  const handleUserDrag = useCallback(() => {
    setFollowCar(false);
  }, []);

  const surfaceCls =
    'bg-white/92 dark:bg-[#1f232c]/92 text-zinc-900 dark:text-zinc-100 shadow-[0_8px_28px_rgba(15,23,42,0.16)] dark:shadow-[0_10px_32px_rgba(0,0,0,0.48)] backdrop-blur-md';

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
        pickMode={pickMode}
        preferences={mapPrefs}
        onPickLocation={handlePickLocation}
        onRouteResult={setRouteResult}
        onRouteError={setRouteError}
      />

      {/* Top-Left: Search & Active Route Guidance Card */}
      <div
        data-gesture-ignore="true"
        className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col gap-2 w-[min(400px,calc(100%-76px))]"
      >
        {/* Search Input */}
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
              if (searchResults.length > 0 || searchPerformed) setSearchOpen(true);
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

        {/* Search Results Dropdown */}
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

        {/* Pick Mode Banner */}
        {pickMode && (
          <div className={`pointer-events-auto rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[var(--accent-color)] text-white shadow-lg`}>
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="text-xs sm:text-sm font-semibold truncate">
                {t('Нажмите на карту, чтобы выбрать точку')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPickMode(false)}
              className="px-2.5 py-1 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold cursor-pointer shrink-0"
            >
              {t('Отменить')}
            </button>
          </div>
        )}

        {/* Shortcut Notice */}
        {shortcutNotice && !pickMode && (
          <div className={`pointer-events-auto rounded-2xl px-3.5 py-2 text-xs font-semibold ${surfaceCls}`}>
            {shortcutNotice}
          </div>
        )}

        {/* Active Route Guidance Card */}
        {destination && (
          <div className={`pointer-events-auto rounded-2xl p-3 flex flex-col gap-2.5 ${surfaceCls}`}>
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--accent-color)] flex items-center justify-center shrink-0 shadow-sm">
                <ManeuverGlyph maneuver={routeResult?.nextManeuver ?? null} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold leading-snug text-zinc-900 dark:text-zinc-100 line-clamp-2">
                  {routeResult?.nextManeuver
                    ? routeResult.nextManeuver.label
                    : destination.name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300 font-mono-tabular">
                  {routeResult ? (
                    <>
                      <span>{formatRouteDuration(routeResult.durationMillis)}</span>
                      <span>·</span>
                      <span>{formatRouteDistance(routeResult.distanceMeters)}</span>
                    </>
                  ) : routeError ? (
                    <span className="text-amber-600 dark:text-amber-400 font-sans">
                      {routeError}
                    </span>
                  ) : (
                    <span className="font-sans opacity-80">{t('Загрузка маршрута...')}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleClearRoute}
                aria-label={t('Сбросить маршрут')}
                title={t('Сбросить маршрут')}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/80 dark:hover:bg-zinc-700/70 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {routeResult && destination.name && (
              <div className="flex items-center justify-between gap-2 pt-2 bg-zinc-200/50 dark:bg-white/6 -mx-1 px-2.5 py-2 rounded-xl">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                    {destination.name}
                  </div>
                  {routeError && (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400 truncate">
                      {routeError}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleOpenExternal}
                  className="px-3 h-9 rounded-xl bg-[var(--accent-color)] text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-92 cursor-pointer shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t('Открыть в {}', navigatorLabel)}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Control Rail */}
      <div
        data-gesture-ignore="true"
        className="absolute right-3 top-3 z-10 flex flex-col gap-2"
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
          onClick={() => setPickMode((p) => !p)}
          aria-label={t('Выбрать точку на карте')}
          title={t('Выбрать точку на карте')}
          aria-pressed={pickMode}
          className={`${controlBtnCls} ${
            pickMode ? 'bg-[var(--accent-color)] text-white shadow-lg' : surfaceCls
          }`}
        >
          <MapPin className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleOpenExternal}
          aria-label={t('Открыть в {}', navigatorLabel)}
          title={t('Открыть в {}', navigatorLabel)}
          className={`${controlBtnCls} ${surfaceCls}`}
        >
          <ExternalLink className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setPrefsOpen((o) => !o)}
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

      {/* Floating Marker & Performance Customization Panel */}
      {prefsOpen && (
        <div
          data-gesture-ignore="true"
          role="dialog"
          aria-label={t('Вид и производительность')}
          className={`absolute right-[64px] top-3 z-20 w-[min(316px,calc(100%-80px))] max-h-[calc(100%-92px)] overflow-y-auto car-scroll rounded-2xl p-3.5 flex flex-col gap-3.5 ${surfaceCls}`}
        >
          <div className="flex items-center justify-between gap-2">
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
          <div className="flex flex-col gap-2">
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

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ show3dBuildings: !mapPrefs.show3dBuildings })}
                aria-pressed={mapPrefs.perfMode !== 'eco' && mapPrefs.show3dBuildings}
                className={`h-9 px-2.5 rounded-xl text-xs font-semibold car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  mapPrefs.perfMode !== 'eco' && mapPrefs.show3dBuildings
                    ? 'bg-[var(--accent-color)]/16 text-[var(--accent-color)] dark:bg-[var(--accent-color)]/25 dark:text-white'
                    : 'bg-zinc-200/60 dark:bg-white/8 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {t('3D-здания')}
              </button>
              <button
                type="button"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ smoothAnimations: !mapPrefs.smoothAnimations })}
                aria-pressed={mapPrefs.perfMode !== 'eco' && mapPrefs.smoothAnimations}
                className={`h-9 px-2.5 rounded-xl text-xs font-semibold car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  mapPrefs.perfMode !== 'eco' && mapPrefs.smoothAnimations
                    ? 'bg-[var(--accent-color)]/16 text-[var(--accent-color)] dark:bg-[var(--accent-color)]/25 dark:text-white'
                    : 'bg-zinc-200/60 dark:bg-white/8 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {t('Анимации')}
              </button>
            </div>
          </div>

          <div className="h-px bg-zinc-300/60 dark:bg-white/10" />

          {/* Vehicle Marker Section */}
          <div className="flex flex-col gap-2.5">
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
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ markerGlow: !mapPrefs.markerGlow })}
                aria-pressed={mapPrefs.perfMode !== 'eco' && mapPrefs.markerGlow}
                className={`h-9 px-2.5 rounded-xl text-xs font-semibold car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  mapPrefs.perfMode !== 'eco' && mapPrefs.markerGlow
                    ? 'bg-[var(--accent-color)]/16 text-[var(--accent-color)] dark:bg-[var(--accent-color)]/25 dark:text-white'
                    : 'bg-zinc-200/60 dark:bg-white/8 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {t('Свечение')}
              </button>
              <button
                type="button"
                disabled={mapPrefs.perfMode === 'eco'}
                onClick={() => updateMapPrefs({ headlightBeam: !mapPrefs.headlightBeam })}
                aria-pressed={mapPrefs.perfMode !== 'eco' && mapPrefs.headlightBeam}
                className={`h-9 px-2.5 rounded-xl text-xs font-semibold car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  mapPrefs.perfMode !== 'eco' && mapPrefs.headlightBeam
                    ? 'bg-[var(--accent-color)]/16 text-[var(--accent-color)] dark:bg-[var(--accent-color)]/25 dark:text-white'
                    : 'bg-zinc-200/60 dark:bg-white/8 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {t('Луч фар')}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMapPrefs(DEFAULT_MAP_PREFERENCES);
              saveMapPreferences(DEFAULT_MAP_PREFERENCES);
            }}
            className="h-9 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 bg-zinc-200/50 dark:bg-white/6 hover:bg-zinc-200/80 dark:hover:bg-white/12 car-transition cursor-pointer"
          >
            {t('Сбросить вид карты')}
          </button>
        </div>
      )}

      {/* Bottom Floating HUD: Speedometer + Limit + Street + Quick Destinations */}
      <div
        data-gesture-ignore="true"
        className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex items-end justify-between gap-2.5 flex-wrap sm:flex-nowrap"
      >
        {/* Live Speed & Limit Badge */}
        <div className={`pointer-events-auto rounded-2xl px-3.5 py-2 flex items-center gap-3 shrink-0 ${surfaceCls}`}>
          <div className="flex items-baseline gap-1">
            <span
              className={`font-display font-bold text-3xl leading-none font-mono-tabular ${
                isOverSpeed ? 'text-red-500' : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {displaySpeed}
            </span>
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              {speedUnitText}
            </span>
          </div>

          {displaySpeedLimit !== null && (
            <div
              title={t('лимит')}
              className="w-10 h-10 rounded-full bg-white text-zinc-950 border-[3.5px] border-[#e53935] flex items-center justify-center font-mono-tabular text-sm font-black shadow-sm shrink-0"
            >
              {displaySpeedLimit}
            </div>
          )}

          {osmRoadInfo?.streetName && (
            <div className="hidden md:block max-w-[180px] text-xs font-semibold text-zinc-700 dark:text-zinc-300 truncate">
              {osmRoadInfo.streetName}
            </div>
          )}
        </div>

        {/* Quick-Destination Shortcuts Strip */}
        <div
          className={`pointer-events-auto flex items-center gap-1 p-1 rounded-2xl max-w-full ${surfaceCls}`}
        >
          <div className="flex items-center gap-1 overflow-x-auto max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {shortcuts.map((item) => {
              const hasSavedCoords =
                item.lat !== null &&
                item.lng !== null &&
                Number.isFinite(item.lat) &&
                Number.isFinite(item.lng);
              const isEditableTarget = !item.searchQuery;
              return (
                <div key={item.id} className="flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => handleShortcutClick(item)}
                    className={`h-10 px-3 rounded-xl flex items-center gap-2 text-xs sm:text-sm font-semibold car-transition cursor-pointer active:scale-95 ${
                      editingShortcuts && isEditableTarget
                        ? 'bg-[var(--accent-color)] text-white'
                        : 'text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200/75 dark:hover:bg-white/10'
                    } ${
                      editingShortcuts && isEditableTarget && hasSavedCoords
                        ? 'rounded-r-none pr-2.5'
                        : ''
                    }`}
                  >
                    <ShortcutGlyph kind={item.kind} />
                    <span>{getShortcutDisplayLabel(item)}</span>
                    {!editingShortcuts && hasSavedCoords && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0" />
                    )}
                  </button>
                  {editingShortcuts && isEditableTarget && hasSavedCoords && (
                    <button
                      type="button"
                      onClick={() => handleClearShortcutCoord(item.id)}
                      aria-label={t('Очистить точку')}
                      title={t('Очистить точку')}
                      className="h-10 w-8 rounded-r-xl bg-red-500/90 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="w-px h-5 bg-zinc-300/70 dark:bg-white/12 shrink-0"
          />

          <button
            type="button"
            onClick={() => setEditingShortcuts((e) => !e)}
            aria-label={editingShortcuts ? t('Готово') : t('Редактировать точки')}
            title={editingShortcuts ? t('Готово') : t('Редактировать точки')}
            aria-pressed={editingShortcuts}
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 car-transition cursor-pointer active:scale-95 ${
              editingShortcuts
                ? 'bg-[var(--accent-color)] text-white'
                : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/75 dark:hover:bg-white/10'
            }`}
          >
            {editingShortcuts ? <Check className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </section>
  );
};
