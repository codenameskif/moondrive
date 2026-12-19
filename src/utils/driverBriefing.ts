import { DEFAULT_OBD_THRESHOLDS } from '../data/defaults';
import type { HourlyRoadWeatherItem, WeatherData } from '../hooks/useWeather';
import type {
  CanBusStatus,
  CarTelemetry,
  FatigueStatus,
  FirstAidSettings,
  MaintenanceSettings,
  ObdAlertEvent,
  ObdDiagnosticsState,
  ObdThresholdKey,
  OsmPoiKind,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import {
  evaluateExpiryStatus,
  evaluateTourniquetTimer,
  formatTourniquetDuration,
  summarizeFirstAid,
} from './firstAid';
import { getAppLocale, t } from './i18n';
import { formatDriveDurationShort } from './longTripAssistant';
import { convTemp, evaluateObdMetricLevel, tempUnitLabel } from './obdDiagnostics';
import { evaluateMaintenanceMileageReminders } from './maintenance';
import { analyzeDtcSet, analyzeTelemetryDrift } from './obdSmartDiagnostics';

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
    categoryLabel: t('Прогрев двигателя'),
    level: 'info',
    icon: 'thermometer',
    title: t('Прогрев двигателя · {}{}', displayTemp, unit),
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
    categoryLabel: t('Прогрев двигателя'),
    level: 'ok',
    icon: 'check',
    title: t('Можно ехать'),
    subtitle: t('Двигатель прогрет · {}{}', displayTemp, unit),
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
  const { temperatureC: tempC, weatherCode: c, precipitationMm: p, snowfallCm: s, windGustsMs: g, humidityPct: rh } =
    slot;
  const hazards: RoadHazard[] = [];

  // Ice / black ice hazard
  const freezingPrecip = c === 56 || c === 57 || c === 66 || c === 67;
  const liquidPrecip = p >= 0.1 && s < 0.1;
  const iceLevel = freezingPrecip
    ? 3
    : (tempC <= 1 && tempC >= -4 && liquidPrecip) ||
        (c === 48 && tempC <= 0) ||
        (prev && prev.temperatureC > 0.5 && tempC <= 0 && (liquidPrecip || rh >= 85))
      ? 2
      : tempC <= 1 && tempC >= -4 && rh >= 92 && s < 0.1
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
          ? t('Гололёд')
          : iceLevel === 2
            ? t('Возможен гололёд')
            : t('Возможна наледь'),
      advice:
        iceLevel === 3
          ? t('Снизьте скорость, избегайте резких манёвров и торможений')
          : iceLevel === 2
            ? t('Держите увеличенную дистанцию и тормозите заранее')
            : t('Будьте осторожны на мостах, эстакадах и в низинах'),
      meta: p >= 0.1 ? t('{} мм/ч', p.toFixed(1)) : rh >= 92 ? t('влажность {}%', Math.round(rh)) : '',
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
        ? t('Метель')
        : snowLevel === 3
          ? t('Сильный снегопад')
          : snowLevel === 2
            ? t('Снегопад')
            : t('Снег'),
      advice: blizzard
        ? t('Снизьте скорость, включите свет и держите максимальную дистанцию')
        : snowLevel === 3
          ? t('Увеличьте дистанцию в 3 раза и откажитесь от обгонов')
          : snowLevel === 2
            ? t('Держите дистанцию в 2–3 раза больше и двигайтесь плавно')
            : t('Держите дистанцию в 2–3 раза больше обычной'),
      meta: s > 0 ? t('{} см/ч', s.toFixed(1)) : '',
      slot,
    });
  }

  // Rain / thunderstorm hazard
  const thunder = c >= 95;
  const rainLevel = thunder
    ? 3
    : tempC > 0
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
        ? t('Гроза')
        : rainLevel === 3
          ? t('Ливень')
          : rainLevel === 2
            ? t('Сильный дождь')
            : t('Дождь'),
      advice: thunder
        ? t('Сбавьте скорость, включите фары и будьте готовы к порывам ветра')
        : rainLevel === 3
          ? t('Снизьте скорость и держите дистанцию — риск аквапланирования')
          : rainLevel === 2
            ? t('Увеличьте дистанцию в 2 раза и объезжайте глубокие лужи')
            : t('Увеличьте дистанцию — тормозной путь на мокрой дороге длиннее'),
      meta: p > 0 ? t('{} мм/ч', p.toFixed(1)) : '',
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
          ? t('Штормовой ветер')
          : windLevel === 2
            ? t('Сильный ветер')
            : t('Порывистый ветер'),
      advice:
        windLevel === 3
          ? t('Крепко держите руль — возможен сильный боковой снос')
          : windLevel === 2
            ? t('Учитывайте боковые порывы на открытых участках и при обгоне')
            : t('Будьте внимательны на открытых участках трассы и мостах'),
      meta: t('порывы до {} м/с', Math.round(g)),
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
      categoryLabel: t('Дорожная ситуация'),
      level: 'info',
      icon: 'cloud-off',
      title: weatherLoading ? t('Обновление дорожной обстановки') : t('Прогноз дороги не загружен'),
      subtitle: weatherError || t('Нет свежих данных о погоде на маршруте'),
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
      categoryLabel: t('Дорожная ситуация'),
      level: 'ok',
      icon: 'check',
      title: t('Дорога безопасна'),
      subtitle: t('{} · ближайшие 12 ч от {} до {}, без опасных явлений', weather.locationLabel, minT, maxT),
    };
  }

  const level: BriefingLevel = top.level === 3 ? 'crit' : top.level === 2 ? 'warn' : 'info';
  const when = top.slot.hourOffset === 0 ? t('сейчас') : t('через {} ч', top.slot.hourOffset);
  const parts: string[] = [fmtSignedTemp(top.slot.temperatureC)];
  if (top.kind === 'wind') {
    parts.push(top.meta);
  } else {
    if (top.meta) parts.push(top.meta);
    if (top.slot.windGustsMs >= 10) {
      parts.push(t('порывы {} м/с', Math.round(top.slot.windGustsMs)));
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
    parts.push(t('ещё: {}', otherNames.join(', ')));
  }

  return {
    id: 'road',
    categoryLabel: t('Дорожная ситуация'),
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
  fatigueStatus?: FatigueStatus;
}): BriefingSlide {
  const {
    now = new Date(),
    telemetry,
    canStatus,
    obdState,
    maintenanceSettings,
    firstAidSettings,
    safetySettings,
    fatigueStatus,
  } = input;
  const connected = canStatus.connected || Boolean(obdState?.demo);

  const issues: Array<{ level: BriefingLevel; icon: BriefingSlide['icon']; title: string; detail: string }> = [];

  // 1. Engine DTC / MIL check
  const dtcCodeList = Array.from(
    new Set([
      ...canStatus.dtcCodes,
      ...(obdState?.dtc?.st ?? []),
      ...(obdState?.dtc?.pe ?? []),
      ...(obdState?.dtc?.pm ?? []),
    ]),
  );
  const dtcCount = Math.max(canStatus.dtcCount ?? obdState?.mil?.n ?? 0, dtcCodeList.length);
  const milOn = Boolean(obdState?.mil?.on) || dtcCount > 0;
  if (milOn) {
    const dtcAnalysis = dtcCodeList.length > 0 ? analyzeDtcSet(dtcCodeList, obdState?.values) : null;
    issues.push({
      level: dtcAnalysis?.driveVerdict === 'can_drive' ? 'warn' : 'crit',
      icon: 'alert',
      title: dtcCount > 0 ? t('Ошибки ЭБУ: {}', dtcCount) : t('Горит Check Engine'),
      detail: dtcAnalysis
        ? `${dtcCodeList.slice(0, 3).join(', ')} · ${dtcAnalysis.driveVerdictLabel}`
        : t('Проверьте диагностику двигателя в разделе «Авто»'),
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
        ? t('Повышенное напряжение бортсети: {} В', volt.toFixed(1))
        : voltLvl === 'bad'
          ? t('Критически низкий заряд АКБ: {} В', volt.toFixed(1))
          : t('Слабый заряд АКБ: {} В', volt.toFixed(1)),
      detail: isHigh
        ? t('Возможен перезаряд — проверьте регулятор генератора')
        : t('Проверьте аккумулятор и работу генератора'),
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
          ? t('Перегрев двигателя: {} °C', Math.round(coolant))
          : t('Повышенная температура ОЖ: {} °C', Math.round(coolant)),
      detail:
        coolLvl === 'bad'
          ? t('Остановитесь и проверьте систему охлаждения')
          : t('Следите за температурой охлаждающей жидкости'),
    });
  }

  // 3b. Oil temperature & pressure, RPM, Load, IAT
  const oilTemp = obdState?.values.oil ?? null;
  const oilLvl = evaluateObdMetricLevel('oil', oilTemp, thresholds, alertsEnabled);
  if (oilTemp !== null && Number.isFinite(oilTemp) && oilLvl !== 'ok') {
    issues.push({
      level: oilLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title: t('Высокая температура масла: {} °C', Math.round(oilTemp)),
      detail: t('Снизьте нагрузку на двигатель'),
    });
  }

  const rpm = telemetry.rpm ?? obdState?.values.rpm ?? null;
  const rpmLvl = evaluateObdMetricLevel('rpm', rpm, thresholds, alertsEnabled);
  if (rpm !== null && Number.isFinite(rpm) && rpmLvl !== 'ok') {
    issues.push({
      level: rpmLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: t('Высокие обороты: {} rpm', Math.round(rpm)),
      detail: t('Обороты двигателя превысили порог'),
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
      title: t('Низкое давление масла: {} бар', oilPress.toFixed(2)),
      detail: t('Заглушите двигатель и проверьте уровень масла'),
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
      title: t('Низкое давление в шинах: {} бар', minTire.toFixed(1)),
      detail: t('Проверьте колёса и подкачайте шины до нормы'),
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
      const what = oilLeft <= serviceLeft ? t('Замена масла') : t('Плановое ТО');
      const left = Math.min(oilLeft, serviceLeft);
      issues.push({
        level: left <= 0 ? 'warn' : 'info',
        icon: 'alert',
        title: left <= 0 ? t('Пора выполнить: {}', what) : t('{} через {} км', what, Math.round(left)),
        detail: t('Текущий пробег: {} км', Math.round(odo).toLocaleString(getAppLocale())),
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
        title: t('Превышен лимит жгута: {}', formatTourniquetDuration(tEval.elapsedSec)),
        detail: t('Лимит {} мин — срочно ослабьте/переложите жгут', tEval.limitMinutes),
      });
    }

    const kitSummary = summarizeFirstAid(firstAidSettings, now);
    kitDatedCount =
      kitSummary.kitTotalCount -
      kitSummary.kitNoDateCount +
      firstAidSettings.gearItems.filter((g) => g.present && g.tracksExpiry && Boolean(g.exp))
        .length;

    if (kitSummary.critCount > 0) {
      const worstName = kitSummary.worstItem ? t(kitSummary.worstItem.name) : '';
      issues.push({
        level: 'crit',
        icon: 'heart-pulse',
        title:
          kitSummary.critCount === 1 && kitSummary.worstItem
            ? t('Просрочено в аптечке: {}', worstName)
            : t('Аптечка и ЧС: просрочено {}', kitSummary.critCount),
        detail: kitSummary.worstItem
          ? `${worstName} · ${kitSummary.worstItem.eval.label}`
          : t('Проверьте сроки годности в разделе «Аптечка и ЧС»'),
      });
    } else if (kitSummary.warnCount > 0) {
      const worstName = kitSummary.worstItem ? t(kitSummary.worstItem.name) : '';
      issues.push({
        level: 'warn',
        icon: 'heart-pulse',
        title:
          kitSummary.warnCount === 1 && kitSummary.worstItem
            ? t('Истекает срок: {}', worstName)
            : t('Аптечка и ЧС: истекает {}', kitSummary.warnCount),
        detail: kitSummary.worstItem
          ? `${worstName} · ${kitSummary.worstItem.eval.label}`
          : t('В ближайшие 30 дн. — проверьте «Аптечка и ЧС»'),
      });
    }
  }

  // 6b-pre: Early parameter drift warning in systems check if no hard threshold issue already found
  if (alertsEnabled && obdState && issues.length === 0) {
    const driftMergedValues: Record<string, number | null | undefined> = {
      ...obdState.values,
      volt: volt ?? obdState.values.volt,
      tmp: coolant ?? obdState.values.tmp,
      rpm: rpm ?? obdState.values.rpm,
    };
    const driftReport = analyzeTelemetryDrift({
      values: driftMergedValues,
      history: obdState.history,
      driftHistory: obdState.driftHistory,
      thresholds,
      alertsEnabled: true,
    });
    const topDrift = driftReport.activeFindings[0];
    if (topDrift) {
      issues.push({
        level: topDrift.severity === 'crit' ? 'crit' : 'warn',
        icon:
          topDrift.channel === 'voltage'
            ? 'battery'
            : topDrift.channel === 'coolant' || topDrift.channel === 'oil'
              ? 'thermometer'
              : topDrift.channel === 'oilp'
                ? 'alert'
                : 'gauge',
        title: topDrift.title,
        detail: topDrift.actionHint,
      });
    }
  }

  if (fatigueStatus?.due) {
    issues.push({
      level: 'warn',
      icon: 'alert',
      title: t('Пора сделать остановку · за рулём {}', formatDriveDurationShort(fatigueStatus.drivingMinutes)),
      detail: t('Рекомендуется отдых 15–20 мин на парковке или АЗС'),
    });
  }

  const critIssue = issues.find((i) => i.level === 'crit');
  const warnIssue = issues.find((i) => i.level === 'warn');
  const firstIssue = critIssue ?? warnIssue ?? issues[0];

  if (firstIssue) {
    return {
      id: 'systems',
      categoryLabel: t('Проверка систем'),
      level: firstIssue.level,
      icon: firstIssue.icon,
      title: firstIssue.title,
      subtitle: firstIssue.detail,
    };
  }

  if (!connected) {
    return {
      id: 'systems',
      categoryLabel: t('Проверка систем'),
      level: 'info',
      icon: 'list-todo',
      title: t('Проверка систем: ожидание OBD / CAN'),
      subtitle:
        kitDatedCount > 0
          ? t('Ошибок не зафиксировано · Сроки аптечки в норме · Подключите адаптер')
          : t('Ошибок не зафиксировано · Подключите адаптер для живой диагностики'),
    };
  }

  const okParts: string[] = [t('Ошибок ЭБУ нет')];
  if (coolant !== null && Number.isFinite(coolant)) {
    okParts.push(
      coolant < ENGINE_WARMUP_TARGET_C
        ? t('Прогрев {}°C', Math.round(coolant))
        : t('ОЖ {}°C', Math.round(coolant)),
    );
  }
  if (volt !== null && Number.isFinite(volt)) {
    okParts.push(t('Бортсеть {} В', volt.toFixed(1)));
  }
  if (kitDatedCount > 0) {
    okParts.push(t('Сроки аптечки в норме'));
  }

  return {
    id: 'systems',
    categoryLabel: t('Проверка систем'),
    level: 'ok',
    icon: 'list-todo',
    title: t('Все системы в норме'),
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
        categoryLabel: t('Проверка отслеживаемых параметров'),
        level: fuelLvl === 'bad' ? 'crit' : 'warn',
        icon: 'fuel',
        title:
          fuelLvl === 'bad'
            ? t('Критически мало топлива: {}%', Math.round(fuel))
            : t('Низкий уровень топлива: {}%', Math.round(fuel)),
        subtitle: t('Запланируйте остановку на АЗС по маршруту'),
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
          lvl === 'bad' ? t('Перегрев ОЖ: {}°C', Math.round(v)) : t('Повышена ОЖ: {}°C', Math.round(v)),
        subtitle: t('Превышен заданный порог температуры охлаждающей жидкости'),
      },
      {
        key: 'voltage',
        val: volt,
        title: (_lvl, v) => t('Бортсеть вне порога: {} В', v.toFixed(1)),
        subtitle: t('Проверьте заряд АКБ и работу генератора'),
      },
      {
        key: 'oil',
        val: oil,
        title: (_lvl, v) => t('Температура масла: {}°C', Math.round(v)),
        subtitle: t('Снизьте нагрузку на двигатель'),
      },
      {
        key: 'rpm',
        val: rpm,
        title: (_lvl, v) => t('Высокие обороты: {} rpm', Math.round(v)),
        subtitle: t('Обороты двигателя превысили порог'),
      },
      {
        key: 'load',
        val: load,
        title: (_lvl, v) => t('Нагрузка двигателя: {}%', Math.round(v)),
        subtitle: t('Высокая расчётная нагрузка ЭБУ'),
      },
      {
        key: 'iat',
        val: iat,
        title: (_lvl, v) => t('Впускной воздух: {}°C', Math.round(v)),
        subtitle: t('Повышенная температура воздуха на впуске'),
      },
      {
        key: 'stft',
        val: stft,
        title: (_lvl, v) => t('Коррекция STFT {}{}%', v > 0 ? '+' : '', v.toFixed(1)),
        subtitle: t('Краткосрочная топливная коррекция вышла за порог'),
      },
      {
        key: 'ltft',
        val: ltft,
        title: (_lvl, v) => t('Коррекция LTFT {}{}%', v > 0 ? '+' : '', v.toFixed(1)),
        subtitle: t('Смесь отклоняется от нормы — проверьте впуск и датчики'),
      },
    ];

    for (const c of checks) {
      const lvl = evaluateObdMetricLevel(c.key, c.val, thresholds, true);
      if (lvl !== 'ok' && c.val !== null && Number.isFinite(c.val)) {
        return {
          id: 'params',
          categoryLabel: t('Проверка отслеживаемых параметров'),
          level: lvl === 'bad' ? 'crit' : 'warn',
          icon: 'gauge',
          title: c.title(lvl, c.val),
          subtitle: c.subtitle,
        };
      }
    }

    // Early drift check (pre-Check Engine / pre-threshold)
    if (obdState) {
      const driftReport = analyzeTelemetryDrift({
        values: {
          ...obdState.values,
          volt: volt ?? obdState.values.volt,
          tmp: coolant ?? obdState.values.tmp,
          rpm: rpm ?? obdState.values.rpm,
        },
        history: obdState.history,
        driftHistory: obdState.driftHistory,
        thresholds,
        alertsEnabled: true,
      });
      const topDrift = driftReport.activeFindings[0];
      if (topDrift) {
        return {
          id: 'params',
          categoryLabel: t('Ранний контроль дрейфа'),
          level: topDrift.severity === 'crit' ? 'crit' : 'warn',
          icon:
            topDrift.channel === 'voltage'
              ? 'battery'
              : topDrift.channel === 'coolant' || topDrift.channel === 'oil'
                ? 'thermometer'
                : 'gauge',
          title: topDrift.title,
          subtitle: `${topDrift.detail} ${topDrift.actionHint}`.trim(),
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
        categoryLabel: t('Проверка отслеживаемых параметров'),
        level: latestAlert.severity === 'crit' ? 'crit' : 'warn',
        icon: 'gauge',
        title: latestAlert.title,
        subtitle: latestAlert.detail,
      };
    }
  }

  const tracked: string[] = [];
  if (rpm !== null && Number.isFinite(rpm)) tracked.push(t('{} об/мин', Math.round(rpm)));
  if (coolant !== null && Number.isFinite(coolant)) tracked.push(t('ОЖ {}°C', Math.round(coolant)));
  if (volt !== null && Number.isFinite(volt)) tracked.push(t('{} В', volt.toFixed(1)));
  if (fuel !== null && Number.isFinite(fuel)) tracked.push(t('Топливо {}%', Math.round(fuel)));
  if (cons !== null && Number.isFinite(cons)) tracked.push(t('{} л/100', cons.toFixed(1)));

  if (tracked.length > 0) {
    return {
      id: 'params',
      categoryLabel: t('Проверка отслеживаемых параметров'),
      level: 'ok',
      icon: 'gauge',
      title: t('Отслеживаемые параметры в норме'),
      subtitle: tracked.slice(0, 4).join(' · '),
    };
  }

  return {
    id: 'params',
    categoryLabel: t('Проверка отслеживаемых параметров'),
    level: 'info',
    icon: 'gauge',
    title: connected ? t('Считываю параметры автомобиля') : t('Отслеживаемые параметры в ожидании'),
    subtitle: connected
      ? t('Ожидание ответа от датчиков ОЖ, оборотов, топлива и бортсети')
      : t('Контроль ОЖ, бортсети 12V, топлива, оборотов и коррекций смеси'),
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
      ? t('Доброе утро')
      : h >= 12 && h < 18
        ? t('Добрый день')
        : h >= 18 && h < 23
          ? t('Добрый вечер')
          : t('Доброй ночи');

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
    categoryLabel: t('Приветствие'),
    level,
    icon: isNight ? 'moon' : 'sun',
    title,
    subtitle,
  };
}

export type ProblemActionTarget = 'telemetry' | 'tpms' | 'maintenance' | 'kit' | 'weather' | 'checklist';

export interface DetectedProblem {
  id: string;
  category: string;
  level: 'crit' | 'warn';
  icon: BriefingSlide['icon'] | 'wrench';
  title: string;
  detail: string;
  highlights?: string[];
  timestamp?: number;
  actionTarget?: ProblemActionTarget;
  actionLabel?: string;
  telemetryTab?: 'live' | 'dtc';
  poiKind?: OsmPoiKind;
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
  fatigueStatus?: FatigueStatus;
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
    fatigueStatus,
    weather,
  } = input;

  const problems: DetectedProblem[] = [];
  const alertsEnabled = safetySettings?.obdAlertsEnabled ?? true;
  const thresholds = safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;
  const liveProblemKeys = new Set<ObdThresholdKey | 'dtc' | 'oilp'>();

  // 1. ECU DTC / MIL
  const dtcCodeList = Array.from(
    new Set([
      ...canStatus.dtcCodes,
      ...(obdState?.dtc?.st ?? []),
      ...(obdState?.dtc?.pe ?? []),
      ...(obdState?.dtc?.pm ?? []),
    ]),
  );
  const dtcCount = Math.max(canStatus.dtcCount ?? obdState?.mil?.n ?? 0, dtcCodeList.length);
  const milOn = Boolean(obdState?.mil?.on) || dtcCount > 0;
  if (milOn) {
    liveProblemKeys.add('dtc');
    const dtcAnalysis = dtcCodeList.length > 0 ? analyzeDtcSet(dtcCodeList, obdState?.values) : null;
    const dtcDetail = dtcAnalysis
      ? [
          dtcAnalysis.driveVerdictLabel,
          dtcAnalysis.correlatedFindings[0]?.title ?? dtcAnalysis.guides[0]?.drivingAdvice,
          dtcAnalysis.liveCorroboration,
        ]
          .filter(Boolean)
          .join(' · ')
      : t('Выполните чтение ошибок в разделе диагностики OBD-II');

    const dtcHighlights = dtcAnalysis
      ? dtcAnalysis.guides.slice(0, 3).map((guide) =>
          t('{} — {} · Проверить: {}', guide.code, guide.title, guide.whatToCheck[0] ?? guide.drivingAdvice),
        )
      : undefined;

    problems.push({
      id: 'ecu-dtc',
      category: t('Диагностика ЭБУ'),
      level: dtcAnalysis?.driveVerdict === 'can_drive' ? 'warn' : 'crit',
      icon: 'alert',
      title: dtcCount > 0 ? t('Ошибки ЭБУ: {} ({})', dtcCount, dtcCodeList.slice(0, 3).join(', ')) : t('Активен индикатор Check Engine'),
      detail: dtcDetail,
      highlights: dtcHighlights,
      actionTarget: 'telemetry',
      actionLabel: t('Диагностика'),
      telemetryTab: 'dtc',
      poiKind: dtcAnalysis?.driveVerdict === 'stop' || dtcAnalysis?.driveVerdict === 'caution' ? 'repair' : undefined,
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
      category: t('Бортсеть 12V'),
      level: voltLvl === 'bad' ? 'crit' : 'warn',
      icon: 'battery',
      title: isHigh
        ? t('Повышенное напряжение бортсети: {} В', volt.toFixed(1))
        : voltLvl === 'bad'
          ? t('Критически низкий заряд АКБ: {} В', volt.toFixed(1))
          : t('Слабый заряд АКБ: {} В', volt.toFixed(1)),
      detail: isHigh
        ? t('Выше порога {} В — проверьте генератор', (voltLvl === 'bad' ? voltThr.crit : voltThr.warn).toFixed(1))
        : t('Напряжение ниже порога ({} В)', (voltLvl === 'bad' ? voltThr.lowCrit ?? 11.8 : voltThr.lowWarn ?? 12.6).toFixed(1)),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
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
      category: t('Охлаждение'),
      level: coolLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title:
        coolLvl === 'bad'
          ? t('Перегрев двигателя: {} °C', Math.round(coolant))
          : t('Повышенная температура ОЖ: {} °C', Math.round(coolant)),
      detail: t('Порог {} °C превышен', coolLvl === 'bad' ? coolThr.crit : coolThr.warn),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
    });
  }

  // 3b. RPM, Engine Load, IAT, Engine Oil, Oil Pressure
  const rpm = telemetry.rpm ?? obdState?.values.rpm ?? null;
  const rpmLvl = evaluateObdMetricLevel('rpm', rpm, thresholds, alertsEnabled);
  if (rpm !== null && Number.isFinite(rpm) && rpmLvl !== 'ok') {
    liveProblemKeys.add('rpm');
    problems.push({
      id: 'live-rpm',
      category: t('Обороты двигателя'),
      level: rpmLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: t('Высокие обороты: {} rpm', Math.round(rpm)),
      detail: t('Выше порога {} rpm', rpmLvl === 'bad' ? thresholds.rpm.crit : thresholds.rpm.warn),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
    });
  }

  const load = obdState?.values.load ?? null;
  const loadLvl = evaluateObdMetricLevel('load', load, thresholds, alertsEnabled);
  if (load !== null && Number.isFinite(load) && loadLvl !== 'ok') {
    liveProblemKeys.add('load');
    problems.push({
      id: 'live-load',
      category: t('Нагрузка двигателя'),
      level: loadLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: t('Высокая нагрузка ДВС: {}%', Math.round(load)),
      detail: t('Выше порога {}%', loadLvl === 'bad' ? thresholds.load.crit : thresholds.load.warn),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
    });
  }

  const iat = obdState?.values.iat ?? null;
  const iatLvl = evaluateObdMetricLevel('iat', iat, thresholds, alertsEnabled);
  if (iat !== null && Number.isFinite(iat) && iatLvl !== 'ok') {
    liveProblemKeys.add('iat');
    problems.push({
      id: 'live-iat',
      category: t('Впускной воздух'),
      level: iatLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title: t('Горячий воздух на впуске: {} °C', Math.round(iat)),
      detail: t('Выше порога {} °C', iatLvl === 'bad' ? thresholds.iat.crit : thresholds.iat.warn),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
    });
  }

  const oilTemp = obdState?.values.oil ?? null;
  const oilLvl = evaluateObdMetricLevel('oil', oilTemp, thresholds, alertsEnabled);
  if (oilTemp !== null && Number.isFinite(oilTemp) && oilLvl !== 'ok') {
    liveProblemKeys.add('oil');
    problems.push({
      id: 'live-oil',
      category: t('Моторное масло'),
      level: oilLvl === 'bad' ? 'crit' : 'warn',
      icon: 'thermometer',
      title: t('Перегрев моторного масла: {} °C', Math.round(oilTemp)),
      detail: t('Выше порога {} °C', oilLvl === 'bad' ? thresholds.oil.crit : thresholds.oil.warn),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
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
      category: t('Давление масла'),
      level: 'crit',
      icon: 'alert',
      title: t('Низкое давление масла: {} бар', oilPress.toFixed(2)),
      detail: t('Зафиксировано при {} об/мин — остановите двигатель', Math.round(rpm)),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
    });
  }

  // 4. Tire pressure (TPMS)
  const tireLabels: Array<[string, number | null]> = [
    [t('ПЛ'), telemetry.tiresBar.fl.bar],
    [t('ПП'), telemetry.tiresBar.fr.bar],
    [t('ЗЛ'), telemetry.tiresBar.rl.bar],
    [t('ЗП'), telemetry.tiresBar.rr.bar],
  ];
  const lowTires = tireLabels.filter(
    (entry): entry is [string, number] => entry[1] !== null && Number.isFinite(entry[1]) && entry[1] < 1.9,
  );
  if (lowTires.length > 0) {
    const minBar = Math.min(...lowTires.map((entry) => entry[1]));
    problems.push({
      id: 'tpms-low',
      category: t('Давление в шинах'),
      level: minBar < 1.6 ? 'crit' : 'warn',
      icon: 'alert',
      title: t('Низкое давление в шинах: {} бар', minBar.toFixed(1)),
      detail: t(
        'Проверьте колёса: {}',
        lowTires.map(([lbl, bar]) => t('{} {} бар', lbl, bar.toFixed(1))).join(', '),
      ),
      actionTarget: 'tpms',
      actionLabel: t('Давление в шинах'),
      poiKind: 'repair',
    });
  }

  // 5. Fuel level, STFT & LTFT
  const fuel = telemetry.fuelLevelPct ?? obdState?.values.fuel ?? null;
  const fuelLvl = evaluateObdMetricLevel('fuel', fuel, thresholds, alertsEnabled);
  if (fuel !== null && Number.isFinite(fuel) && fuelLvl !== 'ok') {
    liveProblemKeys.add('fuel');
    problems.push({
      id: 'live-fuel',
      category: t('Топливо'),
      level: fuelLvl === 'bad' ? 'crit' : 'warn',
      icon: 'fuel',
      title:
        fuelLvl === 'bad'
          ? t('Критически мало топлива: {}%', Math.round(fuel))
          : t('Низкий уровень топлива: {}%', Math.round(fuel)),
      detail: t('Запланируйте заправку по маршруту'),
      poiKind: 'fuel',
    });
  }

  const stft = obdState?.values.stft ?? null;
  const stftLvl = evaluateObdMetricLevel('stft', stft, thresholds, alertsEnabled);
  if (stft !== null && Number.isFinite(stft) && stftLvl !== 'ok') {
    liveProblemKeys.add('stft');
    problems.push({
      id: 'live-stft',
      category: t('Топливная смесь'),
      level: stftLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: t('Коррекция STFT: {}{}%', stft > 0 ? '+' : '', stft.toFixed(1)),
      detail: t('Вышла за ±{}%', stftLvl === 'bad' ? thresholds.stft.crit : thresholds.stft.warn),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
    });
  }

  const ltft = obdState?.values.ltft ?? null;
  const ltftLvl = evaluateObdMetricLevel('ltft', ltft, thresholds, alertsEnabled);
  if (ltft !== null && Number.isFinite(ltft) && ltftLvl !== 'ok') {
    liveProblemKeys.add('ltft');
    problems.push({
      id: 'live-ltft',
      category: t('Топливная смесь'),
      level: ltftLvl === 'bad' ? 'crit' : 'warn',
      icon: 'gauge',
      title: t('Коррекция LTFT: {}{}%', ltft > 0 ? '+' : '', ltft.toFixed(1)),
      detail: t(
        'Вышла за ±{}% — проверьте впуск и датчики',
        ltftLvl === 'bad' ? thresholds.ltft.crit : thresholds.ltft.warn,
      ),
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
      telemetryTab: 'live',
    });
  }

  // 5b. Early parameter drift monitoring (pre-Check Engine / pre-threshold)
  const activeDriftMetrics = new Set<ObdThresholdKey | 'dtc' | 'oilp'>();
  if (alertsEnabled && obdState) {
    const driftReport = analyzeTelemetryDrift({
      values: {
        ...obdState.values,
        volt: volt ?? obdState.values.volt,
        tmp: coolant ?? obdState.values.tmp,
        rpm: rpm ?? obdState.values.rpm,
      },
      history: obdState.history,
      driftHistory: obdState.driftHistory,
      thresholds,
      alertsEnabled: true,
    });
    for (const finding of driftReport.activeFindings) {
      const metricKey: ObdThresholdKey | 'oilp' =
        finding.channel === 'fuelTrim' ? 'ltft' : finding.channel;
      if (liveProblemKeys.has(metricKey)) continue;
      activeDriftMetrics.add(metricKey);
      problems.push({
        id: finding.id,
        category: t('Ранний дрейф · {}', finding.label),
        level: finding.severity === 'crit' ? 'crit' : 'warn',
        icon:
          finding.channel === 'voltage'
            ? 'battery'
            : finding.channel === 'coolant' || finding.channel === 'oil'
              ? 'thermometer'
              : finding.channel === 'oilp'
                ? 'alert'
                : 'gauge',
        title: finding.title,
        detail: finding.detail,
        highlights: [finding.actionHint],
        actionTarget: 'telemetry',
        actionLabel: t('Телеметрия'),
        telemetryTab: 'live',
      });
    }
  }

  // 6. Maintenance due/overdue (automatic mileage reminders)
  if (maintenanceSettings) {
    const odo = telemetry.odometerKm ?? maintenanceSettings.currentOdoKm;
    const mileageItems = evaluateMaintenanceMileageReminders({
      odoKm: odo,
      maintenanceSettings,
    });

    for (const item of mileageItems) {
      const dueSoonThreshold = item.kind === 'oil' || item.kind === 'service' ? 500 : Math.min(500, Math.max(250, Math.round(item.intervalKm * 0.08)));
      if (item.remainingKm > dueSoonThreshold) continue;
      const isOverdue = item.remainingKm <= 0;
      const title =
        item.kind === 'oil'
          ? isOverdue
            ? t('Просрочена замена масла')
            : t('Замена масла через {} км', Math.round(item.remainingKm))
          : item.kind === 'service'
            ? isOverdue
              ? t('Просрочено плановое ТО')
              : t('Плановое ТО через {} км', Math.round(item.remainingKm))
            : isOverdue
              ? t('Просрочено: {}', item.title)
              : t('{} через {} км', item.title, Math.round(item.remainingKm));
      problems.push({
        id: `maint-${item.id}`,
        category: t('Обслуживание'),
        level: isOverdue ? 'crit' : 'warn',
        icon: 'wrench',
        title,
        detail: t('Пробег: {} км', Math.round(odo).toLocaleString(getAppLocale())),
        actionTarget: 'maintenance',
        actionLabel: t('Сервис и ТО'),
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
        category: t('Первая помощь · Жгут'),
        level: 'crit',
        icon: 'heart-pulse',
        title: t('Превышено время наложения жгута ({})', formatTourniquetDuration(tourniquetEval.elapsedSec)),
        detail: t('Лимит {} мин — срочно ослабьте/переложите жгут или передайте СМП', tourniquetEval.limitMinutes),
        actionTarget: 'kit',
        actionLabel: t('Аптечка и ЧС'),
      });
    }

    const critDetails: Array<{ name: string; label: string }> = [];
    const warnDetails: Array<{ name: string; label: string }> = [];
    for (const item of firstAidSettings.kitItems) {
      const ev = evaluateExpiryStatus(item.exp, now);
      if (ev.level === 'crit') critDetails.push({ name: t(item.name), label: ev.label });
      else if (ev.level === 'warn') warnDetails.push({ name: t(item.name), label: ev.label });
    }
    for (const gear of firstAidSettings.gearItems) {
      if (!gear.present || !gear.tracksExpiry) continue;
      const ev = evaluateExpiryStatus(gear.exp, now);
      if (ev.level === 'crit') critDetails.push({ name: t(gear.name), label: ev.label });
      else if (ev.level === 'warn') warnDetails.push({ name: t(gear.name), label: ev.label });
    }

    if (critDetails.length > 0) {
      const shown = critDetails.slice(0, 3).map((d) => d.name).join(', ');
      const extra = critDetails.length > 3 ? t(' и ещё {}', critDetails.length - 3) : '';
      problems.push({
        id: 'kit-expired',
        category: t('Аптечка и автокомплект'),
        level: 'crit',
        icon: 'heart-pulse',
        title:
          critDetails.length === 1
            ? t('Просрочено: {}', critDetails[0].name)
            : t('Просрочено позиций: {}', critDetails.length),
        detail:
          critDetails.length === 1
            ? t('{} — замените в разделе «Аптечка и ЧС»', critDetails[0].label)
            : t('Требует замены: {}{}', shown, extra),
        actionTarget: 'kit',
        actionLabel: t('Аптечка и ЧС'),
      });
    }

    if (warnDetails.length > 0) {
      const shown = warnDetails.slice(0, 3).map((d) => d.name).join(', ');
      const extra = warnDetails.length > 3 ? t(' и ещё {}', warnDetails.length - 3) : '';
      problems.push({
        id: 'kit-expiring',
        category: t('Аптечка и автокомплект'),
        level: 'warn',
        icon: 'heart-pulse',
        title:
          warnDetails.length === 1
            ? t('Истекает срок: {}', warnDetails[0].name)
            : t('Скоро истекает срок: {}', warnDetails.length),
        detail:
          warnDetails.length === 1
            ? t('{} — обновите в разделе «Аптечка и ЧС»', warnDetails[0].label)
            : t('В ближайшие 30 дн.: {}{}', shown, extra),
        actionTarget: 'kit',
        actionLabel: t('Аптечка и ЧС'),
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
      const when = top.slot.hourOffset === 0 ? t('сейчас') : t('через {} ч', top.slot.hourOffset);
      const details = [fmtSignedTemp(top.slot.temperatureC)];
      if (top.meta) details.push(top.meta);
      if (top.kind !== 'wind' && top.slot.windGustsMs >= 10) {
        details.push(t('порывы {} м/с', Math.round(top.slot.windGustsMs)));
      }
      problems.push({
        id: 'road-hazard',
        category: t('Дорожная ситуация'),
        level: top.level === 3 ? 'crit' : 'warn',
        icon: top.icon,
        title: `${top.title} ${when}`,
        detail: `${weather.locationLabel} · ${details.join(', ')} — ${top.advice}`,
        actionTarget: 'weather',
        actionLabel: t('Погода'),
      });
    }
  }

  // 8. Logged OBD alert events (avoid obvious duplicate if same live metric or live drift is already shown)
  for (const ev of obdEvents) {
    if (liveProblemKeys.has(ev.metricKey)) continue;
    if (ev.kind === 'drift' && activeDriftMetrics.has(ev.metricKey)) continue;
    problems.push({
      id: `obd-ev-${ev.id}`,
      category: ev.kind === 'drift' ? t('Событие дрейфа OBD-II') : t('Событие OBD-II'),
      level: ev.severity === 'crit' ? 'crit' : 'warn',
      icon: 'gauge',
      title: ev.title,
      detail: ev.detail,
      timestamp: ev.at,
      actionTarget: 'telemetry',
      actionLabel: t('Телеметрия'),
      telemetryTab: 'live',
    });
  }

  // 9. Driver fatigue rest reminder
  if (fatigueStatus?.due) {
    problems.push({
      id: 'driver-fatigue',
      category: t('Таймер усталости'),
      level: 'warn',
      icon: 'alert',
      title: t('Пора сделать остановку · за рулём {}', formatDriveDurationShort(fatigueStatus.drivingMinutes)),
      detail: fatigueStatus.isNightMode
        ? t('Ночной интервал {} мин выполнен — отдохните 15–20 мин', fatigueStatus.limitMinutes)
        : t('Рекомендуемый отдых 15–20 мин — выберите парковку или АЗС'),
      actionTarget: 'checklist',
      actionLabel: t('В дорогу'),
      poiKind: 'rest',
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
      categoryLabel: t('Предупреждения'),
      level: 'ok',
      icon: 'check',
      title: t('Предупреждений нет'),
      subtitle: t('Отклонений по параметрам и узлам автомобиля не выявлено'),
    };
  }

  const top = vehicleProblems[0];
  const hasCrit = vehicleProblems.some((p) => p.level === 'crit');

  if (vehicleProblems.length === 1) {
    return {
      id: 'params',
      categoryLabel: t('Предупреждения'),
      level: top.level,
      icon: top.icon === 'wrench' ? 'alert' : top.icon,
      title: top.title,
      subtitle: top.detail,
    };
  }

  return {
    id: 'params',
    categoryLabel: t('Предупреждения'),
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
