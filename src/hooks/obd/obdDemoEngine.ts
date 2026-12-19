import { useCallback, useRef, useState } from 'react';
import type {
  CanBusStatus,
  CarTelemetry,
  ObdDemoScenario,
  ObdLogEntry,
} from '../../types/launcher';
import { t } from '../../utils/i18n';
import {
  createInitialObdState,
  Elm327DemoEmulator,
  evalPidFormula,
  extractCustomPidBytes,
  parseMilAndReadiness,
  parseVinFromRaw,
} from '../../utils/obdDiagnostics';
import type { UseVehicleBridgeOptions } from '../useObdAlerts';
import type { useObdState } from '../useObdState';

export function applyDemoCanCommand(
  command: string,
  payload: unknown,
  mergeTelemetry: (patch: Partial<CarTelemetry>) => void,
  appendLog: (kind: ObdLogEntry['kind'], msg: string, src?: ObdLogEntry['src']) => void,
): boolean {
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
  return false;
}

export interface UseObdDemoEngineDeps {
  optionsRef: { readonly current: UseVehicleBridgeOptions };
  state: ReturnType<typeof useObdState>;
  clearDriftAlertCooldowns: () => void;
  pollTimerRef: { current: number | null };
  pollEpochRef: { current: number };
  pollInFlightRef: { current: boolean };
  stopPollTimer: () => void;
  execObdCommandRef: {
    readonly current: (cmd: string, src?: ObdLogEntry['src'], timeoutMs?: number) => Promise<string>;
  };
  readDtcRef: { readonly current: () => Promise<void> };
  disconnectCanRef: { readonly current: () => Promise<void> };
}

export function useObdDemoEngine({
  optionsRef,
  state,
  clearDriftAlertCooldowns,
  pollTimerRef,
  pollEpochRef,
  pollInFlightRef,
  stopPollTimer,
  execObdCommandRef,
  readDtcRef,
  disconnectCanRef,
}: UseObdDemoEngineDeps) {
  const {
    setCanStatus,
    canStatusRef,
    setObdState,
    appendLog,
    recordSamples,
    mergeTelemetry,
    seedDriftScenario,
  } = state;

  const [demoScenario, setDemoScenarioState] = useState<ObdDemoScenario>('normal');
  const demoActiveRef = useRef<boolean>(false);
  const demoEmuRef = useRef<Elm327DemoEmulator>(new Elm327DemoEmulator());

  const setDemoScenario = useCallback(
    (next: ObdDemoScenario) => {
      demoEmuRef.current.setScenario(next);
      setDemoScenarioState(next);
      if (next !== 'normal') {
        clearDriftAlertCooldowns();
      }
      seedDriftScenario(next);
    },
    [clearDriftAlertCooldowns, seedDriftScenario],
  );

  const startDemoObd = useCallback(async () => {
    await disconnectCanRef.current();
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
    await execObdCommandRef.current('ATZ', 'app');
    await execObdCommandRef.current('ATDP', 'app');
    const vinRaw = await execObdCommandRef.current('0902', 'app');
    const vin = parseVinFromRaw(vinRaw) || 'WVWZZZ1KZAM693913';
    const raw0101 = await execObdCommandRef.current('0101', 'app');
    const milReady = parseMilAndReadiness(raw0101);

    setObdState((prev) => ({
      ...prev,
      demo: true,
      vin,
      mil: milReady?.mil ?? { on: true, n: 2 },
      readiness: milReady?.readiness ?? null,
    }));

    await readDtcRef.current();

    stopPollTimer();
    const demoEpoch = pollEpochRef.current;

    const scheduleNextDemo = (delayMs: number) => {
      if (!demoActiveRef.current || pollEpochRef.current !== demoEpoch) return;
      pollTimerRef.current = window.setTimeout(() => {
        void tickDemo();
      }, delayMs);
    };

    const tickDemo = async () => {
      if (!demoActiveRef.current || pollEpochRef.current !== demoEpoch || pollInFlightRef.current) return;
      const nextDemoDelayMs = 800;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        scheduleNextDemo(2_000);
        return;
      }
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
        scheduleNextDemo(nextDemoDelayMs);
      }
    };

    void tickDemo();
  }, [
    appendLog,
    disconnectCanRef,
    execObdCommandRef,
    mergeTelemetry,
    optionsRef,
    pollEpochRef,
    pollInFlightRef,
    pollTimerRef,
    readDtcRef,
    recordSamples,
    setCanStatus,
    setObdState,
    stopPollTimer,
  ]);

  const toggleDemoObd = useCallback(async () => {
    if (demoActiveRef.current || canStatusRef.current.source === 'demo-emu') {
      await disconnectCanRef.current();
    } else {
      await startDemoObd();
    }
  }, [canStatusRef, disconnectCanRef, startDemoObd]);

  const resetDemoState = useCallback(() => {
    demoActiveRef.current = false;
    setDemoScenarioState('normal');
  }, []);

  return {
    demoScenario,
    setDemoScenario,
    demoActiveRef,
    demoEmuRef,
    startDemoObd,
    toggleDemoObd,
    resetDemoState,
  };
}
