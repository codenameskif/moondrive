import type { HourlyFullPoint, WeatherData } from '../hooks/useWeather';
import type { TempUnit } from '../types/launcher';
import { t } from './i18n';
import { safeLocalStorageSet } from './errorLog';

export type WeatherActivityMode = 'drive' | 'walk' | 'run' | 'bike';
export type WeatherCompareMode = 'same-time' | 'peak';
export type WeatherCompareDay = 'yesterday' | 'tomorrow';
export type WeatherFeedbackChoice = 'colder' | 'spot-on' | 'warmer';

export interface ThermalShiftInfo {
  tier: 'much-cooler' | 'cooler' | 'similar' | 'warmer' | 'much-warmer';
  label: string;
  accentHex: string;
  /** 0..100 position on the 5-zone spectrum bar */
  positionPct: number;
}

export interface TimelineMilestone {
  key: 'morning' | 'peak' | 'evening';
  title: string;
  timeLabel: string;
  feelsLikeC: number;
  tempC: number;
  advice: string;
}

export interface BestOutsideWindow {
  startLabel: string;
  endLabel: string;
  minFeelsC: number;
  maxFeelsC: number;
  minTempC: number;
  maxTempC: number;
  windSummary: string;
}

export interface MeaningfulShiftInfo {
  deltaC: number;
  targetTempC: number;
  dayLabel: string;
  timeLabel: string;
  isCooler: boolean;
}

const CALIBRATION_KEY = 'moondrive_weather_feel_calibration_v1';

export function loadWeatherCalibrationOffset(): number {
  try {
    const raw = localStorage.getItem(CALIBRATION_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(-3, Math.min(3, Math.round(parsed)));
  } catch {
    return 0;
  }
}

export function saveWeatherCalibrationOffset(offset: number): number {
  const clamped = Math.max(-3, Math.min(3, Math.round(offset)));
  safeLocalStorageSet(CALIBRATION_KEY, String(clamped), 'WEATHER_CAL_SAVE_ERROR');
  return clamped;
}

export function adjustFeelsLikeForActivity(
  apparentTempC: number,
  mode: WeatherActivityMode,
  windKmh = 0,
  calibrationOffsetC = 0,
): number {
  let delta = 0;
  switch (mode) {
    case 'drive':
      delta = 0;
      break;
    case 'walk':
      delta = windKmh >= 18 ? -1 : 0;
      break;
    case 'run':
      delta = 3.5;
      break;
    case 'bike':
      delta = -2.0;
      break;
  }
  return Math.round(apparentTempC + delta + calibrationOffsetC);
}

export function classifyThermalShift(deltaC: number): ThermalShiftInfo {
  // Clamp delta to [-9, +9] for spectrum pin mapping (0% = -9°C, 50% = 0°C, 100% = +9°C)
  const clamped = Math.max(-9, Math.min(9, deltaC));
  const positionPct = Math.round(((clamped + 9) / 18) * 100);

  if (deltaC <= -5) {
    return {
      tier: 'much-cooler',
      label: t('Намного холоднее'),
      accentHex: '#7C72FF',
      positionPct,
    };
  }
  if (deltaC <= -2) {
    return {
      tier: 'cooler',
      label: t('Прохладнее'),
      accentHex: '#38BDF8',
      positionPct,
    };
  }
  if (deltaC >= 5) {
    return {
      tier: 'much-warmer',
      label: t('Намного теплее'),
      accentHex: '#EF4444',
      positionPct,
    };
  }
  if (deltaC >= 2) {
    return {
      tier: 'warmer',
      label: t('Теплее'),
      accentHex: '#F59E0B',
      positionPct,
    };
  }
  return {
    tier: 'similar',
    label: t('Почти без перемен'),
    accentHex: '#94A3B8',
    positionPct,
  };
}

export function getOutfitAdvice(
  feelsLikeC: number,
  weatherCode: number,
  windKmh: number,
  mode: WeatherActivityMode = 'drive',
): string {
  const rainy = (weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82) || weatherCode >= 95;
  const snowy = (weatherCode >= 71 && weatherCode <= 77) || weatherCode === 85 || weatherCode === 86;

  if (mode === 'run') {
    if (feelsLikeC <= 0) return t('Термобельё и ветровка');
    if (feelsLikeC <= 10) return t('Лонгслив и тайтсы');
    if (feelsLikeC <= 17) return t('Лёгкий лонгслив и шорты');
    return t('Футболка и шорты');
  }

  if (mode === 'bike') {
    if (feelsLikeC <= 2) return t('Зимняя куртка и перчатки');
    if (feelsLikeC <= 12) return t('Ветровка и плотный слой');
    if (feelsLikeC <= 19) return t('Лёгкая ветровка');
    return t('Джерси или футболка');
  }

  if (snowy && feelsLikeC <= 2) {
    return t('Зимняя куртка и тёплая обувь');
  }
  if (rainy && feelsLikeC > 4) {
    return feelsLikeC <= 13 ? t('Непромокаемая куртка') : t('Лёгкий дождевик');
  }
  if (feelsLikeC <= -4) return t('Тёплая зимняя куртка');
  if (feelsLikeC <= 4) return t('Зимняя куртка');
  if (feelsLikeC <= 11) return windKmh >= 18 ? t('Куртка с защитой от ветра') : t('Куртка или флис');
  if (feelsLikeC <= 17) return t('Лёгкая куртка');
  if (feelsLikeC <= 22) return t('Свитшот или рубашка');
  return t('Лёгкая одежда');
}

export function formatSignedTemp(tempC: number, unit: TempUnit, includeDegree = true): string {
  const val = unit === 'f' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
  const prefix = val > 0 ? '+' : '';
  return includeDegree ? `${prefix}${val}°` : `${prefix}${val}`;
}

export function formatTempDelta(deltaC: number, unit: TempUnit): string {
  const val = unit === 'f' ? Math.round((deltaC * 9) / 5) : Math.round(deltaC);
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val}°`;
}

export function computeComparisonDelta(
  weather: WeatherData,
  mode: WeatherActivityMode,
  compareMode: WeatherCompareMode,
  compareDay: WeatherCompareDay,
  calibrationOffsetC = 0,
): {
  heroFeelsLikeC: number;
  heroActualC: number;
  baselineFeelsLikeC: number;
  baselineActualC: number;
  deltaC: number;
  actualDeltaC: number;
  hasComparison: boolean;
} {
  const todayHours = weather.todayHours ?? [];
  const otherHours =
    compareDay === 'yesterday' ? (weather.yesterdayHours ?? []) : (weather.tomorrowHours ?? []);
  const curHour = weather.currentHourIndex ?? new Date().getHours();

  if (compareMode === 'peak') {
    const todayDaily = weather.daily7d?.[0] ?? weather.daily5d?.[0];
    const todayMaxApparent =
      todayDaily?.apparentMaxC ??
      (todayHours.length
        ? Math.max(...todayHours.map((h) => h.apparentTempC))
        : weather.apparentTempC);
    const todayMaxActual =
      todayDaily?.tempMaxC ??
      (todayHours.length ? Math.max(...todayHours.map((h) => h.temperatureC)) : weather.temperatureC);

    let baselineMaxApparent: number | null = null;
    let baselineMaxActual: number | null = null;
    if (compareDay === 'yesterday' && weather.yesterdaySummary) {
      baselineMaxApparent = weather.yesterdaySummary.apparentMaxC;
      baselineMaxActual = weather.yesterdaySummary.tempMaxC;
    } else if (compareDay === 'tomorrow' && weather.daily7d?.[1]) {
      baselineMaxApparent = weather.daily7d[1].apparentMaxC ?? weather.daily7d[1].tempMaxC;
      baselineMaxActual = weather.daily7d[1].tempMaxC;
    } else if (otherHours.length) {
      baselineMaxApparent = Math.max(...otherHours.map((h) => h.apparentTempC));
      baselineMaxActual = Math.max(...otherHours.map((h) => h.temperatureC));
    }

    const heroFeelsLikeC = adjustFeelsLikeForActivity(todayMaxApparent, mode, weather.windKmh, calibrationOffsetC);
    const heroActualC = Math.round(todayMaxActual);
    const baselineFeelsLikeC =
      baselineMaxApparent !== null
        ? adjustFeelsLikeForActivity(baselineMaxApparent, mode, weather.windKmh, calibrationOffsetC)
        : heroFeelsLikeC;
    const baselineActualC =
      baselineMaxActual !== null ? Math.round(baselineMaxActual) : heroActualC;

    return {
      heroFeelsLikeC,
      heroActualC,
      baselineFeelsLikeC,
      baselineActualC,
      deltaC: baselineMaxApparent !== null ? heroFeelsLikeC - baselineFeelsLikeC : 0,
      actualDeltaC: baselineMaxActual !== null ? heroActualC - baselineActualC : 0,
      hasComparison: baselineMaxApparent !== null,
    };
  }

  // 'same-time'
  const heroFeelsLikeC = adjustFeelsLikeForActivity(
    weather.apparentTempC,
    mode,
    weather.windKmh,
    calibrationOffsetC,
  );
  const heroActualC = Math.round(weather.temperatureC);
  const matched =
    otherHours.find((h) => h.hour === curHour) ??
    otherHours[Math.min(curHour, Math.max(0, otherHours.length - 1))];

  if (!matched) {
    return {
      heroFeelsLikeC,
      heroActualC,
      baselineFeelsLikeC: heroFeelsLikeC,
      baselineActualC: heroActualC,
      deltaC: 0,
      actualDeltaC: 0,
      hasComparison: false,
    };
  }

  const baselineFeelsLikeC = adjustFeelsLikeForActivity(
    matched.apparentTempC,
    mode,
    matched.windKmh,
    calibrationOffsetC,
  );
  const baselineActualC = Math.round(matched.temperatureC);

  return {
    heroFeelsLikeC,
    heroActualC,
    baselineFeelsLikeC,
    baselineActualC,
    deltaC: heroFeelsLikeC - baselineFeelsLikeC,
    actualDeltaC: heroActualC - baselineActualC,
    hasComparison: true,
  };
}

export function buildTimelineMilestones(
  todayHours: HourlyFullPoint[],
  mode: WeatherActivityMode,
  calibrationOffsetC = 0,
): TimelineMilestone[] {
  if (!todayHours.length) return [];

  const pickNearest = (targetHour: number): HourlyFullPoint =>
    todayHours.reduce((best, cur) =>
      Math.abs(cur.hour - targetHour) < Math.abs(best.hour - targetHour) ? cur : best,
    );

  const morningSlot = pickNearest(8);
  const daytimeSlice = todayHours.filter((h) => h.hour >= 10 && h.hour <= 18);
  const peakPool = daytimeSlice.length ? daytimeSlice : todayHours;
  const peakSlot = peakPool.reduce((best, cur) =>
    cur.apparentTempC > best.apparentTempC ? cur : best,
  );
  const eveningSlot = pickNearest(19);

  const toMilestone = (
    key: TimelineMilestone['key'],
    title: string,
    slot: HourlyFullPoint,
  ): TimelineMilestone => {
    const feelsLikeC = adjustFeelsLikeForActivity(
      slot.apparentTempC,
      mode,
      slot.windKmh,
      calibrationOffsetC,
    );
    return {
      key,
      title,
      timeLabel: slot.timeLabel,
      feelsLikeC,
      tempC: slot.temperatureC,
      advice: getOutfitAdvice(feelsLikeC, slot.weatherCode, slot.windKmh, mode),
    };
  };

  return [
    toMilestone('morning', t('Утро'), morningSlot),
    toMilestone('peak', t('Пик'), peakSlot),
    toMilestone('evening', t('Вечер'), eveningSlot),
  ];
}

export function computeBestOutsideWindow(
  todayHours: HourlyFullPoint[],
  mode: WeatherActivityMode,
  calibrationOffsetC = 0,
): BestOutsideWindow | null {
  const daytime = todayHours.filter((h) => h.hour >= 8 && h.hour <= 20);
  if (daytime.length < 3) return null;

  let bestScore = Number.NEGATIVE_INFINITY;
  let bestStart = 0;

  for (let i = 0; i <= daytime.length - 3; i++) {
    const window = daytime.slice(i, i + 3);
    const avgFeels =
      window.reduce(
        (sum, h) => sum + adjustFeelsLikeForActivity(h.apparentTempC, mode, h.windKmh, calibrationOffsetC),
        0,
      ) / 3;
    const avgPrecip = window.reduce((sum, h) => sum + h.precipitationMm, 0) / 3;
    const avgWind = window.reduce((sum, h) => sum + h.windKmh, 0) / 3;

    // Comfort optimum around 20°C, penalize rain and strong wind
    const tempScore = -Math.abs(20 - avgFeels);
    const score = tempScore - avgPrecip * 10 - avgWind * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestStart = i;
    }
  }

  const chosen = daytime.slice(bestStart, bestStart + 3);
  const feelsVals = chosen.map((h) =>
    adjustFeelsLikeForActivity(h.apparentTempC, mode, h.windKmh, calibrationOffsetC),
  );
  const tempVals = chosen.map((h) => Math.round(h.temperatureC));
  const avgWind = Math.round(chosen.reduce((s, h) => s + h.windKmh, 0) / 3);
  const endHour = Math.min(23, chosen[2].hour + 1);
  const endLabel = `${String(endHour).padStart(2, '0')}:00`;

  return {
    startLabel: chosen[0].timeLabel,
    endLabel,
    minFeelsC: Math.min(...feelsVals),
    maxFeelsC: Math.max(...feelsVals),
    minTempC: Math.min(...tempVals),
    maxTempC: Math.max(...tempVals),
    windSummary:
      avgWind < 12 ? t('слабый ветер') : avgWind < 24 ? t('умеренный ветер') : t('ветрено'),
  };
}

export function computeNextMeaningfulShift(
  weather: WeatherData,
  mode: WeatherActivityMode = 'drive',
  calibrationOffsetC = 0,
  useActual = false,
): MeaningfulShiftInfo | null {
  const curHour = weather.currentHourIndex ?? new Date().getHours();
  const baseTemp = useActual
    ? Math.round(weather.temperatureC)
    : adjustFeelsLikeForActivity(
        weather.apparentTempC,
        mode,
        weather.windKmh,
        calibrationOffsetC,
      );

  const candidates: Array<{ point: HourlyFullPoint; isTomorrow: boolean }> = [
    ...(weather.todayHours ?? [])
      .filter((h) => h.hour > curHour)
      .map((point) => ({ point, isTomorrow: false })),
    ...(weather.tomorrowHours ?? []).map((point) => ({ point, isTomorrow: true })),
  ];

  // Prefer finding a >= 4°C shift; if none, accept >= 3°C
  for (const threshold of [4, 3]) {
    for (const item of candidates) {
      const targetTemp = useActual
        ? Math.round(item.point.temperatureC)
        : adjustFeelsLikeForActivity(
            item.point.apparentTempC,
            mode,
            item.point.windKmh,
            calibrationOffsetC,
          );
      const deltaC = targetTemp - baseTemp;
      if (Math.abs(deltaC) >= threshold) {
        return {
          deltaC,
          targetTempC: targetTemp,
          dayLabel: item.isTomorrow ? t('Завтра') : t('Сегодня'),
          timeLabel: item.point.timeLabel,
          isCooler: deltaC < 0,
        };
      }
    }
  }
  return null;
}

export function computeDaySwing(
  weather: WeatherData,
  mode: WeatherActivityMode,
  calibrationOffsetC = 0,
  useActual = false,
): { swingC: number; minC: number; maxC: number; peakTimeLabel: string } | null {
  const todayHours = weather.todayHours ?? [];
  if (todayHours.length >= 4) {
    let minC = Infinity;
    let maxC = -Infinity;
    let peakTimeLabel = '14:00';
    for (const h of todayHours) {
      const f = useActual
        ? Math.round(h.temperatureC)
        : adjustFeelsLikeForActivity(h.apparentTempC, mode, h.windKmh, calibrationOffsetC);
      if (f < minC) minC = f;
      if (f > maxC) {
        maxC = f;
        peakTimeLabel = h.timeLabel;
      }
    }
    return {
      swingC: Math.max(0, Math.round(maxC - minC)),
      minC: Math.round(minC),
      maxC: Math.round(maxC),
      peakTimeLabel,
    };
  }
  const todayDaily = weather.daily7d?.[0] ?? weather.daily5d?.[0];
  if (!todayDaily) return null;
  return {
    swingC: Math.max(0, Math.round(todayDaily.tempMaxC - todayDaily.tempMinC)),
    minC: todayDaily.tempMinC,
    maxC: todayDaily.tempMaxC,
    peakTimeLabel: '14:00',
  };
}
