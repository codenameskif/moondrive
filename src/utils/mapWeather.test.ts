import { describe, expect, it } from 'vitest';
import type { WeatherData } from '../hooks/useWeather';
import {
  evaluateRoadWeatherAlert,
} from './mapWeather';

function makeWeather(overrides: Partial<WeatherData>): WeatherData {
  return {
    temperatureC: 12,
    apparentTempC: 11,
    humidityPct: 55,
    windKmh: 10,
    precipitationMm: 0,
    weatherCode: 0,
    isDay: true,
    locationLabel: 'Москва',
    updatedAt: Date.now(),
    hourly3h: [],
    hourly12h: [],
    daily5d: [],
    ...overrides,
  };
}

describe('mapWeather', () => {
  it('detects black ice, fog, storm, snow, rain, and returns null in clear weather', () => {
    expect(evaluateRoadWeatherAlert(makeWeather({ weatherCode: 0, temperatureC: 18 }))).toBeNull();

    // Freezing precip / black ice from vehicle outside temperature
    expect(
      evaluateRoadWeatherAlert(
        makeWeather({ weatherCode: 61, temperatureC: 3, precipitationMm: 0.5 }),
        0.5,
      )?.kind,
    ).toBe('ice');

    expect(evaluateRoadWeatherAlert(makeWeather({ weatherCode: 66, temperatureC: 1 }))?.kind).toBe(
      'ice',
    );

    expect(evaluateRoadWeatherAlert(makeWeather({ weatherCode: 95, temperatureC: 14 }))?.kind).toBe(
      'storm',
    );

    expect(evaluateRoadWeatherAlert(makeWeather({ weatherCode: 45, temperatureC: 7 }))?.kind).toBe(
      'fog',
    );

    expect(evaluateRoadWeatherAlert(makeWeather({ weatherCode: 73, temperatureC: -4 }))?.kind).toBe(
      'snow',
    );

    expect(
      evaluateRoadWeatherAlert(makeWeather({ weatherCode: 61, temperatureC: 9, precipitationMm: 1.2 }))
        ?.kind,
    ).toBe('rain');
  });
});
