import { DEFAULT_OBD_THRESHOLDS } from '../data/defaults';
import type { HourlyRoadWeatherItem, WeatherData } from '../hooks/useWeather';
import type {
  CanBusStatus,
  CarTelemetry,
  FirstAidSettings,
  MaintenanceSettings,
  ObdAlertEvent,
  ObdDiagnosticsState,
  ObdThresholdKey,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import {
  evaluateExpiryStatus,
  evaluateTourniquetTimer,
  formatTourniquetDuration,
  summarizeFirstAid,
} from './firstAid';
import { convTemp, evaluateObdMetricLevel, tempUnitLabel } from './obdDiagnostics';

export type BriefingCategory = 'greeting' | 'systems' | 'params' | 'warmup' | 'road';
export type BriefingLevel = 'ok' | 'info' | 'warn' | 'crit';

export const ENGINE_WARMUP_TARGET_C = 70;

export interface BriefingSlide {
  id: BriefingCategory;
  categoryLabel: string;
  level: BriefingLevel;
  icon:
    | 'sun'
    | 'moon'
    | 'check'
    | 'list-todo'
    | 'alert'
    | 'battery'
    | 'thermometer'
    | 'fuel'
    | 'gauge'
    | 'snowflake'
    | 'rain'
    | 'lightning'
    | 'wind'
    | 'cloud-off'
    | 'heart-pulse';
  title: string;
  subtitle: string;
  progressPct?: number;
  slideKey?: string;
}

export function computeWarmupBaseTempC(
  initialCoolantC: number,
  outsideTempC?: number | null,
): number {
  const fallbackBase = Math.min(20, initialCoolantC);
  const rawBase =
    outsideTempC !== null && outsideTempC !== undefined && Number.isFinite(outsideTempC)
      ? Math.min(initialCoolantC, Math.max(-25, Math.min(20, outsideTempC)))
      : fallbackBase;
  return Math.min(rawBase, ENGINE_WARMUP_TARGET_C - 10);
}

export function computeWarmupPercent(
  coolantC: number,
  baseTempC: number,
  targetTempC = ENGINE_WARMUP_TARGET_C,
): number {
  const span = Math.max(10, targetTempC - baseTempC);
  const pct = ((coolantC - baseTempC) / span) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function buildEngineWarmupSlide(
  coolantC: number,
  baseTempC: number,
  tempUnit: TempUnit = 'c',
): BriefingSlide {
  const pct = computeWarmupPercent(coolantC, baseTempC, ENGINE_WARMUP_TARGET_C);
  const displayTemp = Math.round(convTemp(coolantC, tempUnit));
  const unit = tempUnitLabel(tempUnit);
  return {
    id: 'warmup',
    categoryLabel: 'Прогрев двигателя',
    level: 'info',
    icon: 'thermometer',
    title: `Прогрев двигателя · ${displayTemp}${unit}`,
    subtitle: `${pct}%`,
    progressPct: pct,
    slideKey: 'warmup:heating',
  };
}

export function buildEngineReadySlide(
  coolantC: number,
  tempUnit: TempUnit = 'c',
): BriefingSlide {
  const displayTemp = Math.round(convTemp(coolantC, tempUnit));
  const unit = tempUnitLabel(tempUnit);
  return {
    id: 'warmup',
    categoryLabel: 'Прогрев двигателя',
    level: 'ok',
    icon: 'check',
    title: 'Можно ехать',
    subtitle: `Двигатель прогрет · ${displayTemp}${unit}`,
    slideKey: 'warmup:ready',
  };
}

interface RoadHazard {
  kind: 'ice' | 'snow' | 'rain' | 'wind';
  level: 1 | 2 | 3;
  icon: 'snowflake' | 'rain' | 'lightning' | 'wind';
  title: string;
  advice: string;
  meta: string;
  slot: HourlyRoadWeatherItem;
}

function fmtSignedTemp(tempC: number): string {
  const rounded = Math.round(tempC);
  if (rounded > 0) return `+${rounded}°C`;
  if (rounded < 0) return `−${Math.abs(rounded)}°C`;
  return '0°C';
}

function evaluateHourHazards(
  slot: HourlyRoadWeatherItem,
  prev?: HourlyRoadWeatherItem,
): RoadHazard[] {
  const { temperatureC: t, weatherCode: c, precipitationMm: p, snowfallCm: s, windGustsMs: g, humidityPct: rh } =
    slot;
  const hazards: RoadHazard[] = [];

  // Ice / black ice hazard
  const freezingPrecip = c === 56 || c === 57 || c === 66 || c === 67;
  const liquidPrecip = p >= 0.1 && s < 0.1;
  const iceLevel = freezingPrecip
    ? 3
    : (t <= 1 && t >= -4 && liquidPrecip) ||
        (c === 48 && t <= 0) ||
        (prev && prev.temperatureC > 0.5 && t <= 0 && (liquidPrecip || rh >= 85))
      ? 2
      : t <= 1 && t >= -4 && rh >= 92 && s < 0.1
        ? 1
        : 0;

  if (iceLevel > 0) {
    const level: 1 | 2 | 3 = iceLevel === 3 ? 3 : iceLevel === 2 ? 2 : 1;
    hazards.push({
      kind: 'ice',
      level,
      icon: 'snowflake',
      title:
        iceLevel === 3
          ? 'Гололёд'
          : iceLevel === 2
            ? 'Возможен гололёд'
            : 'Возможна наледь',
      advice:
        iceLevel === 3
          ? 'Снизьте скорость, избегайте резких манёвров и торможений'
          : iceLevel === 2
            ? 'Держите увеличенную дистанцию и тормозите заранее'
            : 'Будьте осторожны на мостах, эстакадах и в низинах',
      meta: p >= 0.1 ? `${p.toFixed(1)} мм/ч` : rh >= 92 ? `влажность ${Math.round(rh)}%` : '',
      slot,
    });
  }

  // Snow / blizzard hazard
  const snowLevel =
    c === 75 || c === 86 || s >= 2
      ? 3
      : s >= 0.5
        ? 2
        : s > 0 || c === 71 || c === 73 || c === 77 || c === 85
          ? 1
          : 0;

  if (snowLevel > 0) {
    const blizzard = g >= 14;
    const baseLevel: 1 | 2 | 3 = snowLevel === 3 ? 3 : snowLevel === 2 ? 2 : 1;
    hazards.push({
      kind: 'snow',
      level: blizzard ? 3 : baseLevel,
      icon: 'snowflake',
      title: blizzard
        ? 'Метель'
        : snowLevel === 3
          ? 'Сильный снегопад'
          : snowLevel === 2
            ? 'Снегопад'
            : 'Снег',
      advice: blizzard
        ? 'Снизьте скорость, включите свет и держите максимальную дистанцию'
        : snowLevel === 3
          ? 'Увеличьте дистанцию в 3 раза и откажитесь от обгонов'
          : snowLevel === 2
            ? 'Держите дистанцию в 2–3 раза больше и двигайтесь плавно'
            : 'Держите дистанцию в 2–3 раза больше обычной',
      meta: s > 0 ? `${s.toFixed(1)} см/ч` : '',
      slot,
    });
  }

  // Rain / thunderstorm hazard
  const thunder = c >= 95;
  const rainLevel = thunder
    ? 3
    : t > 0
      ? p >= 7.6
        ? 3
        : p >= 2.5
          ? 2
          : p >= 0.2 || (c >= 51 && c <= 65) || (c >= 80 && c <= 82)
            ? 1
            : 0
      : 0;

  if (rainLevel > 0) {
    const level: 1 | 2 | 3 = rainLevel === 3 ? 3 : rainLevel === 2 ? 2 : 1;
    hazards.push({
      kind: 'rain',
      level,
      icon: thunder ? 'lightning' : 'rain',
      title: thunder
        ? 'Гроза'
        : rainLevel === 3
          ? 'Ливень'
          : rainLevel === 2
            ? 'Сильный дождь'
            : 'Дождь',
      advice: thunder
        ? 'Сбавьте скорость, включите фары и будьте готовы к порывам ветра'
        : rainLevel === 3
          ? 'Снизьте скорость и держите дистанцию — риск аквапланирования'
          : rainLevel === 2
            ? 'Увеличьте дистанцию в 2 раза и объезжайте глубокие лужи'
            : 'Увеличьте дистанцию — тормозной путь на мокрой дороге длиннее',
      meta: p > 0 ? `${p.toFixed(1)} мм/ч` : '',
      slot,
    });
  }

  // Wind gusts hazard
  const windLevel = g >= 20 ? 3 : g >= 15 ? 2 : g >= 12 ? 1 : 0;
  if (windLevel > 0) {
    const level: 1 | 2 | 3 = windLevel === 3 ? 3 : windLevel === 2 ? 2 : 1;
    hazards.push({
      kind: 'wind',
      level,
      icon: 'wind',
      title:
        windLevel === 3
          ? 'Штормовой ветер'
          : windLevel === 2
            ? 'Сильный ветер'
            : 'Порывистый ветер',
      advice:
        windLevel === 3
          ? 'Крепко держите руль — возможен сильный боковой снос'
          : windLevel === 2
            ? 'Учитывайте боковые порывы на открытых участках и при обгоне'
            : 'Будьте внимательны на открытых участках трассы и мостах',
      meta: `порывы до ${Math.round(g)} м/с`,
      slot,
    });
  }

  return hazards;
}

export function buildRoadSituationSlide(
  weather: WeatherData | null,
  weatherLoading: boolean,
  weatherError: string | null,
): BriefingSlide {
  if (!weather || weather.hourly12h.length < 3) {
    return {
      id: 'road',
      categoryLabel: 'Дорожная ситуация',
      level: 'info',
      icon: 'cloud-off',
      title: weatherLoading ? 'Обновление дорожной обстановки' : 'Прогноз дороги не загружен',
      subtitle: weatherError || 'Нет свежих данных о погоде на маршруте',
    };
  }

  const allHazards: RoadHazard[] = [];
  weather.hourly12h.forEach((slot, idx) => {
    evaluateHourHazards(slot, weather.hourly12h[idx - 1]).forEach((h) => allHazards.push(h));
  });

  const pickBest = (list: RoadHazard[]): RoadHazard | null => {
    if (!list.length) return null;
    return [...list].sort((a, b) => b.level - a.level || a.slot.hourOffset - b.slot.hourOffset)[0];
  };

  const nearHazards = allHazards.filter((h) => h.slot.hourOffset <= 5);
  const top = pickBest(nearHazards) ?? pickBest(allHazards);

  if (!top) {
    const temps = weather.hourly12h.map((s) => s.temperatureC);
    const minT = fmtSignedTemp(Math.min(...temps));
    const maxT = fmtSignedTemp(Math.max(...temps));
    return {
      id: 'road',
      categoryLabel: 'Дорожная ситуация',
      level: 'ok',
      icon: 'check',
      title: 'Дорога безопасна',
      subtitle: `${weather.locationLabel} · ближайшие 12 ч от ${minT} до ${maxT}, без опасных явлений`,
    };
  }

  const level: BriefingLevel = top.level === 3 ? 'crit' : top.level === 2 ? 'warn' : 'info';
  const when = top.slot.hourOffset === 0 ? 'сейчас' : `через ${top.slot.hourOffset} ч`;
  const parts: string[] = [fmtSignedTemp(top.slot.temperatureC)];
  if (top.kind === 'wind') {
    parts.push(top.meta);
  } else {
    if (top.meta) parts.push(top.meta);
    if (top.slot.windGustsMs >= 10) {
      parts.push(`порывы ${Math.round(top.slot.windGustsMs)} м/с`);
    }
  }

  const othersMap = new Map<string, RoadHazard>();
  for (const h of allHazards) {
    if (h.slot.hourOffset <= 5 && h.kind !== top.kind) {
      const existing = othersMap.get(h.kind);
      if (!existing || h.level > existing.level) {
        othersMap.set(h.kind, h);
      }
    }
  }
  const otherNames = Array.from(othersMap.values())
    .slice(0, 2)
    .map((h) => h.title.toLowerCase());
  if (otherNames.length) {
    parts.push(`ещё: ${otherNames.join(', ')}`);
  }

  return {
    id: 'road',
    categoryLabel: 'Дорожная ситуация',
    level,
    icon: top.icon,
    title: `${top.title} ${when}: ${top.advice}`,
    subtitle: `${weather.locationLabel} · ${parts.join(', ')}`,
  };
}

export function buildSystemsCheckSlide(input: {
  now?: Date;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  maintenanceSettings?: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  safetySettings?: SafetySettings;
}): BriefingSlide {
  const {
    now = new Date(),
    telemetry,
    canStatus,
    obdState,
    maintenanceSettings,
    firstAidSettings,
    safetySettings,
  } = input;
  const connected = canStatus.connected || Boolean(obdState?.demo);

  const issues: Array<{ level: BriefingLevel; icon: BriefingSlide['icon']; title: string; detail: string }> = [];

  // 1. Engine DTC / MIL check
  const dtcCount = canStatus.dtcCount ?? obdState?.mil?.n ?? 0;
  const milOn = Boolean(obdState?.mil?.on) || dtcCount > 0;
  if (milOn) {
    issues.push({
      level: 'crit',
      icon: 'alert',
      title: dtcCount > 0 ? `Ошибки ЭБУ: ${dtcCount}` : 'Горит Check Engine',
      detail: canStatus.dtcCodes.length
        ? `Коды: ${canStatus.dtcCodes.slice(0, 3).join(', ')}`
        : 'Проверьте диагностику двигателя в разделе «Авто»',
    });
  }

  const alertsEnabled = safetySettings?.obdAlertsEnabled ?? true;
  const thresholds = safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;

  // 2. 12V battery & charging system
  const volt = telemetry.voltage12v ?? obdState?.values.volt ?? null;
  const voltLvl = evaluateObdMetricLevel('voltage', volt, thresholds, alertsEnabled);
  if (volt !== null && Number.isFinite(volt) && voltLvl !== 'ok') {
    const voltThr = thresholds.voltage;
    const isHigh = volt >= voltThr.warn;
    issues.push({
      level: voltLvl === 'bad' ? 'crit' : 'warn',
      icon: 'battery',
      title: isHigh
        ? `Повышенное напряжение бортсети: ${volt.toFixed(1)} В`
        : voltLvl === 'bad'
          ? `Критически низкий заряд АКБ: ${volt.toFixed(1)} В`
          : `Слабый заряд АКБ: ${volt.toFixed(1)} В`,
      detail: isHigh
        ? 'Возможен перезаряд — проверьте регулятор генератора'
        : 'Проверьте аккумулятор и работу генератора',
    });
  }

  // 3. Coolant temperature
  const coolant = telemetry.coolantTempC ?? obdState?.values.tmp ?? null;
  const coolLvl = evaluateObdMetricLevel('coolant', coolant, thresholds, alertsEnabled);
  if (coolant !== null && Number.isFinite(coolant) && coolLvl !== 'ok') {
    issues.push({
      level: coolLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title:
        coolLvl === 'bad'
          ? `Перегрев двигателя: ${Math.round(coolant)} °C`
          : `Повышенная температура ОЖ: ${Math.round(coolant)} °C`,
      detail:
        coolLvl === 'bad'
          ? 'Остановитесь и проверьте систему охлаждения'
          : 'Следите за температурой охлаждающей жидкости',
    });
  }

  // 3b. Oil temperature & pressure, RPM, Load, IAT
  const oilTemp = obdState?.values.oil ?? null;
  const oilLvl = evaluateObdMetricLevel('oil', oilTemp, thresholds, alertsEnabled);
  if (oilTemp !== null && Number.isFinite(oilTemp) && oilLvl !== 'ok') {
    issues.push({
      level: oilLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title: `Высокая температура масла: ${Math.round(oilTemp)} °C`,
      detail: 'Снизьте нагрузку на двигатель',
    });
  }

  const rpm = telemetry.rpm ?? obdState?.values.rpm ?? null;
  const rpmLvl = evaluateObdMetricLevel('rpm', rpm, thresholds, alertsEnabled);
  if (rpm !== null && Number.isFinite(rpm) && rpmLvl !== 'ok') {
    issues.push({
      level: rpmLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: `Высокие обороты: ${Math.round(rpm)} rpm`,
      detail: 'Обороты двигателя превысили порог',
    });
  }

  const oilPress = obdState?.values.oilp ?? null;
  if (
    alertsEnabled &&
    oilPress !== null &&
    Number.isFinite(oilPress) &&
    rpm !== null &&
    rpm > 1200 &&
    oilPress < 1.15
  ) {
    issues.push({
      level: 'crit',
      icon: 'alert',
      title: `Низкое давление масла: ${oilPress.toFixed(2)} бар`,
      detail: 'Заглушите двигатель и проверьте уровень масла',
    });
  }

  // 4. Tire pressure check
  const tires = [
    telemetry.tiresBar.fl.bar,
    telemetry.tiresBar.fr.bar,
    telemetry.tiresBar.rl.bar,
    telemetry.tiresBar.rr.bar,
  ].filter((v): v is number => v !== null && Number.isFinite(v));
  const minTire = tires.length ? Math.min(...tires) : null;
  if (minTire !== null && minTire < 1.9) {
    issues.push({
      level: minTire < 1.6 ? 'crit' : 'warn',
      icon: 'alert',
      title: `Низкое давление в шинах: ${minTire.toFixed(1)} бар`,
      detail: 'Проверьте колёса и подкачайте шины до нормы',
    });
  }

  // 5. Maintenance reminder check
  if (maintenanceSettings) {
    const odo = telemetry.odometerKm ?? maintenanceSettings.currentOdoKm;
    const oilLeft =
      maintenanceSettings.oilLastOdoKm + maintenanceSettings.oilIntervalKm - odo;
    const serviceLeft =
      maintenanceSettings.serviceLastOdoKm + maintenanceSettings.serviceIntervalKm - odo;
    if (oilLeft <= 300 || serviceLeft <= 300) {
      const what = oilLeft <= serviceLeft ? 'Замена масла' : 'Плановое ТО';
      const left = Math.min(oilLeft, serviceLeft);
      issues.push({
        level: left <= 0 ? 'warn' : 'info',
        icon: 'alert',
        title: left <= 0 ? `Пора выполнить: ${what}` : `${what} через ${Math.round(left)} км`,
        detail: `Текущий пробег: ${Math.round(odo).toLocaleString('ru-RU')} км`,
      });
    }
  }

  // 6. First-aid kit / emergency gear urgent expiry & tourniquet check
  let kitDatedCount = 0;
  if (firstAidSettings) {
    const tEval = evaluateTourniquetTimer(firstAidSettings.tourniquetTimer, now.getTime());
    if (tEval.running && tEval.overLimit) {
      issues.push({
        level: 'crit',
        icon: 'heart-pulse',
        title: `Превышен лимит жгута: ${formatTourniquetDuration(tEval.elapsedSec)}`,
        detail: `Лимит ${tEval.limitMinutes} мин — срочно ослабьте/переложите жгут`,
      });
    }

    const kitSummary = summarizeFirstAid(firstAidSettings, now);
    kitDatedCount =
      kitSummary.kitTotalCount -
      kitSummary.kitNoDateCount +
      firstAidSettings.gearItems.filter((g) => g.present && g.tracksExpiry && Boolean(g.exp))
        .length;

    if (kitSummary.critCount > 0) {
      issues.push({
        level: 'crit',
        icon: 'heart-pulse',
        title:
          kitSummary.critCount === 1 && kitSummary.worstItem
            ? `Просрочено в аптечке: ${kitSummary.worstItem.name}`
            : `Аптечка и ЧС: просрочено ${kitSummary.critCount}`,
        detail: kitSummary.worstItem
          ? `${kitSummary.worstItem.name} · ${kitSummary.worstItem.eval.label}`
          : 'Проверьте сроки годности в разделе «Аптечка и ЧС»',
      });
    } else if (kitSummary.warnCount > 0) {
      issues.push({
        level: 'warn',
        icon: 'heart-pulse',
        title:
          kitSummary.warnCount === 1 && kitSummary.worstItem
            ? `Истекает срок: ${kitSummary.worstItem.name}`
            : `Аптечка и ЧС: истекает ${kitSummary.warnCount}`,
        detail: kitSummary.worstItem
          ? `${kitSummary.worstItem.name} · ${kitSummary.worstItem.eval.label}`
          : 'В ближайшие 30 дн. — проверьте «Аптечка и ЧС»',
      });
    }
  }

  const critIssue = issues.find((i) => i.level === 'crit');
  const warnIssue = issues.find((i) => i.level === 'warn');
  const firstIssue = critIssue ?? warnIssue ?? issues[0];

  if (firstIssue) {
    return {
      id: 'systems',
      categoryLabel: 'Проверка систем',
      level: firstIssue.level,
      icon: firstIssue.icon,
      title: firstIssue.title,
      subtitle: firstIssue.detail,
    };
  }

  if (!connected) {
    return {
      id: 'systems',
      categoryLabel: 'Проверка систем',
      level: 'info',
      icon: 'list-todo',
      title: 'Проверка систем: ожидание OBD / CAN',
      subtitle:
        kitDatedCount > 0
          ? 'Ошибок не зафиксировано · Сроки аптечки в норме · Подключите адаптер'
          : 'Ошибок не зафиксировано · Подключите адаптер для живой диагностики',
    };
  }

  const okParts: string[] = ['Ошибок ЭБУ нет'];
  if (coolant !== null && Number.isFinite(coolant)) {
    okParts.push(
      coolant < ENGINE_WARMUP_TARGET_C
        ? `Прогрев ${Math.round(coolant)}°C`
        : `ОЖ ${Math.round(coolant)}°C`,
    );
  }
  if (volt !== null && Number.isFinite(volt)) {
    okParts.push(`Бортсеть ${volt.toFixed(1)} В`);
  }
  if (kitDatedCount > 0) {
    okParts.push('Сроки аптечки в норме');
  }

  return {
    id: 'systems',
    categoryLabel: 'Проверка систем',
    level: 'ok',
    icon: 'list-todo',
    title: 'Все системы в норме',
    subtitle: okParts.join(' · '),
  };
}

export function buildTrackedParamsSlide(input: {
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents?: ObdAlertEvent[];
  safetySettings?: SafetySettings;
}): BriefingSlide {
  const { telemetry, canStatus, obdState, obdEvents = [], safetySettings } = input;
  const connected = canStatus.connected || Boolean(obdState?.demo);

  const fuel = telemetry.fuelLevelPct ?? obdState?.values.fuel ?? null;
  const coolant = telemetry.coolantTempC ?? obdState?.values.tmp ?? null;
  const volt = telemetry.voltage12v ?? obdState?.values.volt ?? null;
  const rpm = telemetry.rpm ?? obdState?.values.rpm ?? null;
  const load = obdState?.values.load ?? null;
  const iat = obdState?.values.iat ?? null;
  const cons = obdState?.values.cons ?? null;
  const stft = obdState?.values.stft ?? null;
  const ltft = obdState?.values.ltft ?? null;
  const oil = obdState?.values.oil ?? null;

  const alertsEnabled = safetySettings?.obdAlertsEnabled ?? true;
  const thresholds = safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;

  if (alertsEnabled) {
    const fuelLvl = evaluateObdMetricLevel('fuel', fuel, thresholds, true);
    if (fuel !== null && Number.isFinite(fuel) && fuelLvl !== 'ok') {
      return {
        id: 'params',
        categoryLabel: 'Проверка отслеживаемых параметров',
        level: fuelLvl === 'bad' ? 'crit' : 'warn',
        icon: 'fuel',
        title:
          fuelLvl === 'bad'
            ? `Критически мало топлива: ${Math.round(fuel)}%`
            : `Низкий уровень топлива: ${Math.round(fuel)}%`,
        subtitle: 'Запланируйте остановку на АЗС по маршруту',
      };
    }

    const checks: Array<{
      key: keyof typeof thresholds;
      val: number | null;
      title: (lvl: 'warn' | 'bad', v: number) => string;
      subtitle: string;
    }> = [
      {
        key: 'coolant',
        val: coolant,
        title: (lvl, v) =>
          lvl === 'bad' ? `Перегрев ОЖ: ${Math.round(v)}°C` : `Повышена ОЖ: ${Math.round(v)}°C`,
        subtitle: 'Превышен заданный порог температуры охлаждающей жидкости',
      },
      {
        key: 'voltage',
        val: volt,
        title: (_lvl, v) => `Бортсеть вне порога: ${v.toFixed(1)} В`,
        subtitle: 'Проверьте заряд АКБ и работу генератора',
      },
      {
        key: 'oil',
        val: oil,
        title: (_lvl, v) => `Температура масла: ${Math.round(v)}°C`,
        subtitle: 'Снизьте нагрузку на двигатель',
      },
      {
        key: 'rpm',
        val: rpm,
        title: (_lvl, v) => `Высокие обороты: ${Math.round(v)} rpm`,
        subtitle: 'Обороты двигателя превысили порог',
      },
      {
        key: 'load',
        val: load,
        title: (_lvl, v) => `Нагрузка двигателя: ${Math.round(v)}%`,
        subtitle: 'Высокая расчётная нагрузка ЭБУ',
      },
      {
        key: 'iat',
        val: iat,
        title: (_lvl, v) => `Впускной воздух: ${Math.round(v)}°C`,
        subtitle: 'Повышенная температура воздуха на впуске',
      },
      {
        key: 'stft',
        val: stft,
        title: (_lvl, v) => `Коррекция STFT ${v > 0 ? '+' : ''}${v.toFixed(1)}%`,
        subtitle: 'Краткосрочная топливная коррекция вышла за порог',
      },
      {
        key: 'ltft',
        val: ltft,
        title: (_lvl, v) => `Коррекция LTFT ${v > 0 ? '+' : ''}${v.toFixed(1)}%`,
        subtitle: 'Смесь отклоняется от нормы — проверьте впуск и датчики',
      },
    ];

    for (const c of checks) {
      const lvl = evaluateObdMetricLevel(c.key, c.val, thresholds, true);
      if (lvl !== 'ok' && c.val !== null && Number.isFinite(c.val)) {
        return {
          id: 'params',
          categoryLabel: 'Проверка отслеживаемых параметров',
          level: lvl === 'bad' ? 'crit' : 'warn',
          icon: 'gauge',
          title: c.title(lvl, c.val),
          subtitle: c.subtitle,
        };
      }
    }

    const latestAlert = obdEvents.find((ev) => {
      if (ev.metricKey === 'dtc' || ev.metricKey === 'oilp') return true;
      return thresholds[ev.metricKey]?.enabled !== false;
    });
    if (latestAlert) {
      return {
        id: 'params',
        categoryLabel: 'Проверка отслеживаемых параметров',
        level: latestAlert.severity === 'crit' ? 'crit' : 'warn',
        icon: 'gauge',
        title: latestAlert.title,
        subtitle: latestAlert.detail,
      };
    }
  }

  const tracked: string[] = [];
  if (rpm !== null && Number.isFinite(rpm)) tracked.push(`${Math.round(rpm)} об/мин`);
  if (coolant !== null && Number.isFinite(coolant)) tracked.push(`ОЖ ${Math.round(coolant)}°C`);
  if (volt !== null && Number.isFinite(volt)) tracked.push(`${volt.toFixed(1)} В`);
  if (fuel !== null && Number.isFinite(fuel)) tracked.push(`Топливо ${Math.round(fuel)}%`);
  if (cons !== null && Number.isFinite(cons)) tracked.push(`${cons.toFixed(1)} л/100`);

  if (tracked.length > 0) {
    return {
      id: 'params',
      categoryLabel: 'Проверка отслеживаемых параметров',
      level: 'ok',
      icon: 'gauge',
      title: 'Отслеживаемые параметры в норме',
      subtitle: tracked.slice(0, 4).join(' · '),
    };
  }

  return {
    id: 'params',
    categoryLabel: 'Проверка отслеживаемых параметров',
    level: 'info',
    icon: 'gauge',
    title: connected ? 'Считываю параметры автомобиля' : 'Отслеживаемые параметры в ожидании',
    subtitle: connected
      ? 'Ожидание ответа от датчиков ОЖ, оборотов, топлива и бортсети'
      : 'Контроль ОЖ, бортсети 12V, топлива, оборотов и коррекций смеси',
  };
}

export function buildGreetingSlide(input: {
  now: Date;
  driverName: string;
  systems: BriefingSlide;
  road: BriefingSlide;
}): BriefingSlide {
  const { now, driverName, systems, road } = input;
  const h = now.getHours();
  const isNight = h >= 22 || h < 5;
  const greetingPrefix =
    h >= 5 && h < 12
      ? 'Доброе утро'
      : h >= 12 && h < 18
        ? 'Добрый день'
        : h >= 18 && h < 23
          ? 'Добрый вечер'
          : 'Доброй ночи';

  const cleanName = driverName.trim();
  const title = cleanName ? `${greetingPrefix}, ${cleanName}` : greetingPrefix;

  let subtitle: string;
  let level: BriefingLevel = 'ok';
  if (systems.level === 'crit' || systems.level === 'warn') {
    subtitle = systems.title;
    level = systems.level;
  } else if (road.level === 'crit' || road.level === 'warn') {
    subtitle = road.title;
    level = road.level;
  } else if (road.level === 'ok' && systems.level === 'ok') {
    subtitle = `${systems.title} · ${road.title}`;
  } else if (road.level === 'ok') {
    subtitle = `${road.title} · ${systems.title}`;
  } else {
    subtitle = systems.title;
  }

  return {
    id: 'greeting',
    categoryLabel: 'Приветствие',
    level,
    icon: isNight ? 'moon' : 'sun',
    title,
    subtitle,
  };
}

export type ProblemActionTarget = 'telemetry' | 'tpms' | 'maintenance' | 'kit' | 'weather';

export interface DetectedProblem {
  id: string;
  category: string;
  level: 'crit' | 'warn';
  icon: BriefingSlide['icon'] | 'wrench';
  title: string;
  detail: string;
  timestamp?: number;
  actionTarget?: ProblemActionTarget;
  actionLabel?: string;
}

export function collectDetectedProblems(input: {
  now?: Date;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents?: ObdAlertEvent[];
  maintenanceSettings?: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  safetySettings?: SafetySettings;
  weather: WeatherData | null;
}): DetectedProblem[] {
  const {
    now = new Date(),
    telemetry,
    canStatus,
    obdState,
    obdEvents = [],
    maintenanceSettings,
    firstAidSettings,
    safetySettings,
    weather,
  } = input;

  const problems: DetectedProblem[] = [];
  const alertsEnabled = safetySettings?.obdAlertsEnabled ?? true;
  const thresholds = safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;
  const liveProblemKeys = new Set<ObdThresholdKey | 'dtc' | 'oilp'>();

  // 1. ECU DTC / MIL
  const dtcCount = canStatus.dtcCount ?? obdState?.mil?.n ?? 0;
  const milOn = Boolean(obdState?.mil?.on) || dtcCount > 0;
  if (milOn) {
    liveProblemKeys.add('dtc');
    problems.push({
      id: 'ecu-dtc',
      category: 'Диагностика ЭБУ',
      level: 'crit',
      icon: 'alert',
      title: dtcCount > 0 ? `Ошибки ЭБУ: ${dtcCount}` : 'Активен индикатор Check Engine',
      detail: canStatus.dtcCodes.length
        ? `Коды неисправности: ${canStatus.dtcCodes.slice(0, 5).join(', ')}`
        : 'Выполните чтение ошибок в разделе диагностики OBD-II',
      actionTarget: 'telemetry',
      actionLabel: 'Диагностика',
    });
  }

  // 2. Live 12V battery thresholds
  const volt = telemetry.voltage12v ?? obdState?.values.volt ?? null;
  const voltLvl = evaluateObdMetricLevel('voltage', volt, thresholds, alertsEnabled);
  if (volt !== null && Number.isFinite(volt) && voltLvl !== 'ok') {
    liveProblemKeys.add('voltage');
    const voltThr = thresholds.voltage;
    const isHigh = volt >= voltThr.warn;
    problems.push({
      id: 'live-volt',
      category: 'Бортсеть 12V',
      level: voltLvl === 'bad' ? 'crit' : 'warn',
      icon: 'battery',
      title: isHigh
        ? `Повышенное напряжение бортсети: ${volt.toFixed(1)} В`
        : voltLvl === 'bad'
          ? `Критически низкий заряд АКБ: ${volt.toFixed(1)} В`
          : `Слабый заряд АКБ: ${volt.toFixed(1)} В`,
      detail: isHigh
        ? `Выше порога ${voltLvl === 'bad' ? voltThr.crit.toFixed(1) : voltThr.warn.toFixed(1)} В — проверьте генератор`
        : `Напряжение ниже порога (${(voltLvl === 'bad' ? voltThr.lowCrit ?? 11.8 : voltThr.lowWarn ?? 12.6).toFixed(1)} В)`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  // 3. Live Coolant temperature thresholds
  const coolant = telemetry.coolantTempC ?? obdState?.values.tmp ?? null;
  const coolLvl = evaluateObdMetricLevel('coolant', coolant, thresholds, alertsEnabled);
  if (coolant !== null && Number.isFinite(coolant) && coolLvl !== 'ok') {
    liveProblemKeys.add('coolant');
    const coolThr = thresholds.coolant;
    problems.push({
      id: 'live-coolant',
      category: 'Охлаждение',
      level: coolLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title:
        coolLvl === 'bad'
          ? `Перегрев двигателя: ${Math.round(coolant)} °C`
          : `Повышенная температура ОЖ: ${Math.round(coolant)} °C`,
      detail: `Порог ${coolLvl === 'bad' ? coolThr.crit : coolThr.warn} °C превышен`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  // 3b. RPM, Engine Load, IAT, Engine Oil, Oil Pressure
  const rpm = telemetry.rpm ?? obdState?.values.rpm ?? null;
  const rpmLvl = evaluateObdMetricLevel('rpm', rpm, thresholds, alertsEnabled);
  if (rpm !== null && Number.isFinite(rpm) && rpmLvl !== 'ok') {
    liveProblemKeys.add('rpm');
    problems.push({
      id: 'live-rpm',
      category: 'Обороты двигателя',
      level: rpmLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: `Высокие обороты: ${Math.round(rpm)} rpm`,
      detail: `Выше порога ${rpmLvl === 'bad' ? thresholds.rpm.crit : thresholds.rpm.warn} rpm`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  const load = obdState?.values.load ?? null;
  const loadLvl = evaluateObdMetricLevel('load', load, thresholds, alertsEnabled);
  if (load !== null && Number.isFinite(load) && loadLvl !== 'ok') {
    liveProblemKeys.add('load');
    problems.push({
      id: 'live-load',
      category: 'Нагрузка двигателя',
      level: loadLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: `Высокая нагрузка ДВС: ${Math.round(load)}%`,
      detail: `Выше порога ${loadLvl === 'bad' ? thresholds.load.crit : thresholds.load.warn}%`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  const iat = obdState?.values.iat ?? null;
  const iatLvl = evaluateObdMetricLevel('iat', iat, thresholds, alertsEnabled);
  if (iat !== null && Number.isFinite(iat) && iatLvl !== 'ok') {
    liveProblemKeys.add('iat');
    problems.push({
      id: 'live-iat',
      category: 'Впускной воздух',
      level: iatLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title: `Горячий воздух на впуске: ${Math.round(iat)} °C`,
      detail: `Выше порога ${iatLvl === 'bad' ? thresholds.iat.crit : thresholds.iat.warn} °C`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  const oilTemp = obdState?.values.oil ?? null;
  const oilLvl = evaluateObdMetricLevel('oil', oilTemp, thresholds, alertsEnabled);
  if (oilTemp !== null && Number.isFinite(oilTemp) && oilLvl !== 'ok') {
    liveProblemKeys.add('oil');
    problems.push({
      id: 'live-oil',
      category: 'Моторное масло',
      level: oilLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title: `Перегрев моторного масла: ${Math.round(oilTemp)} °C`,
      detail: `Выше порога ${oilLvl === 'bad' ? thresholds.oil.crit : thresholds.oil.warn} °C`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  const oilPress = obdState?.values.oilp ?? null;
  if (
    alertsEnabled &&
    oilPress !== null &&
    Number.isFinite(oilPress) &&
    rpm !== null &&
    rpm > 1200 &&
    oilPress < 1.15
  ) {
    liveProblemKeys.add('oilp');
    problems.push({
      id: 'live-oilp',
      category: 'Давление масла',
      level: 'crit',
      icon: 'alert',
      title: `Низкое давление масла: ${oilPress.toFixed(2)} бар`,
      detail: `Зафиксировано при ${Math.round(rpm)} об/мин — остановите двигатель`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  // 4. Tire pressure (TPMS)
  const tireLabels: Array<[string, number | null]> = [
    ['ПЛ', telemetry.tiresBar.fl.bar],
    ['ПП', telemetry.tiresBar.fr.bar],
    ['ЗЛ', telemetry.tiresBar.rl.bar],
    ['ЗП', telemetry.tiresBar.rr.bar],
  ];
  const lowTires = tireLabels.filter(
    (entry): entry is [string, number] => entry[1] !== null && Number.isFinite(entry[1]) && entry[1] < 1.9,
  );
  if (lowTires.length > 0) {
    const minBar = Math.min(...lowTires.map((t) => t[1]));
    problems.push({
      id: 'tpms-low',
      category: 'Давление в шинах',
      level: minBar < 1.6 ? 'crit' : 'warn',
      icon: 'alert',
      title: `Низкое давление в шинах: ${minBar.toFixed(1)} бар`,
      detail: `Проверьте колёса: ${lowTires.map(([lbl, bar]) => `${lbl} ${bar.toFixed(1)} бар`).join(', ')}`,
      actionTarget: 'tpms',
      actionLabel: 'Давление в шинах',
    });
  }

  // 5. Fuel level, STFT & LTFT
  const fuel = telemetry.fuelLevelPct ?? obdState?.values.fuel ?? null;
  const fuelLvl = evaluateObdMetricLevel('fuel', fuel, thresholds, alertsEnabled);
  if (fuel !== null && Number.isFinite(fuel) && fuelLvl !== 'ok') {
    liveProblemKeys.add('fuel');
    problems.push({
      id: 'live-fuel',
      category: 'Топливо',
      level: fuelLvl === 'bad' ? 'crit' : 'warn',
      icon: 'fuel',
      title:
        fuelLvl === 'bad'
          ? `Критически мало топлива: ${Math.round(fuel)}%`
          : `Низкий уровень топлива: ${Math.round(fuel)}%`,
      detail: 'Запланируйте заправку по маршруту',
    });
  }

  const stft = obdState?.values.stft ?? null;
  const stftLvl = evaluateObdMetricLevel('stft', stft, thresholds, alertsEnabled);
  if (stft !== null && Number.isFinite(stft) && stftLvl !== 'ok') {
    liveProblemKeys.add('stft');
    problems.push({
      id: 'live-stft',
      category: 'Топливная смесь',
      level: stftLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: `Коррекция STFT: ${stft > 0 ? '+' : ''}${stft.toFixed(1)}%`,
      detail: `Вышла за ±${stftLvl === 'bad' ? thresholds.stft.crit : thresholds.stft.warn}%`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  const ltft = obdState?.values.ltft ?? null;
  const ltftLvl = evaluateObdMetricLevel('ltft', ltft, thresholds, alertsEnabled);
  if (ltft !== null && Number.isFinite(ltft) && ltftLvl !== 'ok') {
    liveProblemKeys.add('ltft');
    problems.push({
      id: 'live-ltft',
      category: 'Топливная смесь',
      level: ltftLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: `Коррекция LTFT: ${ltft > 0 ? '+' : ''}${ltft.toFixed(1)}%`,
      detail: `Вышла за ±${ltftLvl === 'bad' ? thresholds.ltft.crit : thresholds.ltft.warn}% — проверьте впуск и датчики`,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  // 6. Maintenance due/overdue
  if (maintenanceSettings) {
    const odo = telemetry.odometerKm ?? maintenanceSettings.currentOdoKm;
    const oilLeft =
      maintenanceSettings.oilLastOdoKm + maintenanceSettings.oilIntervalKm - odo;
    const serviceLeft =
      maintenanceSettings.serviceLastOdoKm + maintenanceSettings.serviceIntervalKm - odo;

    if (oilLeft <= 300) {
      problems.push({
        id: 'maint-oil',
        category: 'Обслуживание',
        level: 'warn',
        icon: 'wrench',
        title: oilLeft <= 0 ? 'Просрочена замена масла' : `Замена масла через ${Math.round(oilLeft)} км`,
        detail: `Пробег: ${Math.round(odo).toLocaleString('ru-RU')} км`,
        actionTarget: 'maintenance',
        actionLabel: 'Сервис и ТО',
      });
    }
    if (serviceLeft <= 300) {
      problems.push({
        id: 'maint-service',
        category: 'Обслуживание',
        level: 'warn',
        icon: 'wrench',
        title: serviceLeft <= 0 ? 'Просрочено плановое ТО' : `Плановое ТО через ${Math.round(serviceLeft)} км`,
        detail: `Пробег: ${Math.round(odo).toLocaleString('ru-RU')} км`,
        actionTarget: 'maintenance',
        actionLabel: 'Сервис и ТО',
      });
    }
  }

  // 6b. First-aid kit expiry & tourniquet timer
  if (firstAidSettings) {
    const tourniquetEval = evaluateTourniquetTimer(
      firstAidSettings.tourniquetTimer,
      now.getTime(),
    );
    if (tourniquetEval.running && tourniquetEval.overLimit) {
      problems.push({
        id: 'kit-tourniquet',
        category: 'Первая помощь · Жгут',
        level: 'crit',
        icon: 'heart-pulse',
        title: `Превышено время наложения жгута (${formatTourniquetDuration(tourniquetEval.elapsedSec)})`,
        detail: `Лимит ${tourniquetEval.limitMinutes} мин — срочно ослабьте/переложите жгут или передайте СМП`,
        actionTarget: 'kit',
        actionLabel: 'Аптечка и ЧС',
      });
    }

    const critDetails: Array<{ name: string; label: string }> = [];
    const warnDetails: Array<{ name: string; label: string }> = [];
    for (const item of firstAidSettings.kitItems) {
      const ev = evaluateExpiryStatus(item.exp, now);
      if (ev.level === 'crit') critDetails.push({ name: item.name, label: ev.label });
      else if (ev.level === 'warn') warnDetails.push({ name: item.name, label: ev.label });
    }
    for (const gear of firstAidSettings.gearItems) {
      if (!gear.present || !gear.tracksExpiry) continue;
      const ev = evaluateExpiryStatus(gear.exp, now);
      if (ev.level === 'crit') critDetails.push({ name: gear.name, label: ev.label });
      else if (ev.level === 'warn') warnDetails.push({ name: gear.name, label: ev.label });
    }

    if (critDetails.length > 0) {
      const shown = critDetails.slice(0, 3).map((d) => d.name).join(', ');
      const extra = critDetails.length > 3 ? ` и ещё ${critDetails.length - 3}` : '';
      problems.push({
        id: 'kit-expired',
        category: 'Аптечка и автокомплект',
        level: 'crit',
        icon: 'heart-pulse',
        title:
          critDetails.length === 1
            ? `Просрочено: ${critDetails[0].name}`
            : `Просрочено позиций: ${critDetails.length}`,
        detail:
          critDetails.length === 1
            ? `${critDetails[0].label} — замените в разделе «Аптечка и ЧС»`
            : `Требует замены: ${shown}${extra}`,
        actionTarget: 'kit',
        actionLabel: 'Аптечка и ЧС',
      });
    }

    if (warnDetails.length > 0) {
      const shown = warnDetails.slice(0, 3).map((d) => d.name).join(', ');
      const extra = warnDetails.length > 3 ? ` и ещё ${warnDetails.length - 3}` : '';
      problems.push({
        id: 'kit-expiring',
        category: 'Аптечка и автокомплект',
        level: 'warn',
        icon: 'heart-pulse',
        title:
          warnDetails.length === 1
            ? `Истекает срок: ${warnDetails[0].name}`
            : `Скоро истекает срок: ${warnDetails.length}`,
        detail:
          warnDetails.length === 1
            ? `${warnDetails[0].label} — обновите в разделе «Аптечка и ЧС»`
            : `В ближайшие 30 дн.: ${shown}${extra}`,
        actionTarget: 'kit',
        actionLabel: 'Аптечка и ЧС',
      });
    }
  }

  // 7. Severe/warning road weather hazards in next 12h
  if (weather && weather.hourly12h.length >= 3) {
    const hazards: RoadHazard[] = [];
    weather.hourly12h.forEach((slot, idx) => {
      evaluateHourHazards(slot, weather.hourly12h[idx - 1]).forEach((h) => {
        if (h.level >= 2) hazards.push(h);
      });
    });
    if (hazards.length > 0) {
      const top = [...hazards].sort(
        (a, b) => b.level - a.level || a.slot.hourOffset - b.slot.hourOffset,
      )[0];
      const when = top.slot.hourOffset === 0 ? 'сейчас' : `через ${top.slot.hourOffset} ч`;
      const details = [fmtSignedTemp(top.slot.temperatureC)];
      if (top.meta) details.push(top.meta);
      if (top.kind !== 'wind' && top.slot.windGustsMs >= 10) {
        details.push(`порывы ${Math.round(top.slot.windGustsMs)} м/с`);
      }
      problems.push({
        id: 'road-hazard',
        category: 'Дорожная ситуация',
        level: top.level === 3 ? 'crit' : 'warn',
        icon: top.icon,
        title: `${top.title} ${when}`,
        detail: `${weather.locationLabel} · ${details.join(', ')} — ${top.advice}`,
        actionTarget: 'weather',
        actionLabel: 'Погода',
      });
    }
  }

  // 8. Logged OBD alert events (avoid obvious duplicate if same live metric is already shown)
  for (const ev of obdEvents) {
    if (liveProblemKeys.has(ev.metricKey)) continue;
    problems.push({
      id: `obd-ev-${ev.id}`,
      category: 'Событие OBD-II',
      level: ev.severity === 'crit' ? 'crit' : 'warn',
      icon: 'gauge',
      title: ev.title,
      detail: ev.detail,
      timestamp: ev.at,
      actionTarget: 'telemetry',
      actionLabel: 'Телеметрия',
    });
  }

  return problems.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'crit' ? -1 : 1;
    return (b.timestamp ?? 0) - (a.timestamp ?? 0);
  });
}

export function buildWarningsBannerSlide(problems: DetectedProblem[]): BriefingSlide {
  // Weather hazards belong to the "Дорожная ситуация" step; keep "Предупреждения" focused on vehicle/OBD/maintenance
  const vehicleProblems = problems.filter((p) => p.id !== 'road-hazard');

  if (vehicleProblems.length === 0) {
    return {
      id: 'params',
      categoryLabel: 'Предупреждения',
      level: 'ok',
      icon: 'check',
      title: 'Предупреждений нет',
      subtitle: 'Отклонений по параметрам и узлам автомобиля не выявлено',
    };
  }

  const top = vehicleProblems[0];
  const hasCrit = vehicleProblems.some((p) => p.level === 'crit');

  if (vehicleProblems.length === 1) {
    return {
      id: 'params',
      categoryLabel: 'Предупреждения',
      level: top.level,
      icon: top.icon === 'wrench' ? 'alert' : top.icon,
      title: top.title,
      subtitle: top.detail,
    };
  }

  return {
    id: 'params',
    categoryLabel: 'Предупреждения',
    level: hasCrit ? 'crit' : 'warn',
    icon: top.icon === 'wrench' ? 'alert' : top.icon,
    title: `${top.title} (+${vehicleProblems.length - 1})`,
    subtitle: vehicleProblems
      .slice(0, 2)
      .map((p) => p.title)
      .join(' · '),
  };
}

export class BoundedLruSet<T> {
  private readonly set = new Set<T>();
  private readonly maxSize: number;

  constructor(maxSize = 100) {
    this.maxSize = Math.max(1, Math.floor(maxSize));
  }

  get size(): number {
    return this.set.size;
  }

  has(value: T): boolean {
    if (!this.set.has(value)) return false;
    this.set.delete(value);
    this.set.add(value);
    return true;
  }

  add(value: T): this {
    if (this.set.has(value)) {
      this.set.delete(value);
    }
    this.set.add(value);
    while (this.set.size > this.maxSize) {
      const oldest = this.set.values().next();
      if (oldest.done) break;
      this.set.delete(oldest.value);
    }
    return this;
  }

  clear(): void {
    this.set.clear();
  }
}


