import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GpsReading } from '../types/launcher';
import {
  BACKUP_RESTORED_EVENT,
  notifyExtraStoreDirty,
  sanitizeWeatherLocation,
} from '../utils/backup';
import { safeLocalStorageSet } from '../utils/errorLog';
import { getAppLocale, getLang, t, useLang } from '../utils/i18n';

export interface HourlyWeatherItem {
  timeLabel: string;
  temperatureC: number;
  weatherCode: number;
  isDay: boolean;
}

export interface DailyWeatherItem {
  dateIso?: string;
  dayLabel: string;
  weatherCode: number;
  tempMaxC: number;
  tempMinC: number;
}

export interface HourlyRoadWeatherItem {
  timeIso: string;
  hourOffset: number;
  temperatureC: number;
  humidityPct: number;
  precipitationMm: number;
  snowfallCm: number;
  weatherCode: number;
  windGustsMs: number;
}

export interface WeatherData {
  temperatureC: number;
  apparentTempC: number;
  humidityPct: number;
  windKmh: number;
  weatherCode: number;
  isDay: boolean;
  locationLabel: string;
  updatedAt: number;
  hourly3h: HourlyWeatherItem[];
  hourly12h: HourlyRoadWeatherItem[];
  daily5d: DailyWeatherItem[];
}

export interface CitySearchResult {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

interface SavedWeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
}

const WEATHER_LOC_STORAGE_KEY = 'moondrive_weather_location_v1';
const LEGACY_WEATHER_LOC_STORAGE_KEY = 'monodrive_weather_location_v1';
const REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15 * 1000;
export const GPS_WEATHER_REFETCH_DISTANCE_KM = 5;
export const CITY_GEOCODE_CACHE_DISTANCE_KM = 2;
export const MIN_GPS_REFETCH_INTERVAL_MS = 3 * 60 * 1000;

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371 * c;
}

export interface AutoGpsWeatherTriggerParams {
  online: boolean;
  hasSavedLocation: boolean;
  gpsAvailable: boolean;
  latitude: number | null;
  longitude: number | null;
  lastFetchedSource: 'none' | 'ip' | 'gps' | 'saved';
  lastFetchedCoords: { latitude: number; longitude: number } | null;
  lastAttemptAtMs: number | null;
  nowMs?: number;
  minDistanceKm?: number;
  minIntervalMs?: number;
}

export function shouldTriggerAutoGpsWeatherFetch({
  online,
  hasSavedLocation,
  gpsAvailable,
  latitude,
  longitude,
  lastFetchedSource,
  lastFetchedCoords,
  lastAttemptAtMs,
  nowMs = Date.now(),
  minDistanceKm = GPS_WEATHER_REFETCH_DISTANCE_KM,
  minIntervalMs = MIN_GPS_REFETCH_INTERVAL_MS,
}: AutoGpsWeatherTriggerParams): boolean {
  if (!online || hasSavedLocation) return false;
  if (!gpsAvailable || latitude === null || longitude === null) return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;

  if (lastFetchedSource !== 'gps' || !lastFetchedCoords) {
    return true;
  }

  const distKm = haversineDistanceKm(
    lastFetchedCoords.latitude,
    lastFetchedCoords.longitude,
    latitude,
    longitude,
  );
  if (distKm < minDistanceKm) {
    return false;
  }

  if (lastAttemptAtMs !== null && nowMs - lastAttemptAtMs < minIntervalMs) {
    return false;
  }

  return true;
}

function loadSavedLocation(): SavedWeatherLocation | null {
  try {
    const raw =
      localStorage.getItem(WEATHER_LOC_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_WEATHER_LOC_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeWeatherLocation(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function describeWmoCode(code: number): string {
  if (code === 0) return t('Ясно');
  if (code === 1) return t('Преим. ясно');
  if (code === 2) return t('Переменная облачность');
  if (code === 3) return t('Пасмурно');
  if (code === 45 || code === 48) return t('Туман');
  if (code >= 51 && code <= 57) return t('Морось');
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return t('Дождь');
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return t('Снег');
  if (code >= 95 && code <= 99) return t('Гроза');
  return t('Облачно');
}

function formatDayLabel(dateStr: string, index: number): string {
  if (index === 0) return t('Сегодня');
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dateObj = new Date(y, m - 1, d);
  const wd = dateObj.toLocaleDateString(getAppLocale(), { weekday: 'short' });
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${d}`;
}

async function resolveCityNameFromCoords(
  lat: number,
  lon: number,
  langCode: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        lat,
      )}&longitude=${encodeURIComponent(lon)}&localityLanguage=${langCode}`,
      { signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      city?: string;
      locality?: string;
      principalSubdivision?: string;
    };
    const name = (data.city || data.locality || data.principalSubdivision || '').trim();
    return name || null;
  } catch {
    return null;
  }
}

export function useWeather(gps: GpsReading, online: boolean) {
  const lang = useLang();
  const [savedLocation, setSavedLocation] = useState<SavedWeatherLocation | null>(() =>
    loadSavedLocation(),
  );
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const activeControllerRef = useRef<AbortController | null>(null);
  const searchControllerRef = useRef<AbortController | null>(null);
  const gpsRef = useRef<GpsReading>(gps);
  gpsRef.current = gps;
  const lastFetchedSourceRef = useRef<'none' | 'ip' | 'gps' | 'saved'>('none');
  const lastFetchedCoordsRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const lastGpsAttemptAtRef = useRef<number | null>(null);
  const reverseGeocodeCacheRef = useRef<{
    latitude: number;
    longitude: number;
    lang: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    const onBackupRestored = () => {
      setSavedLocation(loadSavedLocation());
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
  }, []);

  const fetchForecast = useCallback(
    async (lat: number, lon: number, label: string, signal?: AbortSignal) => {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        lat,
      )}&longitude=${encodeURIComponent(
        lon,
      )}&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m&hourly=temperature_2m,relative_humidity_2m,precipitation,snowfall,weather_code,wind_gusts_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=6&timezone=auto`;

      const res = await fetch(url, { signal });
      if (!res.ok) {
        throw new Error(t('Ошибка ответа сервиса погоды'));
      }
      const json = (await res.json()) as {
        current?: {
          time?: string;
          temperature_2m?: number;
          apparent_temperature?: number;
          relative_humidity_2m?: number;
          is_day?: number;
          weather_code?: number;
          wind_speed_10m?: number;
        };
        hourly?: {
          time?: string[];
          temperature_2m?: number[];
          relative_humidity_2m?: number[];
          precipitation?: number[];
          snowfall?: number[];
          weather_code?: number[];
          wind_gusts_10m?: number[];
          is_day?: number[];
        };
        daily?: {
          time?: string[];
          weather_code?: number[];
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
        };
      };

      const cur = json.current;
      if (!cur || typeof cur.temperature_2m !== 'number') {
        throw new Error(t('Некорректные данные погоды'));
      }

      // Extract next 3 upcoming hours + 12h road-condition window relative to current location hour
      const hourly3h: HourlyWeatherItem[] = [];
      const hourly12h: HourlyRoadWeatherItem[] = [];
      const hTimes = json.hourly?.time ?? [];
      const hTemps = json.hourly?.temperature_2m ?? [];
      const hHumidities = json.hourly?.relative_humidity_2m ?? [];
      const hPrecip = json.hourly?.precipitation ?? [];
      const hSnow = json.hourly?.snowfall ?? [];
      const hCodes = json.hourly?.weather_code ?? [];
      const hGustsKmh = json.hourly?.wind_gusts_10m ?? [];
      const hIsDay = json.hourly?.is_day ?? [];
      const currentIsoPrefix = cur.time ?? '';
      const currentHourPrefix = currentIsoPrefix ? currentIsoPrefix.slice(0, 13) : '';

      for (let i = 0; i < hTimes.length; i++) {
        const t = hTimes[i];
        const hhmm = t.slice(11, 16) || t;
        if ((!currentIsoPrefix || t > currentIsoPrefix) && hourly3h.length < 3) {
          hourly3h.push({
            timeLabel: hhmm,
            temperatureC: Math.round(hTemps[i] ?? cur.temperature_2m),
            weatherCode: hCodes[i] ?? 3,
            isDay: (hIsDay[i] ?? 1) !== 0,
          });
        }
        const hourPrefix = t.slice(0, 13);
        if ((!currentHourPrefix || hourPrefix >= currentHourPrefix) && hourly12h.length < 12) {
          hourly12h.push({
            timeIso: t,
            hourOffset: hourly12h.length,
            temperatureC: hTemps[i] ?? cur.temperature_2m,
            humidityPct: hHumidities[i] ?? cur.relative_humidity_2m ?? 0,
            precipitationMm: hPrecip[i] ?? 0,
            snowfallCm: hSnow[i] ?? 0,
            weatherCode: hCodes[i] ?? cur.weather_code ?? 3,
            windGustsMs: (hGustsKmh[i] ?? cur.wind_speed_10m ?? 0) / 3.6,
          });
        }
      }

      // Extract 5-day forecast
      const daily5d: DailyWeatherItem[] = [];
      const dTimes = json.daily?.time ?? [];
      const dCodes = json.daily?.weather_code ?? [];
      const dMax = json.daily?.temperature_2m_max ?? [];
      const dMin = json.daily?.temperature_2m_min ?? [];

      for (let i = 0; i < Math.min(5, dTimes.length); i++) {
        daily5d.push({
          dateIso: dTimes[i],
          dayLabel: formatDayLabel(dTimes[i], i),
          weatherCode: dCodes[i] ?? 3,
          tempMaxC: Math.round(dMax[i] ?? cur.temperature_2m),
          tempMinC: Math.round(dMin[i] ?? cur.temperature_2m),
        });
      }

      setWeather({
        temperatureC: Math.round(cur.temperature_2m),
        apparentTempC: Math.round(cur.apparent_temperature ?? cur.temperature_2m),
        humidityPct: Math.round(cur.relative_humidity_2m ?? 0),
        windKmh: Math.round(cur.wind_speed_10m ?? 0),
        weatherCode: cur.weather_code ?? 3,
        isDay: cur.is_day !== 0,
        locationLabel: label,
        updatedAt: Date.now(),
        hourly3h,
        hourly12h,
        daily5d,
      });
      setError(null);
    },
    [],
  );

  const resolveCachedCityName = useCallback(
    async (lat: number, lon: number, signal?: AbortSignal): Promise<string | null> => {
      const langCode = getLang();
      const cached = reverseGeocodeCacheRef.current;
      if (
        cached &&
        cached.lang === langCode &&
        haversineDistanceKm(cached.latitude, cached.longitude, lat, lon) <
          CITY_GEOCODE_CACHE_DISTANCE_KM
      ) {
        return cached.name;
      }
      const resolved = await resolveCityNameFromCoords(lat, lon, langCode, signal);
      if (resolved) {
        reverseGeocodeCacheRef.current = {
          latitude: lat,
          longitude: lon,
          lang: langCode,
          name: resolved,
        };
      }
      return resolved;
    },
    [],
  );

  const refreshWeather = useCallback(async () => {
    activeControllerRef.current?.abort();

    if (!online) {
      activeControllerRef.current = null;
      setLoading(false);
      setError(t('Нет подключения к сети'));
      return;
    }

    const controller = new AbortController();
    activeControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    setLoading(true);
    setError(null);

    try {
      const { signal } = controller;

      if (savedLocation) {
        lastFetchedSourceRef.current = 'saved';
        lastFetchedCoordsRef.current = {
          latitude: savedLocation.latitude,
          longitude: savedLocation.longitude,
        };
        await fetchForecast(
          savedLocation.latitude,
          savedLocation.longitude,
          savedLocation.name,
          signal,
        );
        return;
      }

      const currentGps = gpsRef.current;
      if (currentGps.available && currentGps.latitude !== null && currentGps.longitude !== null) {
        lastFetchedSourceRef.current = 'gps';
        lastFetchedCoordsRef.current = {
          latitude: currentGps.latitude,
          longitude: currentGps.longitude,
        };
        lastGpsAttemptAtRef.current = Date.now();
        const cityName = await resolveCachedCityName(
          currentGps.latitude,
          currentGps.longitude,
          signal,
        );
        if (signal.aborted) return;
        await fetchForecast(
          currentGps.latitude,
          currentGps.longitude,
          cityName ?? t('По GPS'),
          signal,
        );
        return;
      }

      lastFetchedSourceRef.current = 'ip';
      const ipRes = await fetch('https://get.geojs.io/v1/ip/geo.json', { signal });
      if (!ipRes.ok) {
        throw new Error(t('Включите GPS или укажите город в настройках'));
      }
      const ipData = (await ipRes.json()) as {
        city?: string;
        latitude?: string;
        longitude?: string;
      };
      const lat = Number.parseFloat(ipData.latitude ?? '');
      const lon = Number.parseFloat(ipData.longitude ?? '');
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new Error(t('Укажите город в настройках'));
      }
      lastFetchedCoordsRef.current = { latitude: lat, longitude: lon };
      const localizedCity = await resolveCachedCityName(lat, lon, signal);
      if (signal.aborted) return;
      await fetchForecast(lat, lon, localizedCity || ipData.city || t('По сети'), signal);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        if (timedOut && activeControllerRef.current === controller) {
          setError(t('Превышено время ожидания ответа'));
        }
        return;
      }
      if (activeControllerRef.current === controller) {
        setError(err instanceof Error ? err.message : t('Нет данных погоды'));
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null;
        setLoading(false);
      }
    }
  }, [fetchForecast, online, resolveCachedCityName, savedLocation]);

  // Initial fetch, manual city / online status change, and 15-minute periodic refresh
  useEffect(() => {
    void refreshWeather();

    const timer = window.setInterval(() => {
      void refreshWeather();
    }, REFRESH_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
    };
  }, [refreshWeather]);

  // Auto-GPS updates: only trigger a refetch on initial GPS fix or real movement >= 5 km (with 3 min cooldown).
  // Completely ignored when a manual city is saved.
  useEffect(() => {
    if (
      shouldTriggerAutoGpsWeatherFetch({
        online,
        hasSavedLocation: savedLocation !== null,
        gpsAvailable: gps.available,
        latitude: gps.latitude,
        longitude: gps.longitude,
        lastFetchedSource: lastFetchedSourceRef.current,
        lastFetchedCoords: lastFetchedCoordsRef.current,
        lastAttemptAtMs: lastGpsAttemptAtRef.current,
      })
    ) {
      void refreshWeather();
    }
  }, [gps.available, gps.latitude, gps.longitude, online, refreshWeather, savedLocation]);

  useEffect(() => {
    return () => {
      searchControllerRef.current?.abort();
      searchControllerRef.current = null;
    };
  }, []);

  const searchCities = useCallback(async (query: string): Promise<CitySearchResult[]> => {
    const trimmed = query.trim();
    searchControllerRef.current?.abort();
    if (!trimmed) return [];
    const controller = new AbortController();
    searchControllerRef.current = controller;
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      trimmed,
    )}&count=6&language=${getLang()}&format=json`;
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return [];
      const data = (await res.json()) as { results?: CitySearchResult[] };
      return Array.isArray(data.results) ? data.results : [];
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return [];
      throw err;
    } finally {
      if (searchControllerRef.current === controller) {
        searchControllerRef.current = null;
      }
    }
  }, []);

  const selectCity = useCallback((city: CitySearchResult) => {
    const saved: SavedWeatherLocation = {
      name: city.name,
      latitude: city.latitude,
      longitude: city.longitude,
    };
    safeLocalStorageSet(
      WEATHER_LOC_STORAGE_KEY,
      JSON.stringify(saved),
      'WEATHER_LOC_SAVE_ERROR',
    );
    setSavedLocation(saved);
    notifyExtraStoreDirty();
  }, []);

  const useAutoLocation = useCallback(() => {
    try {
      localStorage.removeItem(WEATHER_LOC_STORAGE_KEY);
    } catch {
      // ignore
    }
    lastFetchedSourceRef.current = 'none';
    lastFetchedCoordsRef.current = null;
    lastGpsAttemptAtRef.current = null;
    setSavedLocation(null);
    notifyExtraStoreDirty();
  }, []);

  const localizedWeather = useMemo(() => {
    if (!weather) return null;
    void lang;
    return {
      ...weather,
      daily5d: weather.daily5d.map((item, idx) => ({
        ...item,
        dayLabel: item.dateIso ? formatDayLabel(item.dateIso, idx) : item.dayLabel,
      })),
    };
  }, [weather, lang]);

  const manualRefreshWeather = useCallback(() => {
    void refreshWeather();
  }, [refreshWeather]);

  return {
    weather: localizedWeather,
    loading,
    error,
    savedCityName: savedLocation?.name ?? null,
    isManualLocation: savedLocation !== null,
    refreshWeather: manualRefreshWeather,
    searchCities,
    selectCity,
    useAutoLocation,
  };
}
