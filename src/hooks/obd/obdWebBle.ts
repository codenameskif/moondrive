import { INITIAL_CAN_STATUS, INITIAL_TPMS_STATUS } from '../../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  ObdDiagnosticsState,
  ObdLogEntry,
  TpmsBridgeStatus,
} from '../../types/launcher';
import { t } from '../../utils/i18n';
import {
  findWebBleObdCharacteristics,
  WEB_OBD_BLE_SERVICE_UUIDS,
  writeWebBleChunkedPayload,
  type WebBleCharacteristicLike,
  type WebBleGattServerLike,
} from '../../utils/obdBleWeb';
import {
  OBD_PID_BY_KEY,
  parseMilAndReadiness,
  parseObdHexBytes,
  parseVinFromRaw,
} from '../../utils/obdDiagnostics';
import { parseBleTpmsPayload } from '../../utils/tpms';
import { computeAdaptiveObdPollPlan, isObdVehicleStationary } from './obdPolling';

export type BluetoothGattCharacteristicLike = WebBleCharacteristicLike;
export type BluetoothGattServerLike = WebBleGattServerLike;

export interface ObdTransport {
  sendCmd: (cmd: string, timeoutMs?: number) => Promise<string>;
  close: () => Promise<void> | void;
}

export function isBluetoothBlockedByPolicy(): boolean {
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

export function formatBleErrorMessage(err: unknown, fallback: string): string {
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

interface WebBluetoothNavigator extends Navigator {
  bluetooth?: {
    requestDevice: (opts: {
      acceptAllDevices?: boolean;
      optionalServices?: Array<number | string>;
    }) => Promise<{
      name?: string;
      gatt?: { connect: () => Promise<BluetoothGattServerLike> };
      watchAdvertisements?: () => Promise<void>;
      addEventListener?: (type: string, listener: (ev: Event) => void) => void;
      removeEventListener?: (type: string, listener: (ev: Event) => void) => void;
    }>;
  };
}

export async function connectWebBleObd(deps: {
  disconnectCan: () => Promise<void>;
  stopPollTimer: () => void;
  execObdCommand: (cmd: string, src?: ObdLogEntry['src'], timeoutMs?: number) => Promise<string>;
  appendLog: (kind: ObdLogEntry['kind'], msg: string, src?: ObdLogEntry['src']) => void;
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
    disconnectCan,
    stopPollTimer,
    execObdCommand,
    appendLog,
    recordSamples,
    mergeTelemetry,
    setCanStatus,
    setObdState,
    transportRef,
    pollTimerRef,
    pollEpochRef,
    pollInFlightRef,
  } = deps;

  const nav = navigator as WebBluetoothNavigator;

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

  try {
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: WEB_OBD_BLE_SERVICE_UUIDS,
    });
    if (!device.gatt) {
      throw new Error(t('Выбранное устройство не поддерживает GATT'));
    }
    const server = await device.gatt.connect();

    const matched = await findWebBleObdCharacteristics(server);
    if (!matched) {
      if (server.connected) server.disconnect();
      throw new Error(t('Не найден UART/OBD-II GATT сервис на Bluetooth устройстве'));
    }
    const { notifyChar, writeChar } = matched;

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
      if (buffer.length > 4096) buffer = buffer.slice(-1024);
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
    const sendBleCmd = (cmd: string, timeoutMs = 2200): Promise<string> => {
      const task = bleQueue.then(
        () =>
          new Promise<string>((resolve) => {
            buffer = '';
            pendingTimer = window.setTimeout(() => {
              pendingTimer = null;
              pendingResolve = null;
              buffer = '';
              resolve('TIMEOUT');
            }, timeoutMs);
            pendingResolve = (chunk: string) => {
              if (pendingTimer !== null) {
                window.clearTimeout(pendingTimer);
                pendingTimer = null;
              }
              resolve(chunk);
            };
            void writeWebBleChunkedPayload(writeChar, encoder.encode(`${cmd}\r`)).catch(() => {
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

    let disconnectedByApp = false;
    let currentBleTransport: ObdTransport | null = null;
    const onGattDisconnected = () => {
      if (disconnectedByApp) return;
      disconnectedByApp = true;
      device.removeEventListener?.('gattserverdisconnected', onGattDisconnected);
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
      notifyChar.removeEventListener('characteristicvaluechanged', onCharValue);
      if (transportRef.current === currentBleTransport) {
        transportRef.current = null;
      }
      stopPollTimer();
      setCanStatus((prev) => ({
        ...prev,
        connected: false,
        source: 'disconnected',
        error: t('Соединение с BLE OBD-II адаптером разорвано'),
      }));
      appendLog('err', t('Соединение с BLE OBD-II адаптером разорвано'), 'app');
    };
    device.addEventListener?.('gattserverdisconnected', onGattDisconnected);

    currentBleTransport = {
      sendCmd: sendBleCmd,
      close: () => {
        disconnectedByApp = true;
        device.removeEventListener?.('gattserverdisconnected', onGattDisconnected);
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
        notifyChar.removeEventListener('characteristicvaluechanged', onCharValue);
        if (server.connected) server.disconnect();
      },
    };
    transportRef.current = currentBleTransport;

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

    await execObdCommand('ATZ', 'app', 4000);
    await new Promise((resolve) => window.setTimeout(resolve, 150));
    await execObdCommand('ATE0', 'app', 2200);
    await execObdCommand('ATL0', 'app', 2200);
    await execObdCommand('ATS0', 'app', 2200);
    await execObdCommand('ATSP0', 'app', 2200);
    await execObdCommand('0100', 'app', 7500);
    const atdpRaw = await execObdCommand('ATDP', 'app', 2200);
    const cleanProto = atdpRaw
      .replace(/>/g, '')
      .replace(/AUTO,/gi, '')
      .trim();
    if (cleanProto && !/TIMEOUT|ERROR|\?/i.test(cleanProto)) {
      setCanStatus((prev) => ({ ...prev, protocol: cleanProto }));
    }
    const vinRaw = await execObdCommand('0902', 'app', 3500);
    const raw0101 = await execObdCommand('0101', 'app', 3500);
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

    let step = 0;
    let latestSpd: number | null = null;
    let prevSpd: number | null = null;
    let latestRpm: number | null = null;
    let prevRpm: number | null = null;
    let latestThr: number | null = null;
    let latestTmp: number | null = null;
    let latestVolt: number | null = null;
    let stationarySinceAt = 0;

    const scheduleNextBle = (delayMs: number) => {
      if (pollEpochRef.current !== bleEpoch || !transportRef.current) return;
      pollTimerRef.current = window.setTimeout(() => {
        void tickBle();
      }, delayMs);
    };

    const tickBle = async () => {
      if (pollInFlightRef.current || pollEpochRef.current !== bleEpoch || !transportRef.current) return;
      pollInFlightRef.current = true;
      let nextDelayMs = 500;
      try {
        const now = Date.now();
        const currentPlan = computeAdaptiveObdPollPlan({
          speedKmh: latestSpd,
          rpm: latestRpm,
          throttlePct: latestThr,
          prevSpeedKmh: prevSpd,
          prevRpm: prevRpm,
          coolantTempC: latestTmp,
          voltage12v: latestVolt,
          stationaryDurationMs: stationarySinceAt > 0 ? Math.max(0, now - stationarySinceAt) : 0,
          transport: 'ble',
          cycle: step,
        });
        nextDelayMs = currentPlan.nextDelayMs;

        const k = currentPlan.blePidKey;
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
            latestVolt = v;
          }
        } else if (def.p && def.f) {
          const bytes = parseObdHexBytes(raw, `41${def.p}`);
          if (bytes && bytes.length >= def.len) {
            const val = Number(def.f(bytes).toFixed(def.dec));
            samples[def.k] = val;
            if (def.k === 'spd') {
              prevSpd = latestSpd;
              latestSpd = val;
              patch.speedKmh = val;
            }
            if (def.k === 'rpm') {
              prevRpm = latestRpm;
              latestRpm = val;
              patch.rpm = Math.round(val);
            }
            if (def.k === 'tmp') {
              latestTmp = val;
              patch.coolantTempC = Math.round(val);
            }
            if (def.k === 'thr') latestThr = val;
            if (def.k === 'out') patch.outsideTempC = Math.round(val);
            if (def.k === 'fuel') patch.fuelLevelPct = Math.round(val);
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
          transport: 'ble',
          cycle: step,
        }).nextDelayMs;

        if (Object.keys(samples).length > 0) recordSamples(samples);
        if (Object.keys(patch).length > 0) mergeTelemetry(patch, { skipObdSync: true });
      } finally {
        pollInFlightRef.current = false;
        scheduleNextBle(nextDelayMs);
      }
    };

    if (disconnectedByApp || !transportRef.current) return;
    void tickBle();
  } catch (err) {
    stopPollTimer();
    setCanStatus({
      ...INITIAL_CAN_STATUS,
      error: formatBleErrorMessage(err, t('Не удалось подключить BLE OBD-II адаптер')),
    });
  }
}

export async function connectWebBleTpms(deps: {
  bleTpmsCloseRef: { current: (() => void) | null };
  mergeTelemetry: (patch: Partial<CarTelemetry>, opts?: { skipObdSync?: boolean }) => void;
  setTpmsStatus: React.Dispatch<React.SetStateAction<TpmsBridgeStatus>>;
  appendLog: (kind: ObdLogEntry['kind'], msg: string, src?: ObdLogEntry['src']) => void;
}): Promise<void> {
  const { bleTpmsCloseRef, mergeTelemetry, setTpmsStatus, appendLog } = deps;
  const nav = navigator as WebBluetoothNavigator;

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
}
