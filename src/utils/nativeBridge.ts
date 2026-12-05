import type {
  MoonDriveNativeBridge,
  NativeHardwareActionResult,
} from '../types/nativeBridge';

export const NATIVE_EVENTS = {
  telemetry: 'moondrive:telemetry',
  can: 'moondrive:can',
  obd: 'moondrive:obd',
  gps: 'moondrive:gps',
  media: 'moondrive:media',
  lux: 'moondrive:lux',
  hardware: 'moondrive:hardware',
  phone: 'moondrive:phone',
  apps: 'moondrive:apps',
} as const;

export const LEGACY_NATIVE_EVENTS: Record<keyof typeof NATIVE_EVENTS, string> = {
  telemetry: 'monodrive:telemetry',
  can: 'monodrive:can',
  obd: 'monodrive:obd',
  gps: 'monodrive:gps',
  media: 'monodrive:media',
  lux: 'monodrive:lux',
  hardware: 'monodrive:hardware',
  phone: 'monodrive:phone',
  apps: 'monodrive:apps',
};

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
    } catch {
      return null;
    }
  }
  return raw;
}

export function parseHardwareActionResult(raw: unknown): NativeHardwareActionResult {
  if (raw === true) return { status: 'changed' };
  if (raw === false || raw === null || raw === undefined) {
    return { status: 'rejected' };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === 'true' || trimmed === 'changed') return { status: 'changed' };
    if (trimmed === 'unavailable') return { status: 'unavailable' };
    if (trimmed === 'false' || trimmed === 'rejected') return { status: 'rejected' };
    const parsed = parseBridgePayload<Partial<NativeHardwareActionResult>>(trimmed);
    if (
      parsed &&
      (parsed.status === 'changed' ||
        parsed.status === 'rejected' ||
        parsed.status === 'unavailable')
    ) {
      return {
        status: parsed.status,
        enabled: parsed.enabled,
        reason: parsed.reason,
        openedSettings: parsed.openedSettings,
      };
    }
    return { status: 'rejected' };
  }
  if (typeof raw === 'object') {
    const obj = raw as Partial<NativeHardwareActionResult>;
    if (
      obj.status === 'changed' ||
      obj.status === 'rejected' ||
      obj.status === 'unavailable'
    ) {
      return {
        status: obj.status,
        enabled: obj.enabled,
        reason: obj.reason,
        openedSettings: obj.openedSettings,
      };
    }
  }
  return { status: 'rejected' };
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
  } catch {
    return false;
  }
}
