import { DEFAULT_SETTINGS } from '../data/defaults';
import type {
  BluetoothDevice,
  CallLogItem,
  LauncherSettings,
  PhoneContact,
} from '../types/launcher';
import { safeLocalStorageSet } from './errorLog';
import { resolveCurrentAppVersion } from './githubUpdater';
import { t } from './i18n';
import { sanitizeLauncherSettings } from './validation';

export type BackupVisualizerMode = 'horizon' | 'matrix' | 'orbit';

export interface BackupFmPreset {
  freq: string;
  name: string;
}

export interface BackupWeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
}

export interface MoonDriveBackupExtras {
  roadChecklistIds: string[];
  fmPresets: BackupFmPreset[];
  savedBtDevices: BluetoothDevice[];
  weatherLocation: BackupWeatherLocation | null;
  contacts: PhoneContact[];
  callLogs: CallLogItem[];
  visualizerMode: BackupVisualizerMode;
}

export interface MoonDriveBackupBundle {
  format: 'moondrive-backup';
  version: 2;
  appVersion: string;
  exportedAt: number;
  settings: LauncherSettings;
  extras: MoonDriveBackupExtras;
}

export type ParsedBackupResult =
  | {
      ok: true;
      version: 1 | 2;
      hasExtras: boolean;
      exportedAt: number | null;
      settings: LauncherSettings;
      extras: MoonDriveBackupExtras;
    }
  | {
      ok: false;
      error: string;
    };

export interface AutoBackupMetadata {
  exists: boolean;
  savedAt: number | null;
  sizeBytes: number;
}

export const AUTO_BACKUP_STORAGE_KEY = 'moondrive_auto_backup_v1';
export const BACKUP_RESTORED_EVENT = 'moondrive:backup-restored';
export const BACKUP_STORE_DIRTY_EVENT = 'moondrive:backup-store-dirty';

export const BACKUP_EXTRA_KEYS = {
  roadChecklist: 'moondrive_road_checklist_v1',
  fmPresets: 'moondrive_fm_presets_v1',
  savedBt: 'moondrive_saved_bt_v1',
  weatherLocation: 'moondrive_weather_location_v1',
  contacts: 'moondrive_contacts_v1',
  callLogs: 'moondrive_call_logs_v1',
  visualizerMode: 'moondrive_visualizer_mode_v1',
} as const;

const LEGACY_KEYS_TO_CLEAR = [
  'monodrive_launcher_profile_v1',
  'monodrive_dock_navi_v1',
  'monodrive_fm_presets_v1',
  'monodrive_saved_bt_v1',
  'monodrive_paired_bt_v1',
  'monodrive_weather_location_v1',
  'monodrive_contacts_v1',
  'monodrive_call_logs_v1',
];

const MIGRATION_FLAG_KEYS = [
  'moondrive_dock_navi_v1',
  'moondrive_home_preset_v1',
  'moondrive_dock_checklist_v1',
  'moondrive_kz_default_v1',
  'moondrive_home_compass_tpms_default_v1',
];

const VALID_CHECKLIST_IDS = new Set(['fuel', 'fluids', 'tires', 'docs', 'safety', 'supplies']);

const KNOWN_LAUNCHER_KEYS: ReadonlyArray<keyof LauncherSettings> = [
  'cockpitSettings',
  'workspace', 'bodyControl',
  'vehicleName',
  'driverName',
  'carBrandLogo',
  'canWsUrl',
  'themeSettings',
  'hardwareModules',
  'audioSettings',
  'vehicleSettings',
  'launcherLayout',
  'statusBarSettings',
  'mapWeatherSettings',
  'mediaSettings',
  'maintenanceSettings',
  'safetySettings',
  'firstAidSettings',
  'systemSettings',
  'customPids',
  'calendarReminders',
];

function readRawJson(primaryKey: string, legacyKey?: string): unknown {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const raw =
      localStorage.getItem(primaryKey) ?? (legacyKey ? localStorage.getItem(legacyKey) : null);
    if (!raw) return undefined;
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function sanitizeChecklistIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw.filter((id): id is string => typeof id === 'string' && VALID_CHECKLIST_IDS.has(id)),
    ),
  );
}

export function sanitizeFmPresets(raw: unknown): BackupFmPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: BackupFmPreset[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BackupFmPreset>;
    const freq = typeof obj.freq === 'string' ? obj.freq.trim().slice(0, 12) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 48) : '';
    if (!freq || seen.has(freq)) continue;
    seen.add(freq);
    out.push({ freq, name: name || `FM ${freq}` });
  }
  return out;
}

export function sanitizeSavedBtDevices(raw: unknown): BluetoothDevice[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set<BluetoothDevice['type']>(['phone', 'audio', 'obd', 'tpms']);
  const out: BluetoothDevice[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BluetoothDevice>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 64) : '';
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : '';
    if (!name || !id) continue;
    const type: BluetoothDevice['type'] =
      obj.type && validTypes.has(obj.type) ? obj.type : 'audio';
    const address =
      typeof obj.address === 'string' && obj.address.trim()
        ? obj.address.trim().slice(0, 32)
        : undefined;
    const profiles =
      typeof obj.profiles === 'string' ? obj.profiles.trim().slice(0, 64) : '';
    out.push({
      id,
      name,
      ...(address ? { address } : {}),
      type,
      paired: false,
      connected: false,
      origin: 'saved',
      ...(typeof obj.battery === 'number' && Number.isFinite(obj.battery)
        ? { battery: Math.min(100, Math.max(0, Math.round(obj.battery))) }
        : {}),
      profiles,
    });
  }
  return out;
}

export function sanitizeWeatherLocation(raw: unknown): BackupWeatherLocation | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<BackupWeatherLocation>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
  if (
    !name ||
    typeof obj.latitude !== 'number' ||
    !Number.isFinite(obj.latitude) ||
    obj.latitude < -90 ||
    obj.latitude > 90 ||
    typeof obj.longitude !== 'number' ||
    !Number.isFinite(obj.longitude) ||
    obj.longitude < -180 ||
    obj.longitude > 180
  ) {
    return null;
  }
  return {
    name,
    latitude: obj.latitude,
    longitude: obj.longitude,
  };
}

export function sanitizePhoneContacts(raw: unknown): PhoneContact[] {
  if (!Array.isArray(raw)) return [];
  const out: PhoneContact[] = [];
  for (let i = 0; i < Math.min(raw.length, 300); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PhoneContact>;
    const number = typeof obj.number === 'string' ? obj.number.trim().slice(0, 40) : '';
    if (!number) continue;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : number;
    const id =
      typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : `ct-imp-${i}`;
    out.push({
      id,
      name,
      number,
      favorite: Boolean(obj.favorite),
    });
  }
  return out;
}

export function sanitizeCallLogs(raw: unknown): CallLogItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CallLogItem[] = [];
  for (let i = 0; i < Math.min(raw.length, 100); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CallLogItem>;
    const number = typeof obj.number === 'string' ? obj.number.trim().slice(0, 40) : '';
    if (!number) continue;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : number;
    const id =
      typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : `call-imp-${i}`;
    const time = typeof obj.time === 'string' ? obj.time.trim().slice(0, 32) : '';
    const direction: CallLogItem['direction'] =
      obj.direction === 'incoming' || obj.direction === 'outgoing' || obj.direction === 'missed'
        ? obj.direction
        : 'outgoing';
    out.push({ id, name, number, time, direction });
  }
  return out;
}

export function sanitizeVisualizerMode(raw: unknown): BackupVisualizerMode {
  return raw === 'horizon' || raw === 'matrix' || raw === 'orbit' ? raw : 'horizon';
}

export function collectBackupExtrasFromStorage(): MoonDriveBackupExtras {
  let rawViz: unknown;
  try {
    if (typeof localStorage !== 'undefined') {
      rawViz = localStorage.getItem(BACKUP_EXTRA_KEYS.visualizerMode);
    }
  } catch {
    rawViz = undefined;
  }

  return {
    roadChecklistIds: sanitizeChecklistIds(readRawJson(BACKUP_EXTRA_KEYS.roadChecklist)),
    fmPresets: sanitizeFmPresets(
      readRawJson(BACKUP_EXTRA_KEYS.fmPresets, 'monodrive_fm_presets_v1'),
    ),
    savedBtDevices: sanitizeSavedBtDevices(
      readRawJson(BACKUP_EXTRA_KEYS.savedBt, 'monodrive_saved_bt_v1'),
    ),
    weatherLocation: sanitizeWeatherLocation(
      readRawJson(BACKUP_EXTRA_KEYS.weatherLocation, 'monodrive_weather_location_v1'),
    ),
    contacts: sanitizePhoneContacts(
      readRawJson(BACKUP_EXTRA_KEYS.contacts, 'monodrive_contacts_v1'),
    ),
    callLogs: sanitizeCallLogs(
      readRawJson(BACKUP_EXTRA_KEYS.callLogs, 'monodrive_call_logs_v1'),
    ),
    visualizerMode: sanitizeVisualizerMode(rawViz),
  };
}

export function sanitizeBackupExtras(raw: unknown): MoonDriveBackupExtras {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    roadChecklistIds: sanitizeChecklistIds(obj.roadChecklistIds),
    fmPresets: sanitizeFmPresets(obj.fmPresets),
    savedBtDevices: sanitizeSavedBtDevices(obj.savedBtDevices),
    weatherLocation: sanitizeWeatherLocation(obj.weatherLocation),
    contacts: sanitizePhoneContacts(obj.contacts),
    callLogs: sanitizeCallLogs(obj.callLogs),
    visualizerMode: sanitizeVisualizerMode(obj.visualizerMode),
  };
}

export function buildBackupPayload(
  settings: LauncherSettings,
  extrasOverride?: Partial<MoonDriveBackupExtras>,
  exportedAt = Date.now(),
): MoonDriveBackupBundle {
  const storedExtras = collectBackupExtrasFromStorage();
  const extras = sanitizeBackupExtras({
    ...storedExtras,
    ...(extrasOverride ?? {}),
  });
  const sanitizedSettings = sanitizeLauncherSettings(
    {
      ...settings,
      systemSettings: {
        ...settings.systemSettings,
        lastBackupAt: exportedAt,
      },
    },
    DEFAULT_SETTINGS,
  );

  return {
    format: 'moondrive-backup',
    version: 2,
    appVersion: resolveCurrentAppVersion(),
    exportedAt,
    settings: sanitizedSettings,
    extras,
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function parseBackupPayload(rawJson: string): ParsedBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: t('Некорректный JSON-файл копии') };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: t('Файл не является резервной копией MoonDrive') };
  }

  if (parsed.format === 'moondrive-backup') {
    if (!isPlainObject(parsed.settings)) {
      return { ok: false, error: t('Повреждённая структура настроек в копии') };
    }
    const exportedAt =
      typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt)
        ? parsed.exportedAt
        : null;
    const rawSettings = parsed.settings as Partial<LauncherSettings>;
    const sanitizedSettings = sanitizeLauncherSettings(rawSettings, DEFAULT_SETTINGS);
    if (exportedAt && !sanitizedSettings.systemSettings.lastBackupAt) {
      sanitizedSettings.systemSettings.lastBackupAt = exportedAt;
    }
    const hasExtras = isPlainObject(parsed.extras);
    const extras = sanitizeBackupExtras(hasExtras ? parsed.extras : {});
    return {
      ok: true,
      version: 2,
      hasExtras,
      exportedAt,
      settings: sanitizedSettings,
      extras,
    };
  }

  // Legacy v1 backup compatibility: raw LauncherSettings JSON
  const hasKnownKey = KNOWN_LAUNCHER_KEYS.some((key) => key in parsed);
  if (!hasKnownKey) {
    return { ok: false, error: t('Файл не является резервной копией MoonDrive') };
  }

  const sanitizedSettings = sanitizeLauncherSettings(
    parsed as Partial<LauncherSettings>,
    DEFAULT_SETTINGS,
  );
  return {
    ok: true,
    version: 1,
    hasExtras: false,
    exportedAt: sanitizedSettings.systemSettings.lastBackupAt ?? null,
    settings: sanitizedSettings,
    extras: collectBackupExtrasFromStorage(),
  };
}

export function applyBackupBundle(
  parsed: Extract<ParsedBackupResult, { ok: true }>,
  updateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void,
): void {
  if (typeof localStorage !== 'undefined') {
    for (const flagKey of MIGRATION_FLAG_KEYS) {
      safeLocalStorageSet(flagKey, '1', 'BACKUP_FLAG_WRITE_ERROR');
    }
    for (const legacyKey of LEGACY_KEYS_TO_CLEAR) {
      try {
        localStorage.removeItem(legacyKey);
      } catch {
        // ignore cleanup errors
      }
    }

    if (parsed.hasExtras) {
      safeLocalStorageSet(
        BACKUP_EXTRA_KEYS.roadChecklist,
        JSON.stringify(parsed.extras.roadChecklistIds),
        'BACKUP_EXTRA_WRITE_ERROR',
      );
      safeLocalStorageSet(
        BACKUP_EXTRA_KEYS.fmPresets,
        JSON.stringify(parsed.extras.fmPresets),
        'BACKUP_EXTRA_WRITE_ERROR',
      );
      safeLocalStorageSet(
        BACKUP_EXTRA_KEYS.savedBt,
        JSON.stringify(parsed.extras.savedBtDevices),
        'BACKUP_EXTRA_WRITE_ERROR',
      );
      if (parsed.extras.weatherLocation) {
        safeLocalStorageSet(
          BACKUP_EXTRA_KEYS.weatherLocation,
          JSON.stringify(parsed.extras.weatherLocation),
          'BACKUP_EXTRA_WRITE_ERROR',
        );
      } else {
        try {
          localStorage.removeItem(BACKUP_EXTRA_KEYS.weatherLocation);
        } catch {
          // ignore
        }
      }
      safeLocalStorageSet(
        BACKUP_EXTRA_KEYS.contacts,
        JSON.stringify(parsed.extras.contacts),
        'BACKUP_EXTRA_WRITE_ERROR',
      );
      safeLocalStorageSet(
        BACKUP_EXTRA_KEYS.callLogs,
        JSON.stringify(parsed.extras.callLogs),
        'BACKUP_EXTRA_WRITE_ERROR',
      );
      safeLocalStorageSet(
        BACKUP_EXTRA_KEYS.visualizerMode,
        parsed.extras.visualizerMode,
        'BACKUP_EXTRA_WRITE_ERROR',
      );
    }
  }

  updateSettings(() => parsed.settings);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(BACKUP_RESTORED_EVENT, {
        detail: {
          version: parsed.version,
          hasExtras: parsed.hasExtras,
          extras: parsed.extras,
        },
      }),
    );
  }
}

export function notifyExtraStoreDirty(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(BACKUP_STORE_DIRTY_EVENT));
  }
}

export function computeAutoBackupFingerprint(
  settings: LauncherSettings,
  extras = collectBackupExtrasFromStorage(),
): string {
  const settingsWithoutTimestamp = {
    ...settings,
    systemSettings: {
      ...settings.systemSettings,
      lastBackupAt: null,
    },
  };
  return JSON.stringify({
    settings: settingsWithoutTimestamp,
    extras,
  });
}

export function saveAutoBackupSnapshot(
  settings: LauncherSettings,
  now = Date.now(),
): number | null {
  const bundle = buildBackupPayload(settings, undefined, now);
  const serialized = JSON.stringify(bundle);
  const ok = safeLocalStorageSet(AUTO_BACKUP_STORAGE_KEY, serialized, 'AUTO_BACKUP_WRITE_ERROR');
  return ok ? now : null;
}

export function getAutoBackupMeta(): AutoBackupMetadata {
  try {
    if (typeof localStorage === 'undefined') {
      return { exists: false, savedAt: null, sizeBytes: 0 };
    }
    const raw = localStorage.getItem(AUTO_BACKUP_STORAGE_KEY);
    if (!raw) {
      return { exists: false, savedAt: null, sizeBytes: 0 };
    }
    const parsed = parseBackupPayload(raw);
    if (!parsed.ok) {
      return { exists: false, savedAt: null, sizeBytes: raw.length * 2 };
    }
    return {
      exists: true,
      savedAt: parsed.exportedAt,
      sizeBytes: raw.length * 2,
    };
  } catch {
    return { exists: false, savedAt: null, sizeBytes: 0 };
  }
}

export function restoreFromAutoBackup(
  updateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void,
): ParsedBackupResult {
  try {
    if (typeof localStorage === 'undefined') {
      return { ok: false, error: t('Хранилище устройства недоступно') };
    }
    const raw = localStorage.getItem(AUTO_BACKUP_STORAGE_KEY);
    if (!raw) {
      return { ok: false, error: t('Автоматическая копия на устройстве ещё не создана') };
    }
    const parsed = parseBackupPayload(raw);
    if (!parsed.ok) {
      return parsed;
    }
    applyBackupBundle(parsed, updateSettings);
    return parsed;
  } catch {
    return { ok: false, error: t('Не удалось прочитать автоматическую копию') };
  }
}
