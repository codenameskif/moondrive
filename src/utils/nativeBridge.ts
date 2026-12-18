import type {
  MoonDriveNativeBridge,
  NativeHardwareActionResult,
  NativeOperationResult,
} from '../types/nativeBridge';
import { recordAppError } from './errorLog';
import { t } from './i18n';

export const NATIVE_EVENTS = {
  telemetry: 'moondrive:telemetry',
  can: 'moondrive:can',
  obd: 'moondrive:obd',
  tpms: 'moondrive:tpms',
  gps: 'moondrive:gps',
  media: 'moondrive:media',
  lux: 'moondrive:lux',
  hardware: 'moondrive:hardware',
  mcu: 'moondrive:mcu',
  permissions: 'moondrive:permissions',
  system: 'moondrive:system',
  anr: 'moondrive:anr',
  launcher: 'moondrive:launcher',
  operation: 'moondrive:operation',
  phone: 'moondrive:phone',
  apps: 'moondrive:apps',
  wifi: 'moondrive:wifi',
  bluetoothScan: 'moondrive:bluetooth_scan',
  obdBleScan: 'moondrive:obd_ble_scan',
  tpmsScan: 'moondrive:tpms_scan',
  update: 'moondrive:update',
} as const;

export const LEGACY_NATIVE_EVENTS: Record<keyof typeof NATIVE_EVENTS, string> = {
  telemetry: 'monodrive:telemetry',
  can: 'monodrive:can',
  obd: 'monodrive:obd',
  tpms: 'monodrive:tpms',
  gps: 'monodrive:gps',
  media: 'monodrive:media',
  lux: 'monodrive:lux',
  hardware: 'monodrive:hardware',
  mcu: 'monodrive:mcu',
  permissions: 'monodrive:permissions',
  system: 'monodrive:system',
  anr: 'monodrive:anr',
  launcher: 'monodrive:launcher',
  operation: 'monodrive:operation',
  phone: 'monodrive:phone',
  apps: 'monodrive:apps',
  wifi: 'monodrive:wifi',
  bluetoothScan: 'monodrive:bluetooth_scan',
  obdBleScan: 'monodrive:obd_ble_scan',
  tpmsScan: 'monodrive:tpms_scan',
  update: 'monodrive:update',
};

let opCounter = 0;

export function generateBridgeRequestId(prefix = 'op'): string {
  opCounter += 1;
  return `${prefix}-${Date.now()}-${opCounter}`;
}

export function subscribeNativeEvent(
  key: keyof typeof NATIVE_EVENTS,
  handler: (ev: Event) => void,
): () => void {
  const primary = NATIVE_EVENTS[key];
  const legacy = LEGACY_NATIVE_EVENTS[key];
  window.addEventListener(primary, handler);
  if (legacy !== primary) {
    window.addEventListener(legacy, handler);
  }
  return () => {
    window.removeEventListener(primary, handler);
    if (legacy !== primary) {
      window.removeEventListener(legacy, handler);
    }
  };
}

export function getNativeBridge(): MoonDriveNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return (
    window.MoonDriveBridge ??
    window.MonoDriveBridge ??
    window.CarCanBridge ??
    window.AndroidBridge ??
    null
  );
}

export function parseBridgePayload<T>(raw: T | string | null | undefined): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed) as T;
    } catch (err) {
      recordAppError({
        level: 'warn',
        source: 'bridge',
        code: 'BRIDGE_JSON_PARSE',
        message: err instanceof Error ? err.message : t('Ошибка парсинга ответа нативного моста'),
        details: { sample: trimmed.slice(0, 120) },
      });
      return null;
    }
  }
  return raw;
}

function normalizeBridgeStatus(
  status: string | undefined,
): NativeHardwareActionResult['status'] | null {
  if (status === 'success' || status === 'changed') return 'success';
  if (status === 'rejected') return 'rejected';
  if (status === 'unavailable') return 'unavailable';
  if (status === 'error') return 'error';
  return null;
}

export function parseHardwareActionResult(raw: unknown): NativeHardwareActionResult {
  if (raw === true) return { status: 'success' };
  if (raw === false || raw === null || raw === undefined) {
    return { status: 'rejected' };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === 'true' || trimmed === 'changed' || trimmed === 'success') {
      return { status: 'success' };
    }
    if (trimmed === 'unavailable') return { status: 'unavailable' };
    if (trimmed === 'error') return { status: 'error' };
    if (trimmed === 'false' || trimmed === 'rejected') return { status: 'rejected' };
    const parsed = parseBridgePayload<Partial<NativeHardwareActionResult> & { status?: string }>(
      trimmed,
    );
    const normalized = normalizeBridgeStatus(parsed?.status);
    if (parsed && normalized) {
      return {
        ...parsed,
        status: normalized,
      };
    }
    return { status: 'error', reason: t('Некорректный ответ нативного модуля') };
  }
  if (typeof raw === 'object') {
    const obj = raw as Partial<NativeHardwareActionResult> & { status?: string };
    const normalized = normalizeBridgeStatus(obj.status);
    if (normalized) {
      return {
        ...obj,
        status: normalized,
      };
    }
  }
  return { status: 'error', reason: t('Неподдерживаемый формат ответа нативного модуля') };
}

export const parseBridgeOperationResult = parseHardwareActionResult;

export function awaitNativeOperation(
  invoke: (requestId: string) => unknown,
  timeoutMs = 20_000,
): Promise<NativeOperationResult> {
  const requestId = generateBridgeRequestId();
  return new Promise((resolve) => {
    let settled = false;
    let timerId: number | null = null;

    const cleanup = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      unsub();
    };

    const unsub = subscribeNativeEvent('operation', (ev: Event) => {
      const detail = (ev as CustomEvent<NativeOperationResult>).detail;
      if (!detail || typeof detail !== 'object') return;
      if (detail.requestId !== requestId) return;
      if (settled) return;
      settled = true;
      cleanup();
      resolve(parseBridgeOperationResult(detail));
    });

    timerId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        status: 'error',
        code: 'ASYNC_TIMEOUT',
        requestId,
        reason: t('Превышено время ожидания ответа от Android Core'),
      });
    }, timeoutMs);

    try {
      const immediateRaw = invoke(requestId);
      const immediate = parseBridgeOperationResult(immediateRaw);
      if (!immediate.pending) {
        if (!settled) {
          settled = true;
          cleanup();
          resolve(immediate);
        }
      }
    } catch (err) {
      if (!settled) {
        settled = true;
        cleanup();
        resolve({
          status: 'error',
          code: 'BRIDGE_INVOKE_ERROR',
          requestId,
          reason: err instanceof Error ? err.message : t('Ошибка вызова нативного метода'),
        });
      }
    }
  });
}

export function sendBridgeCommand(command: string, payload?: unknown): boolean {
  const bridge = getNativeBridge();
  if (typeof bridge?.sendCommand !== 'function') return false;
  try {
    const serialized =
      payload === undefined
        ? undefined
        : typeof payload === 'string'
          ? payload
          : JSON.stringify(payload);
    const result = bridge.sendCommand(command, serialized);
    return result === true;
  } catch (err) {
    recordAppError({
      level: 'error',
      source: 'bridge',
      code: 'BRIDGE_COMMAND_ERROR',
      message: err instanceof Error ? err.message : t('Ошибка команды моста: {}', command),
    });
    return false;
  }
}
