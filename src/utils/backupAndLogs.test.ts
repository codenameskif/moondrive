import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import type { LauncherSettings } from '../types/launcher';
import type { SystemEventLogEntry } from '../types/nativeBridge';
import {
  applyBackupBundle,
  AUTO_BACKUP_STORAGE_KEY,
  BACKUP_EXTRA_KEYS,
  BACKUP_RESTORED_EVENT,
  buildBackupPayload,
  computeAutoBackupFingerprint,
  getAutoBackupMeta,
  parseBackupPayload,
  restoreFromAutoBackup,
  sanitizeVisualizerMode,
  saveAutoBackupSnapshot,
} from './backup';
import {
  buildAnrReportBundle,
  buildAnrReportText,
  buildDiagnosticReportText,
  clearAppErrorLog,
  getAppErrorLog,
  getSystemEventTone,
  isSystemEventIssue,
  isValidHttpsTelemetryUrl,
  recordAppError,
  redactSensitiveText,
} from './errorLog';
import { setLanguage } from './i18n';
import { sanitizeLauncherSettings } from './validation';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('validation, backup & diagnostic error logs', () => {
  beforeEach(async () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    clearAppErrorLog();
    await setLanguage('ru');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sanitizes malformed maintenance customItems and log entries without throwing', () => {
    const raw = {
      vehicleName: 'Test Car',
      maintenanceSettings: {
        ...DEFAULT_SETTINGS.maintenanceSettings,
        customItems: [
          null,
          { id: 123, title: '   ', mode: 'invalid', intervalKm: -500, intervalDays: 99999 },
          {
            id: 'brake-fluid',
            title: 'Тормозная жидкость',
            mode: 'both',
            intervalKm: 30000,
            lastOdoKm: 120000,
            intervalDays: 730,
            lastDateIso: '2025-05-01',
          },
        ] as unknown as LauncherSettings['maintenanceSettings']['customItems'],
        log: [
          'broken-entry',
          { id: '', title: null, note: 42, odoKm: Number.NaN, dateIso: 999 },
          { id: '', title: 'Замена свечей', note: 42, odoKm: Number.NaN, dateIso: 999 },
          { id: 'log-1', dateIso: '2026-01-10', odoKm: 125000, title: 'ТО', note: 'Фильтр' },
        ] as unknown as LauncherSettings['maintenanceSettings']['log'],
      },
    } as Partial<LauncherSettings>;

    const sanitized = sanitizeLauncherSettings(raw, DEFAULT_SETTINGS);
    expect(sanitized.maintenanceSettings.customItems).toHaveLength(1);
    expect(sanitized.maintenanceSettings.customItems[0].title).toBe('Тормозная жидкость');
    expect(sanitized.maintenanceSettings.log).toHaveLength(2);
    expect(sanitized.maintenanceSettings.log[0].title).toBe('Замена свечей');
    expect(typeof sanitized.maintenanceSettings.log[0].note).toBe('string');
    expect(sanitized.maintenanceSettings.log[0].note.trim()).toBe('');
    expect(sanitized.maintenanceSettings.log[0].odoKm).toBe(0);
    expect(sanitized.maintenanceSettings.log[1].title).toBe('ТО');
  });

  it('builds v2 full backup with all extras, restores all stores, and rejects invalid payloads', () => {
    localStorage.setItem(BACKUP_EXTRA_KEYS.roadChecklist, JSON.stringify(['fuel', 'tires', 'invalid-id']));
    localStorage.setItem(
      BACKUP_EXTRA_KEYS.fmPresets,
      JSON.stringify([{ freq: '101.4', name: 'Autoradio' }]),
    );
    localStorage.setItem(
      BACKUP_EXTRA_KEYS.savedBt,
      JSON.stringify([{ id: 'bt-1', name: 'OBDLink', address: '00:11:22:33:44:55', type: 'obd', paired: true, connected: true, origin: 'saved', profiles: 'SPP' }]),
    );
    localStorage.setItem(
      BACKUP_EXTRA_KEYS.weatherLocation,
      JSON.stringify({ name: 'Алматы', latitude: 43.2389, longitude: 76.8897 }),
    );
    localStorage.setItem(
      BACKUP_EXTRA_KEYS.contacts,
      JSON.stringify([{ id: 'c1', name: 'Иван', number: '+77001112233', favorite: true }]),
    );
    localStorage.setItem(
      BACKUP_EXTRA_KEYS.callLogs,
      JSON.stringify([{ id: 'cl1', name: 'Иван', number: '+77001112233', time: '12:00', direction: 'outgoing' }]),
    );
    localStorage.setItem(BACKUP_EXTRA_KEYS.visualizerMode, 'matrix');

    const bundle = buildBackupPayload(
      {
        ...DEFAULT_SETTINGS,
        vehicleName: 'Toyota Camry XV70',
      },
      undefined,
      1770000000000,
    );

    expect(bundle.format).toBe('moondrive-backup');
    expect(bundle.version).toBe(2);
    expect(bundle.extras.roadChecklistIds).toEqual(['fuel', 'tires']);
    expect(bundle.extras.fmPresets).toHaveLength(1);
    expect(bundle.extras.savedBtDevices[0].connected).toBe(false);
    expect(bundle.extras.weatherLocation?.name).toBe('Алматы');
    expect(bundle.extras.contacts).toHaveLength(1);
    expect(bundle.extras.callLogs).toHaveLength(1);
    expect(bundle.extras.visualizerMode).toBe('matrix');

    localStorage.clear();
    let applied: LauncherSettings = DEFAULT_SETTINGS;
    let restoredEvents = 0;
    const listener = () => {
      restoredEvents += 1;
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(BACKUP_RESTORED_EVENT, listener);
    }

    const parsed = parseBackupPayload(JSON.stringify(bundle));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      applyBackupBundle(parsed, (updater) => {
        applied = updater(applied);
      });
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener(BACKUP_RESTORED_EVENT, listener);
      expect(restoredEvents).toBe(1);
    }

    expect(applied.vehicleName).toBe('Toyota Camry XV70');
    expect(JSON.parse(localStorage.getItem(BACKUP_EXTRA_KEYS.roadChecklist)!)).toEqual(['fuel', 'tires']);
    expect(JSON.parse(localStorage.getItem(BACKUP_EXTRA_KEYS.fmPresets)!)).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(BACKUP_EXTRA_KEYS.weatherLocation)!).name).toBe('Алматы');
    expect(localStorage.getItem(BACKUP_EXTRA_KEYS.visualizerMode)).toBe('matrix');
    expect(localStorage.getItem('moondrive_dock_navi_v1')).toBe('1');

    // Legacy v1 import works without overwriting existing extras
    const v1Parsed = parseBackupPayload(
      JSON.stringify({ vehicleName: 'Legacy Lexus', driverName: 'Alex' }),
    );
    expect(v1Parsed.ok).toBe(true);
    if (v1Parsed.ok) {
      expect(v1Parsed.version).toBe(1);
      expect(v1Parsed.hasExtras).toBe(false);
      expect(v1Parsed.settings.vehicleName).toBe('Legacy Lexus');
    }

    // Rejects arbitrary JSON objects, arrays, and invalid syntax
    expect(parseBackupPayload('{bad-json').ok).toBe(false);
    expect(parseBackupPayload('[]').ok).toBe(false);
    expect(parseBackupPayload('{"hello":"world"}').ok).toBe(false);
  });

  it('maintains rolling auto-backup snapshot and ignores lastBackupAt in fingerprint', () => {
    const base = { ...DEFAULT_SETTINGS, vehicleName: 'Subaru Forester' };
    const fp1 = computeAutoBackupFingerprint({
      ...base,
      systemSettings: { ...base.systemSettings, lastBackupAt: 1000 },
    });
    const fp2 = computeAutoBackupFingerprint({
      ...base,
      systemSettings: { ...base.systemSettings, lastBackupAt: 999999 },
    });
    expect(fp1).toBe(fp2);

    const savedAt = saveAutoBackupSnapshot(base, 1770001234567);
    expect(savedAt).toBe(1770001234567);
    expect(localStorage.getItem(AUTO_BACKUP_STORAGE_KEY)).toBeTruthy();

    const meta = getAutoBackupMeta();
    expect(meta.exists).toBe(true);
    expect(meta.savedAt).toBe(1770001234567);
    expect(meta.sizeBytes).toBeGreaterThan(100);

    let restored: LauncherSettings = DEFAULT_SETTINGS;
    const res = restoreFromAutoBackup((updater) => {
      restored = updater(restored);
    });
    expect(res.ok).toBe(true);
    expect(restored.vehicleName).toBe('Subaru Forester');
  });

  it('classifies system event tones consistently and generates redacted diagnostic reports', () => {
    const warnEvent: SystemEventLogEntry = {
      id: 'ev-warn',
      timestamp: Date.now(),
      category: 'obd',
      operation: 'connectBle',
      code: 'BLE_RETRY',
      status: 'success',
      level: 'warn',
      message: 'Reconnecting using ?key=SECRET_KEY_12345',
    };
    const okEvent: SystemEventLogEntry = {
      id: 'ev-ok',
      timestamp: Date.now(),
      category: 'wifi',
      operation: 'wifiStatus',
      code: 'WIFI_CONNECTED',
      status: 'success',
      level: 'info',
      message: 'Connected',
    };

    const anrEvent: SystemEventLogEntry = {
      id: 'ev-anr',
      timestamp: Date.now(),
      category: 'watchdog',
      operation: 'anrWatchdog',
      code: 'MAIN_THREAD_STALL',
      status: 'error',
      level: 'error',
      message: 'Обнаружено зависание UI-потока (2800 мс, RUNNABLE): MainActivity.onResume:532',
      details: {
        stallMs: 2800,
        stack: 'com.moondrive.launcher.MainActivity.onResume(MainActivity.kt:532)',
      },
    };

    expect(getSystemEventTone(warnEvent)).toBe('warn');
    expect(isSystemEventIssue(warnEvent)).toBe(true);
    expect(getSystemEventTone(anrEvent)).toBe('err');
    expect(isSystemEventIssue(anrEvent)).toBe(true);
    expect(getSystemEventTone(okEvent)).toBe('ok');
    expect(isSystemEventIssue(okEvent)).toBe(false);

    expect(redactSensitiveText('https://api.example.com/v1?apiKey=my_secret_999&city=Almaty')).toBe(
      'https://api.example.com/v1?apiKey=[REDACTED]&city=Almaty',
    );

    recordAppError({
      level: 'error',
      source: 'network',
      code: 'HTTP_FAIL',
      message: 'Failed GET https://maps.example.com?key=AIzaSecretToken12345',
    });

    const report = buildDiagnosticReportText({
      appLogs: getAppErrorLog(),
      systemEvents: [warnEvent, anrEvent, okEvent],
      settings: DEFAULT_SETTINGS,
      isNativeAndroid: false,
    });

    expect(report).toContain('App Version:');
    expect(report).toContain('UI Language:');
    expect(report).toContain('MAIN_THREAD_STALL');
    expect(report).toContain('MainActivity.kt:532');
    expect(report).toContain('[5] STORAGE & BACKUP DIAGNOSTICS');
    expect(report).not.toContain('AIzaSecretToken12345');
    expect(report).not.toContain('SECRET_KEY_12345');
    expect(report).toContain('[REDACTED]');
  });

  it('validates HTTPS ANR telemetry endpoints, sanitizes settings, and exports persisted ANR reports', () => {
    expect(isValidHttpsTelemetryUrl('https://telemetry.moondrive.example/anr')).toBe(true);
    expect(isValidHttpsTelemetryUrl('http://insecure.example/anr')).toBe(false);
    expect(isValidHttpsTelemetryUrl('not-a-url')).toBe(false);
    expect(isValidHttpsTelemetryUrl('')).toBe(false);

    const sanitizedInsecure = sanitizeLauncherSettings(
      {
        systemSettings: {
          ...DEFAULT_SETTINGS.systemSettings,
          anrTelemetryEndpoint: 'http://insecure.local/hook',
          anrAutoUpload: true,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(sanitizedInsecure.systemSettings.anrTelemetryEndpoint).toBe('');
    expect(sanitizedInsecure.systemSettings.anrAutoUpload).toBe(true);

    const sanitizedHttps = sanitizeLauncherSettings(
      {
        systemSettings: {
          ...DEFAULT_SETTINGS.systemSettings,
          anrTelemetryEndpoint: '  https://logs.example.com/ingest?token=secret_123  ',
          anrAutoUpload: false,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(sanitizedHttps.systemSettings.anrTelemetryEndpoint).toBe(
      'https://logs.example.com/ingest?token=secret_123',
    );

    const anrTelemetry = {
      active: true,
      thresholdMs: 2500,
      totalStalls: 2,
      maxStallMs: 3900,
      persistedCount: 1,
      lastStallAt: 1770002000000,
      lastStallMs: 3900,
      lastTopFrame: 'MainActivity.onResume(MainActivity.kt:532)',
      endpointUrl: 'https://logs.example.com/ingest?token=secret_123',
      autoUpload: true,
      reports: [
        {
          id: 'anr-1',
          timestamp: 1770002000000,
          isoTime: '2026-02-01T12:00:00.000Z',
          type: 'stall' as const,
          stallMs: 3900,
          thresholdMs: 2500,
          threadState: 'BLOCKED',
          topFrame: 'MainActivity.onResume(MainActivity.kt:532)',
          stack: 'com.moondrive.launcher.MainActivity.onResume(MainActivity.kt:532)\nandroid.app.Activity.performResume(Activity.java:8100)',
          recoveredDurationMs: 4120,
        },
      ],
    };

    const bundle = buildAnrReportBundle({
      anrTelemetry,
      isNativeAndroid: true,
    });
    expect(bundle.format).toBe('moondrive-anr-telemetry');
    expect(bundle.watchdog.totalStalls).toBe(2);
    expect(bundle.reports).toHaveLength(1);
    expect(bundle.reports[0].recoveredDurationMs).toBe(4120);

    const anrText = buildAnrReportText({
      anrTelemetry,
      isNativeAndroid: true,
    });
    expect(anrText).toContain('MoonDrive ANRWatchdog Telemetry Report');
    expect(anrText).toContain('stall=3900ms');
    expect(anrText).toContain('recovered=4120ms');
    expect(anrText).toContain('Activity.java:8100');

    const diagnostic = buildDiagnosticReportText({
      anrTelemetry,
      settings: sanitizedHttps,
      isNativeAndroid: true,
    });
    expect(diagnostic).toContain('anrWatchdog:');
    expect(diagnostic).toContain('anrPersistedReports (1):');
    expect(diagnostic).not.toContain('secret_123');
    expect(diagnostic).toContain('token=[REDACTED]');
  });

  it('sanitizes themeSettings.dockStyle and falls back to classic for invalid values', () => {
    const expressive = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockStyle: 'm3-expressive',
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(expressive.themeSettings.dockStyle).toBe('m3-expressive');

    const fallback = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockStyle: 'unknown-skin' as unknown as LauncherSettings['themeSettings']['dockStyle'],
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(fallback.themeSettings.dockStyle).toBe('classic');
  });

  it('defaults statusBarSettings.enabled to true and preserves false', () => {
    const def = sanitizeLauncherSettings({}, DEFAULT_SETTINGS);
    expect(def.statusBarSettings.enabled).toBe(true);

    const disabled = sanitizeLauncherSettings(
      {
        statusBarSettings: {
          ...DEFAULT_SETTINGS.statusBarSettings,
          enabled: false,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(disabled.statusBarSettings.enabled).toBe(false);
  });

  it('sanitizes themeSettings.dockPosition and falls back to bottom for invalid values', () => {
    const left = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockPosition: 'left',
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(left.themeSettings.dockPosition).toBe('left');

    const right = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockPosition: 'right',
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(right.themeSettings.dockPosition).toBe('right');

    const fallback = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockPosition: 'top' as unknown as LauncherSettings['themeSettings']['dockPosition'],
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(fallback.themeSettings.dockPosition).toBe('bottom');
  });

  it('clamps launcherLayout.dockMaxApps between 3 and 10 and trims dockApps accordingly', () => {
    const small = sanitizeLauncherSettings(
      {
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          dockMaxApps: 1,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(small.launcherLayout.dockMaxApps).toBe(3);
    expect(small.launcherLayout.dockApps).toHaveLength(3);

    const large = sanitizeLauncherSettings(
      {
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          dockMaxApps: 15,
          dockApps: [
            'navi',
            'media',
            'radio',
            'checklist',
            'kit',
            'vehicle',
            'obd',
            'phone',
            'connectivity',
            'apps',
            'settings',
          ],
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(large.launcherLayout.dockMaxApps).toBe(10);
    expect(large.launcherLayout.dockApps).toHaveLength(10);
  });

  it('sanitizes visualizerMode and migrates legacy bars/wave modes to horizon', () => {
    expect(sanitizeVisualizerMode('horizon')).toBe('horizon');
    expect(sanitizeVisualizerMode('matrix')).toBe('matrix');
    expect(sanitizeVisualizerMode('orbit')).toBe('orbit');
    expect(sanitizeVisualizerMode('bars')).toBe('horizon');
    expect(sanitizeVisualizerMode('wave')).toBe('horizon');
    expect(sanitizeVisualizerMode(null)).toBe('horizon');
  });
});
