import { describe, expect, it } from 'vitest';
import type { HourlyFullPoint, WeatherData } from '../hooks/useWeather';
import {
  adjustFeelsLikeForActivity,
  buildTimelineMilestones,
  classifyThermalShift,
  computeBestOutsideWindow,
  computeComparisonDelta,
  computeDaySwing,
  computeNextMeaningfulShift,
  formatSignedTemp,
  formatTempDelta,
} from './weatherInsights';

function makeHour(hour: number, tempC: number, apparentC: number, windKmh = 8, precipMm = 0): HourlyFullPoint {
  return {
    hour,
    timeIso: `2026-12-16T${String(hour).padStart(2, '0')}:00`,
    timeLabel: `${String(hour).padStart(2, '0')}:00`,
    temperatureC: tempC,
    apparentTempC: apparentC,
    weatherCode: precipMm > 0 ? 61 : 0,
    isDay: hour >= 7 && hour <= 18,
    windKmh,
    windGustsKmh: windKmh + 6,
    humidityPct: 55,
    dewPointC: tempC - 6,
    precipitationMm: precipMm,
    precipProbPct: precipMm > 0 ? 75 : 5,
  };
}

describe('weatherInsights', () => {
  it('classifies thermal shifts accurately and clamps spectrum bar position', () => {
    const muchCooler = classifyThermalShift(-7);
    expect(muchCooler.tier).toBe('much-cooler');
    expect(muchCooler.accentHex).toBe('#7C72FF');
    expect(muchCooler.positionPct).toBeGreaterThanOrEqual(0);
    expect(muchCooler.positionPct).toBeLessThan(20);

    const similar = classifyThermalShift(0);
    expect(similar.tier).toBe('similar');
    expect(similar.positionPct).toBe(50);

    const muchWarmer = classifyThermalShift(12);
    expect(muchWarmer.tier).toBe('much-warmer');
    expect(muchWarmer.positionPct).toBe(100);
  });

  it('adjusts feels-like temperature by activity mode and calibration offset', () => {
    expect(adjustFeelsLikeForActivity(10, 'drive', 10, 0)).toBe(10);
    expect(adjustFeelsLikeForActivity(10, 'run', 10, 0)).toBe(14);
    expect(adjustFeelsLikeForActivity(10, 'bike', 10, 0)).toBe(8);
    expect(adjustFeelsLikeForActivity(10, 'drive', 10, -2)).toBe(8);
  });

  it('computes same-time and peak comparison deltas against yesterday and tomorrow', () => {
    const todayHours = Array.from({ length: 24 }, (_, h) => makeHour(h, 8 + (h === 14 ? 6 : 0), 6 + (h === 14 ? 6 : 0)));
    const yesterdayHours = Array.from({ length: 24 }, (_, h) => makeHour(h, 14 + (h === 14 ? 4 : 0), 13 + (h === 14 ? 4 : 0)));
    const tomorrowHours = Array.from({ length: 24 }, (_, h) => makeHour(h, 2, -1));

    const weather: WeatherData = {
      temperatureC: 8,
      apparentTempC: 6,
      humidityPct: 55,
      windKmh: 10,
      currentHourIndex: 10,
      weatherCode: 0,
      isDay: true,
      locationLabel: 'Алматы',
      updatedAt: 1,
      hourly3h: [],
      hourly12h: [],
      daily5d: [],
      daily7d: [
        { dayLabel: 'Сегодня', weatherCode: 0, tempMaxC: 14, tempMinC: 4, apparentMaxC: 12, apparentMinC: 2 },
        { dayLabel: 'Чт, 17', weatherCode: 2, tempMaxC: 4, tempMinC: -3, apparentMaxC: 1, apparentMinC: -5 },
      ],
      yesterdaySummary: { tempMaxC: 18, tempMinC: 8, apparentMaxC: 17, apparentMinC: 6 },
      todayHours,
      yesterdayHours,
      tomorrowHours,
    };

    const sameYesterday = computeComparisonDelta(weather, 'drive', 'same-time', 'yesterday');
    expect(sameYesterday.hasComparison).toBe(true);
    expect(sameYesterday.deltaC).toBe(-7);

    const peakYesterday = computeComparisonDelta(weather, 'drive', 'peak', 'yesterday');
    expect(peakYesterday.heroFeelsLikeC).toBe(12);
    expect(peakYesterday.deltaC).toBe(-5);

    const sameTomorrow = computeComparisonDelta(weather, 'drive', 'same-time', 'tomorrow');
    expect(sameTomorrow.deltaC).toBe(7);
  });

  it('builds morning, peak, and evening milestones plus best outdoor window and next shift', () => {
    const todayHours = Array.from({ length: 24 }, (_, h) => {
      const curve = Math.round(Math.sin(((h - 6) / 14) * Math.PI) * 8);
      const t = 8 + Math.max(-2, curve);
      return makeHour(h, t, t - 1, h === 12 || h === 13 || h === 14 ? 6 : 16, h >= 17 ? 1.5 : 0);
    });
    const tomorrowHours = Array.from({ length: 24 }, (_, h) => makeHour(h, 4, 1));

    const weather: WeatherData = {
      temperatureC: 12,
      apparentTempC: 11,
      humidityPct: 50,
      windKmh: 8,
      currentHourIndex: 9,
      weatherCode: 0,
      isDay: true,
      locationLabel: 'Алматы',
      updatedAt: 1,
      hourly3h: [],
      hourly12h: [],
      daily5d: [],
      todayHours,
      tomorrowHours,
    };

    const milestones = buildTimelineMilestones(todayHours, 'drive');
    expect(milestones.map((m) => m.key)).toEqual(['morning', 'peak', 'evening']);
    expect(milestones[1].feelsLikeC).toBeGreaterThanOrEqual(milestones[0].feelsLikeC);

    const bestWindow = computeBestOutsideWindow(todayHours, 'drive');
    expect(bestWindow).not.toBeNull();
    expect(bestWindow?.startLabel).toBe('12:00');

    const swing = computeDaySwing(weather, 'drive');
    expect(swing).not.toBeNull();
    expect(swing!.swingC).toBeGreaterThan(0);

    const shift = computeNextMeaningfulShift(
      { ...weather, currentHourIndex: 13, apparentTempC: 15 },
      'drive',
    );
    expect(shift).not.toBeNull();
    expect(shift!.isCooler).toBe(true);
    expect(Math.abs(shift!.deltaC)).toBeGreaterThanOrEqual(4);
  });

  it('formats signed temperatures and deltas in Celsius and Fahrenheit', () => {
    expect(formatSignedTemp(12, 'c')).toBe('+12°');
    expect(formatSignedTemp(-4, 'c')).toBe('-4°');
    expect(formatSignedTemp(20, 'f')).toBe('+68°');
    expect(formatTempDelta(-5, 'c')).toBe('-5°');
    expect(formatTempDelta(5, 'f')).toBe('+9°');
  });
});
