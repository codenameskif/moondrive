import { getNativeBridge } from './nativeBridge';
import { noteRouteProviderResult } from './navigationProviders';

/** Separate from all profile, backup, debug reports and GitHub configuration. */
const WEB_KEY = 'moondrive:tomtom:credential:v1';
export const TOMTOM_PROVIDER_ID='tomtom';
export const TOMTOM_KEY_GUIDE='https://docs.tomtom.com/platform/documentation/my-tomtom/how-to-get-a-tomtom-api-key';
export function normalizeTomTomKey(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const key=input.trim();
  return /^[A-Za-z0-9_.-]{8,256}$/.test(key) ? key : null;
}
export function readTomTomKey(): string | null {
  try {
    const bridge=getNativeBridge();
    if (bridge) return normalizeTomTomKey(bridge.getTomTomApiKey?.());
    return normalizeTomTomKey(localStorage.getItem(WEB_KEY));
  } catch { return null; }
}
export function saveTomTomKey(input: string): boolean {
  const key=input.trim() ? normalizeTomTomKey(input) : '';
  if (key===null) return false;
  try {
    const bridge=getNativeBridge();
    if (bridge) {
      // Never fall back to plaintext on native Android.
      if (bridge.setTomTomApiKey?.(key)!==true) return false;
    } else {
      if(key) localStorage.setItem(WEB_KEY,key); else localStorage.removeItem(WEB_KEY);
    }
    noteRouteProviderResult(TOMTOM_PROVIDER_ID,true);
    return true;
  } catch { return false; }
}
