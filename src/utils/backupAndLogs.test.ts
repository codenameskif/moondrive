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
  collectLiveHeadUnitDiagnosticBundle,
  evaluateHeadUnitCompatibility,
  getAppErrorLog,
  getSystemEventTone,
  isSystemEventIssue,
  isValidHttpsTelemetryUrl,
  recordAppError,
  redactSensitiveText,
  resolveHeadUnitVendorLabel,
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
    expect(localStorage.getItem('moondrive_dock_navi_v1')).toBeNull();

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

  it('sanitizes legacy classic and invalid themeSettings.dockStyle values to m3-expressive', () => {
    const classic = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockStyle: 'classic' as unknown as LauncherSettings['themeSettings']['dockStyle'],
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(classic.themeSettings.dockStyle).toBe('m3-expressive');

    const fallback = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockStyle: 'unknown-skin' as unknown as LauncherSettings['themeSettings']['dockStyle'],
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(fallback.themeSettings.dockStyle).toBe('m3-expressive');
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

  it('sanitizes themeSettings.dockPosition and falls back to left for invalid values', () => {
    const bottom = sanitizeLauncherSettings(
      {
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          dockPosition: 'bottom',
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(bottom.themeSettings.dockPosition).toBe('bottom');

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
    expect(fallback.themeSettings.dockPosition).toBe('left');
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

  it('evaluates head-unit compatibility across FYT/Teyes/TS10/Topway profiles', () => {
    expect(resolveHeadUnitVendorLabel({ fytMcuDetected: true })).toBe('FYT / Teyes MCU');
    expect(resolveHeadUnitVendorLabel({ topwayBtDetected: true })).toBe('Topway / TS10');
    expect(resolveHeadUnitVendorLabel({ mtcDetected: true })).toBe('MTC / PX');
    expect(resolveHeadUnitVendorLabel(null)).toBe('Android Standard');

    const checks = evaluateHeadUnitCompatibility({
      isNativeAndroid: true,
      headUnitPlatform: {
        platformVendor: 'fyt',
        platformChip: 'UIS7862',
        fytMcuDetected: true,
        mcuSource: 'com.syu.ms',
        btProfilesReady: { headsetProxyReady: true, a2dpProxyReady: true },
      },
      deviceFeatures: {
        manufacturer: 'Teyes',
        model: 'CC3 2K',
        androidRelease: '10',
        sdkInt: 29,
        wifiHardware: true,
        wifiDirectToggle: false,
        bluetoothHardware: true,
        bleHardware: true,
        bluetoothDirectToggle: true,
        gpsHardware: true,
        gpsProviders: ['gps'],
        telephonyHardware: false,
        lightSensor: false,
        usbHostOtg: true,
        audioVolumeFixed: true,
        homeSettingsAvailable: true,
        roleHomeAvailable: true,
        notificationListenerAvailable: true,
        installedNavigators: [],
      },
      permissionsState: {
        allGranted: false,
        allRuntimeGranted: true,
        permissions: [
          {
            key: 'notification_listener',
            label: 'Media',
            description: '',
            kind: 'special',
            granted: true,
            permanentlyDenied: false,
            canRequestInApp: false,
            requiresSystemSettings: true,
            status: 'granted',
          },
        ],
      },
      capabilities: {
        canToggleWifi: true,
        canToggleMobileData: false,
        canToggleBluetooth: true,
        canToggleHotspot: false,
        canToggleGps: false,
        canSetVolume: false,
        canSetBrightness: true,
        canRebootShutdown: false,
        batteryOptimizationIgnored: false,
      },
      launcherStatus: {
        isDefaultLauncher: true,
        currentHomePackage: 'com.moondrive.launcher',
        currentHomeLabel: 'MoonDrive',
        roleHomeSupported: true,
        homeSettingsAvailable: true,
      },
      externalMedia: {
        active: true,
        packageName: 'com.spotify.music',
        appName: 'Spotify',
        title: 'Track',
        artist: 'Artist',
        isPlaying: true,
      },
      audioVolume: 65,
    });

    expect(checks.find((c) => c.key === 'platform')?.status).toBe('ok');
    expect(checks.find((c) => c.key === 'platform')?.detail).toContain('FYT / Teyes MCU · UIS7862');
    expect(checks.find((c) => c.key === 'phone')?.status).toBe('warn');
    expect(checks.find((c) => c.key === 'phone')?.detail).toContain('OEM BT-модуль MCU');
    expect(checks.find((c) => c.key === 'media')?.status).toBe('ok');
    expect(checks.find((c) => c.key === 'media')?.detail).toContain('Spotify');
    expect(checks.find((c) => c.key === 'volume')?.status).toBe('warn');
    expect(checks.find((c) => c.key === 'background')?.status).toBe('warn');
  });

  it('collects unified live head-unit bundle with ANR telemetry, bridge events, and phone redaction', () => {
    vi.stubGlobal('window', {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
      location: { href: 'https://moondrive.local/' },
      MoonDriveBridge: {
        getActualSystemState: () =>
          JSON.stringify({
            platformVendor: 'topway',
            platformChip: 'TS10',
            topwayBtDetected: true,
            mcuSource: 'com.ts.MainUI',
            volume: 74,
            isMuted: false,
            btProfilesReady: { headsetProxyReady: true },
          }),
        getDeviceFeatures: () =>
          JSON.stringify({
            manufacturer: 'Topway',
            model: 'TS10',
            brand: 'Topway',
            device: 'ts10',
            androidRelease: '11',
            sdkInt: 30,
            wifiHardware: true,
            wifiDirectToggle: true,
            bluetoothHardware: true,
            bleHardware: true,
            gpsHardware: true,
            gpsProviders: ['gps'],
            telephonyHardware: true,
            lightSensor: false,
            usbHostOtg: true,
            audioVolumeFixed: false,
            notificationListenerAvailable: true,
          }),
        getSystemCapabilities: () =>
          JSON.stringify({
            canSetVolume: true,
            batteryOptimizationIgnored: true,
          }),
        getLauncherStatus: () => JSON.stringify({ isDefaultLauncher: true }),
        getPermissionsState: () =>
          JSON.stringify({
            sdkInt: 30,
            targetSdk: 33,
            permissions: [
              { key: 'phone', title: 'Phone', description: '', granted: true, critical: false, status: 'granted', canRequestDirectly: true, opensSystemSettings: false },
              { key: 'notification_listener', title: 'Media', description: '', granted: true, critical: false, status: 'granted', canRequestDirectly: false, opensSystemSettings: true },
            ],
          }),
        getSystemEvents: () =>
          JSON.stringify([
            {
              id: 'ev-phone',
              timestamp: 1770003000000,
              category: 'phone',
              operation: 'callNumber',
              code: 'CALL_STARTED',
              status: 'success',
              level: 'info',
              message: 'Dialing +77015554433 via ACTION_CALL',
            },
          ]),
        getAnrTelemetry: () =>
          JSON.stringify({
            active: true,
            thresholdMs: 2500,
            totalStalls: 1,
            maxStallMs: 3100,
            persistedCount: 1,
            reports: [
              {
                id: 'anr-ts10',
                timestamp: 1770003005000,
                isoTime: '2026-02-01T12:16:45.000Z',
                type: 'stall',
                stallMs: 3100,
                thresholdMs: 2500,
                threadState: 'BLOCKED',
                topFrame: 'Bridge.onAudioFocus',
              },
            ],
          }),
        getPhoneState: () =>
          JSON.stringify({
            state: 'ringing',
            number: '+77015554433',
            available: true,
            permissionGranted: true,
          }),
        getExternalMediaState: () =>
          JSON.stringify({
            active: true,
            packageName: 'ru.yandex.music',
            appName: 'Яндекс Музыка',
            isPlaying: true,
          }),
        getVolume: () => 74,
        isMuted: () => false,
      },
    });

    const res = collectLiveHeadUnitDiagnosticBundle({
      settings: DEFAULT_SETTINGS,
      isNativeAndroid: true,
    });

    expect(res.anrStallsCount).toBe(1);
    expect(res.systemEventsCount).toBe(1);
    expect(res.compatChecks.find((c) => c.key === 'platform')?.detail).toContain('Topway / TS10');
    expect(res.compatChecks.find((c) => c.key === 'phone')?.status).toBe('ok');
    expect(res.compatChecks.find((c) => c.key === 'volume')?.detail).toContain('74%');
    expect(res.reportText).toContain('[7] HEAD UNIT COMPATIBILITY (FYT / TEYES / TS10 / TOPWAY)');
    expect(res.reportText).toContain('Bridge.onAudioFocus');
    expect(res.reportText).not.toContain('7015554433');
    expect(JSON.stringify(res.bundleJson)).not.toContain('7015554433');
  });
});

it('exports portable settings without phone data and retains omitted sections on import',async()=>{
  const {exportPayload}=await import('./backup');
  const existing={...DEFAULT_SETTINGS,driverName:'Sensitive',launcherLayout:{...DEFAULT_SETTINGS.launcherLayout,pinnedContacts:[{id:'a',name:'Name',number:'123456'}]}};
  const raw=JSON.stringify(exportPayload(existing,false));
  expect(raw).not.toContain('Sensitive');
  expect(raw).not.toContain('pinnedContacts');
  expect(raw).not.toContain('callLogs');
  const parsed=parseBackupPayload(raw);
  expect(parsed.ok).toBe(true);
  if(parsed.ok)applyBackupBundle(parsed,fn=>{
    const restored=fn(existing);
    expect(restored.driverName).toBe(existing.driverName);
    expect(restored.launcherLayout.pinnedContacts).toEqual(existing.launcherLayout.pinnedContacts);
  });
});
