import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { MAX_DOCK_APPS } from '../data/dockIcons';
import type { LauncherSettings } from '../types/launcher';
import {
  BACKUP_STORE_DIRTY_EVENT,
  computeAutoBackupFingerprint,
  getAutoBackupMeta,
  saveAutoBackupSnapshot,
} from '../utils/backup';
import { recordAppError, safeLocalStorageSet } from '../utils/errorLog';
import { setLanguage, t } from '../utils/i18n';
import { sanitizeLauncherSettings } from '../utils/validation';

const LOCAL_STORAGE_KEY = 'moondrive_launcher_profile_v1';
const LEGACY_LOCAL_STORAGE_KEY = 'monodrive_launcher_profile_v1';
const NAVI_DOCK_MIGRATED_KEY = 'moondrive_dock_navi_v1';
const LEGACY_NAVI_DOCK_MIGRATED_KEY = 'monodrive_dock_navi_v1';
const HOME_PRESET_MIGRATED_KEY = 'moondrive_home_preset_v1';
const CHECKLIST_DOCK_MIGRATED_KEY = 'moondrive_dock_checklist_v1';
const KZ_DEFAULT_MIGRATED_KEY = 'moondrive_kz_default_v1';
const HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY = 'moondrive_home_compass_tpms_default_v1';
const CORAL_PALETTE_MIGRATED_KEY = 'moondrive_coral_palette_v1';

function loadLocalSettings(): LauncherSettings {
  try {
    const raw =
      localStorage.getItem(LOCAL_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (!raw) {
      safeLocalStorageSet(NAVI_DOCK_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      safeLocalStorageSet(HOME_PRESET_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      safeLocalStorageSet(CHECKLIST_DOCK_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      safeLocalStorageSet(KZ_DEFAULT_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      safeLocalStorageSet(HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      safeLocalStorageSet(CORAL_PALETTE_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      return DEFAULT_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<LauncherSettings>;
    let sanitized = sanitizeLauncherSettings(parsed, DEFAULT_SETTINGS);

    if (
      !localStorage.getItem(NAVI_DOCK_MIGRATED_KEY) &&
      !localStorage.getItem(LEGACY_NAVI_DOCK_MIGRATED_KEY)
    ) {
      safeLocalStorageSet(NAVI_DOCK_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      const apps = sanitized.launcherLayout.dockApps;
      const limit = sanitized.launcherLayout.dockMaxApps ?? MAX_DOCK_APPS;
      if (!apps.includes('navi') && apps.length < limit) {
        sanitized = {
          ...sanitized,
          launcherLayout: {
            ...sanitized.launcherLayout,
            dockApps: ['navi', ...apps],
          },
        };
      }
    }

    if (!localStorage.getItem(HOME_PRESET_MIGRATED_KEY)) {
      safeLocalStorageSet(HOME_PRESET_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      sanitized = {
        ...sanitized,
        launcherLayout: {
          ...sanitized.launcherLayout,
          homePreset: DEFAULT_SETTINGS.launcherLayout.homePreset,
          homeWidgets: [...DEFAULT_SETTINGS.launcherLayout.homeWidgets],
          widgetSizes: { ...DEFAULT_SETTINGS.launcherLayout.widgetSizes },
        },
      };
    }

    if (!localStorage.getItem(CHECKLIST_DOCK_MIGRATED_KEY)) {
      safeLocalStorageSet(CHECKLIST_DOCK_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      const apps = sanitized.launcherLayout.dockApps;
      const limit = sanitized.launcherLayout.dockMaxApps ?? MAX_DOCK_APPS;
      if (!apps.includes('checklist') && apps.length < limit) {
        const mediaIdx = apps.indexOf('media');
        const nextApps = [...apps];
        nextApps.splice(mediaIdx >= 0 ? mediaIdx + 1 : 0, 0, 'checklist');
        sanitized = {
          ...sanitized,
          launcherLayout: {
            ...sanitized.launcherLayout,
            dockApps: nextApps,
          },
        };
      }
    }

    if (!localStorage.getItem(KZ_DEFAULT_MIGRATED_KEY)) {
      safeLocalStorageSet(KZ_DEFAULT_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      if (
        sanitized.maintenanceSettings.tireCountry === 'ru' &&
        sanitized.maintenanceSettings.currency === 'RUB'
      ) {
        sanitized = {
          ...sanitized,
          maintenanceSettings: {
            ...sanitized.maintenanceSettings,
            tireCountry: DEFAULT_SETTINGS.maintenanceSettings.tireCountry,
            currency: DEFAULT_SETTINGS.maintenanceSettings.currency,
            fuelPrice:
              sanitized.maintenanceSettings.fuelPrice === 58
                ? DEFAULT_SETTINGS.maintenanceSettings.fuelPrice
                : sanitized.maintenanceSettings.fuelPrice,
          },
        };
      }
    }

    if (!localStorage.getItem(HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY)) {
      safeLocalStorageSet(HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      sanitized = {
        ...sanitized,
        launcherLayout: {
          ...sanitized.launcherLayout,
          showHomeCompass: DEFAULT_SETTINGS.launcherLayout.showHomeCompass,
          showHomeTpms: DEFAULT_SETTINGS.launcherLayout.showHomeTpms,
        },
      };
    }

    if (!localStorage.getItem(CORAL_PALETTE_MIGRATED_KEY)) {
      safeLocalStorageSet(CORAL_PALETTE_MIGRATED_KEY, '1', 'MIGRATION_FLAG_SAVE_ERROR');
      if (sanitized.themeSettings.accentColor === 'nothing-red') {
        sanitized = {
          ...sanitized,
          themeSettings: {
            ...sanitized.themeSettings,
            accentColor: DEFAULT_SETTINGS.themeSettings.accentColor,
          },
        };
      }
    }

    return sanitized;
  } catch (err) {
    recordAppError({
      level: 'warn',
      source: 'storage',
      code: 'SETTINGS_LOAD_ERROR',
      message: err instanceof Error ? err.message : t('Ошибка чтения профиля из localStorage'),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return DEFAULT_SETTINGS;
  }
}

export function useLocalSettings() {
  const [settings, setSettings] = useState<LauncherSettings>(() => loadLocalSettings());
  const [extraStoreRevision, setExtraStoreRevision] = useState<number>(0);
  const settingsRef = useRef<LauncherSettings>(settings);
  settingsRef.current = settings;
  const lastAutoBackupFingerprintRef = useRef<string | null>(
    getAutoBackupMeta().exists ? computeAutoBackupFingerprint(settings) : null,
  );

  // Persist immediately to local head-unit storage
  useEffect(() => {
    safeLocalStorageSet(LOCAL_STORAGE_KEY, JSON.stringify(settings), 'SETTINGS_SAVE_ERROR');
  }, [settings]);

  // Listen for changes in auxiliary user stores (road checklist, FM presets, contacts, etc.)
  useEffect(() => {
    const onDirty = () => setExtraStoreRevision((n) => n + 1);
    window.addEventListener(BACKUP_STORE_DIRTY_EVENT, onDirty);
    return () => window.removeEventListener(BACKUP_STORE_DIRTY_EVENT, onDirty);
  }, []);

  // Debounced on-device rolling auto-backup
  useEffect(() => {
    if (!settings.systemSettings.autoBackup) return;
    const fingerprint = computeAutoBackupFingerprint(settings);
    if (lastAutoBackupFingerprintRef.current === fingerprint) {
      return;
    }

    const timer = window.setTimeout(() => {
      const latestSettings = settingsRef.current;
      if (!latestSettings.systemSettings.autoBackup) return;
      const latestFingerprint = computeAutoBackupFingerprint(latestSettings);
      if (lastAutoBackupFingerprintRef.current === latestFingerprint) return;

      const savedAt = saveAutoBackupSnapshot(latestSettings);
      if (savedAt !== null) {
        lastAutoBackupFingerprintRef.current = latestFingerprint;
        setSettings((prev) =>
          prev.systemSettings.lastBackupAt === savedAt
            ? prev
            : {
                ...prev,
                systemSettings: {
                  ...prev.systemSettings,
                  lastBackupAt: savedAt,
                },
              },
        );
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [settings, extraStoreRevision]);

  useEffect(() => {
    void setLanguage(settings.systemSettings.language);
  }, [settings.systemSettings.language]);

  const updateSettings = useCallback(
    (updater: (prev: LauncherSettings) => LauncherSettings) => {
      setSettings((prev) => sanitizeLauncherSettings(updater(prev), DEFAULT_SETTINGS));
    },
    [],
  );

  const resetDefaults = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  return {
    settings,
    updateSettings,
    resetDefaults,
  };
}
