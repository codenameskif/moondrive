import type { WeatherData } from '../hooks/useWeather';

export type RoadWeatherAlertKind = 'ice' | 'fog' | 'rain' | 'snow' | 'storm';

export interface RoadWeatherAlert {
  kind: RoadWeatherAlertKind;
  titleKey: string;
  hintKey: string;
}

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
