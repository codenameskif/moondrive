import { fetchWithResilience } from './httpClient';
import type { WeatherData } from '../hooks/useWeather';

export interface DestinationHourlyPoint {
  timeIso: string;
  timestampMs: number;
  temperatureC: number;
  weatherCode: number;
  precipitationMm: number;
  precipProbPct: number;
  snowfallCm: number;
  windKmh: number;
  isDay: boolean;
}

export interface ArrivalForecast {
  temperatureC: number;
  weatherCode: number;
  precipitationMm: number;
  precipProbPct: number;
  snowfallCm: number;
  windKmh: number;
  isDay: boolean;
  timeIso: string;
  isHazardous: boolean;
}

export type RoadWeatherAlertKind = 'ice' | 'fog' | 'rain' | 'snow' | 'storm';

export interface RoadWeatherAlert {
  kind: RoadWeatherAlertKind;
  titleKey: string;
  hintKey: string;
}

const FORECAST_CACHE_TTL_MS = 10 * 60_000;

const forecastCache = new Map<string, { points: DestinationHourlyPoint[]; fetchedAt: number }>();

function makeForecastCacheKey(lat: number, lng: number): string {
  // ~2 km grid bucket so minor GPS/route shifts reuse cached hourly forecast
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

/** Parse Open-Meteo hourly response into normalized DestinationHourlyPoint entries. */
export function parseDestinationHourlyResponse(payload: unknown): DestinationHourlyPoint[] {
  if (!payload || typeof payload !== 'object') return [];
  const hourly = (payload as { hourly?: Record<string, unknown> }).hourly;
  if (!hourly || typeof hourly !== 'object') return [];

  const times = Array.isArray(hourly.time) ? hourly.time : [];
  const temps = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
  const codes = Array.isArray(hourly.weather_code) ? hourly.weather_code : [];
  const precips = Array.isArray(hourly.precipitation) ? hourly.precipitation : [];
  const probs = Array.isArray(hourly.precipitation_probability)
    ? hourly.precipitation_probability
    : [];
  const snows = Array.isArray(hourly.snowfall) ? hourly.snowfall : [];
  const winds = Array.isArray(hourly.wind_speed_10m) ? hourly.wind_speed_10m : [];
  const isDays = Array.isArray(hourly.is_day) ? hourly.is_day : [];

  const out: DestinationHourlyPoint[] = [];
  for (let i = 0; i < times.length; i++) {
    const timeIso = times[i];
    if (typeof timeIso !== 'string') continue;
    const ts = Date.parse(timeIso);
    if (!Number.isFinite(ts)) continue;
    const temp = typeof temps[i] === 'number' && Number.isFinite(temps[i]) ? temps[i] : NaN;
    if (!Number.isFinite(temp)) continue;

    const hourNum = Number(timeIso.slice(11, 13));
    const fallbackIsDay = Number.isFinite(hourNum) ? hourNum >= 7 && hourNum < 20 : true;

    out.push({
      timeIso,
      timestampMs: ts,
      temperatureC: temp,
      weatherCode: typeof codes[i] === 'number' && Number.isFinite(codes[i]) ? codes[i] : 3,
      precipitationMm:
        typeof precips[i] === 'number' && Number.isFinite(precips[i]) ? precips[i] : 0,
      precipProbPct:
        typeof probs[i] === 'number' && Number.isFinite(probs[i]) ? Math.round(probs[i]) : 0,
      snowfallCm: typeof snows[i] === 'number' && Number.isFinite(snows[i]) ? snows[i] : 0,
      windKmh: typeof winds[i] === 'number' && Number.isFinite(winds[i]) ? winds[i] : 0,
      isDay: typeof isDays[i] === 'number' ? isDays[i] === 1 : fallbackIsDay,
    });
  }
  return out;
}

/** Pick the closest hourly forecast point for a target arrival epoch timestamp. */
export function pickForecastForTimestamp(
  points: DestinationHourlyPoint[],
  targetTimestampMs: number,
): ArrivalForecast | null {
  if (points.length === 0 || !Number.isFinite(targetTimestampMs)) return null;

  let best = points[0];
  let bestDiff = Math.abs(points[0].timestampMs - targetTimestampMs);
  for (let i = 1; i < points.length; i++) {
    const diff = Math.abs(points[i].timestampMs - targetTimestampMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = points[i];
    }
  }

  const code = best.weatherCode;
  const isHazardous =
    code === 45 ||
    code === 48 ||
    (code >= 51 && code <= 67) ||
    (code >= 71 && code <= 77) ||
    (code >= 80 && code <= 86) ||
    code >= 95 ||
    best.precipitationMm >= 0.4 ||
    (best.temperatureC <= 1.5 && (best.precipitationMm > 0 || best.snowfallCm > 0));

  return {
    temperatureC: best.temperatureC,
    weatherCode: best.weatherCode,
    precipitationMm: best.precipitationMm,
    precipProbPct: best.precipProbPct,
    snowfallCm: best.snowfallCm,
    windKmh: best.windKmh,
    isDay: best.isDay,
    timeIso: best.timeIso,
    isHazardous,
  };
}

/** Fetch 48h hourly Open-Meteo forecast for the route destination coordinates. */
export async function fetchDestinationHourlyForecast(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<DestinationHourlyPoint[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
  const key = makeForecastCacheKey(lat, lng);
  const now = Date.now();
  const cached = forecastCache.get(key);
  if (cached && now - cached.fetchedAt < FORECAST_CACHE_TTL_MS) {
    return cached.points;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat.toFixed(4))}` +
    `&longitude=${encodeURIComponent(lng.toFixed(4))}` +
    `&hourly=temperature_2m,weather_code,precipitation,precipitation_probability,snowfall,wind_speed_10m,is_day` +
    `&forecast_days=2&timezone=auto`;

  try {
    const res = await fetchWithResilience(url, {
      signal,
      timeoutMs: 7500,
      retries: 1,
    });
    if (!res.ok) return cached?.points ?? [];
    const json = (await res.json()) as unknown;
    const points = parseDestinationHourlyResponse(json);
    if (points.length > 0) {
      forecastCache.set(key, { points, fetchedAt: now });
      if (forecastCache.size > 20) {
        const oldestKey = forecastCache.keys().next().value;
        if (oldestKey) forecastCache.delete(oldestKey);
      }
    }
    return points;
  } catch {
    return cached?.points ?? [];
  }
}

/**
 * Evaluate current driving weather for subtle rain / fog / snow / storm / black-ice advisories.
 * Prefers vehicle outside temperature sensor when available.
 */
export function evaluateRoadWeatherAlert(
  weather: WeatherData | null | undefined,
  vehicleOutsideTempC?: number | null,
): RoadWeatherAlert | null {
  if (!weather) return null;

  const code = weather.weatherCode;
  const precipMm = weather.precipitationMm ?? 0;
  const humidity = weather.humidityPct ?? 0;
  const tempC =
    typeof vehicleOutsideTempC === 'number' && Number.isFinite(vehicleOutsideTempC)
      ? vehicleOutsideTempC
      : weather.temperatureC;

  const isFreezingPrecipCode = code === 56 || code === 57 || code === 66 || code === 67;
  const isRainCode =
    (code >= 51 && code <= 55) || (code >= 61 && code <= 65) || (code >= 80 && code <= 82);
  const isSnowCode = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const isFogCode = code === 45 || code === 48;
  const isStormCode = code >= 95 && code <= 99;

  // 1. Black ice / freezing precipitation (highest road safety priority around 0°C)
  if (
    isFreezingPrecipCode ||
    (tempC <= 1.5 && isRainCode) ||
    (tempC >= -3 && tempC <= 1.5 && (precipMm >= 0.1 || isSnowCode)) ||
    (tempC <= 0.5 && humidity >= 90 && isFogCode)
  ) {
    return {
      kind: 'ice',
      titleKey: 'Возможен гололёд',
      hintKey: 'Снизьте скорость и держите увеличенную дистанцию',
    };
  }

  // 2. Thunderstorm
  if (isStormCode) {
    return {
      kind: 'storm',
      titleKey: 'Гроза и осадки',
      hintKey: 'Ухудшена видимость — соблюдайте дистанцию',
    };
  }

  // 3. Fog
  if (isFogCode) {
    return {
      kind: 'fog',
      titleKey: 'Туман на дороге',
      hintKey: 'Включите ближний свет и противотуманные фары',
    };
  }

  // 4. Snowfall
  if (isSnowCode) {
    return {
      kind: 'snow',
      titleKey: 'Снегопад',
      hintKey: 'Избегайте резких манёвров и торможений',
    };
  }

  // 5. Rain / wet road
  if (isRainCode || precipMm >= 0.4) {
    return {
      kind: 'rain',
      titleKey: 'Дождь',
      hintKey: 'Мокрый асфальт — тормозной путь увеличен',
    };
  }

  return null;
}
