import { DEFAULT_SETTINGS } from '../data/defaults';
import type { LauncherSettings } from '../types/launcher';
import { AUTO_BACKUP_STORAGE_KEY, parseBackupPayload } from './backup';
import { safeLocalStorageSet } from './errorLog';
import { sanitizeLauncherSettings } from './validation';

export const PROFILE_KEY = 'moondrive_launcher_profile_v1';
export const PROFILE_RECOVERY_KEY = 'moondrive_launcher_profile_recovery_v1';
export const PROFILE_INTEGRITY_KEY='moondrive:profile-integrity:v2';
function digestProfile(raw:string):string{
  let hash=2166136261;
  for(let i=0;i<raw.length;i++)hash=Math.imul(hash^raw.charCodeAt(i),16777619);
  return (hash>>>0).toString(16).padStart(8,'0')+':'+raw.length;
}
function trustedCopy(storage:Pick<Storage,'getItem'>):'primary'|'journal'|null{
  try{
    const meta=JSON.parse(storage.getItem(PROFILE_INTEGRITY_KEY)||'null');
    const primary=storage.getItem(PROFILE_KEY),journal=storage.getItem(PROFILE_RECOVERY_KEY);
    if(meta?.schema!==2||meta.pending!==true||typeof meta.digest!=='string'||primary===journal)return null;
    // A valid directly imported primary must not be rolled back by an old checksum.
    if(primary&&(digestProfile(primary)===meta.digest||digestProfile(primary)===meta.next))return 'primary';
    if(journal&&digestProfile(journal)===meta.digest)return 'journal';
  }catch{/* compatibility with legacy records */}
  return null;
}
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
  // A pending write is an interrupted transaction; otherwise a valid newer
  // primary can be an intentional import from an older version.
  const primary=[PROFILE_KEY,'primary'] as const,journal=[PROFILE_RECOVERY_KEY,'journal'] as const;
  const candidates = [...(trustedCopy(storage)==='journal'?[journal,primary]:[primary,journal]),[LEGACY_PROFILE_KEY,'legacy'] as const];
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
    const previous=localStorage.getItem(PROFILE_KEY), journal=localStorage.getItem(PROFILE_RECOVERY_KEY);
    if(previous!==serialized||journal!==serialized){
      const committed=journal&&parseProfile(journal)?journal:previous;
      if(committed&&parseProfile(committed))safeLocalStorageSet(PROFILE_INTEGRITY_KEY,JSON.stringify({schema:2,pending:true,digest:digestProfile(committed),next:digestProfile(serialized)}),'SETTINGS_INTEGRITY_SAVE_ERROR');
    }
    if (previous !== serialized &&
        !safeLocalStorageSet(PROFILE_KEY, serialized, 'SETTINGS_SAVE_ERROR')) return false;
    if (localStorage.getItem(PROFILE_RECOVERY_KEY) !== serialized) {
      if(!safeLocalStorageSet(PROFILE_RECOVERY_KEY, serialized, 'SETTINGS_RECOVERY_SAVE_ERROR'))return false;
    }
    const manifest=JSON.stringify({schema:2,digest:digestProfile(serialized)});
    if(localStorage.getItem(PROFILE_INTEGRITY_KEY)!==manifest)safeLocalStorageSet(PROFILE_INTEGRITY_KEY,manifest,'SETTINGS_INTEGRITY_SAVE_ERROR');
    return true;
  } catch {
    return false;
  }
}
