import { errorCounter } from '../utils/vehicleStability';
import {EngineIntel} from '../utils/engineIntel';
import type {UseVehicleBridgeOptions} from './useObdAlerts';
import {useEffect,useMemo} from 'react';
import { mergeFreshSamples } from '../utils/roadReadyDiagnostics';
import { useCallback, useRef, useState } from 'react';
import { EMPTY_TELEMETRY, INITIAL_CAN_STATUS, INITIAL_TPMS_STATUS } from '../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  ObdDemoScenario,
  ObdDiagnosticsState,
  ObdDriftSample,
  ObdLogEntry,
  TpmsBridgeStatus,
} from '../types/launcher';
import { appendTelemetryLog } from '../utils/localDb';
import { createInitialObdState } from '../utils/obdDiagnostics';
import { appendDriftSample } from '../utils/obdSmartDiagnostics';

const TELEMETRY_LOG_INTERVAL_MS = 10_000;

export interface TripTrackerState {
  startMs: number | null;
  speedSum: number;
  samples: number;
  lastTickMs: number | null;
  lastMafGs: number | null;
  lastConsL100: number | null;
  lastFuelRateLh?:number;
  lastFuelRateAt?:number;
  lastMafAt?:number;
  lastConsAt?:number;
}

export function createInitialTripTracker(
  prev?: Pick<TripTrackerState, 'lastMafGs' | 'lastConsL100'>,
): TripTrackerState {
  return {
    startMs: null,
    speedSum: 0,
    samples: 0,
    lastTickMs: null,
    lastMafGs: prev?.lastMafGs ?? null,
    lastConsL100: prev?.lastConsL100 ?? null,
  };
}

export const DRIFT_CHANNEL_KEYS = new Set(['volt', 'tmp', 'oil', 'ltft', 'oilp', 'stft']);

export function applyTelemetryPatchWithTrip(
  prev: CarTelemetry,
  patch: Partial<CarTelemetry>,
  tracker: TripTrackerState,
  nowMs: number = Date.now(),
): CarTelemetry {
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
    if (tracker.startMs === null && patch.speedKmh > 0) {
      tracker.startMs = nowMs;
    }
    const dtSec =
      tracker.lastTickMs !== null && nowMs > tracker.lastTickMs && nowMs-tracker.lastTickMs<=30_000
        ? (nowMs - tracker.lastTickMs) / 1000
        : 0;
    const dtHours = dtSec / 3600;
    const distDelta = patch.speedKmh > 0 && dtHours > 0 ? patch.speedKmh * dtHours : 0;

    if (tracker.lastTickMs !== null && patch.speedKmh > 0) {
      next.tripKm = (prev.tripKm ?? 0) + distDelta;
    } else if (prev.tripKm === null) {
      next.tripKm = 0;
    }

    if (patch.tripFuelLiters === undefined) {
      let fuelDeltaL = 0;
      if (dtSec > 0) {
        const fresh=(at:number|undefined)=>at===undefined||(nowMs>=at&&nowMs-at<=30_000);
        if(typeof tracker.lastFuelRateLh==='number'&&tracker.lastFuelRateLh>=0&&fresh(tracker.lastFuelRateAt)){
          fuelDeltaL=tracker.lastFuelRateLh*dtHours;
        } else if (typeof tracker.lastMafGs === 'number' && tracker.lastMafGs > 0 && fresh(tracker.lastMafAt)) {
          fuelDeltaL = (tracker.lastMafGs / (14.7 * 745)) * dtSec;
        } else if (
          typeof tracker.lastConsL100 === 'number' &&
          tracker.lastConsL100 > 0 && fresh(tracker.lastConsAt) &&
          distDelta > 0
        ) {
          fuelDeltaL = (distDelta * tracker.lastConsL100) / 100;
        }
      }
      if (fuelDeltaL > 0) {
        next.tripFuelLiters = (prev.tripFuelLiters ?? 0) + fuelDeltaL;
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

  if (patch.tiresBar && (['fl', 'fr', 'rl', 'rr'] as const).every(key =>
    next.tiresBar[key].bar === prev.tiresBar[key].bar &&
    next.tiresBar[key].tempC === prev.tiresBar[key].tempC)) {
    next.tiresBar = prev.tiresBar;
  }
  return (Object.keys(next) as (keyof CarTelemetry)[]).every(key =>
    Object.is(next[key], prev[key])) ? prev : next;
}

export function extractBridgeTelemetrySamples(
  patch: Partial<CarTelemetry>,
): Record<string, number | null> {
  const bridgeSamples: Record<string, number | null> = {};
  if(typeof patch.speedKmh==='number'&&Number.isFinite(patch.speedKmh))bridgeSamples.spd=patch.speedKmh;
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
  return bridgeSamples;
}

export function mergeObdSampleBuffers({
  samples,
  prevValues,
  prevHistory,
  prevDriftHistory,
  minDriftIntervalMs,
  nowMs = Date.now(),
}: {
  samples: Record<string, number | null>;
  prevValues: Record<string, number | null>;
  prevHistory: Record<string, number[]>;
  prevDriftHistory: Record<string, ObdDriftSample[]>;
  minDriftIntervalMs: number;
  nowMs?: number;
}) {
  const nextValues = { ...prevValues };
  const nextHistory = { ...prevHistory };
  const nextDriftHistory = { ...prevDriftHistory };

  for (const [k, rawVal] of Object.entries(samples)) {
    nextValues[k] = rawVal;
    if (rawVal !== null && Number.isFinite(rawVal)) {
      nextHistory[k] = [...(nextHistory[k] ?? []), rawVal].slice(-60);
      if (DRIFT_CHANNEL_KEYS.has(k)) {
        nextDriftHistory[k] = appendDriftSample(nextDriftHistory, k, rawVal, nowMs, minDriftIntervalMs);
      }
    }
  }

  return {
    nextValues,
    nextHistory,
    nextDriftHistory,
  };
}

export function mergeObdMinMax(
  prevMinMax: ObdDiagnosticsState['minMax'],
  samples: Record<string, number | null>,
): ObdDiagnosticsState['minMax'] {
  const nextMinMax = { ...prevMinMax };
  for (const [k, rawVal] of Object.entries(samples)) {
    if (rawVal !== null && Number.isFinite(rawVal)) {
      const curMM = nextMinMax[k];
      nextMinMax[k] = curMM
        ? { min: Math.min(curMM.min, rawVal), max: Math.max(curMM.max, rawVal) }
        : { min: rawVal, max: rawVal };
    }
  }
  return nextMinMax;
}

export interface UseObdStateDeps {
  optionsRef?:{current:UseVehicleBridgeOptions};
  isDemoActive: () => boolean;
  hasActiveTransport: () => boolean;
  evaluateThresholdAlerts: (samples: Record<string, number | null>) => void;
  evaluateDriftAlerts: (
    values: Record<string, number | null>,
    history: Record<string, number[]>,
    driftHistory: Record<string, ObdDriftSample[]>,
  ) => void;
}

export function useObdState({
  optionsRef,
  isDemoActive,
  hasActiveTransport,
  evaluateThresholdAlerts,
  evaluateDriftAlerts,
}: UseObdStateDeps) {
  const [telemetry, setTelemetry] = useState<CarTelemetry>(EMPTY_TELEMETRY);
  const [canStatus, setCanStatus] = useState<CanBusStatus>(INITIAL_CAN_STATUS);
  const [tpmsStatus, setTpmsStatus] = useState<TpmsBridgeStatus>(INITIAL_TPMS_STATUS);
  const [obdState, setObdState] = useState<ObdDiagnosticsState>(() => createInitialObdState());

  const canStatusRef = useRef<CanBusStatus>(INITIAL_CAN_STATUS);
  canStatusRef.current = canStatus;
  const tpmsStatusRef = useRef<TpmsBridgeStatus>(INITIAL_TPMS_STATUS);
  tpmsStatusRef.current = tpmsStatus;

  const obdValuesRef = useRef<Record<string, number | null>>({});
  const obdHistoryRef = useRef<Record<string, number[]>>({});
  const obdDriftHistoryRef = useRef<Record<string, ObdDriftSample[]>>({});
  const freshSamplesRef=useRef<Record<string,ObdDriftSample>>({});
  const tripTrackerRef = useRef<TripTrackerState>(createInitialTripTracker());
  const lastTelemetryPersistRef = useRef<number>(0);

  const vehicle=optionsRef?.current.engineName??'';
  const engine=useMemo(()=>new EngineIntel(vehicle),[vehicle]);
  const diesel=useRef(false);
  diesel.current=obdState.readiness?.diesel===true;
  useEffect(()=>{
    const flush=()=>engine.save();
    window.addEventListener('pagehide',flush);
    return ()=>{window.removeEventListener('pagehide',flush);flush()};
  },[engine]);
  const appendLog = useCallback((kind: ObdLogEntry['kind'], msg: string, src: ObdLogEntry['src'] = 'app') => {
    setObdState((prev) => {
      const nextLog = [...prev.log, { t: Date.now(), kind, src, msg }].slice(-250);
      const counters = { ...prev.counters };
      if (kind === 'tx') counters.tx += 1;
      else if (kind === 'rx') counters.rx += 1;
      else if (kind === 'err') {
        const category = errorCounter(msg);
        counters[category] = (counters[category] ?? 0) + 1;
      }
      return {
        ...prev,
        log: nextLog,
        counters,
      };
    });
  }, []);

  const recordSamples = useCallback(
    (samples: Record<string, number | null>) => {
      const sampleTime=Date.now();
      if(typeof samples.fuelRate==='number'&&Number.isFinite(samples.fuelRate)&&samples.fuelRate>=0){
        tripTrackerRef.current.lastFuelRateLh=samples.fuelRate;tripTrackerRef.current.lastFuelRateAt=sampleTime;
      }
      if (typeof samples.maf === 'number' && Number.isFinite(samples.maf)) {
        tripTrackerRef.current.lastMafGs = samples.maf;tripTrackerRef.current.lastMafAt=sampleTime;
      }
      if (typeof samples.cons === 'number' && Number.isFinite(samples.cons)) {
        tripTrackerRef.current.lastConsL100 = samples.cons;tripTrackerRef.current.lastConsAt=sampleTime;
      }

      if(!isDemoActive()){
        const extra=engine.observe(samples,sampleTime,optionsRef?.current.fuelPrice??0,optionsRef?.current.customPids,diesel.current);
        samples={...samples,...extra};
        if(samples.spd!=null){
          const tracker=tripTrackerRef.current;
          tracker.lastFuelRateLh=extra.estimatedRate??undefined;
          tracker.lastFuelRateAt=sampleTime;
          tracker.lastMafGs=null;
          if(extra.estimatedRate!=null){
            samples.cons=samples.spd>=5?extra.estimatedRate*100/samples.spd:null;
            tracker.lastConsL100=null;
          }
          if(extra.cons===null&&extra.estimatedRate==null){samples.cons=null;tracker.lastConsL100=null}
        }
      }
      const nowMs = Date.now();
      const minIntervalMs = isDemoActive() ? 1200 : 5000;
      const { nextValues, nextHistory, nextDriftHistory } = mergeObdSampleBuffers({
        samples,
        prevValues: obdValuesRef.current,
        prevHistory: obdHistoryRef.current,
        prevDriftHistory: obdDriftHistoryRef.current,
        minDriftIntervalMs: minIntervalMs,
        nowMs,
      });

      obdValuesRef.current = nextValues;
      obdHistoryRef.current = nextHistory;
      obdDriftHistoryRef.current = nextDriftHistory;
      const knock=optionsRef?.current.customPids?.find(cp=>/^(knockRetard|Коррекция детонации)$/i.test(cp.name.trim()));
      if(knock&&("custom:"+knock.id) in samples)samples.knockRetard=samples["custom:"+knock.id];
      const lastSamples=mergeFreshSamples(freshSamplesRef.current,samples,nowMs);
      freshSamplesRef.current=lastSamples;

      setObdState((prev) => ({
        ...prev,
        engineReport:()=>engine.report(),
        values: nextValues,
        history: nextHistory,
        driftHistory: nextDriftHistory,
        lastSamples,
        minMax: mergeObdMinMax(prev.minMax, samples),
      }));

      evaluateThresholdAlerts(samples);
      evaluateDriftAlerts(nextValues, nextHistory, nextDriftHistory);

      if (!isDemoActive() && nowMs - lastTelemetryPersistRef.current >= TELEMETRY_LOG_INTERVAL_MS) {
        const fresh=(k:string)=>{const v=freshSamplesRef.current[k];return v&&nowMs-v.t<=12000&&nowMs>=v.t?v.v:null;};
        const hasNumericSample=['spd','rpm','tmp','volt','fuel'].some(k=>fresh(k)!==null);
        if (hasNumericSample) {
          lastTelemetryPersistRef.current = nowMs;
          void appendTelemetryLog({
            ts: nowMs,
            source: hasActiveTransport() ? 'obd' : 'can',
            speedKmh: fresh('spd'),
            rpm: fresh('rpm'),
            coolantC: fresh('tmp'),
            voltageV: fresh('volt'),
            fuelPct: fresh('fuel'),
          });
        }
      }
    },
    [engine, optionsRef,evaluateDriftAlerts, evaluateThresholdAlerts, hasActiveTransport, isDemoActive],
  );

  const mergeTelemetry = useCallback(
    (patch: Partial<CarTelemetry>, opts?: { skipObdSync?: boolean }) => {
      const nowMs = Date.now();
      setTelemetry((prev) => applyTelemetryPatchWithTrip(prev, patch, tripTrackerRef.current, nowMs));

      const bridgeSamples = extractBridgeTelemetrySamples(patch);
      if (Object.keys(bridgeSamples).length > 0) {
        if (!opts?.skipObdSync && !isDemoActive() && !hasActiveTransport()) {
          recordSamples(bridgeSamples);
        } else {
          evaluateThresholdAlerts(bridgeSamples);
        }
      }

      setCanStatus((prev) => ({
        ...prev,
        lastFrameAt: nowMs,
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
            lastFrameAt: nowMs,
            error: null,
          }));
        }
      }
    },
    [evaluateThresholdAlerts, hasActiveTransport, isDemoActive, recordSamples],
  );

  const seedDriftScenario = useCallback((next: ObdDemoScenario) => {
    if (next === 'normal') {
      obdDriftHistoryRef.current = {};
      setObdState((prev) => ({ ...prev, driftHistory: {} }));
      return;
    }
    const nowMs = Date.now();
    if (next === 'voltage-drop') {
      obdDriftHistoryRef.current = {
        ...obdDriftHistoryRef.current,
        volt: [
          { t: nowMs - 4000, v: 14.1 },
          { t: nowMs - 2000, v: 14.1 },
        ],
      };
    } else if (next === 'coolant-rise') {
      obdDriftHistoryRef.current = {
        ...obdDriftHistoryRef.current,
        tmp: [
          { t: nowMs - 4000, v: 90 },
          { t: nowMs - 2000, v: 91 },
        ],
      };
    }
    setObdState((prev) => ({
      ...prev,
      driftHistory: { ...obdDriftHistoryRef.current },
    }));
  }, []);

  const resetSessionState = useCallback(() => {
    engine.reset();
    tripTrackerRef.current = createInitialTripTracker();
    setCanStatus((prev) => ({
      ...INITIAL_CAN_STATUS,
      autoReconnect: prev.autoReconnect ?? INITIAL_CAN_STATUS.autoReconnect,
      lastAddress: prev.lastAddress ?? null,
    }));
    const keepBtTpms =
      tpmsStatusRef.current.connected &&
      (tpmsStatusRef.current.source === 'ble-tpms' ||
        tpmsStatusRef.current.source === 'android-bt-tpms');
    setTelemetry((prev) =>
      keepBtTpms ? { ...EMPTY_TELEMETRY, tiresBar: prev.tiresBar } : EMPTY_TELEMETRY,
    );
    if (!keepBtTpms) {
      setTpmsStatus((prev) => ({
        ...INITIAL_TPMS_STATUS,
        autoReconnect: prev.autoReconnect ?? INITIAL_TPMS_STATUS.autoReconnect,
        lastAddress: prev.lastAddress ?? null,
      }));
    }
    obdValuesRef.current = {};
    freshSamplesRef.current={};
    obdHistoryRef.current = {};
    obdDriftHistoryRef.current = {};
    setObdState((prev) => ({
      ...createInitialObdState(),
      showPoll: prev.showPoll,
    }));
  }, [engine]);

  const resetTrip = useCallback(() => {
    tripTrackerRef.current = createInitialTripTracker();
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
      counters: { tx: 0, rx: 0, timeouts: 0, canErrors: 0, otherErrors: 0 },
    }));
  }, []);

  const toggleShowPoll = useCallback(() => {
    setObdState((prev) => ({
      ...prev,
      showPoll: !prev.showPoll,
    }));
  }, []);

  return {
    telemetry,
    setTelemetry,
    canStatus,
    setCanStatus,
    canStatusRef,
    tpmsStatus,
    setTpmsStatus,
    tpmsStatusRef,
    obdState,
    setObdState,
    engine,
    appendLog,
    recordSamples,
    mergeTelemetry,
    seedDriftScenario,
    resetSessionState,
    resetTrip,
    clearObdLog,
    toggleShowPoll,
  };
}
