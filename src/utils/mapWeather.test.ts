import { describe, expect, it } from 'vitest';
import type { WeatherData } from '../hooks/useWeather';
import {
  buildRainViewerTileUrl,
  evaluateRoadWeatherAlert,
  parseDestinationHourlyResponse,
  parseRainViewerResponse,
  pickForecastForTimestamp,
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
  it('builds RainViewer tile URLs cleanly and parses the latest radar frame', () => {
    expect(buildRainViewerTileUrl('https://tilecache.rainviewer.com/', 'v2/radar/1700000000')).toBe(
      'https://tilecache.rainviewer.com/v2/radar/1700000000/256/{z}/{x}/{y}/2/1_1.png',
    );

    const frame = parseRainViewerResponse({
      host: 'https://tilecache.rainviewer.com',
      radar: {
        past: [
          { time: 1700000000, path: '/v2/radar/1700000000' },
          { time: 1700000600, path: '/v2/radar/1700000600' },
        ],
      },
    });
    expect(frame).toEqual({
      host: 'https://tilecache.rainviewer.com',
      path: '/v2/radar/1700000600',
      timeSec: 1700000600,
      tileUrlTemplate:
        'https://tilecache.rainviewer.com/v2/radar/1700000600/256/{z}/{x}/{y}/2/1_1.png',
    });

    expect(parseRainViewerResponse({ host: 'https://x', radar: { past: [] } })).toBeNull();
  });

  it('parses Open-Meteo hourly forecast and picks the closest arrival hour', () => {
    const points = parseDestinationHourlyResponse({
      hourly: {
        time: ['2026-12-23T10:00', '2026-12-23T11:00', '2026-12-23T12:00'],
        temperature_2m: [2, 3, 4],
        weather_code: [3, 61, 0],
        precipitation: [0, 1.4, 0],
        precipitation_probability: [10, 80, 5],
        snowfall: [0, 0, 0],
        wind_speed_10m: [12, 18, 9],
        is_day: [1, 1, 1],
      },
    });
    expect(points).toHaveLength(3);

    const picked = pickForecastForTimestamp(points, Date.parse('2026-12-23T11:18'));
    expect(picked).not.toBeNull();
    expect(picked?.temperatureC).toBe(3);
    expect(picked?.weatherCode).toBe(61);
    expect(picked?.precipProbPct).toBe(80);
    expect(picked?.isHazardous).toBe(true);

    const clearPick = pickForecastForTimestamp(points, Date.parse('2026-12-23T12:05'));
    expect(clearPick?.isHazardous).toBe(false);
  });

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
