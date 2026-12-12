import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_TELEMETRY, INITIAL_CAN_STATUS, INITIAL_TPMS_STATUS } from '../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  CustomPidDef,
  ObdAlertEvent,
  ObdDemoScenario,
  ObdDiagnosticsState,
  ObdDriftSample,
  ObdLogEntry,
  ObdThresholdKey,
  SafetySettings,
  TempUnit,
  TpmsBridgeStatus,
} from '../types/launcher';
import {
  convTemp,
  createInitialObdState,
  dtcText,
  Elm327DemoEmulator,
  evalPidFormula,
  evaluateObdMetricLevel,
  extractCustomPidBytes,
  FREEZE_FRAME_PIDS,
  isAllowedObdRawCommand,
  normalizeObdRawCommand,
  OBD_PID_BY_KEY,
  OBD_PIDS,
  obBytes,
  obCode,
  obMsgs,
  parseDtcService,
  parseMilAndReadiness,
  parseObdHexBytes,
  parseVinFromRaw,
  tempUnitLabel,
} from '../utils/obdDiagnostics';
import { analyzeTelemetryDrift, appendDriftSample } from '../utils/obdSmartDiagnostics';
import { playObdAlertBeep } from '../utils/soundAlert';

import type {
  ActiveMediaAppInfo,
  MonoDriveNativeBridge,
  MoonDriveNativeBridge,
  NativeModuleStates,
  NativeModuleStatus,
  NativeObdEventPayload,
} from '../types/nativeBridge';
import {
  awaitNativeOperation,
  getNativeBridge,
  parseBridgePayload,
  sendBridgeCommand,
  subscribeNativeEvent,
} from '../utils/nativeBridge';
import { extractTpmsFromObdPids, parseBleTpmsPayload } from '../utils/tpms';
import { t } from '../utils/i18n';

export type { ActiveMediaAppInfo, MonoDriveNativeBridge, MoonDriveNativeBridge };

interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface BluetoothGattCharacteristicLike {
  startNotifications: () => Promise<unknown>;
  writeValue: (data: BufferSource) => Promise<void>;
  addEventListener: (type: string, listener: (ev: Event) => void) => void;
  removeEventListener: (type: string, listener: (ev: Event) => void) => void;
  value?: DataView;
  properties?: {
    notify?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
}

interface BluetoothGattServerLike {
  connected: boolean;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<{
    getCharacteristics: () => Promise<BluetoothGattCharacteristicLike[]>;
  }>;
}

interface ObdTransport {
  sendCmd: (cmd: string) => Promise<string>;
  close: () => Promise<void> | void;
}

export interface UseVehicleBridgeOptions {
  customPids?: CustomPidDef[];
  tempUnit?: TempUnit;
  thresholds?: SafetySettings['obdThresholds'];
  obdAlertsEnabled?: boolean;
}

function getAlertMeta(): Record<ObdThresholdKey, { pidKey: string; label: string; unit: string }> {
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

function isBluetoothBlockedByPolicy(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
    featurePolicy?: { allowsFeature?: (name: string) => boolean };
  };
  if (typeof doc.permissionsPolicy?.allowsFeature === 'function') {
    return doc.permissionsPolicy.allowsFeature('bluetooth') === false;
  }
  if (typeof doc.featurePolicy?.allowsFeature === 'function') {
    return doc.featurePolicy.allowsFeature('bluetooth') === false;
  }
  return false;
}

function formatBleErrorMessage(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const name = err instanceof Error ? err.name : '';
  if (/permissions policy|feature\s+"bluetooth"|disallowed by permissions policy/i.test(msg)) {
    return t(
      'Доступ к Bluetooth заблокирован политикой встроенного окна (iframe). Откройте приложение в отдельной вкладке браузера (HTTPS) или используйте Android APK.',
    );
  }
  if (
    name === 'NotFoundError' ||
    /User cancelled|cancelled the requestDevice|No device selected/i.test(msg)
  ) {
    return t('Выбор Bluetooth-устройства отменён.');
  }
  if (
    name === 'SecurityError' ||
    /Must be handling a user gesture|Only secure origins/i.test(msg)
  ) {
    return t(
      'Браузер ограничил доступ к Bluetooth в текущем окне. Откройте приложение напрямую по HTTPS или в Android APK.',
    );
  }
  if (/Bluetooth adapter not available|Bluetooth Low Energy not supported|adapter.*unavailable/i.test(msg)) {
    return t('Bluetooth-адаптер на устройстве недоступен или выключен.');
  }
  if (
    name === 'NetworkError' ||
    /GATT Server is disconnected|Connection failed|disconnected/i.test(msg)
  ) {
    return t('Соединение по Bluetooth прервано.');
  }
  if (msg && /[А-Яа-яЁё]/.test(msg)) {
    return msg;
  }
  return fallback;
}

export function useVehicleBridge(options: UseVehicleBridgeOptions = {}) {
  const [telemetry, setTelemetry] = useState<CarTelemetry>(EMPTY_TELEMETRY);
  const [canStatus, setCanStatus] = useState<CanBusStatus>(INITIAL_CAN_STATUS);
  const [tpmsStatus, setTpmsStatus] = useState<TpmsBridgeStatus>(INITIAL_TPMS_STATUS);
  const [obdState, setObdState] = useState<ObdDiagnosticsState>(() => createInitialObdState());
  const [obdEvents, setObdEvents] = useState<ObdAlertEvent[]>([]);
  const [demoScenario, setDemoScenarioState] = useState<ObdDemoScenario>('normal');

  const optionsRef = useRef<UseVehicleBridgeOptions>(options);
  optionsRef.current = options;
  const canStatusRef = useRef<CanBusStatus>(INITIAL_CAN_STATUS);
  canStatusRef.current = canStatus;
  const tpmsStatusRef = useRef<TpmsBridgeStatus>(INITIAL_TPMS_STATUS);
  tpmsStatusRef.current = tpmsStatus;

  const wsRef = useRef<WebSocket | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pollEpochRef = useRef<number>(0);
  const pollInFlightRef = useRef<boolean>(false);
  const transportRef = useRef<ObdTransport | null>(null);
  const bleTpmsCloseRef = useRef<(() => void) | null>(null);
  const demoActiveRef = useRef<boolean>(false);
  const demoEmuRef = useRef<Elm327DemoEmulator>(new Elm327DemoEmulator());
  const lastAlertAtRef = useRef<Record<string, { at: number; severity: 'warn' | 'crit' }>>({});
  const obdValuesRef = useRef<Record<string, number | null>>({});
  const obdHistoryRef = useRef<Record<string, number[]>>({});
  const obdDriftHistoryRef = useRef<Record<string, ObdDriftSample[]>>({});
  const tripTrackerRef = useRef<{
    startMs: number | null;
    speedSum: number;
    samples: number;
    lastTickMs: number | null;
    lastMafGs: number | null;
    lastConsL100: number | null;
  }>({
    startMs: null,
    speedSum: 0,
    samples: 0,
    lastTickMs: null,
    lastMafGs: null,
    lastConsL100: null,
  });

  const stopPollTimer = useCallback(() => {
    pollEpochRef.current += 1;
    pollInFlightRef.current = false;
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const appendLog = useCallback((kind: ObdLogEntry['kind'], msg: string, src: ObdLogEntry['src'] = 'app') => {
    setObdState((prev) => {
      const nextLog = [...prev.log, { t: Date.now(), kind, src, msg }].slice(-250);
      const counters = { ...prev.counters };
      if (kind === 'tx') counters.tx += 1;
      else if (kind === 'rx') counters.rx += 1;
      else if (kind === 'err') counters.timeouts += 1;
      return {
        ...prev,
        log: nextLog,
        counters,
      };
    });
  }, []);

  const evaluateThresholdAlerts = useCallback((samples: Record<string, number | null>) => {
    const { thresholds, obdAlertsEnabled } = optionsRef.current;
    if (!obdAlertsEnabled || !thresholds) return;

    const nowMs = Date.now();
    const newEvents: ObdAlertEvent[] = [];

    const alertMeta = getAlertMeta();
    (Object.keys(alertMeta) as ObdThresholdKey[]).forEach((tKey) => {
      const meta = alertMeta[tKey];
      const val = samples[meta.pidKey];
      const lvl = evaluateObdMetricLevel(tKey, val, thresholds, true);
      if (lvl === 'ok' || val === null || val === undefined) return;
      const sev: 'warn' | 'crit' = lvl === 'bad' ? 'crit' : 'warn';
      const prevAlert = lastAlertAtRef.current[tKey];
      if (!prevAlert || nowMs - prevAlert.at > 45_000 || (prevAlert.severity === 'warn' && sev === 'crit')) {
        lastAlertAtRef.current[tKey] = { at: nowMs, severity: sev };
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
      const prevOilp = lastAlertAtRef.current.oilp;
      if (!prevOilp || nowMs - prevOilp.at > 45_000) {
        lastAlertAtRef.current.oilp = { at: nowMs, severity: 'crit' };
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

    if (newEvents.length > 0) {
      setObdEvents((prev) => [...newEvents, ...prev].slice(0, 60));
      playObdAlertBeep(newEvents.some((ev) => ev.severity === 'crit') ? 'crit' : 'warn');
    }
  }, []);

  const evaluateDriftAlerts = useCallback(
    (
      values: Record<string, number | null>,
      history: Record<string, number[]>,
      driftHistory: Record<string, ObdDriftSample[]>,
    ) => {
      const { thresholds, obdAlertsEnabled, tempUnit } = optionsRef.current;
      if (!obdAlertsEnabled) return;

      const report = analyzeTelemetryDrift({
        values,
        history,
        driftHistory,
        thresholds,
        alertsEnabled: true,
        tempUnit,
      });

      if (report.activeFindings.length === 0) return;

      const nowMs = Date.now();
      const newEvents: ObdAlertEvent[] = [];

      for (const finding of report.activeFindings) {
        const alertKey = `drift:${finding.channel}`;
        const prevAlert = lastAlertAtRef.current[alertKey];
        if (!prevAlert || nowMs - prevAlert.at > 90_000 || (prevAlert.severity === 'warn' && finding.severity === 'crit')) {
          lastAlertAtRef.current[alertKey] = { at: nowMs, severity: finding.severity };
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

      if (newEvents.length > 0) {
        setObdEvents((prev) => [...newEvents, ...prev].slice(0, 60));
        playObdAlertBeep(newEvents.some((ev) => ev.severity === 'crit') ? 'crit' : 'warn');
      }
    },
    [],
  );

  const recordSamples = useCallback(
    (samples: Record<string, number | null>) => {
      if (typeof samples.maf === 'number' && Number.isFinite(samples.maf)) {
        tripTrackerRef.current.lastMafGs = samples.maf;
      }
      if (typeof samples.cons === 'number' && Number.isFinite(samples.cons)) {
        tripTrackerRef.current.lastConsL100 = samples.cons;
      }

      const nowMs = Date.now();
      const minIntervalMs = demoActiveRef.current ? 1200 : 5000;
      const DRIFT_KEYS = new Set(['volt', 'tmp', 'oil', 'ltft', 'oilp']);

      const nextValues = { ...obdValuesRef.current };
      const nextHistory = { ...obdHistoryRef.current };
      const nextDriftHistory = { ...obdDriftHistoryRef.current };

      for (const [k, rawVal] of Object.entries(samples)) {
        nextValues[k] = rawVal;
        if (rawVal !== null && Number.isFinite(rawVal)) {
          nextHistory[k] = [...(nextHistory[k] ?? []), rawVal].slice(-60);
          if (DRIFT_KEYS.has(k)) {
            nextDriftHistory[k] = appendDriftSample(nextDriftHistory, k, rawVal, nowMs, minIntervalMs);
          }
        }
      }

      obdValuesRef.current = nextValues;
      obdHistoryRef.current = nextHistory;
      obdDriftHistoryRef.current = nextDriftHistory;

      setObdState((prev) => {
        const nextMinMax = { ...prev.minMax };
        for (const [k, rawVal] of Object.entries(samples)) {
          if (rawVal !== null && Number.isFinite(rawVal)) {
            const curMM = nextMinMax[k];
            nextMinMax[k] = curMM
              ? { min: Math.min(curMM.min, rawVal), max: Math.max(curMM.max, rawVal) }
              : { min: rawVal, max: rawVal };
          }
        }

        return {
          ...prev,
          values: nextValues,
          history: nextHistory,
          driftHistory: nextDriftHistory,
          minMax: nextMinMax,
        };
      });

      evaluateThresholdAlerts(samples);
      evaluateDriftAlerts(nextValues, nextHistory, nextDriftHistory);
    },
    [evaluateDriftAlerts, evaluateThresholdAlerts],
  );

  const mergeTelemetry = useCallback(
    (patch: Partial<CarTelemetry>, opts?: { skipObdSync?: boolean }) => {
      setTelemetry((prev) => {
        const next: CarTelemetry = {
          ...prev,
          ...patch,
          tiresBar: patch.tiresBar
            ? {
                fl: { ...prev.tiresBar.fl, ...patch.tiresBar.fl },
                fr: { ...prev.tiresBar.fr, ...patch.tiresBar.fr },
                rl: { ...prev.tiresBar.rl, ...patch.tiresBar.rl },
                rr: { ...prev.tiresBar.rr, ...patch.tiresBar.rr },
              }
            : prev.tiresBar,
        };

        if (typeof patch.speedKmh === 'number' && patch.tripKm === undefined) {
          const nowMs = Date.now();
          const tracker = tripTrackerRef.current;
          if (tracker.startMs === null && patch.speedKmh > 0) {
            tracker.startMs = nowMs;
          }
          const dtSec =
            tracker.lastTickMs !== null && nowMs > tracker.lastTickMs
              ? Math.min(30, (nowMs - tracker.lastTickMs) / 1000)
              : 0;
          const dtHours = dtSec / 3600;
          const distDelta = patch.speedKmh > 0 && dtHours > 0 ? patch.speedKmh * dtHours : 0;

          if (tracker.lastTickMs !== null && patch.speedKmh > 0) {
            next.tripKm = Number(((prev.tripKm ?? 0) + distDelta).toFixed(2));
          } else if (prev.tripKm === null) {
            next.tripKm = 0;
          }

          if (patch.tripFuelLiters === undefined) {
            let fuelDeltaL = 0;
            if (dtSec > 0) {
              if (typeof tracker.lastMafGs === 'number' && tracker.lastMafGs > 0) {
                fuelDeltaL = (tracker.lastMafGs / (14.7 * 745)) * dtSec;
              } else if (typeof tracker.lastConsL100 === 'number' && tracker.lastConsL100 > 0 && distDelta > 0) {
                fuelDeltaL = (distDelta * tracker.lastConsL100) / 100;
              }
            }
            if (fuelDeltaL > 0) {
              next.tripFuelLiters = Number(((prev.tripFuelLiters ?? 0) + fuelDeltaL).toFixed(4));
            } else if (prev.tripFuelLiters === null) {
              next.tripFuelLiters = 0;
            }
          }

          if (patch.speedKmh > 0) {
            tracker.speedSum += patch.speedKmh;
            tracker.samples += 1;
            next.avgSpeedKmh = Math.round(tracker.speedSum / tracker.samples);
          }
          if (tracker.startMs !== null) {
            next.driveMinutes = Math.floor((nowMs - tracker.startMs) / 60_000);
          }
          tracker.lastTickMs = nowMs;
        }

        return next;
      });

      const bridgeSamples: Record<string, number | null> = {};
      if (typeof patch.coolantTempC === 'number' && Number.isFinite(patch.coolantTempC)) {
        bridgeSamples.tmp = patch.coolantTempC;
      }
      if (typeof patch.voltage12v === 'number' && Number.isFinite(patch.voltage12v)) {
        bridgeSamples.volt = patch.voltage12v;
      }
      if (typeof patch.rpm === 'number' && Number.isFinite(patch.rpm)) {
        bridgeSamples.rpm = patch.rpm;
      }
      if (typeof patch.fuelLevelPct === 'number' && Number.isFinite(patch.fuelLevelPct)) {
        bridgeSamples.fuel = patch.fuelLevelPct;
      }
      if (Object.keys(bridgeSamples).length > 0) {
        if (!opts?.skipObdSync && !demoActiveRef.current && !transportRef.current) {
          recordSamples(bridgeSamples);
        } else {
          evaluateThresholdAlerts(bridgeSamples);
        }
      }

      setCanStatus((prev) => ({
        ...prev,
        lastFrameAt: Date.now(),
      }));

      if (patch.tiresBar) {
        const hasValidTire = (['fl', 'fr', 'rl', 'rr'] as const).some((k) => {
          const val = patch.tiresBar?.[k]?.bar;
          return typeof val === 'number' && Number.isFinite(val) && val > 0;
        });
        if (hasValidTire) {
          setTpmsStatus((prev) => ({
            ...prev,
            connected: true,
            source:
              prev.source === 'ble-tpms' || prev.source === 'android-bt-tpms'
                ? prev.source
                : 'obd-can',
            lastFrameAt: Date.now(),
            error: null,
          }));
        }
      }
    },
    [evaluateThresholdAlerts, recordSamples],
  );

  const execObdCommand = useCallback(
    async (cmd: string, src: ObdLogEntry['src'] = 'app'): Promise<string> => {
      const cleanCmd = cmd.trim().toUpperCase();
      if (!cleanCmd) return '';
      appendLog('tx', cleanCmd, src);

      try {
        let raw = '';
        const nativeBridge = getNativeBridge();
        if (demoActiveRef.current) {
          raw = demoEmuRef.current.execCommand(cleanCmd);
        } else if (transportRef.current) {
          raw = await transportRef.current.sendCmd(cleanCmd);
        } else if (nativeBridge?.sendObdRawAsync) {
          const opRes = await awaitNativeOperation(
            (reqId) => nativeBridge.sendObdRawAsync!(cleanCmd, reqId),
            4_000,
          );
          raw =
            opRes.status === 'success' && typeof opRes.response === 'string'
              ? opRes.response
              : opRes.code === 'OBD_TIMEOUT'
                ? 'TIMEOUT'
                : opRes.status === 'rejected'
                  ? 'REJECTED'
                  : opRes.status === 'unavailable'
                    ? 'NOT_CONNECTED'
                    : 'ERROR';
        } else if (nativeBridge?.sendObdRaw) {
          const nativeRes = await nativeBridge.sendObdRaw(cleanCmd);
          raw = typeof nativeRes === 'string' ? nativeRes : '';
        } else {
          appendLog('err', t('Адаптер OBD-II не подключён'), src);
          return '';
        }

        const formatted = raw.replace(/>/g, '').trim() || 'OK';
        if (/TIMEOUT|ERROR|REJECTED/i.test(formatted)) {
          appendLog('err', formatted, src);
        } else {
          appendLog('rx', formatted, src);
        }
        return raw;
      } catch (err) {
        const msg = err instanceof Error ? err.message : t('Ошибка обмена OBD-II');
        appendLog('err', msg, src);
        return '';
      }
    },
    [appendLog],
  );

  const disconnectCan = useCallback(async () => {
    stopPollTimer();
    demoActiveRef.current = false;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore WS close errors
      }
      wsRef.current = null;
    }

    if (transportRef.current) {
      try {
        await transportRef.current.close();
      } catch {
        // Ignore transport close errors
      }
      transportRef.current = null;
    }

    try {
      getNativeBridge()?.disconnectObd?.();
    } catch {
      // Ignore native bridge disconnect errors
    }

    tripTrackerRef.current = {
      startMs: null,
      speedSum: 0,
      samples: 0,
      lastTickMs: null,
      lastMafGs: null,
      lastConsL100: null,
    };
    setCanStatus(INITIAL_CAN_STATUS);
    const keepBtTpms =
      tpmsStatusRef.current.connected &&
      (tpmsStatusRef.current.source === 'ble-tpms' ||
        tpmsStatusRef.current.source === 'android-bt-tpms');
    setTelemetry((prev) =>
      keepBtTpms
        ? { ...EMPTY_TELEMETRY, tiresBar: prev.tiresBar }
        : EMPTY_TELEMETRY,
    );
    if (!keepBtTpms) {
      setTpmsStatus(INITIAL_TPMS_STATUS);
    }
    obdValuesRef.current = {};
    obdHistoryRef.current = {};
    obdDriftHistoryRef.current = {};
    setDemoScenarioState('normal');
    setObdState((prev) => ({
      ...createInitialObdState(),
      showPoll: prev.showPoll,
    }));
  }, [stopPollTimer]);

  const readFreezeFrame = useCallback(async () => {
    const bridge = getNativeBridge();
    const hasNativeObd = Boolean(bridge?.sendObdRawAsync || bridge?.sendObdRaw);
    if (!demoActiveRef.current && !transportRef.current && !hasNativeObd) return;
    setObdState((prev) => ({ ...prev, ffBusy: true }));
    try {
      const raw02 = await execObdCommand('020200', 'app');
      const clean02 = raw02.replace(/>/g, '').trim();
      if (!clean02 || /TIMEOUT|ERROR|UNABLE|NOT_CONNECTED/i.test(clean02)) {
        setObdState((prev) => ({ ...prev, ffBusy: false }));
        return;
      }
      const m02 = obMsgs(raw02).find((x) => x.startsWith('4202') && x.length >= 10);
      if (!m02) {
        setObdState((prev) => ({ ...prev, ff: { none: true }, ffBusy: false }));
        return;
      }
      const code = obCode(m02.slice(6, 10));
      const vals: Array<[string, string]> = [];
      const tu = optionsRef.current.tempUnit ?? 'c';

      for (const [pid, label, unit, fn, dec, isTemp] of FREEZE_FRAME_PIDS) {
        const raw = await execObdCommand(`02${pid}00`, 'app');
        const msg = obMsgs(raw).find((x) => x.startsWith(`42${pid}`) && x.length >= 8);
        if (!msg) continue;
        const bytes = obBytes(msg.slice(6));
        if (!bytes.length) continue;
        const rawVal = fn(bytes);
        if (!Number.isFinite(rawVal)) continue;
        const displayVal = isTemp ? convTemp(rawVal, tu) : rawVal;
        const displayUnit = isTemp ? tempUnitLabel(tu) : unit ? t(unit) : '';
        vals.push([t(label), displayUnit ? `${displayVal.toFixed(dec)} ${displayUnit}` : displayVal.toFixed(dec)]);
      }

      setObdState((prev) => ({
        ...prev,
        ff: { code, vals },
        ffBusy: false,
      }));
    } catch {
      setObdState((prev) => ({ ...prev, ffBusy: false }));
    }
  }, [execObdCommand]);

  const readDtc = useCallback(async () => {
    const bridge = getNativeBridge();
    const hasNativeObd = Boolean(bridge?.sendObdRawAsync || bridge?.sendObdRaw);
    if (!demoActiveRef.current && !transportRef.current && !hasNativeObd) return;
    setObdState((prev) => ({ ...prev, dtcBusy: true }));
    try {
      const raw0101 = await execObdCommand('0101', 'app');
      const raw03 = await execObdCommand('03', 'app');
      const raw07 = await execObdCommand('07', 'app');
      const raw0A = await execObdCommand('0A', 'app');

      const hasValidResponse = [raw0101, raw03, raw07, raw0A].some((r) => {
        const clean = r.replace(/>/g, '').trim();
        return Boolean(clean) && !/^(TIMEOUT|ERROR|UNABLE|NOT_CONNECTED)$/i.test(clean);
      });
      if (!hasValidResponse) {
        setObdState((prev) => ({ ...prev, dtcBusy: false }));
        return;
      }

      const parsedMil = parseMilAndReadiness(raw0101);
      const isCan =
        demoActiveRef.current || /CAN|15765/i.test(canStatusRef.current.protocol ?? '')
          ? true
          : null;
      const st = parseDtcService(raw03, '43', isCan);
      const pe = parseDtcService(raw07, '47', isCan);
      const pm = parseDtcService(raw0A, '4A', isCan);
      const allCodes = Array.from(new Set([...st, ...pe, ...pm]));

      setObdState((prev) => ({
        ...prev,
        mil: parsedMil?.mil ?? prev.mil,
        readiness: parsedMil?.readiness ?? prev.readiness,
        dtc: { st, pe, pm, at: Date.now() },
        dtcBusy: false,
      }));

      setCanStatus((prev) => ({
        ...prev,
        dtcCodes: allCodes,
        dtcCount: allCodes.length,
        lastFrameAt: Date.now(),
      }));

      if (allCodes.length > 0 && optionsRef.current.obdAlertsEnabled) {
        const nowMs = Date.now();
        const prevDtcAlert = lastAlertAtRef.current.dtc;
        if (!prevDtcAlert || nowMs - prevDtcAlert.at > 45_000) {
          lastAlertAtRef.current.dtc = { at: nowMs, severity: 'warn' };
          setObdEvents((prev) =>
            [
              {
                id: `dtc-${nowMs}`,
                at: nowMs,
                severity: 'warn' as const,
                metricKey: 'dtc' as const,
                title: t('Найдены ошибки ЭБУ ({})', allCodes.length),
                detail: allCodes.map((c) => `${c}: ${dtcText(c)}`).join(' · '),
              },
              ...prev,
            ].slice(0, 60),
          );
        }
      }

      if (st.length > 0) {
        void readFreezeFrame();
      } else {
        setObdState((prev) => ({ ...prev, ff: { none: true } }));
      }
    } catch {
      setObdState((prev) => ({ ...prev, dtcBusy: false }));
    }
  }, [execObdCommand, readFreezeFrame]);

  const clearDtc = useCallback(async () => {
    const bridge = getNativeBridge();
    const hasNativeObd = Boolean(bridge?.sendObdRawAsync || bridge?.sendObdRaw);
    if (!demoActiveRef.current && !transportRef.current && !hasNativeObd) return;
    setObdState((prev) => ({ ...prev, dtcBusy: true }));
    try {
      const raw04 = await execObdCommand('04', 'app');
      const clean04 = raw04.replace(/>/g, '').trim();
      if (!clean04 || /TIMEOUT|ERROR|UNABLE|FAIL|NOT_CONNECTED/i.test(clean04)) {
        appendLog('err', t('Команда сброса DTC отклонена или адаптер не подключён'), 'app');
        setObdState((prev) => ({ ...prev, dtcBusy: false }));
        return;
      }
      appendLog('mark', t('Ошибки ЭБУ (DTC) и Check Engine сброшены'), 'app');
      setObdState((prev) => ({
        ...prev,
        dtc: { st: [], pe: [], pm: [], at: Date.now() },
        mil: { on: false, n: 0 },
        ff: { none: true },
        dtcBusy: false,
      }));
      setCanStatus((prev) => ({
        ...prev,
        dtcCodes: [],
        dtcCount: 0,
        lastFrameAt: Date.now(),
      }));
    } catch {
      setObdState((prev) => ({ ...prev, dtcBusy: false }));
    }
  }, [appendLog, execObdCommand]);

  const sendRawObdCommand = useCallback(
    async (cmd: string): Promise<string> => {
      const trimmed = cmd.trim();
      if (!trimmed) return '';
      const clean = normalizeObdRawCommand(trimmed);
      if (!clean || !isAllowedObdRawCommand(clean)) {
        appendLog('tx', trimmed.replace(/[\r\n]+/g, ' ').toUpperCase(), 'app');
        appendLog(
          'err',
          t('Команда отклонена allowlist (разрешены безопасные AT и режимы 01–04, 07, 09, 0A, 21, 22)'),
          'app',
        );
        return 'REJECTED';
      }
      const res = await execObdCommand(clean, 'app');
      if (clean === '04') {
        setObdState((prev) => ({
          ...prev,
          dtc: { st: [], pe: [], pm: [], at: Date.now() },
          mil: { on: false, n: 0 },
          ff: { none: true },
        }));
        setCanStatus((prev) => ({
          ...prev,
          dtcCodes: [],
          dtcCount: 0,
        }));
      } else if (clean === '0902') {
        const vin = parseVinFromRaw(res);
        if (vin) setObdState((prev) => ({ ...prev, vin }));
      } else if (clean === '0101') {
        const parsed = parseMilAndReadiness(res);
        if (parsed) setObdState((prev) => ({ ...prev, mil: parsed.mil, readiness: parsed.readiness }));
      }
      return res;
    },
    [appendLog, execObdCommand],
  );

  const setDemoScenario = useCallback((next: ObdDemoScenario) => {
    demoEmuRef.current.setScenario(next);
    setDemoScenarioState(next);
    if (next === 'normal') {
      obdDriftHistoryRef.current = {};
      setObdState((prev) => ({ ...prev, driftHistory: {} }));
    } else {
      delete lastAlertAtRef.current['drift:voltage'];
      delete lastAlertAtRef.current['drift:coolant'];
      const nowMs = Date.now();
      if (next === 'voltage-drop') {
        const baseSeed: ObdDriftSample[] = [
          { t: nowMs - 4000, v: 14.1 },
          { t: nowMs - 2000, v: 14.1 },
        ];
        obdDriftHistoryRef.current = {
          ...obdDriftHistoryRef.current,
          volt: baseSeed,
        };
      } else if (next === 'coolant-rise') {
        const baseSeed: ObdDriftSample[] = [
          { t: nowMs - 4000, v: 90 },
          { t: nowMs - 2000, v: 91 },
        ];
        obdDriftHistoryRef.current = {
          ...obdDriftHistoryRef.current,
          tmp: baseSeed,
        };
      }
      setObdState((prev) => ({
        ...prev,
        driftHistory: { ...obdDriftHistoryRef.current },
      }));
    }
  }, []);

  // Start interactive ELM327 Demo Emulator
  const startDemoObd = useCallback(async () => {
    await disconnectCan();
    demoEmuRef.current.reset();
    setDemoScenarioState('normal');
    demoActiveRef.current = true;

    setCanStatus({
      connected: true,
      source: 'demo-emu',
      adapterName: t('Демо ELM327 v1.5 (CAN)'),
      protocol: 'ISO 15765-4 (CAN 11/500)',
      baudRate: 500000,
      dtcCount: 2,
      dtcCodes: ['P0300', 'P0171'],
      lastFrameAt: Date.now(),
      error: null,
    });

    setObdState((prev) => ({
      ...createInitialObdState(),
      demo: true,
      showPoll: prev.showPoll,
    }));

    appendLog('mark', t('Запущен демо-эмулятор ELM327 v1.5 (CAN 11/500)'), 'app');
    await execObdCommand('ATZ', 'app');
    await execObdCommand('ATDP', 'app');
    const vinRaw = await execObdCommand('0902', 'app');
    const vin = parseVinFromRaw(vinRaw) || 'WVWZZZ1KZAM693913';
    const raw0101 = await execObdCommand('0101', 'app');
    const milReady = parseMilAndReadiness(raw0101);

    setObdState((prev) => ({
      ...prev,
      demo: true,
      vin,
      mil: milReady?.mil ?? { on: true, n: 2 },
      readiness: milReady?.readiness ?? null,
    }));

    await readDtc();

    stopPollTimer();
    const demoEpoch = pollEpochRef.current;

    const tickDemo = async () => {
      if (!demoActiveRef.current || pollEpochRef.current !== demoEpoch || pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const v = demoEmuRef.current.sampleValues();
        const samples: Record<string, number | null> = {
          spd: v.spd,
          rpm: v.rpm,
          tmp: v.tmp,
          volt: v.volt,
          load: v.load,
          thr: v.thr,
          ped: v.ped,
          iat: v.iat,
          map: v.map,
          maf: v.maf,
          stft: v.stft,
          ltft: v.ltft,
          adv: v.adv,
          o2a: v.o2a,
          o2b: v.o2b,
          cat: v.cat,
          baro: v.baro,
          fuel: v.fuel,
          out: v.out,
          oil: v.oil,
          oilp: v.oilp,
          rt: v.rt,
          odo: v.odo,
          cons: v.cons,
        };

        const customList = optionsRef.current.customPids ?? [];
        for (const cp of customList) {
          if (!cp.enabled) continue;
          const cleanCmd = cp.cmd.replace(/\s+/g, '').toUpperCase();
          const resp = demoEmuRef.current.execCommand(cleanCmd);
          const bytes = extractCustomPidBytes(resp, cleanCmd);
          if (bytes && bytes.length > 0) {
            const val = evalPidFormula(cp.formula, bytes);
            samples[`custom:${cp.id}`] = val;
          }
        }

        if (!demoActiveRef.current || pollEpochRef.current !== demoEpoch) return;

        // Log background poll frames
        appendLog('tx', '010D / 010C / 0105 / ATRV', 'poll');
        appendLog(
          'rx',
          `41 0D ${`0${v.spd.toString(16)}`.slice(-2).toUpperCase()} · ${v.rpm} rpm · ${v.tmp}°C · ${v.volt.toFixed(1)}V`,
          'poll',
        );

        recordSamples(samples);
        mergeTelemetry(demoEmuRef.current.toTelemetryPatch(v), { skipObdSync: true });
      } finally {
        pollInFlightRef.current = false;
      }
    };

    void tickDemo();
    pollTimerRef.current = window.setInterval(() => {
      void tickDemo();
    }, 800);
  }, [appendLog, disconnectCan, execObdCommand, mergeTelemetry, readDtc, recordSamples, stopPollTimer]);

  const toggleDemoObd = useCallback(async () => {
    if (demoActiveRef.current || canStatusRef.current.source === 'demo-emu') {
      await disconnectCan();
    } else {
      await startDemoObd();
    }
  }, [disconnectCan, startDemoObd]);

  // Listen for Android Head-Unit Native Bridge or CustomEvents (with per-module status checks)
  useEffect(() => {
    const bridge = getNativeBridge();
    if (bridge) {
      const modStates = parseBridgePayload<NativeModuleStates>(bridge.getModuleStates?.());
      const obdModule =
        parseBridgePayload<NativeModuleStatus>(bridge.getObdStatus?.()) ?? modStates?.obd ?? null;
      const canModule =
        parseBridgePayload<NativeModuleStatus>(bridge.getCanStatus?.()) ?? modStates?.can ?? null;
      const activeModule = obdModule?.connected
        ? obdModule
        : canModule?.connected
          ? canModule
          : obdModule ?? canModule;

      const initialTelemetry = parseBridgePayload<Partial<CarTelemetry> & { connected?: boolean }>(
        bridge.getTelemetry?.(),
      );
      const telemetryConfirmedConnected =
        initialTelemetry?.connected === true || modStates?.telemetry?.connected === true;

      if (activeModule?.connected) {
        setCanStatus({
          connected: true,
          source: activeModule.source ?? 'android-bridge',
          adapterName: activeModule.adapterName ?? 'Android Bridge',
          protocol: activeModule.protocol ?? null,
          baudRate: activeModule.baudRate ?? null,
          dtcCount: activeModule.dtcCodes ? activeModule.dtcCodes.length : null,
          dtcCodes: activeModule.dtcCodes ?? [],
          lastFrameAt: Date.now(),
          error: activeModule.error ?? null,
        });
        if (activeModule.vin) {
          setObdState((prev) => ({ ...prev, demo: false, vin: activeModule.vin ?? prev.vin }));
        }
      } else if (telemetryConfirmedConnected) {
        setCanStatus({
          connected: true,
          source: 'android-bridge',
          adapterName: 'Android Telemetry',
          protocol: null,
          baudRate: null,
          dtcCount: null,
          dtcCodes: [],
          lastFrameAt: Date.now(),
          error: null,
        });
      } else {
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          connected: false,
          source: 'disconnected',
          adapterName: activeModule?.adapterName ?? null,
          protocol: activeModule?.protocol ?? null,
          error: activeModule?.error ?? null,
        });
      }

      if (initialTelemetry && Object.keys(initialTelemetry).length > 0) {
        mergeTelemetry(initialTelemetry);
      }
    }

    const handleNativeEvent = (ev: Event) => {
      if (demoActiveRef.current) return;
      const customEv = ev as CustomEvent<
        Partial<CarTelemetry> & {
          connected?: boolean;
          source?: CanBusStatus['source'];
          adapterName?: string;
          dtcCodes?: string[];
          protocol?: string;
          error?: string | null;
        }
      >;
      if (!customEv.detail || typeof customEv.detail !== 'object') return;
      const isCanEvent = ev.type.endsWith(':can');
      const isConnected = customEv.detail.connected !== false;

      if (
        !isConnected &&
        (canStatusRef.current.source === 'obd-serial' ||
          canStatusRef.current.source === 'obd-ble' ||
          canStatusRef.current.source === 'obd-wifi' ||
          canStatusRef.current.source === 'can-ws')
      ) {
        return;
      }

      mergeTelemetry(customEv.detail);
      setCanStatus((prev) => {
        if (prev.source === 'demo-emu') return prev;
        if (
          !isConnected &&
          (prev.source === 'obd-serial' ||
            prev.source === 'obd-ble' ||
            prev.source === 'obd-wifi' ||
            prev.source === 'can-ws')
        ) {
          return prev;
        }
        return {
          ...prev,
          connected: isConnected,
          source: isConnected
            ? customEv.detail.source ?? (prev.source === 'disconnected' ? 'android-bridge' : prev.source)
            : 'disconnected',
          adapterName:
            customEv.detail.adapterName ??
            prev.adapterName ??
            (isConnected ? (isCanEvent ? 'Android CAN' : 'Android Telemetry') : null),
          protocol:
            customEv.detail.protocol ??
            prev.protocol ??
            (isConnected && isCanEvent ? 'CAN-Bus' : null),
          dtcCodes: customEv.detail.dtcCodes ?? prev.dtcCodes,
          dtcCount: customEv.detail.dtcCodes ? customEv.detail.dtcCodes.length : prev.dtcCount,
          lastFrameAt: isConnected ? Date.now() : prev.lastFrameAt,
          error: customEv.detail.error !== undefined ? customEv.detail.error : null,
        };
      });
    };

    const handleNativeObdEvent = (ev: Event) => {
      if (demoActiveRef.current) return;
      const detail = (ev as CustomEvent<NativeObdEventPayload>).detail;
      if (!detail || typeof detail !== 'object') return;

      if (detail.tx) appendLog('tx', detail.tx, 'poll');
      if (detail.rx) appendLog('rx', detail.rx, 'poll');
      if (detail.err) appendLog('err', detail.err, 'app');
      if (detail.vin) setObdState((prev) => ({ ...prev, demo: false, vin: detail.vin! }));

      if (detail.pids && Object.keys(detail.pids).length > 0) {
        recordSamples(detail.pids);
      }

      const telemetryPatch: Partial<CarTelemetry> = { ...(detail.telemetry ?? {}) };
      if (detail.pids) {
        if (typeof detail.pids.spd === 'number') telemetryPatch.speedKmh = detail.pids.spd;
        if (typeof detail.pids.rpm === 'number') telemetryPatch.rpm = Math.round(detail.pids.rpm);
        if (typeof detail.pids.tmp === 'number') telemetryPatch.coolantTempC = Math.round(detail.pids.tmp);
        if (typeof detail.pids.volt === 'number') telemetryPatch.voltage12v = detail.pids.volt;
        if (typeof detail.pids.out === 'number') telemetryPatch.outsideTempC = Math.round(detail.pids.out);
        if (typeof detail.pids.odo === 'number') telemetryPatch.odometerKm = Math.round(detail.pids.odo);
        if (typeof detail.pids.fuel === 'number') telemetryPatch.fuelLevelPct = Math.round(detail.pids.fuel);
        const extractedTires = extractTpmsFromObdPids(detail.pids);
        if (extractedTires) {
          telemetryPatch.tiresBar = {
            ...(telemetryPatch.tiresBar ?? {}),
            ...extractedTires,
          } as CarTelemetry['tiresBar'];
        }
      }
      if (Object.keys(telemetryPatch).length > 0) {
        mergeTelemetry(telemetryPatch, {
          skipObdSync: Boolean(detail.pids && Object.keys(detail.pids).length > 0),
        });
      }

      const hasPayloadSignal =
        Boolean(detail.pids && Object.keys(detail.pids).length > 0) ||
        Boolean(detail.telemetry && Object.keys(detail.telemetry).length > 0);

      setCanStatus((prev) => {
        if (prev.source === 'demo-emu') return prev;
        const nextConnected =
          typeof detail.connected === 'boolean'
            ? detail.connected
            : hasPayloadSignal
              ? true
              : prev.connected;
        return {
          ...prev,
          connected: nextConnected,
          source: nextConnected
            ? detail.source ?? (prev.source === 'disconnected' ? 'android-bridge' : prev.source)
            : 'disconnected',
          adapterName: detail.adapterName ?? prev.adapterName ?? (nextConnected ? 'ELM327 Android' : null),
          protocol: detail.protocol ?? prev.protocol ?? (nextConnected ? 'OBD-II Auto' : null),
          baudRate: detail.baudRate ?? prev.baudRate,
          dtcCodes: detail.dtcCodes ?? prev.dtcCodes,
          dtcCount: detail.dtcCodes ? detail.dtcCodes.length : prev.dtcCount,
          lastFrameAt: nextConnected ? Date.now() : prev.lastFrameAt,
          error: detail.error !== undefined ? detail.error : null,
        };
      });
    };

    const handleNativeTpmsEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        connected?: boolean;
        source?: TpmsBridgeStatus['source'];
        deviceName?: string | null;
        tiresBar?: Partial<CarTelemetry['tiresBar']>;
        error?: string | null;
      }>).detail;
      if (!detail || typeof detail !== 'object') return;
      const isConnected = detail.connected !== false;
      if (detail.tiresBar) {
        mergeTelemetry({ tiresBar: detail.tiresBar as CarTelemetry['tiresBar'] });
      }
      setTpmsStatus((prev) => ({
        connected: isConnected,
        source: isConnected ? (detail.source ?? 'android-bt-tpms') : 'none',
        deviceName: detail.deviceName !== undefined ? detail.deviceName : prev.deviceName,
        lastFrameAt: isConnected ? Date.now() : prev.lastFrameAt,
        error: detail.error !== undefined ? detail.error : null,
      }));
    };

    const handleNativeMcuEvent = (ev: Event) => {
      if (demoActiveRef.current) return;
      const detail = (ev as CustomEvent<{
        headlightsOn?: boolean | null;
        voltage12v?: number | null;
        outsideTempC?: number | null;
      }>).detail;
      if (!detail || typeof detail !== 'object') return;
      const patch: Partial<CarTelemetry> = {};
      if (typeof detail.headlightsOn === 'boolean') {
        patch.headlightsOn = detail.headlightsOn;
      }
      if (!canStatusRef.current.connected) {
        if (typeof detail.voltage12v === 'number' && Number.isFinite(detail.voltage12v)) {
          patch.voltage12v = detail.voltage12v;
        }
        if (typeof detail.outsideTempC === 'number' && Number.isFinite(detail.outsideTempC)) {
          patch.outsideTempC = detail.outsideTempC;
        }
      }
      if (Object.keys(patch).length > 0) {
        mergeTelemetry(patch);
      }
    };

    const unsubTelemetry = subscribeNativeEvent('telemetry', handleNativeEvent);
    const unsubCan = subscribeNativeEvent('can', handleNativeEvent);
    const unsubObd = subscribeNativeEvent('obd', handleNativeObdEvent);
    const unsubTpms = subscribeNativeEvent('tpms', handleNativeTpmsEvent);
    const unsubMcu = subscribeNativeEvent('mcu', handleNativeMcuEvent);
    return () => {
      unsubTelemetry();
      unsubCan();
      unsubObd();
      unsubTpms();
      unsubMcu();
    };
  }, [appendLog, mergeTelemetry, recordSamples]);

  // Connect via WebSocket CAN-Bus Gateway
  const connectWsCan = useCallback(
    (url: string) => {
      void disconnectCan();
      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          connected: false,
          source: 'can-ws',
          adapterName: url,
          error: t('Подключение к шлюзу CAN...'),
        });

        ws.onopen = () => {
          setCanStatus({
            connected: true,
            source: 'can-ws',
            adapterName: url,
            protocol: 'SocketCAN / WebSocket',
            baudRate: 500000,
            dtcCount: null,
            dtcCodes: [],
            lastFrameAt: Date.now(),
            error: null,
          });
          appendLog('mark', t('Подключено к CAN WebSocket: {}', url), 'app');
        };

        ws.onmessage = (msg) => {
          try {
            const data = JSON.parse(String(msg.data)) as Partial<CarTelemetry> & {
              dtcCodes?: string[];
              protocol?: string;
              baudRate?: number;
            };
            mergeTelemetry(data);
            const samples: Record<string, number | null> = {};
            if (typeof data.speedKmh === 'number') samples.spd = data.speedKmh;
            if (typeof data.rpm === 'number') samples.rpm = data.rpm;
            if (typeof data.coolantTempC === 'number') samples.tmp = data.coolantTempC;
            if (typeof data.voltage12v === 'number') samples.volt = data.voltage12v;
            if (typeof data.outsideTempC === 'number') samples.out = data.outsideTempC;
            if (typeof data.odometerKm === 'number') samples.odo = data.odometerKm;
            if (typeof data.fuelLevelPct === 'number') samples.fuel = data.fuelLevelPct;
            if (Object.keys(samples).length > 0) recordSamples(samples);

            if (data.dtcCodes || data.protocol || data.baudRate) {
              setCanStatus((prev) => ({
                ...prev,
                protocol: data.protocol ?? prev.protocol,
                baudRate: data.baudRate ?? prev.baudRate,
                dtcCodes: data.dtcCodes ?? prev.dtcCodes,
                dtcCount: data.dtcCodes ? data.dtcCodes.length : prev.dtcCount,
              }));
            }
          } catch {
            // Ignore non-JSON frames
          }
        };

        ws.onerror = () => {
          setCanStatus((prev) => ({
            ...prev,
            connected: false,
            error: t('Не удалось подключиться к {}', url),
          }));
          appendLog('err', t('Ошибка WebSocket CAN: {}', url), 'app');
        };

        ws.onclose = () => {
          setCanStatus((prev) => ({
            ...prev,
            connected: false,
          }));
        };
      } catch {
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          error: t('Некорректный адрес WebSocket CAN-шлюза'),
        });
      }
    },
    [appendLog, disconnectCan, mergeTelemetry, recordSamples],
  );

  const connectNativeObdTransport = useCallback(
    async (transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp', addressOrPort = 'auto') => {
      const bridge = getNativeBridge();
      if (!bridge?.connectObdAsync && !bridge?.connectObd) return false;
      await disconnectCan();

      const labelMap = {
        'bt-spp': 'OBD-II Bluetooth (ELM327)',
        ble: 'OBD-II BLE (ELM327)',
        'usb-serial': 'OBD-II USB (ELM327)',
        tcp: 'OBD-II Wi-Fi (ELM327)',
      } as const;
      const sourceMap = {
        'bt-spp': 'android-bridge',
        ble: 'obd-ble',
        'usb-serial': 'obd-serial',
        tcp: 'obd-wifi',
      } as const;

      setCanStatus({
        ...INITIAL_CAN_STATUS,
        connected: false,
        source: sourceMap[transport],
        adapterName: labelMap[transport],
        error: t('Подключение к адаптеру ELM327...'),
      });

      const res = bridge.connectObdAsync
        ? await awaitNativeOperation(
            (reqId) => bridge.connectObdAsync!(transport, addressOrPort, reqId),
            20_000,
          )
        : await awaitNativeOperation(
            () => bridge.connectObd!(transport, addressOrPort),
            5_000,
          );

      if (res.status !== 'success') {
        const errMsg = res.reason || res.message || t('Не удалось подключиться ({})', transport);
        appendLog('err', errMsg, 'app');
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          connected: false,
          source: 'disconnected',
          error: errMsg,
        });
        return true;
      }

      const modStatus = parseBridgePayload<NativeModuleStatus>(bridge.getObdStatus?.());
      setCanStatus({
        connected: true,
        source: modStatus?.source ?? sourceMap[transport],
        adapterName: res.name || modStatus?.adapterName || labelMap[transport],
        protocol: res.protocol || modStatus?.protocol || 'OBD-II Auto',
        baudRate: modStatus?.baudRate ?? (transport === 'usb-serial' ? 38400 : null),
        dtcCount: null,
        dtcCodes: [],
        lastFrameAt: Date.now(),
        error: null,
      });

      if (res.vin || modStatus?.vin) {
        setObdState((prev) => ({
          ...prev,
          demo: false,
          vin: res.vin || modStatus?.vin || prev.vin,
        }));
      }

      appendLog(
        'mark',
        res.message || t('Подключено к {}', res.name || labelMap[transport]),
        'app',
      );
      await readDtc();
      return true;
    },
    [appendLog, disconnectCan, readDtc],
  );

  const connectWifiObd = useCallback(
    async (addressOrPort = '192.168.0.10:35000') => {
      const bridge = getNativeBridge();
      if (bridge?.connectObdAsync || bridge?.connectObd) {
        await connectNativeObdTransport('tcp', addressOrPort.trim() || '192.168.0.10:35000');
        return;
      }
      setCanStatus((prev) => ({
        ...prev,
        error: t('Wi-Fi ELM327 (TCP) доступен только в Android APK (браузер не поддерживает TCP-сокеты).'),
      }));
    },
    [connectNativeObdTransport],
  );

  // Connect via Web Serial ELM327 OBD-II USB Adapter (or Native Android UsbManager inside APK)
  const connectSerialObd = useCallback(async () => {
    const bridge = getNativeBridge();
    if (bridge?.connectObdAsync || bridge?.connectObd) {
      await connectNativeObdTransport('usb-serial', 'auto');
      return;
    }

    const nav = navigator as Navigator & {
      serial?: { requestPort: () => Promise<SerialPortLike> };
    };
    if (!nav.serial) {
      setCanStatus((prev) => ({
        ...prev,
        error: t('Web Serial недоступен в этом браузере. Используйте Android APK или Демо OBD-II.'),
      }));
      return;
    }

    await disconnectCan();
    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 38400 });

      if (!port.writable || !port.readable) {
        throw new Error(t('Последовательный порт недоступен для чтения/записи'));
      }

      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      const writer = port.writable.getWriter();
      const reader = port.readable.getReader();

      let queue: Promise<unknown> = Promise.resolve();
      const sendAt = (cmd: string): Promise<string> => {
        const task = queue.then(async () => {
          await writer.write(encoder.encode(`${cmd}\r`));
          let buffer = '';
          let streamDone = false;
          const deadline = Date.now() + 900;
          while (Date.now() < deadline) {
            const { value, done } = await reader.read();
            if (done) {
              streamDone = true;
              break;
            }
            if (value) {
              buffer += decoder.decode(value);
              if (buffer.includes('>')) break;
            }
          }
          if (buffer.includes('>')) return buffer;
          return streamDone ? 'NOT_CONNECTED' : 'TIMEOUT';
        });
        queue = task.catch(() => undefined);
        return task;
      };

      transportRef.current = {
        sendCmd: sendAt,
        close: async () => {
          try {
            reader.releaseLock();
            writer.releaseLock();
            await port.close();
          } catch {
            // Ignore close errors
          }
        },
      };

      await execObdCommand('ATZ', 'app');
      await execObdCommand('ATE0', 'app');
      await execObdCommand('ATSP0', 'app');
      const protoRaw = await execObdCommand('ATDP', 'app');
      const vinRaw = await execObdCommand('0902', 'app');
      const vin = parseVinFromRaw(vinRaw);
      const raw0101 = await execObdCommand('0101', 'app');
      const milReady = parseMilAndReadiness(raw0101);

      setCanStatus({
        connected: true,
        source: 'obd-serial',
        adapterName: 'OBD-II USB (ELM327)',
        protocol: protoRaw.replace(/[>\r\n]/g, '').trim() || 'OBD-II Auto',
        baudRate: 38400,
        dtcCount: null,
        dtcCodes: [],
        lastFrameAt: Date.now(),
        error: null,
      });

      setObdState((prev) => ({
        ...prev,
        demo: false,
        vin,
        mil: milReady?.mil ?? null,
        readiness: milReady?.readiness ?? null,
      }));

      stopPollTimer();
      const serialEpoch = pollEpochRef.current;

      let slowCounter = 0;
      const pollOnce = async () => {
        if (pollInFlightRef.current || pollEpochRef.current !== serialEpoch || !transportRef.current) return;
        pollInFlightRef.current = true;
        try {
          const patch: Partial<CarTelemetry> = {};
          const samples: Record<string, number | null> = {};

          const fastPids = OBD_PIDS.filter((p) => p.fast);
          for (const pidDef of fastPids) {
            if (pollEpochRef.current !== serialEpoch || !transportRef.current) return;
            const cmd = pidDef.at ? pidDef.at : pidDef.p ? `01${pidDef.p}` : null;
            if (!cmd) continue;
            const raw = await execObdCommand(cmd, 'poll');
            if (!raw || raw === 'TIMEOUT' || raw === 'ERROR' || raw === 'NOT_CONNECTED') continue;
            if (pidDef.k === 'volt') {
              const m = raw.match(/(\d+(?:\.\d+)?)\s*V/i);
              if (m) {
                const v = Number.parseFloat(m[1]);
                samples.volt = v;
                patch.voltage12v = v;
              }
            } else if (pidDef.p && pidDef.f) {
              const bytes = parseObdHexBytes(raw, `41${pidDef.p}`);
              if (bytes && bytes.length >= pidDef.len) {
                const val = Number(pidDef.f(bytes).toFixed(pidDef.dec));
                samples[pidDef.k] = val;
                if (pidDef.k === 'spd') patch.speedKmh = val;
                if (pidDef.k === 'rpm') patch.rpm = Math.round(val);
                if (pidDef.k === 'tmp') patch.coolantTempC = Math.round(val);
              }
            }
          }

          if (slowCounter % 4 === 0) {
            for (const pidDef of OBD_PIDS.filter((p) => !p.fast && !p.calc && p.p && p.f)) {
              if (pollEpochRef.current !== serialEpoch || !transportRef.current) return;
              const raw = await execObdCommand(`01${pidDef.p}`, 'poll');
              if (!raw || raw === 'TIMEOUT' || raw === 'ERROR' || raw === 'NOT_CONNECTED') continue;
              const bytes = parseObdHexBytes(raw, `41${pidDef.p}`);
              if (bytes && bytes.length >= pidDef.len) {
                const val = Number(pidDef.f!(bytes).toFixed(pidDef.dec));
                samples[pidDef.k] = val;
                if (pidDef.k === 'out') patch.outsideTempC = Math.round(val);
                if (pidDef.k === 'odo') patch.odometerKm = Math.round(val);
                if (pidDef.k === 'fuel') patch.fuelLevelPct = Math.round(val);
              }
            }
          }
          slowCounter += 1;

          const maf = samples.maf;
          const spd = samples.spd;
          if (typeof maf === 'number' && typeof spd === 'number' && spd >= 5) {
            samples.cons = Number((((maf * 3600) / (14.7 * 745) / spd) * 100).toFixed(1));
          }

          const customList = optionsRef.current.customPids ?? [];
          for (const cp of customList) {
            if (!cp.enabled) continue;
            if (pollEpochRef.current !== serialEpoch || !transportRef.current) return;
            const cleanCmd = cp.cmd.replace(/\s+/g, '').toUpperCase();
            if (cp.header) await execObdCommand(`ATSH${cp.header}`, 'poll');
            const raw = await execObdCommand(cleanCmd, 'poll');
            const bytes = extractCustomPidBytes(raw, cleanCmd);
            if (bytes && bytes.length > 0) {
              samples[`custom:${cp.id}`] = evalPidFormula(cp.formula, bytes);
              if (cleanCmd === '2110' && bytes.length >= 4) {
                patch.tiresBar = {
                  fl: { bar: Number(((bytes[0] * 1.373) / 100).toFixed(2)), tempC: null },
                  fr: { bar: Number(((bytes[1] * 1.373) / 100).toFixed(2)), tempC: null },
                  rl: { bar: Number(((bytes[2] * 1.373) / 100).toFixed(2)), tempC: null },
                  rr: { bar: Number(((bytes[3] * 1.373) / 100).toFixed(2)), tempC: null },
                };
              }
            }
            if (cp.header) await execObdCommand('ATSH7DF', 'poll');
          }

          if (pollEpochRef.current !== serialEpoch) return;
          if (Object.keys(samples).length > 0) recordSamples(samples);
          if (Object.keys(patch).length > 0) mergeTelemetry(patch, { skipObdSync: true });
        } catch {
          if (pollEpochRef.current === serialEpoch) {
            setCanStatus((prev) => ({
              ...prev,
              error: t('Потеряна связь с OBD-II USB адаптером'),
            }));
          }
        } finally {
          pollInFlightRef.current = false;
        }
      };

      await readDtc();
      if (pollEpochRef.current !== serialEpoch || !transportRef.current) return;
      void pollOnce();
      pollTimerRef.current = window.setInterval(() => {
        void pollOnce();
      }, 1500);
    } catch (err) {
      stopPollTimer();
      setCanStatus({
        ...INITIAL_CAN_STATUS,
        error: err instanceof Error ? err.message : t('Подключение к OBD-II USB отменено'),
      });
    }
  }, [connectNativeObdTransport, disconnectCan, execObdCommand, mergeTelemetry, readDtc, recordSamples, stopPollTimer]);

  // Connect via Native Bluetooth SPP / BLE ELM327 or Web Bluetooth Fallback
  const connectBleObd = useCallback(async () => {
    const bridge = getNativeBridge();
    if (bridge?.connectObdAsync || bridge?.connectObd) {
      const adapters = parseBridgePayload<
        Array<{ transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp'; addressOrPort: string; obdLikely?: boolean }>
      >(
        bridge.getObdAdapters?.(),
      );
      const preferred =
        adapters?.find((a) => (a.transport === 'bt-spp' || a.transport === 'ble') && a.obdLikely) ??
        adapters?.find((a) => a.transport === 'ble' || a.transport === 'bt-spp');
      await connectNativeObdTransport(preferred?.transport ?? 'bt-spp', preferred?.addressOrPort ?? 'auto');
      return;
    }

    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }) => Promise<{ name?: string; gatt?: { connect: () => Promise<BluetoothGattServerLike> } }>;
      };
    };

    if (!nav.bluetooth) {
      setCanStatus((prev) => ({
        ...prev,
        error: t('Web Bluetooth недоступен в браузере. Используйте Android APK для BT/BLE ELM327.'),
      }));
      return;
    }

    if (isBluetoothBlockedByPolicy()) {
      setCanStatus((prev) => ({
        ...prev,
        error: t(
          'Доступ к Bluetooth заблокирован политикой встроенного окна (iframe). Откройте приложение в отдельной вкладке браузера (HTTPS) или используйте Android APK.',
        ),
      }));
      return;
    }

    await disconnectCan();
    const serviceUuids = [
      '0000fff0-0000-1000-8000-00805f9b34fb',
      '0000ffe0-0000-1000-8000-00805f9b34fb',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    ];

    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: serviceUuids,
      });
      if (!device.gatt) {
        throw new Error(t('Выбранное устройство не поддерживает GATT'));
      }
      const server = await device.gatt.connect();

      let notifyChar: BluetoothGattCharacteristicLike | null = null;
      let writeChar: BluetoothGattCharacteristicLike | null = null;

      for (const uuid of serviceUuids) {
        try {
          const svc = await server.getPrimaryService(uuid);
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            if (ch.properties?.notify && !notifyChar) notifyChar = ch;
            if ((ch.properties?.write || ch.properties?.writeWithoutResponse) && !writeChar) {
              writeChar = ch;
            }
          }
          if (notifyChar && writeChar) break;
        } catch {
          // Try next service UUID
        }
      }

      if (!notifyChar || !writeChar) {
        throw new Error(t('Не найден UART/OBD-II GATT сервис на Bluetooth устройстве'));
      }

      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      let buffer = '';
      let pendingResolve: ((resp: string) => void) | null = null;

      let pendingTimer: number | null = null;

      await notifyChar.startNotifications();
      const onCharValue = (ev: Event) => {
        const target = ev.target as unknown as BluetoothGattCharacteristicLike;
        if (!target.value) return;
        buffer += decoder.decode(target.value);
        if (!buffer.includes('>')) return;
        const chunk = buffer;
        buffer = '';
        if (pendingResolve) {
          const resolve = pendingResolve;
          pendingResolve = null;
          resolve(chunk);
        }
      };
      notifyChar.addEventListener('characteristicvaluechanged', onCharValue);

      let bleQueue: Promise<unknown> = Promise.resolve();
      const sendBleCmd = (cmd: string): Promise<string> => {
        const task = bleQueue.then(
          () =>
            new Promise<string>((resolve) => {
              buffer = '';
              pendingTimer = window.setTimeout(() => {
                pendingTimer = null;
                pendingResolve = null;
                buffer = '';
                resolve('TIMEOUT');
              }, 1200);
              pendingResolve = (chunk: string) => {
                if (pendingTimer !== null) {
                  window.clearTimeout(pendingTimer);
                  pendingTimer = null;
                }
                resolve(chunk);
              };
              void writeChar!.writeValue(encoder.encode(`${cmd}\r`)).catch(() => {
                if (pendingTimer !== null) {
                  window.clearTimeout(pendingTimer);
                  pendingTimer = null;
                }
                pendingResolve = null;
                buffer = '';
                resolve('ERROR');
              });
            }),
        );
        bleQueue = task.catch(() => undefined);
        return task;
      };

      transportRef.current = {
        sendCmd: sendBleCmd,
        close: () => {
          if (pendingTimer !== null) {
            window.clearTimeout(pendingTimer);
            pendingTimer = null;
          }
          if (pendingResolve) {
            const resolve = pendingResolve;
            pendingResolve = null;
            resolve('NOT_CONNECTED');
          }
          buffer = '';
          notifyChar?.removeEventListener('characteristicvaluechanged', onCharValue);
          if (server.connected) server.disconnect();
        },
      };

      setCanStatus({
        connected: true,
        source: 'obd-ble',
        adapterName: device.name || 'BLE OBD-II',
        protocol: 'BLE GATT ELM327',
        baudRate: null,
        dtcCount: null,
        dtcCodes: [],
        lastFrameAt: Date.now(),
        error: null,
      });

      await execObdCommand('ATZ', 'app');
      await execObdCommand('ATE0', 'app');
      await execObdCommand('ATSP0', 'app');
      const vinRaw = await execObdCommand('0902', 'app');
      const raw0101 = await execObdCommand('0101', 'app');
      const milReady = parseMilAndReadiness(raw0101);
      setObdState((prev) => ({
        ...prev,
        demo: false,
        vin: parseVinFromRaw(vinRaw),
        mil: milReady?.mil ?? null,
        readiness: milReady?.readiness ?? null,
      }));

      stopPollTimer();
      const bleEpoch = pollEpochRef.current;

      const pidCycle = ['spd', 'rpm', 'tmp', 'volt', 'maf', 'load', 'iat', 'fuel', 'out'];
      let step = 0;
      const tickBle = async () => {
        if (pollInFlightRef.current || pollEpochRef.current !== bleEpoch || !transportRef.current) return;
        pollInFlightRef.current = true;
        try {
          const k = pidCycle[step % pidCycle.length];
          step += 1;
          const def = OBD_PID_BY_KEY[k];
          if (!def) return;
          const cmd = def.at ? def.at : def.p ? `01${def.p}` : null;
          if (!cmd) return;
          const raw = await execObdCommand(cmd, 'poll');
          if (pollEpochRef.current !== bleEpoch) return;
          if (!raw || raw === 'TIMEOUT' || raw === 'ERROR' || raw === 'NOT_CONNECTED') return;

          const patch: Partial<CarTelemetry> = {};
          const samples: Record<string, number | null> = {};

          if (def.k === 'volt') {
            const m = raw.match(/(\d+(?:\.\d+)?)\s*V/i);
            if (m) {
              const v = Number.parseFloat(m[1]);
              samples.volt = v;
              patch.voltage12v = v;
            }
          } else if (def.p && def.f) {
            const bytes = parseObdHexBytes(raw, `41${def.p}`);
            if (bytes && bytes.length >= def.len) {
              const val = Number(def.f(bytes).toFixed(def.dec));
              samples[def.k] = val;
              if (def.k === 'spd') patch.speedKmh = val;
              if (def.k === 'rpm') patch.rpm = Math.round(val);
              if (def.k === 'tmp') patch.coolantTempC = Math.round(val);
              if (def.k === 'out') patch.outsideTempC = Math.round(val);
              if (def.k === 'fuel') patch.fuelLevelPct = Math.round(val);
            }
          }

          if (Object.keys(samples).length > 0) recordSamples(samples);
          if (Object.keys(patch).length > 0) mergeTelemetry(patch, { skipObdSync: true });
        } finally {
          pollInFlightRef.current = false;
        }
      };

      void tickBle();
      pollTimerRef.current = window.setInterval(() => {
        void tickBle();
      }, 450);
    } catch (err) {
      stopPollTimer();
      setCanStatus({
        ...INITIAL_CAN_STATUS,
        error: formatBleErrorMessage(err, t('Не удалось подключить BLE OBD-II адаптер')),
      });
    }
  }, [disconnectCan, execObdCommand, mergeTelemetry, recordSamples, stopPollTimer]);

  const disconnectBleTpms = useCallback(() => {
    if (bleTpmsCloseRef.current) {
      try {
        bleTpmsCloseRef.current();
      } catch {
        // Ignore BLE TPMS close errors
      }
      bleTpmsCloseRef.current = null;
    }
    setTpmsStatus(INITIAL_TPMS_STATUS);
    setTelemetry((prev) => ({
      ...prev,
      tiresBar: EMPTY_TELEMETRY.tiresBar,
    }));
  }, []);

  // Connect standalone Bluetooth LE TPMS receiver/sensors via Web Bluetooth GATT or advertisements
  const connectBleTpms = useCallback(async () => {
    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }) => Promise<{
          name?: string;
          gatt?: { connect: () => Promise<BluetoothGattServerLike> };
          watchAdvertisements?: () => Promise<void>;
          addEventListener?: (type: string, listener: (ev: Event) => void) => void;
          removeEventListener?: (type: string, listener: (ev: Event) => void) => void;
        }>;
      };
    };

    if (!nav.bluetooth) {
      setTpmsStatus((prev) => ({
        ...prev,
        connected: false,
        error: t('Web Bluetooth недоступен в браузере. Подключите Bluetooth TPMS через Android APK или OBD-II.'),
      }));
      return;
    }

    if (isBluetoothBlockedByPolicy()) {
      setTpmsStatus((prev) => ({
        ...prev,
        connected: false,
        error: t(
          'Доступ к Bluetooth заблокирован политикой встроенного окна (iframe). Откройте приложение в отдельной вкладке браузера (HTTPS) или используйте Android APK.',
        ),
      }));
      return;
    }

    if (bleTpmsCloseRef.current) {
      bleTpmsCloseRef.current();
      bleTpmsCloseRef.current = null;
    }

    const tpmsServiceUuids = [
      '0000fbb0-0000-1000-8000-00805f9b34fb',
      '0000ffe0-0000-1000-8000-00805f9b34fb',
      '0000fff0-0000-1000-8000-00805f9b34fb',
      '0000181a-0000-1000-8000-00805f9b34fb',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    ];

    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: tpmsServiceUuids,
      });

      const decoder = new TextDecoder();
      const cleanupCallbacks: Array<() => void> = [];
      let wiredChannel = false;

      const handleRawPayload = (bytes: Uint8Array, text?: string) => {
        const parsed = parseBleTpmsPayload(bytes, text);
        if (!parsed) return;
        mergeTelemetry({ tiresBar: parsed as CarTelemetry['tiresBar'] });
        setTpmsStatus({
          connected: true,
          source: 'ble-tpms',
          deviceName: device.name || 'Bluetooth TPMS',
          lastFrameAt: Date.now(),
          error: null,
        });
      };

      if (device.gatt) {
        try {
          const server = await device.gatt.connect();
          cleanupCallbacks.push(() => {
            if (server.connected) server.disconnect();
          });

          for (const uuid of tpmsServiceUuids) {
            try {
              const svc = await server.getPrimaryService(uuid);
              const chars = await svc.getCharacteristics();
              for (const ch of chars) {
                if (!ch.properties?.notify) continue;
                await ch.startNotifications();
                const onNotify = (ev: Event) => {
                  const target = ev.target as unknown as BluetoothGattCharacteristicLike;
                  if (!target.value) return;
                  const view = target.value;
                  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
                  handleRawPayload(bytes, decoder.decode(bytes));
                };
                ch.addEventListener('characteristicvaluechanged', onNotify);
                cleanupCallbacks.push(() => ch.removeEventListener('characteristicvaluechanged', onNotify));
                wiredChannel = true;
              }
            } catch {
              // Service UUID not exposed on this TPMS adapter
            }
          }
        } catch {
          // Device may broadcast TPMS data via BLE advertisements only
        }
      }

      if (device.watchAdvertisements && device.addEventListener) {
        const onAdv = (ev: Event) => {
          const advEv = ev as Event & {
            manufacturerData?: Map<number, DataView>;
            serviceData?: Map<string, DataView>;
          };
          advEv.manufacturerData?.forEach((view) => {
            const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
            handleRawPayload(bytes);
          });
          advEv.serviceData?.forEach((view) => {
            const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
            handleRawPayload(bytes, decoder.decode(bytes));
          });
        };
        device.addEventListener('advertisementreceived', onAdv);
        cleanupCallbacks.push(() => device.removeEventListener?.('advertisementreceived', onAdv));
        try {
          await device.watchAdvertisements();
          wiredChannel = true;
        } catch {
          // Advertisements permission/feature unavailable
        }
      }

      if (!wiredChannel) {
        cleanupCallbacks.forEach((fn) => fn());
        throw new Error(t('На выбранном BLE-устройстве не найден канал уведомлений TPMS'));
      }

      bleTpmsCloseRef.current = () => {
        cleanupCallbacks.forEach((fn) => fn());
      };

      setTpmsStatus({
        connected: true,
        source: 'ble-tpms',
        deviceName: device.name || 'Bluetooth TPMS',
        lastFrameAt: Date.now(),
        error: null,
      });
      appendLog('mark', t('Подключён Bluetooth TPMS: {}', device.name || 'BLE TPMS'), 'app');
    } catch (err) {
      setTpmsStatus({
        ...INITIAL_TPMS_STATUS,
        error: formatBleErrorMessage(err, t('Не удалось подключить Bluetooth TPMS')),
      });
    }
  }, [appendLog, mergeTelemetry]);

  const sendCanCommand = useCallback(
    (command: string, payload?: unknown): boolean => {
      if (demoActiveRef.current) {
        if (command === 'set_doors_lock' && typeof payload === 'object' && payload && 'locked' in payload) {
          mergeTelemetry({ doorsLocked: Boolean((payload as { locked: boolean }).locked) });
          return true;
        }
        if (command === 'set_trunk' && typeof payload === 'object' && payload && 'open' in payload) {
          mergeTelemetry({ trunkOpen: Boolean((payload as { open: boolean }).open) });
          return true;
        }
        if (command === 'set_headlights' && typeof payload === 'object' && payload && 'on' in payload) {
          mergeTelemetry({ headlightsOn: Boolean((payload as { on: boolean }).on) });
          return true;
        }
        if (command === 'calibrate_tpms') {
          mergeTelemetry({
            tiresBar: {
              fl: { bar: 2.2, tempC: 30 },
              fr: { bar: 2.2, tempC: 30 },
              rl: { bar: 2.2, tempC: 30 },
              rr: { bar: 2.2, tempC: 30 },
            },
          });
          appendLog('mark', t('Выполнена калибровка TPMS (2.2 бар)'), 'app');
          return true;
        }
      }

      if (sendBridgeCommand(command, payload)) {
        return true;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'can_command', command, payload }));
        return true;
      }
      return false;
    },
    [appendLog, mergeTelemetry],
  );

  const resetTrip = useCallback(() => {
    tripTrackerRef.current = {
      startMs: null,
      speedSum: 0,
      samples: 0,
      lastTickMs: null,
      lastMafGs: tripTrackerRef.current.lastMafGs,
      lastConsL100: tripTrackerRef.current.lastConsL100,
    };
    setTelemetry((prev) => ({
      ...prev,
      tripKm: prev.tripKm !== null ? 0 : null,
      tripFuelLiters: prev.tripFuelLiters !== null ? 0 : null,
      avgSpeedKmh: prev.avgSpeedKmh !== null ? 0 : null,
      driveMinutes: prev.driveMinutes !== null ? 0 : null,
    }));
  }, []);

  const clearObdLog = useCallback(() => {
    setObdState((prev) => ({
      ...prev,
      log: [],
      counters: { tx: 0, rx: 0, timeouts: 0 },
    }));
  }, []);

  const toggleShowPoll = useCallback(() => {
    setObdState((prev) => ({
      ...prev,
      showPoll: !prev.showPoll,
    }));
  }, []);

  const clearObdEvents = useCallback(() => {
    lastAlertAtRef.current = {};
    setObdEvents([]);
  }, []);

  useEffect(() => {
    return () => {
      stopPollTimer();
      if (wsRef.current) wsRef.current.close();
      if (transportRef.current) void transportRef.current.close();
      if (bleTpmsCloseRef.current) bleTpmsCloseRef.current();
    };
  }, [stopPollTimer]);

  return {
    telemetry,
    canStatus,
    tpmsStatus,
    obdState,
    obdEvents,
    demoScenario,
    setDemoScenario,
    connectWsCan,
    connectSerialObd,
    connectBleObd,
    connectWifiObd,
    connectBleTpms,
    disconnectBleTpms,
    startDemoObd,
    toggleDemoObd,
    disconnectCan,
    sendCanCommand,
    readDtc,
    clearDtc,
    readFreezeFrame,
    sendRawObdCommand,
    clearObdLog,
    toggleShowPoll,
    clearObdEvents,
    resetTrip,
  };
}
