import type { ActiveScreen } from '../types/launcher';
import type { DeviceFeaturesSnapshot, MoonDriveNativeBridge, SystemCapabilities } from '../types/nativeBridge';
import { normalizeDevicePerformance, readWebFeatures } from './adaptive';
import { resolveHeadUnitAccess } from './headUnitCompatibility';
import { getNativeBridge, parseBridgePayload } from './nativeBridge';

export const AUTOMOTIVE_SESSION_KEY = 'moondrive_automotive_session_v1';
const MAX_SESSION_AGE = 12 * 60 * 60 * 1000;
const SCREENS: readonly ActiveScreen[] = ['home','media','phone','apps','settings','checklist','weather','map'];

export function readSessionScreen(storage: Pick<Storage, 'getItem'>, now = Date.now()): ActiveScreen | null {
  try {
    const v = JSON.parse(storage.getItem(AUTOMOTIVE_SESSION_KEY) ?? 'null');
    if (v?.schema !== 1 || !SCREENS.includes(v.screen) || typeof v.at !== 'number' ||
        !Number.isFinite(v.at) || v.at > now || now-v.at > MAX_SESSION_AGE) return null;
    return v.screen;
  } catch { return null; }
}

export function checkpointScreen(storage: Pick<Storage,'setItem'>, screen: ActiveScreen, now = Date.now()): boolean {
  if (!SCREENS.includes(screen)) return false;
  try {
    storage.setItem(AUTOMOTIVE_SESSION_KEY, JSON.stringify({schema:1,screen,at:now}));
    return true;
  } catch { return false; }
}
export function initialAutomotiveScreen(): ActiveScreen {
  // A browser/PWA or older native bridge retains the previous startup behavior.
  if (typeof window === 'undefined' || !getNativeBridge()?.getAutomotiveCore) return 'home';
  try { return readSessionScreen(localStorage) ?? 'home'; } catch { return 'home'; }
}

function safe<T>(getter: (() => T | string | null | undefined) | undefined): T | null {
  try { return parseBridgePayload<T>(getter?.()); } catch { return null; }
}

export function collectAutomotiveProfile(bridge: MoonDriveNativeBridge | null = getNativeBridge()) {
  const features = safe<Partial<DeviceFeaturesSnapshot>>(bridge?.getDeviceFeatures?.bind(bridge));
  const caps = safe<Partial<SystemCapabilities>>(bridge?.getSystemCapabilities?.bind(bridge));
  const performance = normalizeDevicePerformance(safe<unknown>(bridge?.getPerformanceInfo?.bind(bridge)));
  const state = safe<Record<string, unknown>>(bridge?.getAutomotiveCore?.bind(bridge));
  return {
    schemaVersion: 1,
    runtime: bridge ? 'android' : 'web',
    performance,
    web: readWebFeatures(),
    capabilities: resolveHeadUnitAccess(!!bridge, features, caps, {
      toggle: typeof bridge?.setHardwareModule === 'function',
      settings: typeof bridge?.openSystemSettings === 'function',
    }),
    // Only facts actually observed; no inference that a particular OEM supports raw CAN.
    hardware: {
      bluetooth: features?.bluetoothHardware ?? null,
      ble: features?.bleHardware ?? null,
      gps: features?.gpsHardware ?? null,
      usbHost: features?.usbHostOtg ?? null,
      wifi: features?.wifiHardware ?? null,
      fmDirect: caps?.canControlFmTuner ?? null,
      volumeDirect: caps?.canSetVolume ?? null,
      brightnessDirect: caps?.canSetBrightness ?? null,
    },
    lifecycle: state?.schemaVersion === 1 ? state : null,
  };
}
