import type { CallLogItem, HardwareModules, PhoneContact } from '../types/launcher';
import {
  BACKUP_EXTRA_KEYS,
  notifyExtraStoreDirty,
  sanitizeCallLogs,
  sanitizePhoneContacts,
} from './backup';
import { safeLocalStorageSet } from './errorLog';
import { getAppLocale, t } from './i18n';
import { getNativeBridge, parseBridgeOperationResult, parseBridgePayload } from './nativeBridge';

export const CONTACTS_STORAGE_KEY = BACKUP_EXTRA_KEYS.contacts;
export const LEGACY_CONTACTS_STORAGE_KEY = 'monodrive_contacts_v1';
export const CALL_LOGS_STORAGE_KEY = BACKUP_EXTRA_KEYS.callLogs;
export const LEGACY_CALL_LOGS_STORAGE_KEY = 'monodrive_call_logs_v1';
export const CONTACTS_UPDATED_EVENT = 'moondrive:contacts-updated';

export function normalizePhoneKey(number: string): string {
  const cleaned = number.replace(/[^\d+*#]/g, '');
  return cleaned || number.trim();
}

export function getContactInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '#';
  if (/^[0-9+]/.test(trimmed)) return trimmed[0];
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function loadStoredContacts(): PhoneContact[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw =
      localStorage.getItem(CONTACTS_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_CONTACTS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizePhoneContacts(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveStoredContacts(contacts: PhoneContact[], markDirty = true): void {
  const sanitized = sanitizePhoneContacts(contacts);
  safeLocalStorageSet(CONTACTS_STORAGE_KEY, JSON.stringify(sanitized), 'CONTACTS_SAVE_ERROR');
  if (markDirty) {
    notifyExtraStoreDirty();
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CONTACTS_UPDATED_EVENT));
  }
}

export function loadStoredCallLogs(): CallLogItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw =
      localStorage.getItem(CALL_LOGS_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_CALL_LOGS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCallLogs(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function appendOutgoingCallLog(name: string, number: string): void {
  const trimmedNum = number.trim();
  if (!trimmedNum) return;
  const nowTime = new Date().toLocaleTimeString(getAppLocale(), {
    hour: '2-digit',
    minute: '2-digit',
  });
  const entry: CallLogItem = {
    id: `call-${Date.now()}`,
    name: name.trim() || trimmedNum,
    number: trimmedNum,
    time: nowTime,
    direction: 'outgoing',
  };
  const next = [entry, ...loadStoredCallLogs()].slice(0, 50);
  safeLocalStorageSet(CALL_LOGS_STORAGE_KEY, JSON.stringify(next), 'CALL_LOGS_SAVE_ERROR');
  notifyExtraStoreDirty();
}

export function readNativeContacts(): PhoneContact[] | null {
  const bridge = getNativeBridge();
  if (!bridge?.getContacts) return null;
  const parsed = parseBridgePayload<PhoneContact[]>(bridge.getContacts());
  if (!Array.isArray(parsed)) return null;
  return sanitizePhoneContacts(parsed);
}

export interface DialContactResult {
  ok: boolean;
  notice?: string;
}

export function dialContactNumber(
  name: string,
  number: string,
  hardware?: HardwareModules,
): DialContactResult {
  const trimmedNum = number.trim();
  if (!trimmedNum) {
    return { ok: false, notice: t('Не указан номер телефона') };
  }

  const bridge = getNativeBridge();
  const hasNativePhone = Boolean(bridge?.dial);
  const btReady = hardware ? hardware.bluetoothEnabled && !hardware.airplaneMode : true;

  if (!btReady && !hasNativePhone) {
    return {
      ok: false,
      notice: t('Включите Bluetooth HFP для звонков'),
    };
  }

  if (bridge?.dial) {
    const res = parseBridgeOperationResult(bridge.dial(trimmedNum));
    if (res.status === 'success') {
      appendOutgoingCallLog(name, trimmedNum);
      return {
        ok: true,
        notice: res.message ?? t('Вызов: {}', name.trim() || trimmedNum),
      };
    }
    return {
      ok: false,
      notice: res.reason ?? t('Не удалось выполнить вызов'),
    };
  }

  appendOutgoingCallLog(name, trimmedNum);
  if (typeof window !== 'undefined') {
    window.location.href = `tel:${encodeURIComponent(trimmedNum)}`;
  }
  return {
    ok: true,
    notice: t('Вызов: {}', name.trim() || trimmedNum),
  };
}
