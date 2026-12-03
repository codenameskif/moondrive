import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS } from '../data/defaults';
import type { LauncherSettings } from '../types/launcher';
import { sanitizeLauncherSettings } from '../utils/validation';

const LOCAL_STORAGE_KEY = 'monodrive_launcher_profile_v1';

function loadLocalSettings(): LauncherSettings {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<LauncherSettings>;
    return sanitizeLauncherSettings(parsed, DEFAULT_SETTINGS);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useLocalSettings() {
  const [settings, setSettings] = useState<LauncherSettings>(() => loadLocalSettings());

  // Persist immediately to local head-unit storage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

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
