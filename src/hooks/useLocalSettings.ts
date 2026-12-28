import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from '../data/defaults';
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
const HOME_PRESET_MIGRATED_KEY = 'moondrive_home_preset_v1';
const CHECKLIST_DOCK_MIGRATED_KEY = 'moondrive_dock_checklist_v1';
const KZ_DEFAULT_MIGRATED_KEY = 'moondrive_kz_default_v1';
const HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY = 'moondrive_home_compass_tpms_default_v1';
const CORAL_PALETTE_MIGRATED_KEY = 'moondrive_coral_palette_v1';
const USE_ENGINE_WARMUP_WIDGET_MIGRATED_KEY = 'moondrive_use_engine_warmup_widget_v1';
const REPLACE_CABIN_WITH_COOLANT_MIGRATED_KEY = 'moondrive_replace_cabin_with_coolant_v1';

function loadLocalSettings(): LauncherSettings {
  try {
    const raw =
      localStorage.getItem(LOCAL_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    let settings = raw
      ? sanitizeLauncherSettings(JSON.parse(raw) as Partial<LauncherSettings>, DEFAULT_SETTINGS)
      : DEFAULT_SETTINGS;

    if (!localStorage.getItem(USE_ENGINE_WARMUP_WIDGET_MIGRATED_KEY)) {
      if (raw) {
        const current = settings.launcherLayout.homeWidgets;
        let nextWidgets = current.map((id) =>
          id === 'clock_weather' || id === 'weather' || id === 'map' ? 'engine_warmup' : id,
        );
        nextWidgets = Array.from(new Set(nextWidgets));
        if (
          nextWidgets.length === 2 &&
          nextWidgets[0] === 'media' &&
          nextWidgets[1] === 'speed_trip'
        ) {
          nextWidgets = ['media', 'engine_warmup', 'speed_trip'];
        }
        if (
          nextWidgets.length !== current.length ||
          nextWidgets.some((id, idx) => id !== current[idx])
        ) {
          settings = {
            ...settings,
            launcherLayout: {
              ...settings.launcherLayout,
              homeWidgets: nextWidgets,
            },
          };
        }
      }
      safeLocalStorageSet(
        USE_ENGINE_WARMUP_WIDGET_MIGRATED_KEY,
        '1',
        'MIGRATION_FLAG_SAVE_ERROR',
      );
    }

    if (!localStorage.getItem(REPLACE_CABIN_WITH_COOLANT_MIGRATED_KEY)) {
      if (raw) {
        const replaceCabin = (list: NonNullable<typeof settings.launcherLayout.vehicleWidgetMetrics>) => {
          const mapped = Array.from(
            new Set(list.map((m) => (m === 'cabinTemp' ? 'coolant' : m))),
          );
          while (mapped.length < 4) {
            const fallback = (['oilTemp', 'outsideTemp', 'rpm', 'range', 'voltage'] as const).find(
              (k) => !mapped.includes(k),
            );
            if (!fallback) break;
            mapped.push(fallback);
          }
          return mapped;
        };
        const currentMetrics = settings.launcherLayout.vehicleWidgetMetrics;
        const metricsChanged = Boolean(currentMetrics && currentMetrics.includes('cabinTemp'));
        const nextMetrics = metricsChanged && currentMetrics
          ? replaceCabin(currentMetrics)
          : currentMetrics;
        let desktopsChanged = false;
        const nextDesktops = settings.cockpitSettings.desktops.map((d) => {
          if (d.vehicleWidgetMetrics && d.vehicleWidgetMetrics.includes('cabinTemp')) {
            desktopsChanged = true;
            return { ...d, vehicleWidgetMetrics: replaceCabin(d.vehicleWidgetMetrics) };
          }
          return d;
        });
        if (metricsChanged || desktopsChanged) {
          settings = {
            ...settings,
            launcherLayout: {
              ...settings.launcherLayout,
              vehicleWidgetMetrics: nextMetrics,
            },
            cockpitSettings: {
              ...settings.cockpitSettings,
              desktops: nextDesktops,
            },
          };
        }
      }
      safeLocalStorageSet(
        REPLACE_CABIN_WITH_COOLANT_MIGRATED_KEY,
        '1',
        'MIGRATION_FLAG_SAVE_ERROR',
      );
    }

    // The sanitizer applies defaults only to missing or invalid fields. Legacy
    // migration flags must never override an explicitly saved layout, dock,
    // regional preference, sensor visibility or accent after restoring a backup.
    for (const key of [
      NAVI_DOCK_MIGRATED_KEY,
      HOME_PRESET_MIGRATED_KEY,
      CHECKLIST_DOCK_MIGRATED_KEY,
      KZ_DEFAULT_MIGRATED_KEY,
      HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY,
      CORAL_PALETTE_MIGRATED_KEY,
    ]) {
      if (!localStorage.getItem(key)) safeLocalStorageSet(key, '1', 'MIGRATION_FLAG_SAVE_ERROR');
    }
    return settings;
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
