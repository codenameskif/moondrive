import type { MonoDriveNativeBridge } from '../types/nativeBridge';

export const NATIVE_EVENTS = {
  telemetry: 'monodrive:telemetry',
  can: 'monodrive:can',
  obd: 'monodrive:obd',
  gps: 'monodrive:gps',
  media: 'monodrive:media',
  lux: 'monodrive:lux',
  hardware: 'monodrive:hardware',
  phone: 'monodrive:phone',
  apps: 'monodrive:apps',
} as const;

export function getNativeBridge(): MonoDriveNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return window.MonoDriveBridge ?? window.CarCanBridge ?? window.AndroidBridge ?? null;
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

export function sendBridgeCommand(command: string, payload?: unknown): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.sendCommand) return false;
  try {
    const serialized =
      payload === undefined
        ? undefined
        : typeof payload === 'string'
          ? payload
          : JSON.stringify(payload);
    const result = bridge.sendCommand(command, serialized);
    return result !== false;
  } catch {
    return false;
  }
}
