import { createKvStore, isIndexedDbAvailable } from './idbStore';
import { getNativeBridge, parseBridgePayload } from './nativeBridge';

export type LocalDbEngine = 'android-sqlite' | 'indexeddb' | 'memory';

export interface TelemetryLogEntry {
  id?: number;
  ts: number;
  source: 'obd' | 'gps' | 'can' | 'mixed';
  speedKmh?: number | null;
  rpm?: number | null;
  coolantC?: number | null;
  voltageV?: number | null;
  fuelPct?: number | null;
  lat?: number | null;
  lng?: number | null;
}

export interface QueryTelemetryOptions {
  sinceMs?: number;
  untilMs?: number;
  limit?: number;
}

export interface LocalDbStats {
  engine: LocalDbEngine;
  telemetryCount: number;
  mapCacheCount: number;
  mapCacheBytes: number;
  dbFileBytes?: number;
}

export interface LocalDbOptimizeResult {
  ok: boolean;
  engine: LocalDbEngine;
  vacuumed: boolean;
  deletedExpired: number;
  deletedTelemetry: number;
  bytesBefore: number;
  bytesAfter: number;
  reclaimedBytes: number;
  durationMs: number;
}

interface NativeDbBaseResponse {
  ok?: boolean;
  error?: string;
  code?: string;
}

interface NativeTelemetryQueryResponse extends NativeDbBaseResponse {
  rows?: TelemetryLogEntry[];
}

interface NativeMapCacheGetResponse extends NativeDbBaseResponse {
  found?: boolean;
  payload?: string;
  kind?: string;
  updatedAt?: number;
  expiresAt?: number;
}

interface NativeDbStatsResponse extends NativeDbBaseResponse {
  engine?: string;
  telemetryCount?: number;
  mapCacheCount?: number;
  mapCacheBytes?: number;
  dbFileBytes?: number;
}

interface NativeDbOptimizeResponse extends NativeDbBaseResponse {
  engine?: string;
  vacuumed?: boolean;
  deletedExpired?: number;
  deletedTelemetry?: number;
  bytesBefore?: number;
  bytesAfter?: number;
  reclaimedBytes?: number;
  durationMs?: number;
}

interface FallbackMapCacheRecord {
  kind: string;
  payloadJson: string;
  sizeBytes: number;
  updatedAt: number;
  expiresAt: number | null;
}

const FALLBACK_DB_NAME = 'moondrive_local_db_v1';
const FALLBACK_TELEMETRY_STORE = 'telemetry_logs';
const FALLBACK_MAP_CACHE_STORE = 'map_cache';
const TELEMETRY_BLOB_KEY = 'rows';
const MAX_FALLBACK_TELEMETRY_ROWS = 2_000;
const MAX_DEFAULT_QUERY_LIMIT = 200;
const MAX_QUERY_LIMIT = 1_000;
const SETTINGS_STORAGE_KEY = 'moondrive_launcher_profile_v1';
const LEGACY_SETTINGS_STORAGE_KEY = 'monodrive_launcher_profile_v1';

const telemetryKv = createKvStore({
  dbName: FALLBACK_DB_NAME,
  storeName: FALLBACK_TELEMETRY_STORE,
  version: 1,
});

const mapCacheKv = createKvStore({
  dbName: `${FALLBACK_DB_NAME}_cache`,
  storeName: FALLBACK_MAP_CACHE_STORE,
  version: 1,
});

let fallbackTelemetrySeq = 0;
// A failed IndexedDB write must remain visible to subsequent reads in this session.
// The next write attempts to persist the entire accumulated snapshot again.
let volatileTelemetryRows: TelemetryLogEntry[] | null = null;
async function readFallbackTelemetry(): Promise<TelemetryLogEntry[]> {
  return volatileTelemetryRows ?? (await telemetryKv.get<TelemetryLogEntry[]>(TELEMETRY_BLOB_KEY)) ?? [];
}
async function writeFallbackTelemetry(rows: TelemetryLogEntry[]): Promise<void> {
  volatileTelemetryRows = await telemetryKv.set(TELEMETRY_BLOB_KEY, rows) ? null : rows;
}
let telemetryQueue: Promise<unknown> = Promise.resolve();
function queueTelemetry<T>(operation: () => Promise<T>): Promise<T> {
  const result = telemetryQueue.then(operation);
  telemetryQueue = result.then(() => undefined, () => undefined);
  return result;
}

function estimateBytes(text: string): number {
  return text.length * 2;
}

function sanitizeTelemetryEntry(entry: TelemetryLogEntry): TelemetryLogEntry | null {
  if (!entry || !Number.isFinite(entry.ts) || entry.ts <= 0) {
    return null;
  }
  const cleanNum = (v: number | null | undefined): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined;

  return {
    ts: Math.round(entry.ts),
    source: entry.source,
    ...(cleanNum(entry.speedKmh) !== undefined ? { speedKmh: cleanNum(entry.speedKmh) } : {}),
    ...(cleanNum(entry.rpm) !== undefined ? { rpm: cleanNum(entry.rpm) } : {}),
    ...(cleanNum(entry.coolantC) !== undefined ? { coolantC: cleanNum(entry.coolantC) } : {}),
    ...(cleanNum(entry.voltageV) !== undefined ? { voltageV: cleanNum(entry.voltageV) } : {}),
    ...(cleanNum(entry.fuelPct) !== undefined ? { fuelPct: cleanNum(entry.fuelPct) } : {}),
    ...(cleanNum(entry.lat) !== undefined ? { lat: cleanNum(entry.lat) } : {}),
    ...(cleanNum(entry.lng) !== undefined ? { lng: cleanNum(entry.lng) } : {}),
  };
}

/**
 * Returns true when running inside the MoonDrive Android shell with native SQLite bridge.
 */
export function hasNativeSqliteBridge(): boolean {
  const bridge = getNativeBridge();
  return Boolean(
    bridge &&
      typeof bridge.dbPutMapCache === 'function' &&
      typeof bridge.dbGetMapCache === 'function' &&
      typeof bridge.dbAppendTelemetry === 'function' &&
      typeof bridge.dbQueryTelemetry === 'function',
  );
}

/**
 * Appends a single telemetry snapshot to native Android SQLite (or IndexedDB/memory fallback).
 * True means the row is available to the current session; getLocalDbStats reports durability.
 */
export async function appendTelemetryLog(entry: TelemetryLogEntry): Promise<boolean> {
  const clean = sanitizeTelemetryEntry(entry);
  if (!clean) return false;

  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbAppendTelemetry === 'function') {
    const res = parseBridgePayload<NativeDbBaseResponse>(
      bridge.dbAppendTelemetry(JSON.stringify(clean)),
    );
    return Boolean(res?.ok);
  }

  return queueTelemetry(async () => {
  try {
    const existing = await readFallbackTelemetry();
    fallbackTelemetrySeq = existing.reduce((max, row) => Math.max(max, row.id ?? 0), fallbackTelemetrySeq) + 1;
    const next: TelemetryLogEntry[] = [
      ...existing,
      { ...clean, id: fallbackTelemetrySeq },
    ];
    const trimmed =
      next.length > MAX_FALLBACK_TELEMETRY_ROWS
        ? next.slice(next.length - MAX_FALLBACK_TELEMETRY_ROWS)
        : next;
    await writeFallbackTelemetry(trimmed);
    return true;
  } catch {
    return false;
  }
  });
}

/**
 * Queries telemetry log rows newest-first from native SQLite or fallback store.
 */
export async function queryTelemetryLogs(
  opts: QueryTelemetryOptions = {},
): Promise<TelemetryLogEntry[]> {
  const sinceMs =
    typeof opts.sinceMs === 'number' && Number.isFinite(opts.sinceMs) && opts.sinceMs > 0
      ? Math.floor(opts.sinceMs)
      : 0;
  const untilMs =
    typeof opts.untilMs === 'number' && Number.isFinite(opts.untilMs) && opts.untilMs > 0
      ? Math.floor(opts.untilMs)
      : 0;
  const limit = Math.max(
    1,
    Math.min(MAX_QUERY_LIMIT, Math.floor(opts.limit ?? MAX_DEFAULT_QUERY_LIMIT)),
  );

  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbQueryTelemetry === 'function') {
    const res = parseBridgePayload<NativeTelemetryQueryResponse>(
      bridge.dbQueryTelemetry(sinceMs, untilMs, limit),
    );
    if (!res?.ok || !Array.isArray(res.rows)) return [];
    return res.rows;
  }

  try {
    await telemetryQueue;
    const existing = await readFallbackTelemetry();
    const filtered = existing.filter((row) => {
      if (sinceMs > 0 && row.ts < sinceMs) return false;
      if (untilMs > 0 && row.ts > untilMs) return false;
      return true;
    });
    filtered.sort((a, b) => b.ts - a.ts || (b.id ?? 0) - (a.id ?? 0));
    return filtered.slice(0, limit);
  } catch {
    return [];
  }
}

export async function clearTelemetryLogs(): Promise<boolean> {
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbClearTelemetry === 'function') {
    const res = parseBridgePayload<NativeDbBaseResponse>(bridge.dbClearTelemetry());
    return Boolean(res?.ok);
  }

  return queueTelemetry(async () => {
    try {
      volatileTelemetryRows = await telemetryKv.delete(TELEMETRY_BLOB_KEY) ? null : [];
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Stores a JSON-serializable map cache payload (GPS track, OSM road tiles, pack metadata)
 * in native Android SQLite (or IndexedDB/memory fallback) to offload localStorage.
 */
export async function putMapCache<T>(
  key: string,
  kind: string,
  value: T,
  ttlMs?: number,
): Promise<boolean> {
  const safeKey = key.trim();
  const safeKind = kind.trim();
  if (!safeKey || !safeKind) return false;

  let payloadJson: string;
  try {
    payloadJson = JSON.stringify(value);
  } catch {
    return false;
  }

  const expiresAtMs =
    typeof ttlMs === 'number' && Number.isFinite(ttlMs) && ttlMs > 0
      ? Date.now() + Math.floor(ttlMs)
      : 0;

  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbPutMapCache === 'function') {
    const res = parseBridgePayload<NativeDbBaseResponse>(
      bridge.dbPutMapCache(safeKey, safeKind, payloadJson, expiresAtMs),
    );
    return Boolean(res?.ok);
  }

  try {
    const record: FallbackMapCacheRecord = {
      kind: safeKind,
      payloadJson,
      sizeBytes: estimateBytes(payloadJson),
      updatedAt: Date.now(),
      expiresAt: expiresAtMs > 0 ? expiresAtMs : null,
    };
    await mapCacheKv.set(safeKey, record);
    return true;
  } catch {
    return false;
  }
}

export async function getMapCache<T>(key: string): Promise<T | null> {
  const safeKey = key.trim();
  if (!safeKey) return null;

  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbGetMapCache === 'function') {
    const res = parseBridgePayload<NativeMapCacheGetResponse>(bridge.dbGetMapCache(safeKey));
    if (!res?.ok || !res.found || typeof res.payload !== 'string') return null;
    try {
      return JSON.parse(res.payload) as T;
    } catch {
      return null;
    }
  }

  try {
    const record = await mapCacheKv.get<FallbackMapCacheRecord>(safeKey);
    if (!record || typeof record.payloadJson !== 'string') return null;
    if (record.expiresAt && record.expiresAt > 0 && record.expiresAt <= Date.now()) {
      await mapCacheKv.delete(safeKey);
      return null;
    }
    return JSON.parse(record.payloadJson) as T;
  } catch {
    return null;
  }
}

export async function deleteMapCache(key: string): Promise<boolean> {
  const safeKey = key.trim();
  if (!safeKey) return false;

  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbDeleteMapCache === 'function') {
    const res = parseBridgePayload<NativeDbBaseResponse>(bridge.dbDeleteMapCache(safeKey));
    return Boolean(res?.ok);
  }

  try {
    await mapCacheKv.delete(safeKey);
    return true;
  } catch {
    return false;
  }
}

export async function getLocalDbStats(): Promise<LocalDbStats> {
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbGetStats === 'function') {
    const res = parseBridgePayload<NativeDbStatsResponse>(bridge.dbGetStats());
    if (res?.ok) {
      return {
        engine: 'android-sqlite',
        telemetryCount: Number(res.telemetryCount ?? 0),
        mapCacheCount: Number(res.mapCacheCount ?? 0),
        mapCacheBytes: Number(res.mapCacheBytes ?? 0),
        ...(typeof res.dbFileBytes === 'number' ? { dbFileBytes: res.dbFileBytes } : {}),
      };
    }
  }

  await telemetryQueue;
  const [rows, cacheKeys, telemetryStats] = await Promise.all([
    readFallbackTelemetry(),
    mapCacheKv.keys(),
    telemetryKv.getStats(),
  ]);

  let mapCacheBytes = 0;
  for (const k of cacheKeys) {
    const rec = await mapCacheKv.get<FallbackMapCacheRecord>(k);
    if (rec && typeof rec.sizeBytes === 'number') {
      mapCacheBytes += rec.sizeBytes;
    }
  }

  return {
    engine: volatileTelemetryRows !== null ? 'memory' : telemetryStats.backend,
    telemetryCount: Array.isArray(rows) ? rows.length : 0,
    mapCacheCount: cacheKeys.length,
    mapCacheBytes,
  };
}

/**
 * Reads the persisted autoOptimizeDb setting without importing full app settings state.
 * Defaults to true when unset.
 */
export function readAutoOptimizeDbFromStorage(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw =
      localStorage.getItem(SETTINGS_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { systemSettings?: { autoOptimizeDb?: unknown } };
    if (typeof parsed?.systemSettings?.autoOptimizeDb === 'boolean') {
      return parsed.systemSettings.autoOptimizeDb;
    }
  } catch {
    // Fall back to enabled default
  }
  return true;
}

/**
 * Compacts and optimizes the local database.
 * On Android SQLite, removes expired entries, prunes old telemetry, conditionally runs VACUUM,
 * truncates the WAL journal, and runs PRAGMA optimize.
 * On IndexedDB/memory fallback, purges expired cache records and trims telemetry rows.
 */
export async function optimizeLocalDb(opts?: {
  force?: boolean;
}): Promise<LocalDbOptimizeResult> {
  const startedAt = Date.now();
  const force = Boolean(opts?.force);

  const bridge = getNativeBridge();
  if (bridge && typeof bridge.dbOptimize === 'function') {
    const res = parseBridgePayload<NativeDbOptimizeResponse>(bridge.dbOptimize(force));
    if (res?.ok) {
      return {
        ok: true,
        engine: 'android-sqlite',
        vacuumed: Boolean(res.vacuumed),
        deletedExpired: Number(res.deletedExpired ?? 0),
        deletedTelemetry: Number(res.deletedTelemetry ?? 0),
        bytesBefore: Number(res.bytesBefore ?? 0),
        bytesAfter: Number(res.bytesAfter ?? 0),
        reclaimedBytes: Number(res.reclaimedBytes ?? 0),
        durationMs: Number(res.durationMs ?? Math.max(0, Date.now() - startedAt)),
      };
    }
    return {
      ok: false,
      engine: 'android-sqlite',
      vacuumed: false,
      deletedExpired: 0,
      deletedTelemetry: 0,
      bytesBefore: 0,
      bytesAfter: 0,
      reclaimedBytes: 0,
      durationMs: Math.max(0, Date.now() - startedAt),
    };
  }

  const engine: LocalDbEngine = isIndexedDbAvailable() ? 'indexeddb' : 'memory';
  try {
    const nowMs = Date.now();
    let deletedExpired = 0;
    let deletedTelemetry = 0;
    let bytesBefore = 0;
    let bytesAfter = 0;

    const cacheKeys = await mapCacheKv.keys();
    for (const k of cacheKeys) {
      const rec = await mapCacheKv.get<FallbackMapCacheRecord>(k);
      const size = rec && typeof rec.sizeBytes === 'number' ? rec.sizeBytes : 0;
      bytesBefore += size;
      if (rec && rec.expiresAt && rec.expiresAt > 0 && rec.expiresAt <= nowMs) {
        await mapCacheKv.delete(k);
        deletedExpired += 1;
      } else {
        bytesAfter += size;
      }
    }

    await queueTelemetry(async () => {
    const existingRows = await readFallbackTelemetry();
    const rowsJsonBefore = estimateBytes(JSON.stringify(existingRows));
    bytesBefore += rowsJsonBefore;
    if (existingRows.length > MAX_FALLBACK_TELEMETRY_ROWS) {
      const trimmed = existingRows.slice(existingRows.length - MAX_FALLBACK_TELEMETRY_ROWS);
      deletedTelemetry = existingRows.length - trimmed.length;
      await writeFallbackTelemetry(trimmed);
      bytesAfter += estimateBytes(JSON.stringify(trimmed));
    } else {
      bytesAfter += rowsJsonBefore;
    }
    });

    return {
      ok: true,
      engine,
      vacuumed: false,
      deletedExpired,
      deletedTelemetry,
      bytesBefore,
      bytesAfter,
      reclaimedBytes: Math.max(0, bytesBefore - bytesAfter),
      durationMs: Math.max(0, Date.now() - startedAt),
    };
  } catch {
    return {
      ok: false,
      engine,
      vacuumed: false,
      deletedExpired: 0,
      deletedTelemetry: 0,
      bytesBefore: 0,
      bytesAfter: 0,
      reclaimedBytes: 0,
      durationMs: Math.max(0, Date.now() - startedAt),
    };
  }
}
