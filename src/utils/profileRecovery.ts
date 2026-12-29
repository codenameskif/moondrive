import { DEFAULT_SETTINGS } from '../data/defaults';
import type { LauncherSettings } from '../types/launcher';
import { AUTO_BACKUP_STORAGE_KEY, parseBackupPayload } from './backup';
import { safeLocalStorageSet } from './errorLog';
import { sanitizeLauncherSettings } from './validation';

export const PROFILE_KEY = 'moondrive_launcher_profile_v1';
export const PROFILE_RECOVERY_KEY = 'moondrive_launcher_profile_recovery_v1';
const LEGACY_PROFILE_KEY = 'monodrive_launcher_profile_v1';

function parseProfile(raw: string | null): LauncherSettings | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    // Reject syntactically valid but empty/alien records instead of overwriting a good copy.
    if (!Object.keys(DEFAULT_SETTINGS).some(key => Object.prototype.hasOwnProperty.call(value, key))) return null;
    return sanitizeLauncherSettings(value, DEFAULT_SETTINGS);
  } catch { return null; }
}

/** Prefer the current record; recovery never restores auxiliary stores implicitly. */
export function recoverProfile(storage: Pick<Storage, 'getItem'>): {
  settings: LauncherSettings; source: 'primary' | 'journal' | 'legacy' | 'auto-backup' | 'pre-update' | 'default';
} {
  const candidates = [[PROFILE_KEY, 'primary'], [PROFILE_RECOVERY_KEY, 'journal'], [LEGACY_PROFILE_KEY, 'legacy']] as const;
  for (const [key, source] of candidates) {
    const settings = parseProfile(storage.getItem(key));
    if (settings) return {settings, source};
  }
  const raw = storage.getItem(AUTO_BACKUP_STORAGE_KEY);
  if (raw) {
    const backup = parseBackupPayload(raw);
    if (backup.ok) return {settings: backup.settings, source: 'auto-backup'};
  }
  try {
    const checkpoint=JSON.parse(storage.getItem('moondrive:pre-update:v1')||'null');
    if(checkpoint?.backup&&Number.isFinite(checkpoint.createdAt)){
      const backup=parseBackupPayload(JSON.stringify(checkpoint.backup));
      if(backup.ok)return {settings:backup.settings,source:'pre-update'};
    }
  } catch { /* invalid checkpoint */ }
  return {settings: DEFAULT_SETTINGS, source: 'default'};
}

/** Write primary first; never replace a known-good recovery copy after a failed primary write. */
export function persistProfile(settings: LauncherSettings): boolean {
  const serialized = JSON.stringify(settings);
  try {
    if (localStorage.getItem(PROFILE_KEY) !== serialized &&
        !safeLocalStorageSet(PROFILE_KEY, serialized, 'SETTINGS_SAVE_ERROR')) return false;
    if (localStorage.getItem(PROFILE_RECOVERY_KEY) !== serialized) {
      return safeLocalStorageSet(PROFILE_RECOVERY_KEY, serialized, 'SETTINGS_RECOVERY_SAVE_ERROR');
    }
    return true;
  } catch {
    return false;
  }
}
