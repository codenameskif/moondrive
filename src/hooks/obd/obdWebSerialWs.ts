import {publishBodyPid} from '../../utils/bodyPid';
import { discoverPidPages, pidSupported } from '../../utils/obdPidSupport';
import { INITIAL_CAN_STATUS } from '../../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  ObdDiagnosticsState,
  ObdLogEntry,
} from '../../types/launcher';
import { t } from '../../utils/i18n';
import {
  evalPidFormula,
  extractCustomPidBytes,
  OBD_PIDS,
  parseMilAndReadiness,
  parseObdHexBytes,
  parseVinFromRaw,
} from '../../utils/obdDiagnostics';
import type { UseVehicleBridgeOptions } from '../useObdAlerts';
import { computeAdaptiveObdPollPlan, isObdVehicleStationary } from './obdPolling';
import type { ObdTransport } from './obdWebBle';

export interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export function openWebSocketCan(deps: {
  url: string;
  wsRef: { current: WebSocket | null };
  setCanStatus: React.Dispatch<React.SetStateAction<CanBusStatus>>;
  appendLog: (kind: ObdLogEntry['kind'], msg: string, src?: ObdLogEntry['src']) => void;
  mergeTelemetry: (patch: Partial<CarTelemetry>, opts?: { skipObdSync?: boolean }) => void;
  recordSamples: (samples: Record<string, number | null>) => void;
}): void {
  const { url, wsRef, setCanStatus, appendLog, mergeTelemetry, recordSamples } = deps;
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
}

export async function connectWebSerialObd(deps: {
  optionsRef: { readonly current: UseVehicleBridgeOptions };
  disconnectCan: () => Promise<void>;
  stopPollTimer: () => void;
  execObdCommand: (cmd: string, src?: ObdLogEntry['src'], timeoutMs?: number) => Promise<string>;
  readDtc: () => Promise<void>;
  recordSamples: (samples: Record<string, number | null>) => void;
  mergeTelemetry: (patch: Partial<CarTelemetry>, opts?: { skipObdSync?: boolean }) => void;
  setCanStatus: React.Dispatch<React.SetStateAction<CanBusStatus>>;
  setObdState: React.Dispatch<React.SetStateAction<ObdDiagnosticsState>>;
  transportRef: { current: ObdTransport | null };
  pollTimerRef: { current: number | null };
  pollEpochRef: { current: number };
  pollInFlightRef: { current: boolean };
}): Promise<void> {
  const {
    optionsRef,
    disconnectCan,
    stopPollTimer,
    execObdCommand,
    readDtc,
    recordSamples,
    mergeTelemetry,
    setCanStatus,
    setObdState,
    transportRef,
    pollTimerRef,
    pollEpochRef,
    pollInFlightRef,
  } = deps;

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
    const pages=await discoverPidPages(cmd=>execObdCommand(cmd,'app',5000),()=>Boolean(transportRef.current));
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

    let pollCycle = 0;
    let latestSpd: number | null = null;
    let prevSpd: number | null = null;
    let latestRpm: number | null = null;
    let prevRpm: number | null = null;
    let latestThr: number | null = null;
    let latestTmp: number | null = null;
    let latestVolt: number | null = null;
    let stationarySinceAt = 0;

    const scheduleNextSerial = (delayMs: number) => {
      if (pollEpochRef.current !== serialEpoch || !transportRef.current) return;
      pollTimerRef.current = window.setTimeout(() => {
        void pollOnce();
      }, delayMs);
    };

    const pollOnce = async () => {
      if (pollInFlightRef.current || pollEpochRef.current !== serialEpoch || !transportRef.current) return;
      pollInFlightRef.current = true;
      let nextDelayMs = 800;
      try {
        const now = Date.now();
        const stationaryDurationMs = stationarySinceAt > 0 ? Math.max(0, now - stationarySinceAt) : 0;
        const currentPlan = computeAdaptiveObdPollPlan({
          speedKmh: latestSpd,
          rpm: latestRpm,
          throttlePct: latestThr,
          prevSpeedKmh: prevSpd,
          prevRpm: prevRpm,
          coolantTempC: latestTmp,
          voltage12v: latestVolt,
          stationaryDurationMs,
          transport: 'serial',
          cycle: pollCycle,
        });
        nextDelayMs = currentPlan.nextDelayMs;

        const patch: Partial<CarTelemetry> = {};
        const samples: Record<string, number | null> = {};

        const fastPids = OBD_PIDS.filter((p) => p.fast && currentPlan.fastPidKeys.includes(p.k) && pidSupported(pages,p.p));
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
              latestVolt = v;
            }
          } else if (pidDef.p && pidDef.f) {
            const bytes = parseObdHexBytes(raw, `41${pidDef.p}`);
            if (bytes && bytes.length >= pidDef.len) {
              const val = Number(pidDef.f(bytes).toFixed(pidDef.dec));
              samples[pidDef.k] = val;
              if (pidDef.k === 'spd') {
                prevSpd = latestSpd;
                latestSpd = val;
                patch.speedKmh = val;
              }
              if (pidDef.k === 'rpm') {
                prevRpm = latestRpm;
                latestRpm = val;
                patch.rpm = Math.round(val);
              }
              if (pidDef.k === 'tmp') {
                latestTmp = val;
                patch.coolantTempC = Math.round(val);
              }
              if (pidDef.k === 'thr') {
                latestThr = val;
              }
            }
          }
        }

        if (currentPlan.includeSlowPids) {
          for (const pidDef of OBD_PIDS.filter((p) => !p.fast && !p.calc && p.p && p.f && pidSupported(pages,p.p))) {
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
        pollCycle += 1;

        const maf = samples.maf;
        const spd = samples.spd;
        if (typeof maf === 'number' && typeof spd === 'number' && spd >= 5) {
          samples.cons = Number((((maf * 3600) / (14.7 * 745) / spd) * 100).toFixed(1));
        }

        const customList = optionsRef.current.customPids ?? [];
        if (currentPlan.tier !== 'parked' || pollCycle % 3 === 0) {
          for (const cp of customList) {
            if (!cp.enabled) continue;
            if (pollEpochRef.current !== serialEpoch || !transportRef.current) return;
            const cleanCmd = cp.cmd.replace(/\s+/g, '').toUpperCase();
            if (cp.header) await execObdCommand(`ATSH${cp.header}`, 'poll');
            const raw = await execObdCommand(cleanCmd, 'poll');
            publishBodyPid(raw,cleanCmd,[cp],true);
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
        }

        const afterNow = Date.now();
        if (isObdVehicleStationary(latestSpd, latestRpm, latestThr)) {
          if (stationarySinceAt === 0) stationarySinceAt = afterNow;
        } else {
          stationarySinceAt = 0;
        }
        nextDelayMs = computeAdaptiveObdPollPlan({
          speedKmh: latestSpd,
          rpm: latestRpm,
          throttlePct: latestThr,
          prevSpeedKmh: prevSpd,
          prevRpm: prevRpm,
          coolantTempC: latestTmp,
          voltage12v: latestVolt,
          stationaryDurationMs: stationarySinceAt > 0 ? Math.max(0, afterNow - stationarySinceAt) : 0,
          transport: 'serial',
          cycle: pollCycle,
        }).nextDelayMs;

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
        scheduleNextSerial(nextDelayMs);
      }
    };

    await readDtc();
    if (pollEpochRef.current !== serialEpoch || !transportRef.current) return;
    void pollOnce();
  } catch (err) {
    stopPollTimer();
    setCanStatus({
      ...INITIAL_CAN_STATUS,
      error: err instanceof Error ? err.message : t('Подключение к OBD-II USB отменено'),
    });
  }
}
