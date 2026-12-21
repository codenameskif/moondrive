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

const T9_CHAR_MAP: Record<string, string> = {
  a: '2', b: '2', c: '2',
  d: '3', e: '3', f: '3',
  g: '4', h: '4', i: '4',
  j: '5', k: '5', l: '5',
  m: '6', n: '6', o: '6',
  p: '7', q: '7', r: '7', s: '7',
  t: '8', u: '8', v: '8',
  w: '9', x: '9', y: '9', z: '9',
  // Russian / Cyrillic T9 layout
  а: '2', б: '2', в: '2', г: '2',
  д: '3', е: '3', ё: '3', ж: '3', з: '3',
  и: '4', й: '4', к: '4', л: '4',
  м: '5', н: '5', о: '5', п: '5',
  р: '6', с: '6', т: '6', у: '6',
  ф: '7', х: '7', ц: '7', ч: '7',
  ш: '8', щ: '8', ъ: '8', ы: '8',
  ь: '9', э: '9', ю: '9', я: '9',
  // Kazakh-specific Cyrillic extensions mapped to base letters
  ә: '2', ғ: '2', қ: '4', ң: '5', ө: '6', ұ: '6', ү: '6', һ: '7', і: '4',
};

export function textToT9Digits(text: string): string {
  const lower = text.toLowerCase();
  let out = '';
  for (let i = 0; i < lower.length; i += 1) {
    const ch = lower[i];
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (T9_CHAR_MAP[ch]) {
      out += T9_CHAR_MAP[ch];
    }
  }
  return out;
}

export function matchT9Contacts(
  contacts: PhoneContact[],
  dialed: string,
  limit = 3,
): PhoneContact[] {
  const query = dialed.replace(/\D/g, '');
  if (!query || contacts.length === 0) return [];

  const ranked: Array<{ contact: PhoneContact; score: number }> = [];

  for (const contact of contacts) {
    const phoneDigits = contact.number.replace(/\D/g, '');
    const fullNameDigits = textToT9Digits(contact.name);
    const words = contact.name.split(/\s+/).filter(Boolean).map(textToT9Digits);

    let bestScore = Infinity;

    if (phoneDigits) {
      if (phoneDigits === query) {
        bestScore = Math.min(bestScore, 0);
      } else if (phoneDigits.startsWith(query)) {
        bestScore = Math.min(bestScore, 10);
      } else if (
        phoneDigits.length > query.length + 1 &&
        (phoneDigits.startsWith(`7${query}`) ||
          phoneDigits.startsWith(`8${query}`) ||
          phoneDigits.startsWith(`1${query}`))
      ) {
        bestScore = Math.min(bestScore, 15);
      } else if (phoneDigits.includes(query)) {
        bestScore = Math.min(bestScore, 40);
      }
    }

    if (fullNameDigits) {
      if (fullNameDigits.startsWith(query)) {
        bestScore = Math.min(bestScore, 20);
      } else if (words.some((w) => w.startsWith(query))) {
        bestScore = Math.min(bestScore, 25);
      } else if (fullNameDigits.includes(query)) {
        bestScore = Math.min(bestScore, 50);
      }
    }

    if (bestScore < Infinity) {
      const favoriteBoost = contact.favorite ? -3 : 0;
      ranked.push({ contact, score: bestScore + favoriteBoost });
    }
  }

  ranked.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.contact.name.localeCompare(b.contact.name);
  });

  return ranked.slice(0, limit).map((item) => item.contact);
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
