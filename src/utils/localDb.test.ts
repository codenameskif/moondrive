import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appendTelemetryLog,
  clearTelemetryLogs,
  deleteMapCache,
  getLocalDbStats,
  getMapCache,
  hasNativeSqliteBridge,
  optimizeLocalDb,
  putMapCache,
  queryTelemetryLogs,
  readAutoOptimizeDbFromStorage,
  type TelemetryLogEntry,
} from './localDb';
import { clearGpsTrack, hydrateGpsTrackFromLocalDb, type GpsTrackPoint } from './gpsTrack';

function createFakeSqliteBridge() {
  const telemetry: TelemetryLogEntry[] = [];
  const cache = new Map<string, { kind: string; payload: string; expiresAt: number }>();
  let nextId = 1;

  return {
    dbAppendTelemetry: vi.fn((jsonPayload: string) => {
      const parsed = JSON.parse(jsonPayload) as TelemetryLogEntry;
      const id = nextId++;
      telemetry.push({ ...parsed, id });
      return JSON.stringify({ ok: true, id, ts: parsed.ts });
    }),
    dbQueryTelemetry: vi.fn((sinceMs: number, untilMs: number, limit: number) => {
      const rows = telemetry
        .filter((r) => (sinceMs > 0 ? r.ts >= sinceMs : true) && (untilMs > 0 ? r.ts <= untilMs : true))
        .sort((a, b) => b.ts - a.ts || (b.id ?? 0) - (a.id ?? 0))
        .slice(0, limit);
      return JSON.stringify({ ok: true, engine: 'android-sqlite', rows });
    }),
    dbClearTelemetry: vi.fn(() => {
      const deleted = telemetry.length;
      telemetry.length = 0;
      return JSON.stringify({ ok: true, deleted });
    }),
    dbPutMapCache: vi.fn((key: string, kind: string, payloadJson: string, expiresAtMs: number) => {
      cache.set(key, { kind, payload: payloadJson, expiresAt: expiresAtMs });
      return JSON.stringify({ ok: true, key, sizeBytes: payloadJson.length * 2 });
    }),
    dbGetMapCache: vi.fn((key: string) => {
      const item = cache.get(key);
      if (!item) return JSON.stringify({ ok: true, found: false });
      if (item.expiresAt > 0 && item.expiresAt <= Date.now()) {
        cache.delete(key);
        return JSON.stringify({ ok: true, found: false });
      }
      return JSON.stringify({ ok: true, found: true, key, kind: item.kind, payload: item.payload });
    }),
    dbDeleteMapCache: vi.fn((key: string) => {
      const existed = cache.delete(key) ? 1 : 0;
      return JSON.stringify({ ok: true, deleted: existed });
    }),
    dbGetStats: vi.fn(() => {
      let bytes = 0;
      for (const v of cache.values()) bytes += v.payload.length * 2;
      return JSON.stringify({
        ok: true,
        engine: 'android-sqlite',
        telemetryCount: telemetry.length,
        mapCacheCount: cache.size,
        mapCacheBytes: bytes,
        dbFileBytes: 4096 + bytes,
      });
    }),
    dbOptimize: vi.fn((force: boolean) => {
      return JSON.stringify({
        ok: true,
        engine: 'android-sqlite',
        vacuumed: true,
        deletedExpired: 2,
        deletedTelemetry: 0,
        bytesBefore: 16384,
        bytesAfter: force ? 4096 : 8192,
        reclaimedBytes: force ? 12288 : 8192,
        durationMs: 12,
      });
    }),
  };
}

describe('localDb facade', () => {
  let hadWindow = false;
  let prevWindow: Window & typeof globalThis;

  beforeEach(async () => {
    hadWindow = 'window' in globalThis;
    prevWindow = globalThis.window;
    await clearTelemetryLogs();
    await deleteMapCache('test:tile');
  });

  afterEach(() => {
    if (hadWindow) {
      if (globalThis.window && 'MoonDriveBridge' in globalThis.window) {
        delete globalThis.window.MoonDriveBridge;
      }
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: prevWindow,
      });
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
    vi.restoreAllMocks();
  });

  function installWindowBridge(bridge: ReturnType<typeof createFakeSqliteBridge>) {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { MoonDriveBridge: bridge },
    });
  }

  it('uses native Android SQLite bridge when MoonDriveBridge exposes db* methods', async () => {
    const fakeBridge = createFakeSqliteBridge();
    installWindowBridge(fakeBridge);

    expect(hasNativeSqliteBridge()).toBe(true);

    expect(
      await appendTelemetryLog({ ts: 1000, source: 'obd', speedKmh: 42, rpm: 1850, coolantC: 88 }),
    ).toBe(true);
    expect(
      await appendTelemetryLog({ ts: 2000, source: 'obd', speedKmh: 65, rpm: 2300, voltageV: 14.2 }),
    ).toBe(true);

    const all = await queryTelemetryLogs({ limit: 10 });
    expect(all).toHaveLength(2);
    expect(all[0].speedKmh).toBe(65);
    expect(all[1].speedKmh).toBe(42);

    const filtered = await queryTelemetryLogs({ sinceMs: 1500, limit: 10 });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].ts).toBe(2000);

    expect(await putMapCache('test:tile', 'osm_tile', { name: 'Astana' }, 60_000)).toBe(true);
    expect(await getMapCache<{ name: string }>('test:tile')).toEqual({ name: 'Astana' });

    const stats = await getLocalDbStats();
    expect(stats.engine).toBe('android-sqlite');
    expect(stats.telemetryCount).toBe(2);
    expect(stats.mapCacheCount).toBe(1);
    expect(stats.dbFileBytes).toBeGreaterThan(4096);

    expect(await deleteMapCache('test:tile')).toBe(true);
    expect(await getMapCache('test:tile')).toBeNull();
    expect(await clearTelemetryLogs()).toBe(true);
    expect(await queryTelemetryLogs()).toEqual([]);

    expect(fakeBridge.dbAppendTelemetry).toHaveBeenCalledTimes(2);
    expect(fakeBridge.dbPutMapCache).toHaveBeenCalledTimes(1);
  });

  it('falls back to IndexedDB / memory store when native bridge is unavailable', async () => {
    expect(hasNativeSqliteBridge()).toBe(false);

    expect(await appendTelemetryLog({ ts: 100, source: 'can', speedKmh: 10 })).toBe(true);
    expect(await appendTelemetryLog({ ts: 300, source: 'obd', speedKmh: 75 })).toBe(true);
    expect(await appendTelemetryLog({ ts: Number.NaN, source: 'obd', speedKmh: 50 })).toBe(false);

    const rows = await queryTelemetryLogs({ sinceMs: 200, limit: 5 });
    expect(rows).toHaveLength(1);
    expect(rows[0].speedKmh).toBe(75);

    expect(await putMapCache('test:tile', 'gps_track', [1, 2, 3])).toBe(true);
    expect(await getMapCache<number[]>('test:tile')).toEqual([1, 2, 3]);

    expect(await putMapCache('', 'gps_track', [1])).toBe(false);

    const stats = await getLocalDbStats();
    expect(['indexeddb', 'memory']).toContain(stats.engine);
    expect(stats.telemetryCount).toBe(2);
    expect(stats.mapCacheCount).toBeGreaterThanOrEqual(1);
  });

  it('migrates legacy GPS track from localStorage into native SQLite and removes the legacy key', async () => {
    const fakeBridge = createFakeSqliteBridge();
    installWindowBridge(fakeBridge);

    const now = 1_700_000_000_000;
    const legacyTrack: GpsTrackPoint[] = [
      { lat: 51.16, lng: 71.44, speedKmh: 35, timestamp: now - 5_000 },
      { lat: 51.161, lng: 71.441, speedKmh: 55, timestamp: now - 1_000 },
    ];

    const store = new Map<string, string>([['moondrive:gps-track:v1', JSON.stringify(legacyTrack)]]);
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });

    try {
      const migrated = await hydrateGpsTrackFromLocalDb(now);
      expect(migrated).toEqual(legacyTrack);
      expect(store.has('moondrive:gps-track:v1')).toBe(false);
      expect(fakeBridge.dbPutMapCache).toHaveBeenCalledWith(
        'gps:track:v1',
        'gps_track',
        JSON.stringify(legacyTrack),
        expect.any(Number),
      );
      clearGpsTrack();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('compacts and optimizes via native SQLite bridge and reads autoOptimizeDb setting safely', async () => {
    const fakeBridge = createFakeSqliteBridge();
    installWindowBridge(fakeBridge);

    const autoRes = await optimizeLocalDb({ force: false });
    expect(autoRes.ok).toBe(true);
    expect(autoRes.engine).toBe('android-sqlite');
    expect(autoRes.vacuumed).toBe(true);
    expect(autoRes.reclaimedBytes).toBe(8192);
    expect(fakeBridge.dbOptimize).toHaveBeenCalledWith(false);

    const manualRes = await optimizeLocalDb({ force: true });
    expect(manualRes.reclaimedBytes).toBe(12288);
    expect(fakeBridge.dbOptimize).toHaveBeenCalledWith(true);

    const store = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      expect(readAutoOptimizeDbFromStorage()).toBe(true);
      store.set(
        'moondrive_launcher_profile_v1',
        JSON.stringify({ systemSettings: { autoOptimizeDb: false } }),
      );
      expect(readAutoOptimizeDbFromStorage()).toBe(false);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('purges expired cache entries during fallback optimizeLocalDb', async () => {
    await putMapCache('test:tile', 'osm_tile', { stale: true }, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));

    const res = await optimizeLocalDb({ force: true });
    expect(res.ok).toBe(true);
    expect(res.deletedExpired).toBeGreaterThanOrEqual(1);
    expect(await getMapCache('test:tile')).toBeNull();
  });
});
