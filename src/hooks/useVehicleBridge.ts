import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_TELEMETRY, INITIAL_CAN_STATUS } from '../data/defaults';
import type { CallLogItem, CanBusStatus, CarTelemetry, PhoneContact } from '../types/launcher';

export interface ActiveMediaAppInfo {
  name?: string;
  packageName?: string;
  iconDataUrl?: string;
}

export interface MonoDriveNativeBridge {
  getTelemetry?: () => Partial<CarTelemetry> | string;
  sendCommand?: (command: string, payload?: unknown) => boolean | void;
  setFmFrequency?: (freq: string) => void;
  dial?: (number: string) => void;
  getLux?: () => number | null;
  getActiveMediaApp?: () => ActiveMediaAppInfo | string | null;
  openMediaApp?: (packageName?: string) => void;
  getContacts?: () => PhoneContact[] | string | null;
  getCallLogs?: () => CallLogItem[] | string | null;
  reboot?: () => void;
  shutdown?: () => void;
}

declare global {
  interface Window {
    MonoDriveBridge?: MonoDriveNativeBridge;
    AndroidBridge?: MonoDriveNativeBridge;
    CarCanBridge?: MonoDriveNativeBridge;
  }
}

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

function getNativeBridge(): MonoDriveNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return window.MonoDriveBridge ?? window.CarCanBridge ?? window.AndroidBridge ?? null;
}

function parseObdHexBytes(raw: string, pidPrefix: string): number[] | null {
  const clean = raw.replace(/[\r\n> ]+/g, '').toUpperCase();
  const idx = clean.indexOf(pidPrefix.toUpperCase());
  if (idx === -1) return null;
  const dataHex = clean.slice(idx + pidPrefix.length);
  const bytes: number[] = [];
  for (let i = 0; i + 1 < dataHex.length; i += 2) {
    const byte = Number.parseInt(dataHex.slice(i, i + 2), 16);
    if (Number.isNaN(byte)) break;
    bytes.push(byte);
  }
  return bytes;
}

function parseDtcCodes(raw: string): string[] {
  const clean = raw.replace(/[\r\n> ]+/g, '').toUpperCase();
  const idx = clean.indexOf('43');
  if (idx === -1) return [];
  const hex = clean.slice(idx + 2);
  const codes: string[] = [];
  const prefixes = ['P', 'C', 'B', 'U'];
  for (let i = 0; i + 3 < hex.length; i += 4) {
    const b1 = Number.parseInt(hex.slice(i, i + 2), 16);
    const b2 = Number.parseInt(hex.slice(i + 2, i + 4), 16);
    if (Number.isNaN(b1) || Number.isNaN(b2) || (b1 === 0 && b2 === 0)) continue;
    const p = prefixes[(b1 & 0xc0) >> 6];
    const d1 = (b1 & 0x30) >> 4;
    const d2 = (b1 & 0x0f).toString(16).toUpperCase();
    const d3 = ((b2 & 0xf0) >> 4).toString(16).toUpperCase();
    const d4 = (b2 & 0x0f).toString(16).toUpperCase();
    codes.push(`${p}${d1}${d2}${d3}${d4}`);
  }
  return codes;
}

export function useVehicleBridge() {
  const [telemetry, setTelemetry] = useState<CarTelemetry>(EMPTY_TELEMETRY);
  const [canStatus, setCanStatus] = useState<CanBusStatus>(INITIAL_CAN_STATUS);

  const wsRef = useRef<WebSocket | null>(null);
  const serialPortRef = useRef<SerialPortLike | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const bleServerRef = useRef<BluetoothGattServerLike | null>(null);
  const tripTrackerRef = useRef<{ startMs: number | null; speedSum: number; samples: number; lastTickMs: number | null }>({
    startMs: null,
    speedSum: 0,
    samples: 0,
    lastTickMs: null,
  });

  const mergeTelemetry = useCallback((patch: Partial<CarTelemetry>) => {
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

      // Compute live trip stats from real OBD/CAN speed if head unit doesn't supply tripKm directly
      if (typeof patch.speedKmh === 'number' && patch.tripKm === undefined) {
        const nowMs = Date.now();
        const tracker = tripTrackerRef.current;
        if (tracker.startMs === null && patch.speedKmh > 0) {
          tracker.startMs = nowMs;
        }
        if (tracker.lastTickMs !== null && patch.speedKmh > 0) {
          const dtHours = (nowMs - tracker.lastTickMs) / 3_600_000;
          const distDelta = patch.speedKmh * dtHours;
          next.tripKm = Number(((prev.tripKm ?? 0) + distDelta).toFixed(2));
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

    setCanStatus((prev) => ({
      ...prev,
      lastFrameAt: Date.now(),
    }));
  }, []);

  const disconnectCan = useCallback(async () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore WS close errors
      }
      wsRef.current = null;
    }
    if (serialPortRef.current) {
      try {
        await serialPortRef.current.close();
      } catch {
        // Ignore serial close errors
      }
      serialPortRef.current = null;
    }
    if (bleServerRef.current?.connected) {
      try {
        bleServerRef.current.disconnect();
      } catch {
        // Ignore BLE disconnect errors
      }
      bleServerRef.current = null;
    }
    tripTrackerRef.current = { startMs: null, speedSum: 0, samples: 0, lastTickMs: null };
    setCanStatus(INITIAL_CAN_STATUS);
    setTelemetry(EMPTY_TELEMETRY);
  }, []);

  // Listen for Android Head-Unit Native Bridge or CustomEvents
  useEffect(() => {
    const bridge = getNativeBridge();
    if (bridge) {
      setCanStatus({
        connected: true,
        source: 'android-bridge',
        adapterName: 'Android ГУ CAN Bridge',
        protocol: 'CAN-Bus HAL',
        baudRate: 500000,
        dtcCount: null,
        dtcCodes: [],
        lastFrameAt: Date.now(),
        error: null,
      });
      try {
        const raw = bridge.getTelemetry?.();
        if (raw) {
          const parsed = typeof raw === 'string' ? (JSON.parse(raw) as Partial<CarTelemetry>) : raw;
          mergeTelemetry(parsed);
        }
      } catch {
        // Ignore malformed initial native payload
      }
    }

    const handleNativeEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<Partial<CarTelemetry> & { dtcCodes?: string[]; protocol?: string }>;
      if (!customEv.detail || typeof customEv.detail !== 'object') return;
      mergeTelemetry(customEv.detail);
      setCanStatus((prev) => ({
        ...prev,
        connected: true,
        source: prev.source === 'disconnected' ? 'android-bridge' : prev.source,
        adapterName: prev.adapterName ?? 'Android ГУ CAN Bridge',
        protocol: customEv.detail.protocol ?? prev.protocol ?? 'CAN-Bus HAL',
        dtcCodes: customEv.detail.dtcCodes ?? prev.dtcCodes,
        dtcCount: customEv.detail.dtcCodes ? customEv.detail.dtcCodes.length : prev.dtcCount,
        lastFrameAt: Date.now(),
        error: null,
      }));
    };

    window.addEventListener('monodrive:telemetry', handleNativeEvent);
    window.addEventListener('monodrive:can', handleNativeEvent);
    return () => {
      window.removeEventListener('monodrive:telemetry', handleNativeEvent);
      window.removeEventListener('monodrive:can', handleNativeEvent);
    };
  }, [mergeTelemetry]);

  // Connect via WebSocket CAN-Bus Gateway (local head-unit service / slcand / SocketCAN bridge)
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
          error: 'Подключение к шлюзу CAN...',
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
        };

        ws.onmessage = (msg) => {
          try {
            const data = JSON.parse(String(msg.data)) as Partial<CarTelemetry> & {
              dtcCodes?: string[];
              protocol?: string;
              baudRate?: number;
            };
            mergeTelemetry(data);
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
            error: `Не удалось подключиться к ${url}`,
          }));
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
          error: 'Некорректный адрес WebSocket CAN-шлюза',
        });
      }
    },
    [disconnectCan, mergeTelemetry],
  );

  // Connect via Web Serial ELM327 OBD-II USB Adapter
  const connectSerialObd = useCallback(async () => {
    const nav = navigator as Navigator & {
      serial?: { requestPort: () => Promise<SerialPortLike> };
    };
    if (!nav.serial) {
      setCanStatus((prev) => ({
        ...prev,
        error: 'Web Serial недоступен в этом браузере. Используйте Chrome/WebView на ГУ или CAN WebSocket.',
      }));
      return;
    }

    await disconnectCan();
    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 38400 });
      serialPortRef.current = port;

      if (!port.writable || !port.readable) {
        throw new Error('Последовательный порт недоступен для чтения/записи');
      }

      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      const writer = port.writable.getWriter();
      const reader = port.readable.getReader();

      const sendAt = async (cmd: string): Promise<string> => {
        await writer.write(encoder.encode(`${cmd}\r`));
        let buffer = '';
        const deadline = Date.now() + 900;
        while (Date.now() < deadline) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            buffer += decoder.decode(value);
            if (buffer.includes('>')) break;
          }
        }
        return buffer;
      };

      await sendAt('ATZ');
      await sendAt('ATE0');
      await sendAt('ATSP0');
      const protoRaw = await sendAt('ATDP');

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

      const pollOnce = async () => {
        try {
          const spd = parseObdHexBytes(await sendAt('010D'), '410D');
          const rpm = parseObdHexBytes(await sendAt('010C'), '410C');
          const clt = parseObdHexBytes(await sendAt('0105'), '4105');
          const amb = parseObdHexBytes(await sendAt('0146'), '4146');
          const soc = parseObdHexBytes(await sendAt('015B'), '415B');
          const odo = parseObdHexBytes(await sendAt('01A6'), '41A6');
          const voltRaw = await sendAt('ATRV');
          const voltMatch = voltRaw.match(/(\d+(?:\.\d+)?)\s*V/i);
          const dtcRaw = await sendAt('03');
          const dtcs = parseDtcCodes(dtcRaw);

          const patch: Partial<CarTelemetry> = {};
          if (spd && spd.length >= 1) patch.speedKmh = spd[0];
          if (rpm && rpm.length >= 2) patch.rpm = Math.round((rpm[0] * 256 + rpm[1]) / 4);
          if (clt && clt.length >= 1) patch.coolantTempC = clt[0] - 40;
          if (amb && amb.length >= 1) patch.outsideTempC = amb[0] - 40;
          if (soc && soc.length >= 1) patch.batterySoc = Math.round((soc[0] * 100) / 255);
          if (odo && odo.length >= 4) {
            patch.odometerKm = Math.round(
              ((odo[0] << 24) + (odo[1] << 16) + (odo[2] << 8) + odo[3]) / 10,
            );
          }
          if (voltMatch) patch.voltage12v = Number.parseFloat(voltMatch[1]);

          if (Object.keys(patch).length > 0) {
            mergeTelemetry(patch);
          }
          setCanStatus((prev) => ({
            ...prev,
            dtcCodes: dtcs,
            dtcCount: dtcs.length,
            lastFrameAt: Date.now(),
          }));
        } catch {
          setCanStatus((prev) => ({
            ...prev,
            error: 'Потеряна связь с OBD-II USB адаптером',
          }));
        }
      };

      void pollOnce();
      pollTimerRef.current = window.setInterval(() => {
        void pollOnce();
      }, 1500);
    } catch (err) {
      setCanStatus({
        ...INITIAL_CAN_STATUS,
        error: err instanceof Error ? err.message : 'Подключение к OBD-II USB отменено',
      });
    }
  }, [disconnectCan, mergeTelemetry]);

  // Connect via Web Bluetooth BLE ELM327 OBD-II Adapter
  const connectBleObd = useCallback(async () => {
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
        error: 'Web Bluetooth недоступен в текущем браузере.',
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
        throw new Error('Выбранное устройство не поддерживает GATT');
      }
      const server = await device.gatt.connect();
      bleServerRef.current = server;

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
        throw new Error('Не найден UART/OBD-II GATT сервис на Bluetooth устройстве');
      }

      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      let buffer = '';

      await notifyChar.startNotifications();
      notifyChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
        const target = ev.target as unknown as BluetoothGattCharacteristicLike;
        if (!target.value) return;
        buffer += decoder.decode(target.value);
        if (!buffer.includes('>')) return;

        const chunk = buffer;
        buffer = '';
        const patch: Partial<CarTelemetry> = {};

        const spd = parseObdHexBytes(chunk, '410D');
        if (spd && spd.length >= 1) patch.speedKmh = spd[0];
        const rpm = parseObdHexBytes(chunk, '410C');
        if (rpm && rpm.length >= 2) patch.rpm = Math.round((rpm[0] * 256 + rpm[1]) / 4);
        const clt = parseObdHexBytes(chunk, '4105');
        if (clt && clt.length >= 1) patch.coolantTempC = clt[0] - 40;
        const amb = parseObdHexBytes(chunk, '4146');
        if (amb && amb.length >= 1) patch.outsideTempC = amb[0] - 40;
        const soc = parseObdHexBytes(chunk, '415B');
        if (soc && soc.length >= 1) patch.batterySoc = Math.round((soc[0] * 100) / 255);
        const voltMatch = chunk.match(/(\d+(?:\.\d+)?)\s*V/i);
        if (voltMatch) patch.voltage12v = Number.parseFloat(voltMatch[1]);

        if (Object.keys(patch).length > 0) {
          mergeTelemetry(patch);
        }
      });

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

      const writeCmd = async (cmd: string) => {
        if (writeChar) {
          await writeChar.writeValue(encoder.encode(`${cmd}\r`));
        }
      };

      await writeCmd('ATZ');
      await writeCmd('ATE0');
      await writeCmd('ATSP0');

      const cmds = ['010D', '010C', '0146', '015B', 'ATRV'];
      let step = 0;
      pollTimerRef.current = window.setInterval(() => {
        const cmd = cmds[step % cmds.length];
        step += 1;
        void writeCmd(cmd);
      }, 450);
    } catch (err) {
      setCanStatus({
        ...INITIAL_CAN_STATUS,
        error: err instanceof Error ? err.message : 'Не удалось подключить BLE OBD-II адаптер',
      });
    }
  }, [disconnectCan, mergeTelemetry]);

  const sendCanCommand = useCallback((command: string, payload?: unknown): boolean => {
    const bridge = getNativeBridge();
    if (bridge?.sendCommand) {
      bridge.sendCommand(command, payload);
      return true;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'can_command', command, payload }));
      return true;
    }
    return false;
  }, []);

  const resetTrip = useCallback(() => {
    tripTrackerRef.current = { startMs: null, speedSum: 0, samples: 0, lastTickMs: null };
    setTelemetry((prev) => ({
      ...prev,
      tripKm: prev.tripKm !== null ? 0 : null,
      avgSpeedKmh: prev.avgSpeedKmh !== null ? 0 : null,
      driveMinutes: prev.driveMinutes !== null ? 0 : null,
    }));
  }, []);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) window.clearInterval(pollTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      if (bleServerRef.current?.connected) bleServerRef.current.disconnect();
    };
  }, []);

  return {
    telemetry,
    canStatus,
    connectWsCan,
    connectSerialObd,
    connectBleObd,
    disconnectCan,
    sendCanCommand,
    resetTrip,
  };
}
