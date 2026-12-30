import type { CarTelemetry } from '../types/launcher';

export type VehicleDataKind = 'measurement' | 'state' | 'counter' | 'info';

export type VehicleDomain =
  | 'motion'
  | 'powertrain'
  | 'energy'
  | 'environment'
  | 'body'
  | 'climate'
  | 'tyres'
  | 'trip'
  | 'diagnostics';

export type VehicleCriticality = 'safety' | 'warning' | 'display';

export type VehicleSourceKind =
  | 'demo'
  | 'learned'
  | 'canbox'
  | 'mcu'
  | 'obd'
  | 'computed'
  | 'gps'
  | 'network';

export type VehicleQuality = 'good' | 'estimated' | 'degraded';

export interface VehicleSource {
  id: string;
  kind: VehicleSourceKind;
  label: string;
}

/**
 * Lower numeric rank wins when resolving competing sources for the same key.
 * `demo` (-2) is only active when explicitly turned on by the user.
 * `learned` (-1) lets user-taught CAN/MCU decoders beat built-in decoders.
 */
export const VEHICLE_SOURCE_RANK: Record<VehicleSourceKind, number> = {
  demo: -2,
  learned: -1,
  canbox: 0,
  mcu: 0,
  obd: 1,
  computed: 2,
  gps: 3,
  network: 4,
};

const VEHICLE_QUALITY_RANK: Record<VehicleQuality, number> = {
  good: 0,
  estimated: 1,
  degraded: 2,
};

export interface VehicleBusKeyMap {
  vehicleSpeed: number;
  gpsSpeed: number;
  speed: number;
  headingDeg: number;
  altitudeM: number;

  rpm: number;
  throttle: number;
  engineLoad: number;
  coolantTemp: number;
  oilTemp: number;
  oilPressure: number;
  intakeTemp: number;
  gear: NonNullable<CarTelemetry['gear']>;
  engineRunning: boolean;
  ignition: boolean;

  fuelLevel: number;
  fuelFlow: number;
  fuelConsumption: number;
  range: number;
  batterySoc: number;
  batteryVolts: number;

  outsideTemp: number;
  forecastTemp: number;
  ambientTemp: number;
  cabinTemp: number;

  doorsLocked: boolean;
  trunkOpen: boolean;
  headlightsOn: boolean;
  reverseGear: boolean;

  seatHeatLeft: NonNullable<CarTelemetry['seatHeatLeft']>;
  seatHeatRight: NonNullable<CarTelemetry['seatHeatRight']>;
  recirculation: boolean;
  defrostFront: boolean;

  tyres: CarTelemetry['tiresBar'];

  odometer: number;
  tripDistance: number;
  tripFuelLiters: number;
  avgSpeed: number;
  driveMinutes: number;

  vin: string;
  milOn: boolean;
  dtcCount: number;
}

export type VehicleKeyId = keyof VehicleBusKeyMap;

export interface VehicleKeyDef<K extends VehicleKeyId = VehicleKeyId> {
  readonly id: K;
  readonly kind: VehicleDataKind;
  readonly domain: VehicleDomain;
  readonly criticality: VehicleCriticality;
  readonly unit?: string;
  readonly ttlMs?: number;
  readonly maxHz?: number;
  readonly bestOf?: readonly VehicleKeyId[];
}

export const VEHICLE_KEYS: { readonly [K in VehicleKeyId]: VehicleKeyDef<K> } = {
  // Motion
  vehicleSpeed: { id: 'vehicleSpeed', kind: 'measurement', domain: 'motion', criticality: 'safety', unit: 'km/h', ttlMs: 3_000, maxHz: 10 },
  gpsSpeed: { id: 'gpsSpeed', kind: 'measurement', domain: 'motion', criticality: 'display', unit: 'km/h', ttlMs: 5_000, maxHz: 5 },
  speed: { id: 'speed', kind: 'measurement', domain: 'motion', criticality: 'safety', unit: 'km/h', bestOf: ['vehicleSpeed', 'gpsSpeed'] },
  headingDeg: { id: 'headingDeg', kind: 'measurement', domain: 'motion', criticality: 'display', unit: '°', ttlMs: 5_000, maxHz: 5 },
  altitudeM: { id: 'altitudeM', kind: 'measurement', domain: 'motion', criticality: 'display', unit: 'm', ttlMs: 30_000, maxHz: 1 },

  // Powertrain
  rpm: { id: 'rpm', kind: 'measurement', domain: 'powertrain', criticality: 'display', unit: 'rpm', ttlMs: 3_000, maxHz: 10 },
  throttle: { id: 'throttle', kind: 'measurement', domain: 'powertrain', criticality: 'display', unit: '%', ttlMs: 3_000, maxHz: 5 },
  engineLoad: { id: 'engineLoad', kind: 'measurement', domain: 'powertrain', criticality: 'display', unit: '%', ttlMs: 3_000, maxHz: 5 },
  coolantTemp: { id: 'coolantTemp', kind: 'measurement', domain: 'powertrain', criticality: 'warning', unit: '°C', ttlMs: 60_000, maxHz: 2 },
  oilTemp: { id: 'oilTemp', kind: 'measurement', domain: 'powertrain', criticality: 'warning', unit: '°C', ttlMs: 60_000, maxHz: 1 },
  oilPressure: { id: 'oilPressure', kind: 'measurement', domain: 'powertrain', criticality: 'warning', unit: 'bar', ttlMs: 10_000, maxHz: 2 },
  intakeTemp: { id: 'intakeTemp', kind: 'measurement', domain: 'powertrain', criticality: 'display', unit: '°C', ttlMs: 60_000, maxHz: 1 },
  gear: { id: 'gear', kind: 'state', domain: 'powertrain', criticality: 'display' },
  engineRunning: { id: 'engineRunning', kind: 'state', domain: 'powertrain', criticality: 'display', ttlMs: 3_000 },
  ignition: { id: 'ignition', kind: 'state', domain: 'powertrain', criticality: 'warning' },

  // Energy
  fuelLevel: { id: 'fuelLevel', kind: 'measurement', domain: 'energy', criticality: 'warning', unit: '%', ttlMs: 120_000, maxHz: 1 },
  fuelFlow: { id: 'fuelFlow', kind: 'measurement', domain: 'energy', criticality: 'display', unit: 'L/h', ttlMs: 5_000, maxHz: 2 },
  fuelConsumption: { id: 'fuelConsumption', kind: 'measurement', domain: 'energy', criticality: 'display', unit: 'L/100km', ttlMs: 10_000, maxHz: 2 },
  range: { id: 'range', kind: 'measurement', domain: 'energy', criticality: 'display', unit: 'km', ttlMs: 120_000, maxHz: 1 },
  batterySoc: { id: 'batterySoc', kind: 'measurement', domain: 'energy', criticality: 'warning', unit: '%', ttlMs: 120_000, maxHz: 1 },
  batteryVolts: { id: 'batteryVolts', kind: 'measurement', domain: 'energy', criticality: 'warning', unit: 'V', ttlMs: 60_000, maxHz: 2 },

  // Environment
  outsideTemp: { id: 'outsideTemp', kind: 'measurement', domain: 'environment', criticality: 'display', unit: '°C', ttlMs: 2 * 60 * 60_000 },
  forecastTemp: { id: 'forecastTemp', kind: 'measurement', domain: 'environment', criticality: 'display', unit: '°C', ttlMs: 3 * 60 * 60_000 },
  ambientTemp: { id: 'ambientTemp', kind: 'measurement', domain: 'environment', criticality: 'display', unit: '°C', bestOf: ['outsideTemp', 'forecastTemp'] },
  cabinTemp: { id: 'cabinTemp', kind: 'measurement', domain: 'environment', criticality: 'display', unit: '°C', ttlMs: 60_000 },

  // Body
  doorsLocked: { id: 'doorsLocked', kind: 'state', domain: 'body', criticality: 'warning' },
  trunkOpen: { id: 'trunkOpen', kind: 'state', domain: 'body', criticality: 'warning' },
  headlightsOn: { id: 'headlightsOn', kind: 'state', domain: 'body', criticality: 'display' },
  reverseGear: { id: 'reverseGear', kind: 'state', domain: 'body', criticality: 'safety' },

  // Climate
  seatHeatLeft: { id: 'seatHeatLeft', kind: 'state', domain: 'climate', criticality: 'display' },
  seatHeatRight: { id: 'seatHeatRight', kind: 'state', domain: 'climate', criticality: 'display' },
  recirculation: { id: 'recirculation', kind: 'state', domain: 'climate', criticality: 'display' },
  defrostFront: { id: 'defrostFront', kind: 'state', domain: 'climate', criticality: 'display' },

  // Tyres
  tyres: { id: 'tyres', kind: 'state', domain: 'tyres', criticality: 'warning' },

  // Trip
  odometer: { id: 'odometer', kind: 'counter', domain: 'trip', criticality: 'display', unit: 'km' },
  tripDistance: { id: 'tripDistance', kind: 'measurement', domain: 'trip', criticality: 'display', unit: 'km', ttlMs: 6 * 60 * 60_000 },
  tripFuelLiters: { id: 'tripFuelLiters', kind: 'measurement', domain: 'trip', criticality: 'display', unit: 'L', ttlMs: 6 * 60 * 60_000 },
  avgSpeed: { id: 'avgSpeed', kind: 'measurement', domain: 'trip', criticality: 'display', unit: 'km/h', ttlMs: 6 * 60 * 60_000 },
  driveMinutes: { id: 'driveMinutes', kind: 'measurement', domain: 'trip', criticality: 'display', unit: 'min', ttlMs: 6 * 60 * 60_000 },

  // Diagnostics
  vin: { id: 'vin', kind: 'info', domain: 'diagnostics', criticality: 'display' },
  milOn: { id: 'milOn', kind: 'state', domain: 'diagnostics', criticality: 'warning' },
  dtcCount: { id: 'dtcCount', kind: 'state', domain: 'diagnostics', criticality: 'warning' },
};

export const VEHICLE_KEY_LIST = Object.keys(VEHICLE_KEYS) as VehicleKeyId[];

export interface VehicleResolvedValue<T = unknown> {
  key: VehicleKeyId;
  value: T;
  source: VehicleSource;
  quality: VehicleQuality;
  updatedAt: number;
  expiresAt: number | null;
}

export interface VehicleChangeEvent<K extends VehicleKeyId = VehicleKeyId> {
  type: 'changed';
  key: K;
  prev: VehicleResolvedValue<VehicleBusKeyMap[K]> | null;
  next: VehicleResolvedValue<VehicleBusKeyMap[K]> | null;
  at: number;
}

export interface VehicleBusSnapshot {
  updatedAt: number;
  sources: VehicleSource[];
  entries: Partial<{ [K in VehicleKeyId]: VehicleResolvedValue<VehicleBusKeyMap[K]> }>;
}

interface StoredReading {
  source: VehicleSource;
  value: unknown;
  quality: VehicleQuality;
  updatedAt: number;
  expiresAt: number | null;
}

interface EmitState {
  lastEmitAt: number;
  lastFingerprint: string;
}

function isSameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function isValidValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'number') return Number.isFinite(value);
  return true;
}

function readingFingerprint(r: VehicleResolvedValue | null): string {
  if (!r) return 'null';
  const valStr = typeof r.value === 'object' ? JSON.stringify(r.value) : String(r.value);
  return `${r.source.id}|${r.quality}|${valStr}`;
}

/**
 * Selects the winning reading among active sources for a single key.
 * `degraded` always loses to non-degraded readings regardless of source rank.
 */
function compareReadings(a: StoredReading, b: StoredReading): number {
  const aDegraded = a.quality === 'degraded' ? 1 : 0;
  const bDegraded = b.quality === 'degraded' ? 1 : 0;
  if (aDegraded !== bDegraded) return aDegraded - bDegraded;

  const rankDiff = VEHICLE_SOURCE_RANK[a.source.kind] - VEHICLE_SOURCE_RANK[b.source.kind];
  if (rankDiff !== 0) return rankDiff;

  const qualityDiff = VEHICLE_QUALITY_RANK[a.quality] - VEHICLE_QUALITY_RANK[b.quality];
  if (qualityDiff !== 0) return qualityDiff;

  return b.updatedAt - a.updatedAt;
}

export class VehicleBus {
  private readings = new Map<VehicleKeyId, Map<string, StoredReading>>();
  private sources = new Map<string, VehicleSource>();
  private keyListeners = new Map<VehicleKeyId, Set<() => void>>();
  private allListeners = new Set<() => void>();
  private eventListeners = new Set<(ev: VehicleChangeEvent) => void>();
  private emitState = new Map<VehicleKeyId, EmitState>();
  private bestOfReverse = new Map<VehicleKeyId, Set<VehicleKeyId>>();
  private lastResolved = new Map<VehicleKeyId, VehicleResolvedValue | null>();
  private resolvedCache = new Map<VehicleKeyId, VehicleResolvedValue | null>();
  private snapshotCache: VehicleBusSnapshot | null = null;
  private version = 0;

  constructor() {
    for (const key of VEHICLE_KEY_LIST) {
      const def = VEHICLE_KEYS[key];
      if (def.bestOf) {
        for (const member of def.bestOf) {
          let parents = this.bestOfReverse.get(member);
          if (!parents) {
            parents = new Set();
            this.bestOfReverse.set(member, parents);
          }
          parents.add(key);
        }
      }
    }
  }

  getVersion(): number {
    return this.version;
  }

  registerSource(source: VehicleSource): void {
    this.sources.set(source.id, source);
    this.snapshotCache = null;
  }

  unregisterSource(sourceId: string, nowMs: number = Date.now()): void {
    this.clearSource(sourceId, nowMs);
    this.sources.delete(sourceId);
    this.snapshotCache = null;
  }

  publish<K extends VehicleKeyId>(
    source: VehicleSource,
    key: K,
    value: VehicleBusKeyMap[K] | null | undefined,
    options?: { quality?: VehicleQuality; nowMs?: number; allowCounterReset?: boolean },
  ): boolean {
    const nowMs = options?.nowMs ?? Date.now();
    this.sources.set(source.id, source);

    if (!isValidValue(value)) {
      return this.clearSourceKey(source.id, key, nowMs);
    }

    const def = VEHICLE_KEYS[key];
    if (def.bestOf) {
      // Composite keys are resolved from their members, never written directly.
      return false;
    }

    let sourceMap = this.readings.get(key);
    if (!sourceMap) {
      sourceMap = new Map();
      this.readings.set(key, sourceMap);
    }

    const existing = sourceMap.get(source.id);
    if (
      def.kind === 'counter' &&
      !options?.allowCounterReset &&
      existing &&
      typeof existing.value === 'number' &&
      typeof value === 'number' &&
      value < existing.value
    ) {
      // Drop monotonic counter glitches (e.g. noisy CAN odometer frame).
      return false;
    }

    const quality: VehicleQuality = options?.quality ?? 'good';
    const expiresAt =
      typeof def.ttlMs === 'number' ? nowMs + def.ttlMs : null;

    const nextReading: StoredReading = {
      source,
      value,
      quality,
      updatedAt: nowMs,
      expiresAt,
    };

    sourceMap.set(source.id, nextReading);
    this.notifyAffectedKeys([key], nowMs);
    return true;
  }

  publishMany(
    source: VehicleSource,
    entries: Partial<{ [K in VehicleKeyId]: VehicleBusKeyMap[K] | null | undefined }>,
    options?: { quality?: VehicleQuality; nowMs?: number; allowCounterReset?: boolean; measuredAt?: Partial<Record<VehicleKeyId, number>> },
  ): void {
    const nowMs = options?.nowMs ?? Date.now();
    this.sources.set(source.id, source);
    const affected: VehicleKeyId[] = [];

    for (const [rawKey, rawValue] of Object.entries(entries)) {
      const key = rawKey as VehicleKeyId;
      const def = VEHICLE_KEYS[key];
      if (!def || def.bestOf) continue;

      const measuredAt = options?.measuredAt?.[key] ?? nowMs;
      if (!isValidValue(rawValue) || !Number.isFinite(measuredAt) || measuredAt > nowMs ||
        (def.ttlMs !== undefined && measuredAt + def.ttlMs <= nowMs)) {
        const sourceMap = this.readings.get(key);
        if (sourceMap && sourceMap.delete(source.id)) {
          if (sourceMap.size === 0) this.readings.delete(key);
          affected.push(key);
        }
        continue;
      }

      let sourceMap = this.readings.get(key);
      if (!sourceMap) {
        sourceMap = new Map();
        this.readings.set(key, sourceMap);
      }

      const existing = sourceMap.get(source.id);
      if (
        def.kind === 'counter' &&
        !options?.allowCounterReset &&
        existing &&
        typeof existing.value === 'number' &&
        typeof rawValue === 'number' &&
        rawValue < existing.value
      ) {
        continue;
      }

      const quality: VehicleQuality = options?.quality ?? 'good';
      const expiresAt =
        typeof def.ttlMs === 'number' ? measuredAt + def.ttlMs : null;

      sourceMap.set(source.id, {
        source,
        value: rawValue,
        quality,
        updatedAt: measuredAt,
        expiresAt,
      });
      affected.push(key);
    }

    if (affected.length > 0) {
      this.notifyAffectedKeys(affected, nowMs);
    }
  }

  clearSourceKey<K extends VehicleKeyId>(
    sourceId: string,
    key: K,
    nowMs: number = Date.now(),
  ): boolean {
    const sourceMap = this.readings.get(key);
    if (!sourceMap || !sourceMap.delete(sourceId)) return false;
    if (sourceMap.size === 0) {
      this.readings.delete(key);
    }
    this.notifyAffectedKeys([key], nowMs);
    return true;
  }

  clearSource(sourceId: string, nowMs: number = Date.now()): void {
    const affected: VehicleKeyId[] = [];
    for (const [key, sourceMap] of this.readings.entries()) {
      if (sourceMap.delete(sourceId)) {
        if (sourceMap.size === 0) this.readings.delete(key);
        affected.push(key);
      }
    }
    if (affected.length > 0) {
      this.notifyAffectedKeys(affected, nowMs);
    }
  }

  pruneExpired(nowMs: number = Date.now()): number {
    const affected: VehicleKeyId[] = [];
    let removed = 0;
    for (const [key, sourceMap] of this.readings.entries()) {
      let changed = false;
      for (const [srcId, reading] of sourceMap.entries()) {
        if (reading.expiresAt !== null && reading.expiresAt <= nowMs) {
          sourceMap.delete(srcId);
          removed += 1;
          changed = true;
        }
      }
      if (changed) {
        if (sourceMap.size === 0) this.readings.delete(key);
        affected.push(key);
      }
    }
    if (affected.length > 0) {
      this.notifyAffectedKeys(affected, nowMs);
    }
    return removed;
  }

  resolve<K extends VehicleKeyId>(
    key: K,
    nowMs?: number,
  ): VehicleResolvedValue<VehicleBusKeyMap[K]> | null {
    if (nowMs !== undefined) {
      return this.computeResolved(key, nowMs);
    }
    if (this.resolvedCache.has(key)) {
      const cached = this.resolvedCache.get(key) ?? null;
      if (!cached || cached.expiresAt === null || cached.expiresAt > Date.now()) {
        return cached as VehicleResolvedValue<VehicleBusKeyMap[K]> | null;
      }
      // Cached entry has expired; recompute once and cache the fallback.
      const recomputed = this.computeResolved(key, Date.now());
      this.resolvedCache.set(key, recomputed);
      return recomputed;
    }
    const computed = this.computeResolved(key, Date.now());
    this.resolvedCache.set(key, computed);
    return computed;
  }

  private computeResolved<K extends VehicleKeyId>(
    key: K,
    nowMs: number,
  ): VehicleResolvedValue<VehicleBusKeyMap[K]> | null {
    const def = VEHICLE_KEYS[key];
    if (def.bestOf && def.bestOf.length > 0) {
      for (const member of def.bestOf) {
        const resolved = this.computeResolved(member, nowMs);
        if (resolved) {
          return {
            ...resolved,
            key,
          } as VehicleResolvedValue<VehicleBusKeyMap[K]>;
        }
      }
      return null;
    }

    const sourceMap = this.readings.get(key);
    if (!sourceMap || sourceMap.size === 0) return null;

    let winner: StoredReading | null = null;
    for (const reading of sourceMap.values()) {
      if (reading.expiresAt !== null && reading.expiresAt <= nowMs) continue;
      if (!winner || compareReadings(reading, winner) < 0) {
        winner = reading;
      }
    }

    if (!winner) return null;
    return {
      key,
      value: winner.value as VehicleBusKeyMap[K],
      source: winner.source,
      quality: winner.quality,
      updatedAt: winner.updatedAt,
      expiresAt: winner.expiresAt,
    };
  }

  getValue<K extends VehicleKeyId>(
    key: K,
    nowMs?: number,
  ): VehicleBusKeyMap[K] | null {
    const resolved = this.resolve(key, nowMs);
    return resolved ? resolved.value : null;
  }

  subscribe<K extends VehicleKeyId>(key: K, listener: () => void): () => void {
    let set = this.keyListeners.get(key);
    if (!set) {
      set = new Set();
      this.keyListeners.set(key, set);
    }
    set.add(listener);
    return () => {
      const current = this.keyListeners.get(key);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.keyListeners.delete(key);
    };
  }

  subscribeAll(listener: () => void): () => void {
    this.allListeners.add(listener);
    return () => {
      this.allListeners.delete(listener);
    };
  }

  onEvent(listener: (ev: VehicleChangeEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  getSnapshot(nowMs?: number): VehicleBusSnapshot {
    if (nowMs === undefined && this.snapshotCache) return this.snapshotCache;
    const effectiveNow = nowMs ?? Date.now();
    const entries: VehicleBusSnapshot['entries'] = {};
    for (const key of VEHICLE_KEY_LIST) {
      const resolved = this.computeResolved(key, effectiveNow);
      if (resolved) {
        (entries as Record<string, VehicleResolvedValue>)[key] = resolved;
      }
    }
    const snapshot: VehicleBusSnapshot = {
      updatedAt: effectiveNow,
      sources: Array.from(this.sources.values()).sort(
        (a, b) => VEHICLE_SOURCE_RANK[a.kind] - VEHICLE_SOURCE_RANK[b.kind],
      ),
      entries,
    };
    if (nowMs === undefined) {
      this.snapshotCache = snapshot;
    }
    return snapshot;
  }

  reset(): void {
    const prevKeys = Array.from(this.lastResolved.keys());
    this.readings.clear();
    this.sources.clear();
    this.emitState.clear();
    this.lastResolved.clear();
    this.resolvedCache.clear();
    this.snapshotCache = null;
    this.version += 1;
    for (const key of prevKeys) {
      const listeners = this.keyListeners.get(key);
      if (listeners) {
        for (const fn of listeners) fn();
      }
    }
    for (const fn of this.allListeners) fn();
  }

  private notifyAffectedKeys(directKeys: VehicleKeyId[], nowMs: number): void {
    const toCheck = new Set<VehicleKeyId>(directKeys);
    for (const key of directKeys) {
      const parents = this.bestOfReverse.get(key);
      if (parents) {
        for (const parent of parents) toCheck.add(parent);
      }
    }

    const notifyQueue: VehicleKeyId[] = [];
    let anyChanged = false;

    for (const key of toCheck) {
      const def = VEHICLE_KEYS[key];
      const next = this.computeResolved(key, nowMs);
      const prev = this.lastResolved.get(key) ?? null;
      const nextFp = readingFingerprint(next);
      const prevEmit = this.emitState.get(key);

      if (prevEmit && prevEmit.lastFingerprint === nextFp) {
        continue;
      }

      // Respect maxHz for measurement keys except when transitioning to/from null or source changes.
      const isStructuralChange =
        (prev === null) !== (next === null) ||
        prev?.source.id !== next?.source.id ||
        prev?.quality !== next?.quality;

      if (
        !isStructuralChange &&
        def.kind === 'measurement' &&
        typeof def.maxHz === 'number' &&
        def.maxHz > 0 &&
        prevEmit
      ) {
        const minGapMs = 1000 / def.maxHz;
        if (nowMs - prevEmit.lastEmitAt < minGapMs) {
          continue;
        }
      }

      this.emitState.set(key, { lastEmitAt: nowMs, lastFingerprint: nextFp });
      this.lastResolved.set(key, next);
      this.resolvedCache.set(key, next);
      notifyQueue.push(key);
      anyChanged = true;

      if (
        this.eventListeners.size > 0 &&
        (!isSameValue(prev?.value, next?.value) || prev?.source.id !== next?.source.id)
      ) {
        const ev: VehicleChangeEvent = {
          type: 'changed',
          key,
          prev: prev as VehicleResolvedValue<VehicleBusKeyMap[VehicleKeyId]> | null,
          next: next as VehicleResolvedValue<VehicleBusKeyMap[VehicleKeyId]> | null,
          at: nowMs,
        };
        for (const listener of this.eventListeners) listener(ev);
      }
    }

    if (!anyChanged) return;

    this.version += 1;
    this.snapshotCache = null;

    for (const key of notifyQueue) {
      const listeners = this.keyListeners.get(key);
      if (listeners) {
        for (const fn of listeners) fn();
      }
    }
    for (const fn of this.allListeners) fn();
  }
}

export function createVehicleBus(): VehicleBus {
  return new VehicleBus();
}

let singletonBus: VehicleBus | null = null;

export function getVehicleBus(): VehicleBus {
  if (!singletonBus) {
    singletonBus = createVehicleBus();
  }
  return singletonBus;
}

export const vehicleBus = getVehicleBus();
