import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_TELEMETRY, INITIAL_CAN_STATUS, INITIAL_TPMS_STATUS } from '../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  ObdDemoScenario,
  ObdLogEntry,
  TpmsBridgeStatus,
} from '../types/launcher';
import type {
  NativeModuleStates,
  NativeModuleStatus,
  NativeObdBleScanDevice,
  NativeObdBleScanState,
  NativeObdEventPayload,
  NativeTpmsScanState,
  NativeTpmsStatus,
} from '../types/nativeBridge';
import { t } from '../utils/i18n';
import {
  awaitNativeOperation,
  getNativeBridge,
  parseBridgeOperationResult,
  parseBridgePayload,
  sendBridgeCommand,
  subscribeNativeEvent,
} from '../utils/nativeBridge';
import {
  findWebBleObdCharacteristics,
  sortNativeBleObdDevices,
  WEB_OBD_BLE_SERVICE_UUIDS,
  writeWebBleChunkedPayload,
  type WebBleCharacteristicLike,
  type WebBleGattServerLike,
} from '../utils/obdBleWeb';
import {
  convTemp,
  createInitialObdState,
  Elm327DemoEmulator,
  evalPidFormula,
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
import { extractTpmsFromObdPids, parseBleTpmsPayload } from '../utils/tpms';
import type { UseVehicleBridgeOptions, useObdAlerts } from './useObdAlerts';
import type { useObdState } from './useObdState';

export interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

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

export function localizeNativeObdError(
  code?: string | null,
  fallbackReason?: string | null,
): string | null {
  switch (code) {
    case 'BLE_HARDWARE_UNSUPPORTED':
      return t('Устройство не поддерживает Bluetooth Low Energy');
    case 'BLUETOOTH_SCAN_PERMISSION_DENIED':
      return t('Нужно разрешение Bluetooth для поиска BLE-сканера');
    case 'BLUETOOTH_PERMISSION_DENIED':
      return t('Нужно разрешение Bluetooth для подключения');
    case 'BLUETOOTH_DISABLED':
      return t('Bluetooth выключен — включите Bluetooth на устройстве');
    case 'BLE_SCANNER_UNAVAILABLE':
      return t('Системный BLE-сканер недоступен');
    case 'BLE_SCAN_FAILED':
    case 'BLE_SCAN_START_ERROR':
      return t('Не удалось запустить поиск BLE-устройств');
    case 'OBD_DEVICE_NOT_FOUND':
      return t('OBD-II адаптер не найден');
    case 'OBD_BLE_CONNECT_FAILED':
      return t('Не удалось подключиться к BLE-адаптеру');
    case 'OBD_SPP_CONNECT_FAILED':
      return t('Не удалось подключиться к Bluetooth SPP-адаптеру');
    case 'OBD_TCP_CONNECT_FAILED':
      return t('Не удалось подключиться к Wi-Fi OBD-II адаптеру');
    case 'OBD_USB_CONNECT_FAILED':
      return t('Не удалось подключиться к USB OBD-II адаптеру');
    case 'USB_PERMISSION_DENIED':
      return t('Нет разрешения на доступ к USB OBD-II адаптеру');
    case 'USB_DEVICE_NOT_FOUND':
      return t('USB OBD-II адаптер не обнаружен');
    case 'USB_HOST_UNAVAILABLE':
      return t('USB Host недоступен на устройстве');
    case 'INVALID_OBD_TCP_ADDRESS':
      return t('Укажите корректный IP:порт Wi-Fi OBD-II адаптера');
    case 'OBD_MANAGER_RELEASED':
      return t('OBD-II менеджер остановлен');
    default:
      return fallbackReason?.trim() ? fallbackReason : null;
  }
}

export function localizeBleScanStateError(
  state: Pick<NativeObdBleScanState, 'btEnabled' | 'permissionGranted' | 'bleHardware' | 'error'>,
): string | null {
  if (!state.error) return null;
  if (state.btEnabled === false) {
    return t('Bluetooth выключен — включите Bluetooth на устройстве');
  }
  if (state.permissionGranted === false) {
    return t('Нужно разрешение Bluetooth для поиска BLE-сканера');
  }
  if (state.bleHardware === false) {
    return t('Устройство не поддерживает Bluetooth Low Energy');
  }
  if (/BluetoothLeScanner/i.test(state.error)) {
    return t('Системный BLE-сканер недоступен');
  }
  const scanCodeMatch = /Ошибка BLE-сканирования Android \(код\s+(-?\d+)\)/i.exec(state.error);
  if (scanCodeMatch) {
    return t('Ошибка BLE-сканирования Android ({})', scanCodeMatch[1]);
  }
  if (/не удалось запустить ble/i.test(state.error)) {
    return t('Не удалось запустить поиск BLE-устройств');
  }
  return state.error;
}

export function mapNativeObdPidsToTelemetry(
  pids?: Record<string, number | null>,
  baseTelemetry?: Partial<CarTelemetry>,
): Partial<CarTelemetry> {
  const telemetryPatch: Partial<CarTelemetry> = { ...(baseTelemetry ?? {}) };
  if (!pids) return telemetryPatch;

  if (typeof pids.spd === 'number') telemetryPatch.speedKmh = pids.spd;
  if (typeof pids.rpm === 'number') telemetryPatch.rpm = Math.round(pids.rpm);
  if (typeof pids.tmp === 'number') telemetryPatch.coolantTempC = Math.round(pids.tmp);
  if (typeof pids.volt === 'number') telemetryPatch.voltage12v = pids.volt;
  if (typeof pids.out === 'number') telemetryPatch.outsideTempC = Math.round(pids.out);
  if (typeof pids.odo === 'number') telemetryPatch.odometerKm = Math.round(pids.odo);
  if (typeof pids.fuel === 'number') telemetryPatch.fuelLevelPct = Math.round(pids.fuel);
  const extractedTires = extractTpmsFromObdPids(pids);
  if (extractedTires) {
    telemetryPatch.tiresBar = {
      ...(telemetryPatch.tiresBar ?? {}),
      ...extractedTires,
    } as CarTelemetry['tiresBar'];
  }
  return telemetryPatch;
}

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

export type ObdPollingTier = 'active' | 'idle' | 'parked';

export interface AdaptiveObdPollInput {
  speedKmh?: number | null;
  rpm?: number | null;
  throttlePct?: number | null;
  prevSpeedKmh?: number | null;
  prevRpm?: number | null;
  coolantTempC?: number | null;
  voltage12v?: number | null;
  stationaryDurationMs?: number;
  transport: 'ble' | 'serial' | 'demo';
  cycle?: number;
}

export interface AdaptiveObdPollPlan {
  tier: ObdPollingTier;
  nextDelayMs: number;
  fastPidKeys: string[];
  includeSlowPids: boolean;
  blePidKey: string;
}

export const OBD_POLL_THRESHOLDS = {
  SPEED_MOVING_KMH: 3,
  RPM_ACTIVE: 1350,
  RPM_RUNNING_MIN: 400,
  THROTTLE_ACTIVE_PCT: 18,
  RPM_JUMP_DELTA: 220,
  SPEED_JUMP_DELTA: 2,
  PARKED_IDLE_AFTER_MS: 20_000,
} as const;

const BLE_ACTIVE_CYCLE = ['spd', 'rpm', 'thr', 'spd', 'rpm', 'tmp', 'volt', 'maf', 'load', 'iat', 'fuel', 'out'] as const;
const BLE_IDLE_CYCLE = ['rpm', 'spd', 'volt', 'tmp'] as const;
const BLE_PARKED_CYCLE = ['rpm', 'spd', 'volt'] as const;

export function isObdVehicleStationary(
  speedKmh?: number | null,
  rpm?: number | null,
  throttlePct?: number | null,
): boolean {
  const moving = typeof speedKmh === 'number' && speedKmh >= OBD_POLL_THRESHOLDS.SPEED_MOVING_KMH;
  const revving = typeof rpm === 'number' && rpm >= OBD_POLL_THRESHOLDS.RPM_ACTIVE;
  const pedalPressed =
    typeof throttlePct === 'number' && throttlePct >= OBD_POLL_THRESHOLDS.THROTTLE_ACTIVE_PCT;
  return !moving && !revving && !pedalPressed;
}

export function classifyObdPollingTier(input: AdaptiveObdPollInput): ObdPollingTier {
  const moving =
    typeof input.speedKmh === 'number' && input.speedKmh >= OBD_POLL_THRESHOLDS.SPEED_MOVING_KMH;
  const highRpm =
    typeof input.rpm === 'number' && input.rpm >= OBD_POLL_THRESHOLDS.RPM_ACTIVE;
  const pedalPressed =
    typeof input.throttlePct === 'number' &&
    input.throttlePct >= OBD_POLL_THRESHOLDS.THROTTLE_ACTIVE_PCT;
  const rpmSpike =
    typeof input.rpm === 'number' &&
    typeof input.prevRpm === 'number' &&
    Math.abs(input.rpm - input.prevRpm) >= OBD_POLL_THRESHOLDS.RPM_JUMP_DELTA;
  const speedJump =
    typeof input.speedKmh === 'number' &&
    typeof input.prevSpeedKmh === 'number' &&
    Math.abs(input.speedKmh - input.prevSpeedKmh) >= OBD_POLL_THRESHOLDS.SPEED_JUMP_DELTA;

  if (moving || highRpm || pedalPressed || rpmSpike || speedJump) {
    return 'active';
  }

  const engineRunning =
    typeof input.rpm === 'number' && input.rpm >= OBD_POLL_THRESHOLDS.RPM_RUNNING_MIN;
  const stationaryMs = Math.max(0, input.stationaryDurationMs ?? 0);
  if (engineRunning && stationaryMs < OBD_POLL_THRESHOLDS.PARKED_IDLE_AFTER_MS) {
    return 'idle';
  }

  return 'parked';
}

export function computeAdaptiveObdPollPlan(input: AdaptiveObdPollInput): AdaptiveObdPollPlan {
  const tier = classifyObdPollingTier(input);
  const cycle = Math.max(0, Math.floor(input.cycle ?? 0));
  const coolantHot = typeof input.coolantTempC === 'number' && input.coolantTempC >= 96;
  const voltageLow = typeof input.voltage12v === 'number' && input.voltage12v <= 12.2;

  let nextDelayMs: number;
  if (tier === 'active') {
    nextDelayMs = input.transport === 'ble' ? 500 : input.transport === 'demo' ? 750 : 800;
  } else if (tier === 'idle') {
    nextDelayMs = input.transport === 'ble' ? 5_000 : input.transport === 'demo' ? 2_000 : 4_000;
  } else {
    nextDelayMs = input.transport === 'ble' ? 9_000 : input.transport === 'demo' ? 4_000 : 7_500;
  }

  const fastPidKeys: string[] = ['spd', 'rpm'];
  if (tier === 'active') {
    fastPidKeys.push('thr');
    if (cycle % 2 === 0) fastPidKeys.push('load');
    if (coolantHot || cycle % 2 === 0) fastPidKeys.push('tmp');
    if (voltageLow || cycle % 2 === 0) fastPidKeys.push('volt');
    if (cycle % 2 === 1 && typeof input.rpm === 'number' && input.rpm >= 1200) {
      fastPidKeys.push('oilp');
    }
  } else if (tier === 'idle') {
    fastPidKeys.push('volt');
    if (coolantHot || cycle % 2 === 0) fastPidKeys.push('tmp');
    if (cycle % 2 === 0) fastPidKeys.push('thr');
  } else {
    fastPidKeys.push('volt');
    if (coolantHot || cycle % 3 === 0) fastPidKeys.push('tmp');
  }

  const includeSlowPids =
    tier === 'active' ? cycle % 5 === 0 : cycle % 4 === 0;

  const blePidKey =
    tier === 'active'
      ? BLE_ACTIVE_CYCLE[cycle % BLE_ACTIVE_CYCLE.length]
      : tier === 'idle'
        ? BLE_IDLE_CYCLE[cycle % BLE_IDLE_CYCLE.length]
        : BLE_PARKED_CYCLE[cycle % BLE_PARKED_CYCLE.length];

  return {
    tier,
    nextDelayMs,
    fastPidKeys,
    includeSlowPids,
    blePidKey,
  };
}

export async function closeObdOnVisibilityPause(opts: {
  reason: 'hidden' | 'pagehide';
  hasActiveTransport: () => boolean;
  disconnectCan: () => Promise<void> | void;
  hasBleTpms: () => boolean;
  disconnectBleTpms: () => void;
  onPauseDemo?: () => void;
  isDemoActive?: () => boolean;
}): Promise<boolean> {
  let closedAny = false;
  if (opts.hasActiveTransport()) {
    await opts.disconnectCan();
    closedAny = true;
  } else if (opts.reason === 'pagehide' && opts.isDemoActive?.()) {
    await opts.disconnectCan();
    closedAny = true;
  } else if (opts.reason === 'hidden' && opts.isDemoActive?.()) {
    opts.onPauseDemo?.();
    closedAny = true;
  }
  if (opts.hasBleTpms()) {
    opts.disconnectBleTpms();
    closedAny = true;
  }
  return closedAny;
}

export interface UseObdTransportDeps {
  optionsRef: { readonly current: UseVehicleBridgeOptions };
  alerts: ReturnType<typeof useObdAlerts>;
  state: ReturnType<typeof useObdState>;
  isDemoActiveRef: { current: () => boolean };
  hasActiveTransportRef: { current: () => boolean };
}

export function useObdTransport({
  optionsRef,
  alerts,
  state,
  isDemoActiveRef,
  hasActiveTransportRef,
}: UseObdTransportDeps) {
  const {
    setTelemetry,
    setCanStatus,
    canStatusRef,
    setTpmsStatus,
    setObdState,
    appendLog,
    recordSamples,
    mergeTelemetry,
    seedDriftScenario,
    resetSessionState,
  } = state;
  const { notifyDtcCodes, clearDriftAlertCooldowns } = alerts;

  const [demoScenario, setDemoScenarioState] = useState<ObdDemoScenario>('normal');
  const [blePickerOpen, setBlePickerOpen] = useState<boolean>(false);
  const [bleConnectingAddress, setBleConnectingAddress] = useState<string | null>(null);
  const [blePickerError, setBlePickerError] = useState<string | null>(null);
  const [bleScanState, setBleScanState] = useState<NativeObdBleScanState>(() => ({
    scanning: false,
    devices: [],
    permissionGranted: true,
    btEnabled: true,
    bleHardware: true,
    error: null,
  }));
  const [tpmsScanState, setTpmsScanState] = useState<NativeTpmsScanState>(() => ({
    scanning: false,
    devices: [],
    permissionGranted: true,
    btEnabled: true,
    bleHardware: true,
    error: null,
  }));

  const wsRef = useRef<WebSocket | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pollEpochRef = useRef<number>(0);
  const pollInFlightRef = useRef<boolean>(false);
  const transportRef = useRef<ObdTransport | null>(null);
  const bleTpmsCloseRef = useRef<(() => void) | null>(null);
  const demoActiveRef = useRef<boolean>(false);
  const demoEmuRef = useRef<Elm327DemoEmulator>(new Elm327DemoEmulator());

  isDemoActiveRef.current = () => demoActiveRef.current;
  hasActiveTransportRef.current = () => transportRef.current !== null;

  const stopPollTimer = useCallback(() => {
    pollEpochRef.current += 1;
    pollInFlightRef.current = false;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const execObdCommand = useCallback(
    async (cmd: string, src: ObdLogEntry['src'] = 'app', timeoutMs?: number): Promise<string> => {
      const cleanCmd = cmd.trim().toUpperCase();
      if (!cleanCmd) return '';
      appendLog('tx', cleanCmd, src);

      try {
        let raw = '';
        const nativeBridge = getNativeBridge();
        if (demoActiveRef.current) {
          raw = demoEmuRef.current.execCommand(cleanCmd);
        } else if (transportRef.current) {
          raw = await transportRef.current.sendCmd(cleanCmd, timeoutMs);
        } else if (nativeBridge?.sendObdRawAsync) {
          const opRes = await awaitNativeOperation(
            (reqId) => nativeBridge.sendObdRawAsync!(cleanCmd, reqId),
            Math.max(4_000, (timeoutMs ?? 2_200) + 1_500),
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

    setDemoScenarioState('normal');
    resetSessionState();
  }, [resetSessionState, stopPollTimer]);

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
        vals.push([
          t(label),
          displayUnit ? `${displayVal.toFixed(dec)} ${displayUnit}` : displayVal.toFixed(dec),
        ]);
      }

      setObdState((prev) => ({
        ...prev,
        ff: { code, vals },
        ffBusy: false,
      }));
    } catch {
      setObdState((prev) => ({ ...prev, ffBusy: false }));
    }
  }, [execObdCommand, optionsRef, setObdState]);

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

      notifyDtcCodes(allCodes);

      if (st.length > 0) {
        void readFreezeFrame();
      } else {
        setObdState((prev) => ({ ...prev, ff: { none: true } }));
      }
    } catch {
      setObdState((prev) => ({ ...prev, dtcBusy: false }));
    }
  }, [canStatusRef, execObdCommand, notifyDtcCodes, readFreezeFrame, setCanStatus, setObdState]);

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
  }, [appendLog, execObdCommand, setCanStatus, setObdState]);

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
    [appendLog, execObdCommand, setCanStatus, setObdState],
  );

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

    const scheduleNextDemo = (delayMs: number) => {
      if (!demoActiveRef.current || pollEpochRef.current !== demoEpoch) return;
      pollTimerRef.current = window.setTimeout(() => {
        void tickDemo();
      }, delayMs);
    };

    const tickDemo = async () => {
      if (!demoActiveRef.current || pollEpochRef.current !== demoEpoch || pollInFlightRef.current) return;
      let nextDemoDelayMs = 800;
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
    disconnectCan,
    execObdCommand,
    mergeTelemetry,
    optionsRef,
    readDtc,
    recordSamples,
    setCanStatus,
    setObdState,
    stopPollTimer,
  ]);

  const toggleDemoObd = useCallback(async () => {
    if (demoActiveRef.current || canStatusRef.current.source === 'demo-emu') {
      await disconnectCan();
    } else {
      await startDemoObd();
    }
  }, [canStatusRef, disconnectCan, startDemoObd]);

  // Listen for Android Head-Unit Native Bridge or CustomEvents (with per-module status checks)
  useEffect(() => {
    const bridge = getNativeBridge();
    if (bridge) {
      const modStates = parseBridgePayload<NativeModuleStates>(bridge.getModuleStates?.());
      const obdModule =
        parseBridgePayload<NativeModuleStatus>(bridge.getObdStatus?.()) ?? modStates?.obd ?? null;
      const canModule =
        parseBridgePayload<NativeModuleStatus>(bridge.getCanStatus?.()) ?? modStates?.can ?? null;
      const tpmsModule =
        parseBridgePayload<NativeTpmsStatus>(bridge.getTpmsStatus?.()) ?? modStates?.tpms ?? null;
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
          reconnecting: Boolean(activeModule.reconnecting),
          reconnectAttempt: activeModule.reconnectAttempt ?? 0,
          autoReconnect: activeModule.autoReconnect ?? true,
          lastAddress: activeModule.lastAddress ?? null,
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
          reconnecting: false,
          reconnectAttempt: 0,
          autoReconnect: activeModule?.autoReconnect ?? true,
          lastAddress: activeModule?.lastAddress ?? null,
        });
      } else {
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          connected: false,
          source: 'disconnected',
          adapterName: activeModule?.adapterName ?? null,
          protocol: activeModule?.protocol ?? null,
          error: activeModule?.error ?? null,
          reconnecting: Boolean(activeModule?.reconnecting),
          reconnectAttempt: activeModule?.reconnectAttempt ?? 0,
          autoReconnect: activeModule?.autoReconnect ?? true,
          lastAddress: activeModule?.lastAddress ?? null,
        });
      }

      if (tpmsModule) {
        setTpmsStatus({
          connected: Boolean(tpmsModule.connected),
          source: tpmsModule.connected ? (tpmsModule.source ?? 'ble-tpms') : 'none',
          deviceName: tpmsModule.deviceName ?? null,
          lastFrameAt: tpmsModule.lastFrameAt ?? (tpmsModule.connected ? Date.now() : null),
          error: tpmsModule.error ?? null,
          reconnecting: Boolean(tpmsModule.reconnecting),
          reconnectAttempt: tpmsModule.reconnectAttempt ?? 0,
          autoReconnect: tpmsModule.autoReconnect ?? true,
          lastAddress: tpmsModule.lastAddress ?? null,
        });
        if (tpmsModule.tiresBar) {
          mergeTelemetry({ tiresBar: tpmsModule.tiresBar as CarTelemetry['tiresBar'] });
        }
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

      const telemetryPatch = mapNativeObdPidsToTelemetry(detail.pids, detail.telemetry);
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
        const nextReconnecting =
          typeof detail.reconnecting === 'boolean' ? detail.reconnecting : Boolean(prev.reconnecting && !nextConnected);
        return {
          ...prev,
          connected: nextConnected,
          source: nextConnected
            ? detail.source ?? (prev.source === 'disconnected' ? 'android-bridge' : prev.source)
            : 'disconnected',
          adapterName:
            detail.adapterName ??
            (nextConnected || nextReconnecting ? prev.adapterName : null) ??
            (nextConnected ? 'ELM327 Android' : null),
          protocol: detail.protocol ?? prev.protocol ?? (nextConnected ? 'OBD-II Auto' : null),
          baudRate: detail.baudRate ?? prev.baudRate,
          dtcCodes: detail.dtcCodes ?? prev.dtcCodes,
          dtcCount: detail.dtcCodes ? detail.dtcCodes.length : prev.dtcCount,
          lastFrameAt: nextConnected ? Date.now() : prev.lastFrameAt,
          error: detail.error !== undefined ? detail.error : null,
          reconnecting: nextConnected ? false : nextReconnecting,
          reconnectAttempt:
            typeof detail.reconnectAttempt === 'number'
              ? detail.reconnectAttempt
              : nextConnected
                ? 0
                : prev.reconnectAttempt ?? 0,
          autoReconnect:
            typeof detail.autoReconnect === 'boolean' ? detail.autoReconnect : prev.autoReconnect ?? true,
          lastAddress: detail.lastAddress !== undefined ? detail.lastAddress : prev.lastAddress ?? null,
        };
      });
    };

    const handleNativeTpmsEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeTpmsStatus>).detail;
      if (!detail || typeof detail !== 'object') return;
      const isConnected = detail.connected !== false;
      if (detail.tiresBar) {
        mergeTelemetry({ tiresBar: detail.tiresBar as CarTelemetry['tiresBar'] });
      }
      setTpmsStatus((prev) => ({
        connected: isConnected,
        source: isConnected ? (detail.source ?? 'ble-tpms') : 'none',
        deviceName: detail.deviceName !== undefined ? detail.deviceName : prev.deviceName,
        lastFrameAt: isConnected ? (detail.lastFrameAt ?? Date.now()) : prev.lastFrameAt,
        error: detail.error !== undefined ? detail.error : null,
        reconnecting: isConnected
          ? false
          : typeof detail.reconnecting === 'boolean'
            ? detail.reconnecting
            : Boolean(prev.reconnecting),
        reconnectAttempt:
          typeof detail.reconnectAttempt === 'number'
            ? detail.reconnectAttempt
            : isConnected
              ? 0
              : prev.reconnectAttempt ?? 0,
        autoReconnect:
          typeof detail.autoReconnect === 'boolean' ? detail.autoReconnect : prev.autoReconnect ?? true,
        lastAddress: detail.lastAddress !== undefined ? detail.lastAddress : prev.lastAddress ?? null,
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

    const handleNativeBleScanEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeObdBleScanState>).detail;
      if (!detail || typeof detail !== 'object') return;
      setBleScanState({
        scanning: Boolean(detail.scanning),
        devices: Array.isArray(detail.devices) ? sortNativeBleObdDevices(detail.devices) : [],
        permissionGranted: detail.permissionGranted,
        btEnabled: detail.btEnabled,
        bleHardware: detail.bleHardware,
        error: localizeBleScanStateError(detail),
      });
    };

    const handleNativeTpmsScanEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeTpmsScanState>).detail;
      if (!detail || typeof detail !== 'object') return;
      const sortedDevices = Array.isArray(detail.devices)
        ? [...detail.devices].sort(
            (a, b) =>
              Number(Boolean(b.tpmsLikely)) - Number(Boolean(a.tpmsLikely)) ||
              Number(Boolean(b.bonded)) - Number(Boolean(a.bonded)) ||
              (b.rssi ?? -120) - (a.rssi ?? -120),
          )
        : [];
      setTpmsScanState({
        scanning: Boolean(detail.scanning),
        devices: sortedDevices,
        permissionGranted: detail.permissionGranted,
        btEnabled: detail.btEnabled,
        bleHardware: detail.bleHardware,
        error: localizeBleScanStateError(detail),
      });
    };

    const unsubTelemetry = subscribeNativeEvent('telemetry', handleNativeEvent);
    const unsubCan = subscribeNativeEvent('can', handleNativeEvent);
    const unsubObd = subscribeNativeEvent('obd', handleNativeObdEvent);
    const unsubTpms = subscribeNativeEvent('tpms', handleNativeTpmsEvent);
    const unsubMcu = subscribeNativeEvent('mcu', handleNativeMcuEvent);
    const unsubBleScan = subscribeNativeEvent('obdBleScan', handleNativeBleScanEvent);
    const unsubTpmsScan = subscribeNativeEvent('tpmsScan', handleNativeTpmsScanEvent);
    return () => {
      unsubTelemetry();
      unsubCan();
      unsubObd();
      unsubTpms();
      unsubMcu();
      unsubBleScan();
      unsubTpmsScan();
    };
  }, [appendLog, canStatusRef, mergeTelemetry, recordSamples, setCanStatus, setObdState, setTpmsStatus]);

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
    [appendLog, disconnectCan, mergeTelemetry, recordSamples, setCanStatus],
  );

  const connectNativeObdTransport = useCallback(
    async (
      transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp',
      addressOrPort = 'auto',
    ): Promise<{ ok: boolean; error?: string }> => {
      const bridge = getNativeBridge();
      if (!bridge?.connectObdAsync && !bridge?.connectObd) {
        return { ok: false, error: t('Android Bridge недоступен в браузерном режиме') };
      }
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

      const timeoutMs = transport === 'ble' ? 35_000 : 20_000;
      const res = bridge.connectObdAsync
        ? await awaitNativeOperation(
            (reqId) => bridge.connectObdAsync!(transport, addressOrPort, reqId),
            timeoutMs,
          )
        : await awaitNativeOperation(
            () => bridge.connectObd!(transport, addressOrPort),
            5_000,
          );

      if (res.status !== 'success') {
        const errMsg =
          localizeNativeObdError(res.code, res.reason || res.message) ??
          t('Не удалось подключиться ({})', transport);
        appendLog('err', errMsg, 'app');
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          connected: false,
          source: 'disconnected',
          error: errMsg,
        });
        return { ok: false, error: errMsg };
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
      return { ok: true };
    },
    [appendLog, disconnectCan, readDtc, setCanStatus, setObdState],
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
    [connectNativeObdTransport, setCanStatus],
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

          const fastPids = OBD_PIDS.filter((p) => p.fast && currentPlan.fastPidKeys.includes(p.k));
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
  }, [
    connectNativeObdTransport,
    disconnectCan,
    execObdCommand,
    mergeTelemetry,
    optionsRef,
    readDtc,
    recordSamples,
    setCanStatus,
    setObdState,
    stopPollTimer,
  ]);

  const refreshNativeBleScanState = useCallback(() => {
    const bridge = getNativeBridge();
    const raw = bridge?.getObdBleScanState?.();
    const parsed = parseBridgePayload<NativeObdBleScanState>(raw);
    if (parsed && typeof parsed === 'object') {
      setBleScanState({
        scanning: Boolean(parsed.scanning),
        devices: Array.isArray(parsed.devices) ? sortNativeBleObdDevices(parsed.devices) : [],
        permissionGranted: parsed.permissionGranted,
        btEnabled: parsed.btEnabled,
        bleHardware: parsed.bleHardware,
        error: localizeBleScanStateError(parsed),
      });
    }
  }, []);

  const rescanBleObd = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.startObdBleScan) return;
    setBlePickerError(null);
    const res = parseBridgePayload<{ status?: string; code?: string; reason?: string }>(
      bridge.startObdBleScan(),
    );
    if (res && res.status && res.status !== 'success') {
      setBlePickerError(
        localizeNativeObdError(res.code, res.reason) ??
          t('Не удалось запустить поиск BLE-устройств'),
      );
    }
    refreshNativeBleScanState();
  }, [refreshNativeBleScanState]);

  const stopBleScanObd = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.stopObdBleScan?.();
    refreshNativeBleScanState();
  }, [refreshNativeBleScanState]);

  const closeBlePicker = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.stopObdBleScan?.();
    setBleConnectingAddress(null);
    setBlePickerError(null);
    setBlePickerOpen(false);
  }, []);

  const selectBleObdDevice = useCallback(
    async (device: NativeObdBleScanDevice) => {
      const bridge = getNativeBridge();
      bridge?.stopObdBleScan?.();
      setBleConnectingAddress(device.address);
      setBlePickerError(null);
      const preferredTransport = device.recommendedTransport === 'bt-spp' ? 'bt-spp' : 'ble';
      const outcome = await connectNativeObdTransport(preferredTransport, device.address);
      setBleConnectingAddress(null);
      if (outcome.ok) {
        setBlePickerOpen(false);
      } else {
        setBlePickerError(outcome.error ?? t('Не удалось подключиться к BLE-адаптеру'));
      }
    },
    [connectNativeObdTransport],
  );

  const requestBleScanPermission = useCallback(async () => {
    const bridge = getNativeBridge();
    if (!bridge) return;
    if (typeof bridge.requestPermissionAsync === 'function') {
      await awaitNativeOperation(
        (reqId) => bridge.requestPermissionAsync!('bluetooth', reqId),
        20_000,
      );
      const afterBtState = parseBridgePayload<NativeObdBleScanState>(
        bridge.getObdBleScanState?.(),
      );
      if (afterBtState?.permissionGranted !== true) {
        await awaitNativeOperation(
          (reqId) => bridge.requestPermissionAsync!('location', reqId),
          20_000,
        );
      }
    } else if (typeof bridge.requestAllRuntimePermissions === 'function') {
      bridge.requestAllRuntimePermissions();
    }
    rescanBleObd();
  }, [rescanBleObd]);

  const openBleBluetoothSettings = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.openSystemSettings?.('bluetooth');
  }, []);

  // Connect via Native BLE Scanner Picker / SPP ELM327 or Web Bluetooth Fallback
  const connectBleObd = useCallback(async () => {
    const bridge = getNativeBridge();
    if (bridge?.connectObdAsync || bridge?.connectObd) {
      if (typeof bridge.startObdBleScan === 'function') {
        setBlePickerError(null);
        setBleConnectingAddress(null);
        setBlePickerOpen(true);
        refreshNativeBleScanState();
        const scanRes = parseBridgePayload<{ status?: string; code?: string; reason?: string }>(
          bridge.startObdBleScan(),
        );
        if (scanRes && scanRes.status && scanRes.status !== 'success') {
          setBlePickerError(localizeNativeObdError(scanRes.code, scanRes.reason));
        }
        refreshNativeBleScanState();
        return;
      }

      const adapters = parseBridgePayload<
        Array<{ transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp'; addressOrPort: string; obdLikely?: boolean }>
      >(bridge.getObdAdapters?.());
      const preferred =
        adapters?.find((a) => (a.transport === 'bt-spp' || a.transport === 'ble') && a.obdLikely) ??
        adapters?.find((a) => a.transport === 'ble' || a.transport === 'bt-spp');
      await connectNativeObdTransport(preferred?.transport ?? 'ble', preferred?.addressOrPort ?? 'auto');
      return;
    }

    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: {
          acceptAllDevices?: boolean;
          optionalServices?: Array<number | string>;
        }) => Promise<{
          name?: string;
          gatt?: { connect: () => Promise<BluetoothGattServerLike> };
          addEventListener?: (type: string, listener: (ev: Event) => void) => void;
          removeEventListener?: (type: string, listener: (ev: Event) => void) => void;
        }>;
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
  }, [
    appendLog,
    connectNativeObdTransport,
    disconnectCan,
    execObdCommand,
    mergeTelemetry,
    recordSamples,
    refreshNativeBleScanState,
    setCanStatus,
    setObdState,
    stopPollTimer,
  ]);

  const refreshNativeTpmsState = useCallback(() => {
    const bridge = getNativeBridge();
    const rawScan = parseBridgePayload<NativeTpmsScanState>(bridge?.getTpmsScanState?.());
    if (rawScan && typeof rawScan === 'object') {
      const sortedDevices = Array.isArray(rawScan.devices)
        ? [...rawScan.devices].sort(
            (a, b) =>
              Number(Boolean(b.tpmsLikely)) - Number(Boolean(a.tpmsLikely)) ||
              Number(Boolean(b.bonded)) - Number(Boolean(a.bonded)) ||
              (b.rssi ?? -120) - (a.rssi ?? -120),
          )
        : [];
      setTpmsScanState({
        scanning: Boolean(rawScan.scanning),
        devices: sortedDevices,
        permissionGranted: rawScan.permissionGranted,
        btEnabled: rawScan.btEnabled,
        bleHardware: rawScan.bleHardware,
        error: localizeBleScanStateError(rawScan),
      });
    }
    const rawStatus = parseBridgePayload<NativeTpmsStatus>(bridge?.getTpmsStatus?.());
    if (rawStatus && typeof rawStatus === 'object') {
      setTpmsStatus((prev) => ({
        ...prev,
        connected: Boolean(rawStatus.connected),
        source: rawStatus.connected ? (rawStatus.source ?? 'ble-tpms') : 'none',
        deviceName: rawStatus.deviceName ?? prev.deviceName,
        lastFrameAt: rawStatus.lastFrameAt ?? prev.lastFrameAt,
        error: rawStatus.error ?? null,
        reconnecting: Boolean(rawStatus.reconnecting),
        reconnectAttempt: rawStatus.reconnectAttempt ?? 0,
        autoReconnect: rawStatus.autoReconnect ?? prev.autoReconnect ?? true,
        lastAddress: rawStatus.lastAddress ?? prev.lastAddress ?? null,
      }));
    }
  }, [setTpmsStatus]);

  const startTpmsScan = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.startTpmsBleScan) return;
    bridge.startTpmsBleScan();
    refreshNativeTpmsState();
  }, [refreshNativeTpmsState]);

  const stopTpmsScan = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.stopTpmsBleScan?.();
    refreshNativeTpmsState();
  }, [refreshNativeTpmsState]);

  const setObdAutoReconnectEnabled = useCallback(
    (enabled: boolean) => {
      getNativeBridge()?.setObdAutoReconnect?.(enabled);
      setCanStatus((prev) => ({
        ...prev,
        autoReconnect: enabled,
        ...(enabled ? {} : { reconnecting: false }),
      }));
    },
    [setCanStatus],
  );

  const triggerObdReconnect = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.triggerObdReconnect) return;
    const raw = bridge.triggerObdReconnect();
    if (raw === undefined || raw === null) return;
    const res = parseBridgeOperationResult(raw);
    if (res.status !== 'success') {
      const errMsg = localizeNativeObdError(res.code, res.reason) ?? res.reason ?? null;
      if (errMsg) {
        setCanStatus((prev) => ({ ...prev, error: errMsg }));
      }
    }
  }, [setCanStatus]);

  const setTpmsAutoReconnectEnabled = useCallback(
    (enabled: boolean) => {
      getNativeBridge()?.setTpmsAutoReconnect?.(enabled);
      setTpmsStatus((prev) => ({
        ...prev,
        autoReconnect: enabled,
        ...(enabled ? {} : { reconnecting: false }),
      }));
    },
    [setTpmsStatus],
  );

  const triggerTpmsReconnect = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.triggerTpmsReconnect) return;
    const raw = bridge.triggerTpmsReconnect();
    if (raw === undefined || raw === null) return;
    const res = parseBridgeOperationResult(raw);
    if (res.status !== 'success') {
      const errMsg = localizeNativeObdError(res.code, res.reason) ?? res.reason ?? null;
      if (errMsg) {
        setTpmsStatus((prev) => ({ ...prev, error: errMsg }));
      }
    }
  }, [setTpmsStatus]);

  const connectNativeTpmsDevice = useCallback(
    async (address = 'auto'): Promise<{ ok: boolean; error?: string }> => {
      const bridge = getNativeBridge();
      if (!bridge?.connectBleTpmsAsync && !bridge?.connectBleTpms) {
        return { ok: false, error: t('Нативный модуль BLE TPMS недоступен') };
      }
      bridge.stopTpmsBleScan?.();
      setTpmsStatus((prev) => ({
        ...prev,
        connected: false,
        source: 'none',
        error: t('Подключение к BLE TPMS...'),
      }));

      const res = bridge.connectBleTpmsAsync
        ? await awaitNativeOperation((reqId) => bridge.connectBleTpmsAsync!(address, reqId), 20_000)
        : await awaitNativeOperation(() => bridge.connectBleTpms!(address), 10_000);

      if (res.status !== 'success') {
        const errMsg =
          localizeNativeObdError(res.code, res.reason || res.message) ??
          t('Не удалось подключить BLE TPMS');
        setTpmsStatus((prev) => ({
          ...prev,
          connected: false,
          source: 'none',
          error: errMsg,
        }));
        return { ok: false, error: errMsg };
      }

      const fresh = parseBridgePayload<NativeTpmsStatus>(bridge.getTpmsStatus?.());
      setTpmsStatus((prev) => ({
        connected: fresh?.connected ?? true,
        source: 'ble-tpms',
        deviceName: res.name || fresh?.deviceName || prev.deviceName || 'BLE TPMS',
        lastFrameAt: fresh?.lastFrameAt ?? Date.now(),
        error: null,
        reconnecting: false,
        reconnectAttempt: 0,
        autoReconnect: fresh?.autoReconnect ?? prev.autoReconnect ?? true,
        lastAddress: res.address || fresh?.lastAddress || (address !== 'auto' ? address : prev.lastAddress ?? null),
      }));
      if (fresh?.tiresBar) {
        mergeTelemetry({ tiresBar: fresh.tiresBar as CarTelemetry['tiresBar'] });
      }
      appendLog('mark', res.message || t('Подключён Bluetooth TPMS: {}', res.name || 'BLE TPMS'), 'app');
      return { ok: true };
    },
    [appendLog, mergeTelemetry, setTpmsStatus],
  );

  const disconnectBleTpms = useCallback(() => {
    if (bleTpmsCloseRef.current) {
      try {
        bleTpmsCloseRef.current();
      } catch {
        // Ignore BLE TPMS close errors
      }
      bleTpmsCloseRef.current = null;
    }
    try {
      getNativeBridge()?.disconnectBleTpms?.();
    } catch {
      // Ignore native disconnect errors
    }
    setTpmsStatus((prev) => ({
      ...INITIAL_TPMS_STATUS,
      autoReconnect: prev.autoReconnect ?? true,
      lastAddress: prev.lastAddress ?? null,
    }));
    setTelemetry((prev) => ({
      ...prev,
      tiresBar: EMPTY_TELEMETRY.tiresBar,
    }));
  }, [setTelemetry, setTpmsStatus]);

  // Connect standalone Bluetooth LE TPMS receiver/sensors via Native Android BLE TPMS or Web Bluetooth Fallback
  const connectBleTpms = useCallback(async () => {
    const bridge = getNativeBridge();
    if (bridge?.connectBleTpmsAsync || bridge?.connectBleTpms) {
      const outcome = await connectNativeTpmsDevice('auto');
      if (!outcome.ok && bridge.startTpmsBleScan) {
        startTpmsScan();
      }
      return;
    }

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
  }, [appendLog, connectNativeTpmsDevice, mergeTelemetry, setTpmsStatus, startTpmsScan]);

  const sendCanCommand = useCallback(
    (command: string, payload?: unknown): boolean => {
      if (demoActiveRef.current && applyDemoCanCommand(command, payload, mergeTelemetry, appendLog)) {
        return true;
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

  useEffect(() => {
    const handlePause = (reason: 'hidden' | 'pagehide') => {
      if (getNativeBridge()) return;
      void closeObdOnVisibilityPause({
        reason,
        hasActiveTransport: () => transportRef.current !== null || wsRef.current !== null,
        disconnectCan,
        hasBleTpms: () => bleTpmsCloseRef.current !== null,
        disconnectBleTpms,
        isDemoActive: () => demoActiveRef.current,
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handlePause('hidden');
      } else if (document.visibilityState === 'visible') {
        refreshNativeBleScanState();
        refreshNativeTpmsState();
      }
    };
    const onWindowFocus = () => {
      refreshNativeBleScanState();
      refreshNativeTpmsState();
    };
    const onPageHide = () => {
      handlePause('pagehide');
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('pagehide', onPageHide);
      stopPollTimer();
      if (wsRef.current) wsRef.current.close();
      if (transportRef.current) void transportRef.current.close();
      if (bleTpmsCloseRef.current) bleTpmsCloseRef.current();
    };
  }, [
    disconnectBleTpms,
    disconnectCan,
    refreshNativeBleScanState,
    refreshNativeTpmsState,
    stopPollTimer,
  ]);

  return {
    demoScenario,
    setDemoScenario,
    blePickerOpen,
    bleScanState,
    tpmsScanState,
    bleConnectingAddress,
    blePickerError,
    closeBlePicker,
    rescanBleObd,
    stopBleScanObd,
    selectBleObdDevice,
    requestBleScanPermission,
    openBleBluetoothSettings,
    connectWsCan,
    connectSerialObd,
    connectBleObd,
    connectWifiObd,
    connectNativeObdTransport,
    setObdAutoReconnectEnabled,
    triggerObdReconnect,
    refreshNativeTpmsState,
    startTpmsScan,
    stopTpmsScan,
    connectNativeTpmsDevice,
    setTpmsAutoReconnectEnabled,
    triggerTpmsReconnect,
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
  };
}
