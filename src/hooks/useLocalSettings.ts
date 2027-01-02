import { resetPreferences } from '../utils/settingsReset';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getNativeBridge } from '../utils/nativeBridge';
import { DEFAULT_SETTINGS } from '../data/defaults';
import type { LauncherSettings } from '../types/launcher';
import {
  BACKUP_STORE_DIRTY_EVENT,
  computeAutoBackupFingerprint,
  saveAutoBackupSnapshot,
} from '../utils/backup';
import { recordAppError } from '../utils/errorLog';
import { setLanguage, t } from '../utils/i18n';
import { sanitizeLauncherSettings } from '../utils/validation';
import { persistProfile, recoverProfile } from '../utils/profileRecovery';

function loadLocalSettings(): LauncherSettings {
  try {
    const { settings, source } = recoverProfile(localStorage);
    if (source === 'journal' || source === 'auto-backup') {
      recordAppError({
        level: 'warn',
        source: 'storage',
        code: 'SETTINGS_RECOVERED',
        message: 'Recovered launcher profile from ' + source,
      });
    }

    // An untouched software dimmer must be transparent. Preserve saved levels
    // (including 70%) and let Android own initial hardware/window brightness.
    if (source === 'default' && typeof getNativeBridge()?.setBrightness !== 'function') {
      return { ...settings, audioSettings: { ...settings.audioSettings, brightness: 100 } };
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
  const lastAutoBackupFingerprintRef = useRef<string | null>(null);
  const lastPersistedSettingsRef = useRef<LauncherSettings | null>(null);

  const persistCurrent = useRef<() => void>(() => {});
  // Keep normal actions synchronous. Batch intermediate pointer positions,
  // then flush the final value before leaving the page or releasing the slider.
  useEffect(() => {
    let dragging = false;
    let pending: number | undefined;
    const persist = () => {
      window.clearTimeout(pending);
      pending = undefined;
      const latest = settingsRef.current;
      if (latest !== lastPersistedSettingsRef.current && persistProfile(latest))
        lastPersistedSettingsRef.current = latest;
    };
    const start = (e: PointerEvent) => {
      dragging = e.target instanceof Element && !!e.target.closest('input[type=range],[role=slider]');
    };
    const finish = () => {
      if (dragging) {
        dragging = false;
        persist();
      }
    };
    persistCurrent.current = () => {
      if (!dragging) persist();
      else pending ??= window.setTimeout(persist, 250);
    };
    window.addEventListener('pointerdown', start, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerdown', start, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('blur', finish);
      if (pending !== undefined) persist();
    };
  }, []);
  useEffect(() => persistCurrent.current(), [settings]);

  // Listen for changes in auxiliary user stores (road checklist, FM presets, contacts, etc.)
  useEffect(() => {
    const onDirty = () => setExtraStoreRevision((n) => n + 1);
    window.addEventListener(BACKUP_STORE_DIRTY_EVENT, onDirty);
    return () => window.removeEventListener(BACKUP_STORE_DIRTY_EVENT, onDirty);
  }, []);

  // Compute the fingerprint only when the debounce expires (not on every telemetry render).
  const flushBackup = useCallback((updateTimestamp: boolean) => {
    const latest = settingsRef.current;
    if (!latest.systemSettings.autoBackup) return;
    const fingerprint = computeAutoBackupFingerprint(latest);
    if (lastAutoBackupFingerprintRef.current === fingerprint) return;
    const savedAt = saveAutoBackupSnapshot(latest);
    if (savedAt === null) return;
    lastAutoBackupFingerprintRef.current = fingerprint;
    if (updateTimestamp)
      setSettings((prev) =>
        prev.systemSettings.lastBackupAt === savedAt
          ? prev
          : {
              ...prev,
              systemSettings: { ...prev.systemSettings, lastBackupAt: savedAt },
            },
      );
  }, []);

  useEffect(() => {
    if (!settings.systemSettings.autoBackup) return;
    const timer = window.setTimeout(() => flushBackup(true), 900);
    return () => window.clearTimeout(timer);
  }, [settings, extraStoreRevision, flushBackup]);

  useEffect(() => {
    const flush = () => {
      // A profile can be replaced by another page or an import just before
      // reload. Never overwrite it with an already-persisted in-memory copy.
      const latest = settingsRef.current;
      if (lastPersistedSettingsRef.current !== latest && persistProfile(latest)) {
        lastPersistedSettingsRef.current = latest;
      }
      flushBackup(false);
    };
    const visibility = () => {
      if (document.hidden) flush();
    };
    const lifecycle = (event: Event) => {
      if ((event as CustomEvent<{ foreground?: boolean }>).detail?.foreground === false) flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('moondrive:lifecycle', lifecycle);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('moondrive:lifecycle', lifecycle);
    };
  }, [flushBackup]);

  useEffect(() => {
    void setLanguage(settings.systemSettings.language);
  }, [settings.systemSettings.language]);

  const updateSettings = useCallback((updater: (prev: LauncherSettings) => LauncherSettings) => {
    setSettings((prev) => {
      const next = updater(prev);
      return next === prev ? prev : sanitizeLauncherSettings(next, DEFAULT_SETTINGS);
    });
  }, []);

  const resetDefaults = useCallback(() => {
    setSettings(resetPreferences);
  }, []);

  return {
    settings,
    updateSettings,
    resetDefaults,
  };
}
