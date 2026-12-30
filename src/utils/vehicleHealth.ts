import { isDtcReadIncomplete } from './dtcVerification';
import { DEFAULT_OBD_THRESHOLDS } from '../data/defaults';
import type {
  CarTelemetry,
  ObdDiagnosticsState,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import { t } from './i18n';
import { convTemp, evaluateObdMetricLevel, tempUnitLabel } from './obdDiagnostics';
import { analyzeTelemetryDrift } from './obdSmartDiagnostics';
import type { VehicleBusSnapshot, VehicleKeyId, VehicleResolvedValue } from './vehicleBus';

export type VehicleHealthStatus = 'ok' | 'warn' | 'crit' | 'no_data';

export type VehicleHealthCheckId =
  | 'dtc'
  | 'battery'
  | 'coolant'
  | 'oil'
  | 'fuel_trim'
  | 'tyres'
  | 'readiness';

export interface VehicleHealthCheck {
  id: VehicleHealthCheckId;
  label: string;
  status: VehicleHealthStatus;
  score: number | null;
  valueText: string;
  detail: string;
  sourceLabel?: string;
}

export interface VehicleHealthReport {
  hasData: boolean;
  score: number | null;
  status: VehicleHealthStatus;
  statusLabel: string;
  headline: string;
  subline: string;
  issueCount: number;
  warnCount: number;
  critCount: number;
  driftAlertCount: number;
  checkedCount: number;
  checks: VehicleHealthCheck[];
}

function getBusEntry<K extends VehicleKeyId>(
  snapshot: VehicleBusSnapshot | null | undefined,
  key: K,
): VehicleResolvedValue | null {
  if (!snapshot) return null;
  return (snapshot.entries[key] as VehicleResolvedValue | undefined) ?? null;
}

function statusFromLevel(level: 'ok' | 'warn' | 'bad'): VehicleHealthStatus {
  if (level === 'bad') return 'crit';
  if (level === 'warn') return 'warn';
  return 'ok';
}

function worstStatus(a: VehicleHealthStatus, b: VehicleHealthStatus): VehicleHealthStatus {
  const rank: Record<VehicleHealthStatus, number> = {
    no_data: 0,
    ok: 1,
    warn: 2,
    crit: 3,
  };
  return rank[b] > rank[a] ? b : a;
}

const CHECK_WEIGHTS: Record<VehicleHealthCheckId, number> = {
  dtc: 28,
  oil: 18,
  coolant: 16,
  battery: 14,
  tyres: 10,
  fuel_trim: 8,
  readiness: 6,
};

function statusScore(status: VehicleHealthStatus): number | null {
  switch (status) {
    case 'ok':
      return 100;
    case 'warn':
      return 64;
    case 'crit':
      return 24;
    case 'no_data':
    default:
      return null;
  }
}

export function computeVehicleHealth(input: {
  busSnapshot?: VehicleBusSnapshot | null;
  obdState?: ObdDiagnosticsState | null;
  telemetry?: CarTelemetry | null;
  thresholds?: SafetySettings['obdThresholds'];
  alertsEnabled?: boolean;
  tempUnit?: TempUnit;
}): VehicleHealthReport {
  const {
    busSnapshot,
    obdState,
    telemetry,
    thresholds = DEFAULT_OBD_THRESHOLDS,
    alertsEnabled = true,
    tempUnit = 'c',
  } = input;

  const v = obdState?.values ?? {};
  const driftReport = analyzeTelemetryDrift({
    values: v,
    history: obdState?.history,
    driftHistory: obdState?.driftHistory,
    thresholds,
    alertsEnabled,
    tempUnit,
  });
  const driftByChannel = new Map(
    driftReport.activeFindings.map((f) => [f.channel, f]),
  );

  // 1. DTC & Check Engine (MIL)
  const milOn = (getBusEntry(busSnapshot, 'milOn')?.value as boolean | undefined) ?? obdState?.mil?.on;
  const busDtcCount = getBusEntry(busSnapshot, 'dtcCount')?.value as number | undefined;
  const dtcStored = obdState?.dtc?.st.length ?? 0;
  const dtcPending = obdState?.dtc?.pe.length ?? 0;
  const dtcPermanent = obdState?.dtc?.pm.length ?? 0;
  const totalDtc =
    typeof busDtcCount === 'number'
      ? busDtcCount
      : obdState?.dtc
        ? dtcStored + dtcPending + dtcPermanent
        : obdState?.mil?.n ?? null;
  const dtcSource = getBusEntry(busSnapshot, 'dtcCount')?.source.label ?? (obdState?.demo ? 'DEMO' : undefined);

  let dtcCheck: VehicleHealthCheck;
  if (milOn === undefined && totalDtc === null) {
    dtcCheck = {
      id: 'dtc',
      label: t('Ошибки ЭБУ'),
      status: 'no_data',
      score: null,
      valueText: '—',
      detail: t('Коды не прочитаны'),
    };
  } else if (milOn || dtcStored > 0 || (totalDtc !== null && totalDtc > 0 && dtcPending === 0 && dtcPermanent === 0)) {
    const count = Math.max(totalDtc ?? 0, dtcStored);
    dtcCheck = {
      id: 'dtc',
      label: t('Ошибки ЭБУ'),
      status: 'crit',
      score: count >= 3 ? 15 : 28,
      valueText: count > 0 ? t('{} код.', count) : 'MIL ON',
      detail: milOn ? t('Горит Check Engine') : t('Найдены активные коды DTC'),
      sourceLabel: dtcSource,
    };
  } else if (dtcPending > 0 || dtcPermanent > 0) {
    dtcCheck = {
      id: 'dtc',
      label: t('Ошибки ЭБУ'),
      status: 'warn',
      score: 65,
      valueText: t('{} код.', dtcPending + dtcPermanent),
      detail: t('Ожидающие / постоянные коды'),
      sourceLabel: dtcSource,
    };
  } else if (isDtcReadIncomplete(obdState?.dtc)) {
    dtcCheck = { id: 'dtc', label: t('Ошибки ЭБУ'), status: 'no_data', score: null, valueText: '—', detail: t('Коды не прочитаны') };
  } else {
    dtcCheck = {
      id: 'dtc',
      label: t('Ошибки ЭБУ'),
      status: 'ok',
      score: 100,
      valueText: t('0 кодов'),
      detail: t('Ошибок не обнаружено'),
      sourceLabel: dtcSource,
    };
  }

  // 2. Battery / Voltage
  const voltEntry = getBusEntry(busSnapshot, 'batteryVolts');
  const volt =
    typeof voltEntry?.value === 'number'
      ? voltEntry.value
      : typeof telemetry?.voltage12v === 'number'
        ? telemetry.voltage12v
        : typeof v.volt === 'number'
          ? v.volt
          : null;
  const engineRunning =
    (getBusEntry(busSnapshot, 'engineRunning')?.value as boolean | undefined) ??
    (typeof v.rpm === 'number' ? v.rpm > 200 : undefined);

  let batteryCheck: VehicleHealthCheck;
  if (volt === null || !Number.isFinite(volt)) {
    batteryCheck = {
      id: 'battery',
      label: t('Бортсеть / АКБ'),
      status: 'no_data',
      score: null,
      valueText: '—',
      detail: t('Нет данных о напряжении'),
    };
  } else {
    let status = statusFromLevel(
      evaluateObdMetricLevel('voltage', volt, thresholds, alertsEnabled),
    );
    if (engineRunning === true && status === 'ok') {
      if (volt < 13.0 || volt > 15.0) status = 'crit';
      else if (volt < 13.4 || volt > 14.8) status = 'warn';
    }
    const voltDrift = driftByChannel.get('voltage');
    if (voltDrift) {
      status = worstStatus(status, voltDrift.severity === 'crit' ? 'crit' : 'warn');
    }
    batteryCheck = {
      id: 'battery',
      label: t('Бортсеть / АКБ'),
      status,
      score: statusScore(status),
      valueText: `${volt.toFixed(1)} V`,
      detail:
        status === 'crit'
          ? t('Критический уровень напряжения')
          : status === 'warn'
            ? voltDrift
              ? t('Зафиксирована просадка бортсети')
              : t('Отклонение напряжения от нормы')
            : engineRunning
              ? t('Заряд генератора в норме')
              : t('Напряжение АКБ в норме'),
      sourceLabel: voltEntry?.source.label,
    };
  }

  // 3. Coolant temperature
  const coolantEntry = getBusEntry(busSnapshot, 'coolantTemp');
  const coolant =
    typeof coolantEntry?.value === 'number'
      ? coolantEntry.value
      : typeof telemetry?.coolantTempC === 'number'
        ? telemetry.coolantTempC
        : typeof v.tmp === 'number'
          ? v.tmp
          : null;

  let coolantCheck: VehicleHealthCheck;
  if (coolant === null || !Number.isFinite(coolant)) {
    coolantCheck = {
      id: 'coolant',
      label: t('Охлаждение'),
      status: 'no_data',
      score: null,
      valueText: '—',
      detail: t('Нет данных ОЖ'),
    };
  } else {
    let status = statusFromLevel(
      evaluateObdMetricLevel('coolant', coolant, thresholds, alertsEnabled),
    );
    const tmpDrift = driftByChannel.get('coolant');
    if (tmpDrift) {
      status = worstStatus(status, tmpDrift.severity === 'crit' ? 'crit' : 'warn');
    }
    const displayVal = `${Math.round(convTemp(coolant, tempUnit))}${tempUnitLabel(tempUnit)}`;
    coolantCheck = {
      id: 'coolant',
      label: t('Охлаждение'),
      status,
      score: statusScore(status),
      valueText: displayVal,
      detail:
        status === 'crit'
          ? t('Опасный перегрев двигателя')
          : status === 'warn'
            ? tmpDrift
              ? t('Растёт температура после прогрева')
              : t('Повышенная температура ОЖ')
            : coolant < 60
              ? t('Двигатель ещё прогревается')
              : t('Рабочая температура в норме'),
      sourceLabel: coolantEntry?.source.label,
    };
  }

  // 4. Oil pressure & temperature
  const oilTempEntry = getBusEntry(busSnapshot, 'oilTemp');
  const oilPressEntry = getBusEntry(busSnapshot, 'oilPressure');
  const oilTemp =
    typeof oilTempEntry?.value === 'number'
      ? oilTempEntry.value
      : typeof v.oil === 'number'
        ? v.oil
        : null;
  const oilPress =
    typeof oilPressEntry?.value === 'number'
      ? oilPressEntry.value
      : typeof v.oilp === 'number'
        ? v.oilp
        : null;

  let oilCheck: VehicleHealthCheck;
  if (oilTemp === null && oilPress === null) {
    oilCheck = {
      id: 'oil',
      label: t('Масло'),
      status: 'no_data',
      score: null,
      valueText: '—',
      detail: t('Датчики масла недоступны'),
    };
  } else {
    let status: VehicleHealthStatus = 'ok';
    if (oilTemp !== null) {
      status = worstStatus(
        status,
        statusFromLevel(evaluateObdMetricLevel('oil', oilTemp, thresholds, alertsEnabled)),
      );
    }
    if (oilPress !== null && engineRunning !== false) {
      if (oilPress < 0.8) status = 'crit';
      else if (oilPress < 1.2) status = worstStatus(status, 'warn');
    }
    const oilDrift = driftByChannel.get('oil') ?? driftByChannel.get('oilp');
    if (oilDrift) {
      status = worstStatus(status, oilDrift.severity === 'crit' ? 'crit' : 'warn');
    }

    const parts: string[] = [];
    if (oilTemp !== null) {
      parts.push(`${Math.round(convTemp(oilTemp, tempUnit))}${tempUnitLabel(tempUnit)}`);
    }
    if (oilPress !== null) {
      parts.push(`${oilPress.toFixed(1)} bar`);
    }

    oilCheck = {
      id: 'oil',
      label: t('Масло'),
      status,
      score: statusScore(status),
      valueText: parts.join(' · '),
      detail:
        status === 'crit'
          ? t('Низкое давление или перегрев масла')
          : status === 'warn'
            ? t('Обратите внимание на показатели масла')
            : t('Температура и давление в норме'),
      sourceLabel: oilPressEntry?.source.label ?? oilTempEntry?.source.label,
    };
  }

  // 5. Fuel trim (STFT / LTFT)
  const ltft = typeof v.ltft === 'number' && Number.isFinite(v.ltft) ? v.ltft : null;
  const stft = typeof v.stft === 'number' && Number.isFinite(v.stft) ? v.stft : null;
  let fuelTrimCheck: VehicleHealthCheck;
  if (ltft === null && stft === null) {
    fuelTrimCheck = {
      id: 'fuel_trim',
      label: t('Смесь (STFT/LTFT)'),
      status: 'no_data',
      score: null,
      valueText: '—',
      detail: t('Нет данных топливных коррекций'),
    };
  } else {
    let status: VehicleHealthStatus = 'ok';
    if (ltft !== null) {
      status = worstStatus(
        status,
        statusFromLevel(evaluateObdMetricLevel('ltft', ltft, thresholds, alertsEnabled)),
      );
    }
    if (stft !== null) {
      status = worstStatus(
        status,
        statusFromLevel(evaluateObdMetricLevel('stft', stft, thresholds, alertsEnabled)),
      );
    }
    const trimDrift = driftByChannel.get('fuelTrim');
    if (trimDrift) {
      status = worstStatus(status, trimDrift.severity === 'crit' ? 'crit' : 'warn');
    }
    const mainVal = ltft ?? stft ?? 0;
    const sign = mainVal > 0 ? '+' : '';
    fuelTrimCheck = {
      id: 'fuel_trim',
      label: t('Смесь (STFT/LTFT)'),
      status,
      score: statusScore(status),
      valueText: `${sign}${mainVal.toFixed(1)}%`,
      detail:
        status === 'crit'
          ? t('Сильное отклонение топливной смеси')
          : status === 'warn'
            ? t('Повышенная коррекция смеси')
            : t('Топливная коррекция в норме'),
    };
  }

  // 6. Tyres (TPMS)
  const tyresEntry = getBusEntry(busSnapshot, 'tyres');
  const tyres = (tyresEntry?.value as CarTelemetry['tiresBar'] | undefined) ?? telemetry?.tiresBar;
  const validTires = tyres
    ? (['fl', 'fr', 'rl', 'rr'] as const)
        .map((k) => tyres[k])
        .filter((tr) => tr && typeof tr.bar === 'number' && Number.isFinite(tr.bar) && tr.bar > 0)
    : [];

  let tyresCheck: VehicleHealthCheck;
  if (validTires.length === 0) {
    tyresCheck = {
      id: 'tyres',
      label: t('Шины (TPMS)'),
      status: 'no_data',
      score: null,
      valueText: '—',
      detail: t('Датчики давления не подключены'),
    };
  } else {
    const pressures = validTires.map((tr) => tr.bar as number);
    const minP = Math.min(...pressures);
    const maxP = Math.max(...pressures);
    const maxT = Math.max(
      ...validTires.map((tr) => (typeof tr.tempC === 'number' ? tr.tempC : -99)),
    );

    let status: VehicleHealthStatus = 'ok';
    if (minP < 1.8 || maxP > 3.2 || maxT >= 80) status = 'crit';
    else if (minP < 2.0 || maxP > 2.9 || maxT >= 65) status = 'warn';

    tyresCheck = {
      id: 'tyres',
      label: t('Шины (TPMS)'),
      status,
      score: statusScore(status),
      valueText: `${minP.toFixed(1)}–${maxP.toFixed(1)} bar`,
      detail:
        status === 'crit'
          ? t('Критическое давление или нагрев шин')
          : status === 'warn'
            ? t('Проверьте давление или температуру шин')
            : t('Давление во всех шинах в норме'),
      sourceLabel: tyresEntry?.source.label,
    };
  }

  // 7. OBD Readiness Monitors
  const readinessItems = obdState?.readiness?.items ?? [];
  let readinessCheck: VehicleHealthCheck;
  if (readinessItems.length === 0) {
    readinessCheck = {
      id: 'readiness',
      label: t('Мониторы готовности'),
      status: 'no_data',
      score: null,
      valueText: '—',
      detail: t('Нет данных готовности ЭБУ'),
    };
  } else {
    const readyCount = readinessItems.filter((item) => item.ready).length;
    const pct = Math.round((readyCount / readinessItems.length) * 100);
    const status: VehicleHealthStatus =
      pct >= 90 ? 'ok' : pct >= 60 ? 'warn' : 'crit';
    readinessCheck = {
      id: 'readiness',
      label: t('Мониторы готовности'),
      status,
      score: pct,
      valueText: `${readyCount} / ${readinessItems.length}`,
      detail:
        pct >= 90
          ? t('Самопроверка систем завершена')
          : t('Не все тесты ЭБУ завершены'),
    };
  }

  const checks: VehicleHealthCheck[] = [
    dtcCheck,
    batteryCheck,
    coolantCheck,
    oilCheck,
    tyresCheck,
    fuelTrimCheck,
    readinessCheck,
  ];

  const activeChecks = checks.filter((c) => c.score !== null);
  const warnCount = activeChecks.filter((c) => c.status === 'warn').length;
  const critCount = activeChecks.filter((c) => c.status === 'crit').length;
  const issueCount = warnCount + critCount;
  const driftAlertCount = driftReport.activeFindings.length;

  if (activeChecks.length === 0) {
    return {
      hasData: false,
      score: null,
      status: 'no_data',
      statusLabel: t('Нет данных'),
      headline: t('Нет данных автомобиля'),
      subline: t('Подключите OBD-II, TPMS или запустите Демо'),
      issueCount: 0,
      warnCount: 0,
      critCount: 0,
      driftAlertCount: 0,
      checkedCount: 0,
      checks,
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  for (const check of activeChecks) {
    const w = CHECK_WEIGHTS[check.id];
    weightedSum += (check.score ?? 0) * w;
    totalWeight += w;
  }

  let score = Math.round(weightedSum / Math.max(1, totalWeight));
  if (critCount > 0) score = Math.min(score, 49);
  else if (warnCount > 0) score = Math.min(score, 78);

  const status: VehicleHealthStatus =
    critCount > 0 || score < 55
      ? 'crit'
      : warnCount > 0 || score < 80
        ? 'warn'
        : 'ok';

  const topProblem =
    activeChecks.find((c) => c.status === 'crit') ??
    activeChecks.find((c) => c.status === 'warn') ??
    null;

  const statusLabel =
    status === 'crit'
      ? t('Критично')
      : status === 'warn'
        ? t('Внимание')
        : t('Отлично');

  const headline = topProblem
    ? topProblem.detail
    : t('Все системы в норме');

  const subline = topProblem
    ? t('Проблемных узлов: {} · проверено {}', issueCount, activeChecks.length)
    : t('Проверено систем: {}', activeChecks.length);

  return {
    hasData: true,
    score,
    status,
    statusLabel,
    headline,
    subline,
    issueCount,
    warnCount,
    critCount,
    driftAlertCount,
    checkedCount: activeChecks.length,
    checks,
  };
}
