import { MONTHS_SHORT_RU, TIRE_COUNTRY_RULES } from '../data/settingsCatalog';
import type { WeatherData } from '../hooks/useWeather';
import type {
  CarTelemetry,
  DistanceUnitMode,
  FirstAidSettings,
  LanguageCode,
  MaintenanceSettings,
  SpeedUnitMode,
} from '../types/launcher';
import { summarizeFirstAid } from './firstAid';
import { formatDistanceValue } from './units';

export type MaintenanceUrgencyLevel = 'ok' | 'info' | 'warn' | 'crit';

export interface NearestMaintenanceItem {
  id: string;
  categoryLabel: string;
  title: string;
  detail: string;
  level: MaintenanceUrgencyLevel;
  urgencyRatio: number;
  kind: 'oil' | 'service' | 'tire-winter' | 'tire-summer' | 'kit' | 'custom';
  customItemId?: string;
}

export interface TireStatusEvaluation {
  tireType: 'winter' | 'summer';
  isWinterSeason: boolean;
  mismatch: boolean;
  coldAlert: boolean;
  warmAlert: boolean;
  daysUntilNextSwitch: number;
  nextSwitchDateLabel: string;
  winterPeriodLabel: string;
  countryCode: string;
  ruleMode: 'country' | 'custom';
  tempC: number | null;
  level: MaintenanceUrgencyLevel;
  statusHeadline: string;
  statusDetail: string;
  statusMeta: string;
}

const MONTHS_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

function fmtSignedTemp(tempC: number): string {
  const rounded = Math.round(tempC * 10) / 10;
  if (rounded > 0) return `+${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)} °C`;
  if (rounded < 0) {
    const abs = Math.abs(rounded);
    return `−${abs % 1 === 0 ? abs.toFixed(0) : abs.toFixed(1)} °C`;
  }
  return '0 °C';
}

function formatKmLeft(
  leftKm: number,
  distanceUnit?: DistanceUnitMode,
  speedUnit?: SpeedUnitMode,
  language?: LanguageCode,
): string {
  const rounded = Math.round(leftKm);
  if (rounded === 0) return 'Пора выполнить сейчас';
  const distText = formatDistanceValue(Math.abs(rounded), distanceUnit, speedUnit, language);
  if (rounded < 0) {
    return `Просрочено на ${distText}`;
  }
  return `через ${distText}`;
}

function formatDaysLeft(daysLeft: number, dateSuffix?: string): string {
  const suffix = dateSuffix ? ` · ${dateSuffix}` : '';
  if (daysLeft === 0) return `Сегодня${suffix}`;
  if (daysLeft < 0) {
    return `Просрочено на ${Math.abs(daysLeft)} дн.${suffix}`;
  }
  return `через ${daysLeft} дн.${suffix}`;
}

export function evaluateTireStatus(input: {
  now: Date;
  telemetry: CarTelemetry;
  maintenanceSettings: MaintenanceSettings;
  weather?: WeatherData | null;
}): TireStatusEvaluation {
  const { now, telemetry, maintenanceSettings, weather } = input;
  const rule =
    maintenanceSettings.tireRuleMode === 'country'
      ? TIRE_COUNTRY_RULES.find((r) => r.code === maintenanceSettings.tireCountry) ??
        TIRE_COUNTRY_RULES[0]
      : null;

  const winterMonth = rule ? rule.winterStartMonth : maintenanceSettings.winterStartMonth;
  const winterDay = rule ? rule.winterStartDay : maintenanceSettings.winterStartDay;
  const summerMonth = rule ? rule.summerStartMonth : maintenanceSettings.summerStartMonth;
  const summerDay = rule ? rule.summerStartDay : maintenanceSettings.summerStartDay;

  const y = now.getFullYear();
  const today = new Date(y, now.getMonth(), now.getDate());
  const winterThisYear = new Date(y, winterMonth - 1, winterDay);
  const summerThisYear = new Date(y, summerMonth - 1, summerDay);

  const wrapsYear =
    winterMonth > summerMonth || (winterMonth === summerMonth && winterDay > summerDay);
  const isWinterSeason = wrapsYear
    ? today >= winterThisYear || today < summerThisYear
    : today >= winterThisYear && today < summerThisYear;

  const msPerDay = 86_400_000;
  const rawTemp =
    weather && Number.isFinite(weather.temperatureC)
      ? weather.temperatureC
      : telemetry.outsideTempC;
  const tempC = rawTemp !== null && rawTemp !== undefined && Number.isFinite(rawTemp) ? rawTemp : null;

  const winterGenLabel = `${winterDay} ${MONTHS_GENITIVE_RU[winterMonth - 1] ?? ''}`.trim();
  const summerGenLabel = `${summerDay} ${MONTHS_GENITIVE_RU[summerMonth - 1] ?? ''}`.trim();
  const winterPeriodLabel = `с ${winterGenLabel} по ${summerGenLabel}`;

  const tireType = maintenanceSettings.tireType;
  const nextTargetMonth = tireType === 'winter' ? summerMonth : winterMonth;
  const nextTargetDay = tireType === 'winter' ? summerDay : winterDay;
  const nextThisYear = tireType === 'winter' ? summerThisYear : winterThisYear;
  const nextSwitchDate =
    nextThisYear >= today
      ? nextThisYear
      : new Date(y + 1, nextTargetMonth - 1, nextTargetDay);
  const daysUntilNextSwitch = Math.round((nextSwitchDate.getTime() - today.getTime()) / msPerDay);
  const nextSwitchDateLabel = `${nextTargetDay} ${MONTHS_SHORT_RU[nextTargetMonth - 1] ?? ''}`.trim();

  const coldAlert =
    tireType === 'summer' &&
    maintenanceSettings.tireWeatherAware &&
    tempC !== null &&
    tempC <= 5;
  const warmAlert =
    tireType === 'winter' &&
    maintenanceSettings.tireWeatherAware &&
    tempC !== null &&
    tempC >= 10;

  const mismatch =
    (tireType === 'summer' && isWinterSeason) ||
    (tireType === 'winter' && !isWinterSeason);

  const statusHeadline =
    tireType === 'winter' ? 'Сейчас стоят: зимние' : 'Сейчас стоят: летние';

  let level: MaintenanceUrgencyLevel = 'ok';
  let statusDetail = '';

  if (tireType === 'summer' && isWinterSeason) {
    level = 'crit';
    statusDetail = `С ${winterGenLabel} по ${summerGenLabel} зимние шины обязательны — смени́те резину`;
  } else if (tireType === 'winter' && !isWinterSeason) {
    level = 'warn';
    statusDetail = `Зимний период завершился ${summerGenLabel} — пора перейти на летнюю резину`;
  } else if (coldAlert && tempC !== null) {
    level = 'warn';
    statusDetail = `Температура опустилась до ${fmtSignedTemp(tempC)} — рекомендуется переход на зимние шины`;
  } else if (warmAlert && tempC !== null) {
    level = 'warn';
    statusDetail = `Потеплело до ${fmtSignedTemp(tempC)} — можно готовиться к переходу на летнюю резину`;
  } else {
    level = daysUntilNextSwitch <= 7 ? 'warn' : daysUntilNextSwitch <= 21 ? 'info' : 'ok';
    statusDetail =
      tireType === 'winter'
        ? `Переход на летнюю резину ${daysUntilNextSwitch === 0 ? 'сегодня' : `через ${daysUntilNextSwitch} дн.`} (${summerGenLabel})`
        : `Переход на зимнюю резину ${daysUntilNextSwitch === 0 ? 'сегодня' : `через ${daysUntilNextSwitch} дн.`} (${winterGenLabel})`;
  }

  const metaParts: string[] = [];
  if (mismatch) {
    metaParts.push(
      `срок смены истёк ${tireType === 'summer' ? winterGenLabel : summerGenLabel}`,
    );
  } else {
    metaParts.push(
      `плановая смена ${tireType === 'winter' ? summerGenLabel : winterGenLabel}`,
    );
  }
  if (tempC !== null) {
    metaParts.push(`сейчас ~${fmtSignedTemp(tempC)}`);
  }

  return {
    tireType,
    isWinterSeason,
    mismatch,
    coldAlert,
    warmAlert,
    daysUntilNextSwitch,
    nextSwitchDateLabel,
    winterPeriodLabel,
    countryCode: maintenanceSettings.tireCountry,
    ruleMode: maintenanceSettings.tireRuleMode,
    tempC,
    level,
    statusHeadline,
    statusDetail,
    statusMeta: metaParts.join(' · '),
  };
}

export function computeNearestMaintenanceItem(input: {
  now: Date;
  telemetry: CarTelemetry;
  maintenanceSettings?: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  weather?: WeatherData | null;
  distanceUnit?: DistanceUnitMode;
  speedUnit?: SpeedUnitMode;
  language?: LanguageCode;
}): NearestMaintenanceItem | null {
  const {
    now,
    telemetry,
    maintenanceSettings,
    firstAidSettings,
    weather,
    distanceUnit,
    speedUnit,
    language,
  } = input;
  if (!maintenanceSettings || !maintenanceSettings.showOnHome) return null;

  const odo = telemetry.odometerKm ?? maintenanceSettings.currentOdoKm;
  const candidates: NearestMaintenanceItem[] = [];

  // 1. Замена масла
  {
    const interval = Math.max(100, maintenanceSettings.oilIntervalKm);
    const leftKm = maintenanceSettings.oilLastOdoKm + maintenanceSettings.oilIntervalKm - odo;
    const ratio = leftKm / interval;
    candidates.push({
      id: 'oil',
      categoryLabel: 'Ближайший параметр',
      title: 'Замена масла',
      detail: formatKmLeft(leftKm, distanceUnit, speedUnit, language),
      level: leftKm <= 0 ? 'crit' : leftKm <= 500 ? 'warn' : leftKm <= 1200 ? 'info' : 'ok',
      urgencyRatio: ratio,
      kind: 'oil',
    });
  }

  // 2. Плановое ТО
  {
    const interval = Math.max(100, maintenanceSettings.serviceIntervalKm);
    const leftKm = maintenanceSettings.serviceLastOdoKm + maintenanceSettings.serviceIntervalKm - odo;
    const ratio = leftKm / interval;
    candidates.push({
      id: 'service',
      categoryLabel: 'Ближайший параметр',
      title: 'Плановое ТО',
      detail: formatKmLeft(leftKm, distanceUnit, speedUnit, language),
      level: leftKm <= 0 ? 'crit' : leftKm <= 700 ? 'warn' : leftKm <= 1500 ? 'info' : 'ok',
      urgencyRatio: ratio,
      kind: 'service',
    });
  }

  // 3. Сезонная смена резины
  {
    const tireEval = evaluateTireStatus({ now, telemetry, maintenanceSettings, weather });
    const nextKind = tireEval.tireType === 'winter' ? 'tire-summer' : 'tire-winter';
    const nextTitle = tireEval.tireType === 'winter' ? 'Летняя резина' : 'Зимняя резина';

    let detail: string;
    let ratio: number;
    if (tireEval.mismatch) {
      detail =
        tireEval.tireType === 'summer'
          ? 'Пора переобуться на зимнюю'
          : 'Пора переобуться на летнюю';
      ratio = -0.05;
    } else if ((tireEval.coldAlert || tireEval.warmAlert) && tireEval.tempC !== null) {
      detail =
        tireEval.coldAlert
          ? `Похолодало (${fmtSignedTemp(tireEval.tempC)}) · пора менять`
          : `Потеплело (${fmtSignedTemp(tireEval.tempC)}) · пора менять`;
      ratio = 0.03;
    } else {
      detail = formatDaysLeft(tireEval.daysUntilNextSwitch, tireEval.nextSwitchDateLabel);
      ratio = Math.min(1, tireEval.daysUntilNextSwitch / 180);
    }

    candidates.push({
      id: 'tires',
      categoryLabel: 'Ближайший параметр',
      title: nextTitle,
      detail,
      level: tireEval.level,
      urgencyRatio: ratio,
      kind: nextKind,
    });
  }

  // 4. Другое обслуживание (customItems)
  for (const item of maintenanceSettings.customItems) {
    const useKm = (item.mode === 'mileage' || item.mode === 'both') && item.intervalKm > 0;
    const useDays = (item.mode === 'time' || item.mode === 'both') && item.intervalDays > 0;

    const kmLeft = useKm ? item.lastOdoKm + item.intervalKm - odo : null;
    const kmRatio = kmLeft !== null ? kmLeft / Math.max(100, item.intervalKm) : null;

    let daysLeft: number | null = null;
    let dayRatio: number | null = null;
    if (useDays) {
      const lastMs = Date.parse(item.lastDateIso);
      const elapsedDays = Number.isFinite(lastMs)
        ? Math.max(0, (now.getTime() - lastMs) / 86_400_000)
        : 0;
      daysLeft = Math.round(item.intervalDays - elapsedDays);
      dayRatio = daysLeft / Math.max(1, item.intervalDays);
    }

    if (kmRatio === null && dayRatio === null) continue;

    const pickKm = kmRatio !== null && (dayRatio === null || kmRatio <= dayRatio);

    if (pickKm && kmLeft !== null && kmRatio !== null) {
      candidates.push({
        id: `custom-${item.id}`,
        categoryLabel: 'Ближайший параметр',
        title: item.title,
        detail: formatKmLeft(kmLeft, distanceUnit, speedUnit, language),
        level: kmLeft <= 0 ? 'crit' : kmRatio <= 0.1 ? 'warn' : kmRatio <= 0.25 ? 'info' : 'ok',
        urgencyRatio: kmRatio,
        kind: 'custom',
        customItemId: item.id,
      });
    } else if (daysLeft !== null && dayRatio !== null) {
      candidates.push({
        id: `custom-${item.id}`,
        categoryLabel: 'Ближайший параметр',
        title: item.title,
        detail: formatDaysLeft(daysLeft),
        level: daysLeft <= 0 ? 'crit' : daysLeft <= 14 ? 'warn' : dayRatio <= 0.25 ? 'info' : 'ok',
        urgencyRatio: dayRatio,
        kind: 'custom',
        customItemId: item.id,
      });
    }
  }

  // 5. Аптечка и автокомплект (показывается на главном экране при просрочке или <= 30 дн.)
  if (firstAidSettings) {
    const kitSummary = summarizeFirstAid(firstAidSettings, now);
    const urgent = kitSummary.worstItem;
    if (urgent && (urgent.eval.level === 'crit' || urgent.eval.level === 'warn')) {
      const isCrit = urgent.eval.level === 'crit';
      const days = urgent.eval.daysLeft ?? 0;
      const totalUrgent = kitSummary.critCount + kitSummary.warnCount;
      candidates.push({
        id: 'first-aid-kit',
        categoryLabel: 'Ближайший параметр',
        title:
          totalUrgent > 1
            ? isCrit
              ? `Аптечка: просрочено ${kitSummary.critCount}`
              : `Аптечка: истекает ${kitSummary.warnCount}`
            : `Аптечка: ${urgent.name}`,
        detail: urgent.eval.label,
        level: isCrit ? 'crit' : 'warn',
        urgencyRatio: isCrit ? -0.08 : Math.min(0.09, Math.max(0.005, days / 365)),
        kind: 'kit',
      });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.urgencyRatio - b.urgencyRatio);
  return candidates[0];
}
