import { useCallback, useRef, useState } from 'react';
import type {
  CustomPidDef,
  ObdAlertEvent,
  ObdDriftSample,
  ObdThresholdKey,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import { t } from '../utils/i18n';
import { dtcText, evaluateObdMetricLevel } from '../utils/obdDiagnostics';
import { analyzeTelemetryDrift } from '../utils/obdSmartDiagnostics';
import { playObdAlertBeep } from '../utils/soundAlert';

export interface UseVehicleBridgeOptions {
  engineName?:string; fuelPrice?:number;
  customPids?: CustomPidDef[];
  tempUnit?: TempUnit;
  thresholds?: SafetySettings['obdThresholds'];
  obdAlertsEnabled?: boolean;
}

export type ObdAlertCooldownMap = Record<string, { at: number; severity: 'warn' | 'crit' }>;

export const THRESHOLD_ALERT_COOLDOWN_MS = 45_000;
export const DRIFT_ALERT_COOLDOWN_MS = 90_000;

export function getAlertMeta(): Record<ObdThresholdKey, { pidKey: string; label: string; unit: string }> {
  return {
    coolant: { pidKey: 'tmp', label: t('Температура ОЖ'), unit: '°C' },
    voltage: { pidKey: 'volt', label: t('Напряжение бортсети'), unit: t('В') },
    rpm: { pidKey: 'rpm', label: t('Обороты двигателя'), unit: t('об/мин') },
    load: { pidKey: 'load', label: t('Нагрузка двигателя'), unit: '%' },
    iat: { pidKey: 'iat', label: t('Воздух на впуске'), unit: '°C' },
    fuel: { pidKey: 'fuel', label: t('Топливо в баке'), unit: '%' },
    stft: { pidKey: 'stft', label: t('Краткосрочная коррекция'), unit: '%' },
    ltft: { pidKey: 'ltft', label: t('Долгосрочная коррекция'), unit: '%' },
    oil: { pidKey: 'oil', label: t('Температура масла'), unit: '°C' },
  };
}

export function collectThresholdAlertEvents({
  samples,
  thresholds,
  obdAlertsEnabled,
  lastAlertAt,
  nowMs = Date.now(),
}: {
  samples: Record<string, number | null>;
  thresholds?: SafetySettings['obdThresholds'];
  obdAlertsEnabled?: boolean;
  lastAlertAt: ObdAlertCooldownMap;
  nowMs?: number;
}): ObdAlertEvent[] {
  if (!obdAlertsEnabled || !thresholds) return [];

  const newEvents: ObdAlertEvent[] = [];
  const alertMeta = getAlertMeta();

  (Object.keys(alertMeta) as ObdThresholdKey[]).forEach((tKey) => {
    const meta = alertMeta[tKey];
    const val = samples[meta.pidKey];
    const lvl = evaluateObdMetricLevel(tKey, val, thresholds, true);
    if (lvl === 'ok' || val === null || val === undefined) return;
    const sev: 'warn' | 'crit' = lvl === 'bad' ? 'crit' : 'warn';
    const prevAlert = lastAlertAt[tKey];
    if (
      !prevAlert ||
      nowMs - prevAlert.at > THRESHOLD_ALERT_COOLDOWN_MS ||
      (prevAlert.severity === 'warn' && sev === 'crit')
    ) {
      lastAlertAt[tKey] = { at: nowMs, severity: sev };
      newEvents.push({
        id: `${tKey}-${nowMs}`,
        at: nowMs,
        severity: sev,
        metricKey: tKey,
        title:
          sev === 'crit'
            ? t('{}: критическое значение', meta.label)
            : t('{}: отклонение', meta.label),
        detail: t('Зафиксировано {} {}', val, meta.unit),
      });
    }
  });

  const oilpVal = samples.oilp;
  const rpmVal = samples.rpm;
  if (typeof oilpVal === 'number' && typeof rpmVal === 'number' && rpmVal > 1200 && oilpVal < 1.15) {
    const prevOilp = lastAlertAt.oilp;
    if (!prevOilp || nowMs - prevOilp.at > THRESHOLD_ALERT_COOLDOWN_MS) {
      lastAlertAt.oilp = { at: nowMs, severity: 'crit' };
      newEvents.push({
        id: `oilp-${nowMs}`,
        at: nowMs,
        severity: 'crit',
        metricKey: 'oilp',
        title: t('Низкое давление масла'),
        detail: t('{} бар при {} об/мин', oilpVal.toFixed(2), rpmVal),
      });
    }
  }

  return newEvents;
}

export function collectDriftAlertEvents({
  values,
  history,
  driftHistory,
  thresholds,
  obdAlertsEnabled,
  tempUnit,
  lastAlertAt,
  nowMs = Date.now(),
}: {
  values: Record<string, number | null>;
  history: Record<string, number[]>;
  driftHistory: Record<string, ObdDriftSample[]>;
  thresholds?: SafetySettings['obdThresholds'];
  obdAlertsEnabled?: boolean;
  tempUnit?: TempUnit;
  lastAlertAt: ObdAlertCooldownMap;
  nowMs?: number;
}): ObdAlertEvent[] {
  if (!obdAlertsEnabled) return [];

  const report = analyzeTelemetryDrift({
    values,
    history,
    driftHistory,
    thresholds,
    alertsEnabled: true,
    tempUnit,
  });

  if (report.activeFindings.length === 0) return [];

  const newEvents: ObdAlertEvent[] = [];

  for (const finding of report.activeFindings) {
    const alertKey = `drift:${finding.channel}`;
    const prevAlert = lastAlertAt[alertKey];
    if (
      !prevAlert ||
      nowMs - prevAlert.at > DRIFT_ALERT_COOLDOWN_MS ||
      (prevAlert.severity === 'warn' && finding.severity === 'crit')
    ) {
      lastAlertAt[alertKey] = { at: nowMs, severity: finding.severity };
      newEvents.push({
        id: `drift-${finding.channel}-${nowMs}`,
        at: nowMs,
        severity: finding.severity,
        metricKey: finding.channel === 'fuelTrim' ? 'ltft' : finding.channel,
        kind: 'drift',
        title: finding.title,
        detail: `${finding.detail} ${finding.actionHint}`.trim(),
      });
    }
  }

  return newEvents;
}

export function collectDtcAlertEvent({
  codes,
  obdAlertsEnabled,
  lastAlertAt,
  nowMs = Date.now(),
}: {
  codes: string[];
  obdAlertsEnabled?: boolean;
  lastAlertAt: ObdAlertCooldownMap;
  nowMs?: number;
}): ObdAlertEvent | null {
  if (codes.length === 0 || !obdAlertsEnabled) return null;
  const prevDtcAlert = lastAlertAt.dtc;
  if (prevDtcAlert && nowMs - prevDtcAlert.at <= THRESHOLD_ALERT_COOLDOWN_MS) {
    return null;
  }
  lastAlertAt.dtc = { at: nowMs, severity: 'warn' };
  return {
    id: `dtc-${nowMs}`,
    at: nowMs,
    severity: 'warn',
    metricKey: 'dtc',
    title: t('Найдены ошибки ЭБУ ({})', codes.length),
    detail: codes.map((c) => `${c}: ${dtcText(c)}`).join(' · '),
  };
}

export function useObdAlerts(optionsRef: { readonly current: UseVehicleBridgeOptions }) {
  const [obdEvents, setObdEvents] = useState<ObdAlertEvent[]>([]);
  const lastAlertAtRef = useRef<ObdAlertCooldownMap>({});

  const evaluateThresholdAlerts = useCallback(
    (samples: Record<string, number | null>) => {
      const { thresholds, obdAlertsEnabled } = optionsRef.current;
      const newEvents = collectThresholdAlertEvents({
        samples,
        thresholds,
        obdAlertsEnabled,
        lastAlertAt: lastAlertAtRef.current,
      });
      if (newEvents.length > 0) {
        setObdEvents((prev) => [...newEvents, ...prev].slice(0, 60));
        playObdAlertBeep(newEvents.some((ev) => ev.severity === 'crit') ? 'crit' : 'warn');
      }
    },
    [optionsRef],
  );

  const evaluateDriftAlerts = useCallback(
    (
      values: Record<string, number | null>,
      history: Record<string, number[]>,
      driftHistory: Record<string, ObdDriftSample[]>,
    ) => {
      const { thresholds, obdAlertsEnabled, tempUnit } = optionsRef.current;
      const newEvents = collectDriftAlertEvents({
        values,
        history,
        driftHistory,
        thresholds,
        obdAlertsEnabled,
        tempUnit,
        lastAlertAt: lastAlertAtRef.current,
      });
      if (newEvents.length > 0) {
        setObdEvents((prev) => [...newEvents, ...prev].slice(0, 60));
        playObdAlertBeep(newEvents.some((ev) => ev.severity === 'crit') ? 'crit' : 'warn');
      }
    },
    [optionsRef],
  );

  const notifyDtcCodes = useCallback(
    (codes: string[]) => {
      const dtcEvent = collectDtcAlertEvent({
        codes,
        obdAlertsEnabled: optionsRef.current.obdAlertsEnabled,
        lastAlertAt: lastAlertAtRef.current,
      });
      if (dtcEvent) {
        setObdEvents((prev) => [dtcEvent, ...prev].slice(0, 60));
      }
    },
    [optionsRef],
  );

  const clearDriftAlertCooldowns = useCallback(() => {
    delete lastAlertAtRef.current['drift:voltage'];
    delete lastAlertAtRef.current['drift:coolant'];
  }, []);

  const clearObdEvents = useCallback(() => {
    lastAlertAtRef.current = {};
    setObdEvents([]);
  }, []);

  return {
    obdEvents,
    evaluateThresholdAlerts,
    evaluateDriftAlerts,
    notifyDtcCodes,
    clearDriftAlertCooldowns,
    clearObdEvents,
  };
}
