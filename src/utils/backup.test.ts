import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import {
  buildBackupPayload,
  computeAutoBackupFingerprint,
  parseBackupPayload,
  sanitizeChecklistIds,
  sanitizeFmPresets,
  sanitizeSavedBtDevices,
  sanitizeVisualizerMode,
  sanitizeWeatherLocation,
} from './backup';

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

describe('backup utils', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips a full v2 backup bundle cleanly', () => {
    const payload = buildBackupPayload(
      {
        ...DEFAULT_SETTINGS,
        driverName: 'Alex',
        systemSettings: { ...DEFAULT_SETTINGS.systemSettings, language: 'en' },
      },
      {
        roadChecklistIds: ['fuel', 'tires'],
        fmPresets: [{ freq: '101.4', name: 'Auto FM' }],
        savedBtDevices: [
          { id: 'bt-1', name: 'ELM327', type: 'obd', connected: false, profiles: 'SPP' },
        ],
        weatherLocation: { name: 'Almaty', latitude: 43.2389, longitude: 76.8897 },
        contacts: [],
        callLogs: [],
        visualizerMode: 'matrix',
      },
      1_700_000_000_000,
    );

    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.hasExtras).toBe(true);
      expect(parsed.settings.systemSettings.language).toBe('en');
      expect(parsed.settings.driverName).toBe('Alex');
      expect(parsed.extras.roadChecklistIds).toEqual(['fuel', 'tires']);
      expect(parsed.extras.visualizerMode).toBe('matrix');
      expect(parsed.extras.weatherLocation?.name).toBe('Almaty');
    }
  });

  it('parses legacy v1 raw settings JSON gracefully', () => {
    const parsed = parseBackupPayload(
      JSON.stringify({ ...DEFAULT_SETTINGS, driverName: 'Legacy' }),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.hasExtras).toBe(false);
      expect(parsed.settings.driverName).toBe('Legacy');
    }
  });

  it('rejects malformed or non-object JSON backups', () => {
    expect(parseBackupPayload('{not-json').ok).toBe(false);
    expect(parseBackupPayload('[]').ok).toBe(false);
    expect(parseBackupPayload('"hello"').ok).toBe(false);
  });

  it('sanitizes checklist IDs, FM presets, BT devices, weather location, and visualizer mode', () => {
    expect(sanitizeChecklistIds(['fuel', 'tires', 'invalid', 123, '', 'fuel'])).toEqual([
      'fuel',
      'tires',
    ]);
    expect(
      sanitizeFmPresets([
        { freq: '88.5', name: ' Jazz ' },
        { freq: 123 },
      ]),
    ).toHaveLength(1);
    expect(sanitizeVisualizerMode('orbit')).toBe('orbit');
    expect(sanitizeVisualizerMode('unknown')).toBe('horizon');
    expect(sanitizeWeatherLocation({ name: 'Astana', latitude: 51.16, longitude: 71.47 })).toEqual({
      name: 'Astana',
      latitude: 51.16,
      longitude: 71.47,
    });
    expect(sanitizeWeatherLocation({ name: '', latitude: 999, longitude: 0 })).toBeNull();
    expect(
      sanitizeSavedBtDevices([
        { id: '1', name: 'OBD', type: 'obd', connected: true, profiles: 'SPP' },
        { id: '', name: '' },
      ]),
    ).toHaveLength(1);
  });

  it('computes deterministic auto-backup fingerprint independent of lastBackupAt', () => {
    const extras = {
      roadChecklistIds: ['firstaid'],
      fmPresets: [],
      savedBtDevices: [],
      weatherLocation: null,
      contacts: [],
      callLogs: [],
      visualizerMode: 'horizon' as const,
    };
    const fp1 = computeAutoBackupFingerprint(
      {
        ...DEFAULT_SETTINGS,
        systemSettings: { ...DEFAULT_SETTINGS.systemSettings, lastBackupAt: 1 },
      },
      extras,
    );
    const fp2 = computeAutoBackupFingerprint(
      {
        ...DEFAULT_SETTINGS,
        systemSettings: { ...DEFAULT_SETTINGS.systemSettings, lastBackupAt: 99999 },
      },
      extras,
    );
    expect(fp1).toBe(fp2);
  });
});
