import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { MAX_DOCK_APPS } from '../data/dockIcons';
import type { LauncherSettings } from '../types/launcher';
import { recordAppError } from '../utils/errorLog';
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

function loadLocalSettings(): LauncherSettings {
  try {
    const raw =
      localStorage.getItem(LOCAL_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(NAVI_DOCK_MIGRATED_KEY, '1');
      localStorage.setItem(HOME_PRESET_MIGRATED_KEY, '1');
      localStorage.setItem(CHECKLIST_DOCK_MIGRATED_KEY, '1');
      localStorage.setItem(KZ_DEFAULT_MIGRATED_KEY, '1');
      localStorage.setItem(HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY, '1');
      return DEFAULT_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<LauncherSettings>;
    let sanitized = sanitizeLauncherSettings(parsed, DEFAULT_SETTINGS);

    if (
      !localStorage.getItem(NAVI_DOCK_MIGRATED_KEY) &&
      !localStorage.getItem(LEGACY_NAVI_DOCK_MIGRATED_KEY)
    ) {
      localStorage.setItem(NAVI_DOCK_MIGRATED_KEY, '1');
      const apps = sanitized.launcherLayout.dockApps;
      if (!apps.includes('navi') && apps.length < MAX_DOCK_APPS) {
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
      localStorage.setItem(HOME_PRESET_MIGRATED_KEY, '1');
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
      localStorage.setItem(CHECKLIST_DOCK_MIGRATED_KEY, '1');
      const apps = sanitized.launcherLayout.dockApps;
      if (!apps.includes('checklist') && apps.length < MAX_DOCK_APPS) {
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
      localStorage.setItem(KZ_DEFAULT_MIGRATED_KEY, '1');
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
      localStorage.setItem(HOME_COMPASS_TPMS_DEFAULT_MIGRATED_KEY, '1');
      sanitized = {
        ...sanitized,
        launcherLayout: {
          ...sanitized.launcherLayout,
          showHomeCompass: DEFAULT_SETTINGS.launcherLayout.showHomeCompass,
          showHomeTpms: DEFAULT_SETTINGS.launcherLayout.showHomeTpms,
        },
      };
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

  // Persist immediately to local head-unit storage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settings));
    } catch (err) {
      recordAppError({
        level: 'warn',
        source: 'storage',
        code: 'SETTINGS_SAVE_ERROR',
        message: err instanceof Error ? err.message : t('Ошибка записи профиля в localStorage'),
      });
    }
  }, [settings]);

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
