import { storageDigest, validCheckpoint } from './storageIntegrity';
import { DEFAULT_SETTINGS } from '../data/defaults';
import type { LauncherSettings } from '../types/launcher';
import { AUTO_BACKUP_STORAGE_KEY, parseBackupPayload } from './backup';
import { safeLocalStorageSet } from './errorLog';
import { sanitizeLauncherSettings } from './validation';

export const PROFILE_KEY = 'moondrive_launcher_profile_v1';
export const PROFILE_RECOVERY_KEY = 'moondrive_launcher_profile_recovery_v1';
export const PROFILE_INTEGRITY_KEY = 'moondrive:profile-integrity:v2';
const digestProfile = storageDigest;
// A complete profile written explicitly by an older importer/another page is
// supported. Unlike a truncated record, it must include all persisted defaults.
function isCompleteProfile(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const value = JSON.parse(raw);
    const hasShape = (actual: unknown, expected: unknown): boolean => {
      if (expected === null || typeof expected !== 'object' || Array.isArray(expected))
        return (
          expected === null ||
          (Array.isArray(expected) ? Array.isArray(actual) : typeof actual === typeof expected)
        );
      if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return false;
      const record = actual as Record<string, unknown>;
      return Object.entries(expected).every(
        ([key, child]) =>
          child === undefined ||
          (Object.prototype.hasOwnProperty.call(record, key) && hasShape(record[key], child)),
      );
    };
    return hasShape(value, DEFAULT_SETTINGS);
  } catch {
    return false;
  }
}
function trustedCopy(storage: Pick<Storage, 'getItem'>): 'primary' | 'journal' | null {
  try {
    const meta = JSON.parse(storage.getItem(PROFILE_INTEGRITY_KEY) || 'null');
    const primary = storage.getItem(PROFILE_KEY),
      journal = storage.getItem(PROFILE_RECOVERY_KEY);
    if (meta?.schema !== 2 || typeof meta.digest !== 'string' || primary === journal) return null;
    // Accept the proposed new record only during an interrupted transaction.
    if (
      primary &&
      (digestProfile(primary) === meta.digest ||
        (meta.pending === true && digestProfile(primary) === meta.next))
    )
      return 'primary';
    if (journal && digestProfile(journal) === meta.digest) {
      // An interrupted transaction is strict. A committed manifest must also
      // preserve the existing complete-profile import/reload contract.
      if (meta.pending !== true && isCompleteProfile(primary)) return 'primary';
      return 'journal';
    }
  } catch {
    /* compatibility with legacy records */
  }
  return null;
}

function parseProfile(raw: string | null): LauncherSettings | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (
      !value ||
      value.profileSchema !== DEFAULT_SETTINGS.profileSchema ||
      typeof value !== 'object' ||
      Array.isArray(value)
    )
      return null;
    // Reject syntactically valid but empty/alien records instead of overwriting a good copy.
    if (!Object.keys(DEFAULT_SETTINGS).some((key) => key !== 'profileSchema' && Object.prototype.hasOwnProperty.call(value, key)))
      return null;
    return sanitizeLauncherSettings(value, DEFAULT_SETTINGS);
  } catch {
    return null;
  }
}

/** Prefer the current record; recovery never restores auxiliary stores implicitly. */
export function recoverProfile(storage: Pick<Storage, 'getItem'>): {
  settings: LauncherSettings;
  source: 'primary' | 'journal' | 'auto-backup' | 'pre-update' | 'default';
} {
  // Both committed and interrupted transactions use the manifest when available.
  // Legacy profiles without a matching checksum retain the original fallback order.
  const read = (key: string) => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const primary = [PROFILE_KEY, 'primary'] as const,
    journal = [PROFILE_RECOVERY_KEY, 'journal'] as const;
  const candidates = [...(trustedCopy(storage) === 'journal' ? [journal, primary] : [primary, journal])];
  for (const [key, source] of candidates) {
    const settings = parseProfile(read(key));
    if (settings) return { settings, source };
  }
  const raw = read(AUTO_BACKUP_STORAGE_KEY);
  if (raw) {
    const backup = parseBackupPayload(raw);
    if (backup.ok && JSON.parse(raw).settings?.profileSchema === DEFAULT_SETTINGS.profileSchema)
      return { settings: backup.settings, source: 'auto-backup' };
  }
  try {
    const checkpoint = validCheckpoint(read('moondrive:pre-update:v1'));
    if (
      checkpoint &&
      (checkpoint as { settings?: LauncherSettings }).settings?.profileSchema ===
        DEFAULT_SETTINGS.profileSchema
    ) {
      const backup = parseBackupPayload(JSON.stringify(checkpoint));
      if (backup.ok) return { settings: backup.settings, source: 'pre-update' };
    }
  } catch {
    /* invalid checkpoint */
  }
  // Retain vehicle records from the previous installation without importing UI state.
  for (const [key] of candidates) {
    try {
      const record = JSON.parse(read(key) ?? 'null');
      if (!record || record.profileSchema !== undefined || !record.maintenanceSettings ||
          !Number.isFinite(record.maintenanceSettings.currentOdoKm)) continue;
      const { maintenanceSettings, vehicleName, firstAidSettings, calendarReminders, customPids } = record;
      const settings = sanitizeLauncherSettings(
        { ...DEFAULT_SETTINGS, maintenanceSettings, vehicleName, firstAidSettings, calendarReminders, customPids },
        DEFAULT_SETTINGS,
      );
      return { settings, source: 'default' };
    } catch { /* ignore damaged records */ }
  }
  return { settings: DEFAULT_SETTINGS, source: 'default' };
}

/** Write primary first; never replace a known-good recovery copy after a failed primary write. */
export function persistProfile(settings: LauncherSettings): boolean {
  const serialized = JSON.stringify(settings);
  try {
    const previous = localStorage.getItem(PROFILE_KEY),
      journal = localStorage.getItem(PROFILE_RECOVERY_KEY);
    if (previous !== serialized || journal !== serialized) {
      const committed = journal && parseProfile(journal) ? journal : previous;
      if (committed && parseProfile(committed))
        safeLocalStorageSet(
          PROFILE_INTEGRITY_KEY,
          JSON.stringify({
            schema: 2,
            pending: true,
            digest: digestProfile(committed),
            next: digestProfile(serialized),
          }),
          'SETTINGS_INTEGRITY_SAVE_ERROR',
        );
    }
    if (previous !== serialized && !safeLocalStorageSet(PROFILE_KEY, serialized, 'SETTINGS_SAVE_ERROR'))
      return false;
    if (localStorage.getItem(PROFILE_RECOVERY_KEY) !== serialized) {
      if (!safeLocalStorageSet(PROFILE_RECOVERY_KEY, serialized, 'SETTINGS_RECOVERY_SAVE_ERROR'))
        return false;
    }
    const manifest = JSON.stringify({ schema: 2, digest: digestProfile(serialized) });
    if (localStorage.getItem(PROFILE_INTEGRITY_KEY) !== manifest)
      safeLocalStorageSet(PROFILE_INTEGRITY_KEY, manifest, 'SETTINGS_INTEGRITY_SAVE_ERROR');
    return true;
  } catch {
    return false;
  }
}
