export interface KvStoreOptions {
  dbName?: string;
  storeName?: string;
  version?: number;
}

export interface KvStoreStats {
  backend: 'indexeddb' | 'memory';
  entryCount: number;
}

export interface MoonDriveKvStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<boolean>;
  delete(key: string): Promise<boolean>;
  clear(): Promise<boolean>;
  keys(): Promise<string[]>;
  getStats(): Promise<KvStoreStats>;
}

const DEFAULT_DB_NAME = 'moondrive_cache_v1';
const DEFAULT_STORE_NAME = 'kv';
const DEFAULT_VERSION = 1;

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null && typeof indexedDB.open === 'function';
  } catch {
    return false;
  }
}

/**
 * Creates a lightweight async key-value store backed by IndexedDB when available,
 * with automatic fallback to an in-memory Map in restricted WebViews or test runtimes.
 */
export function createKvStore(options: KvStoreOptions = {}): MoonDriveKvStore {
  const dbName = options.dbName ?? DEFAULT_DB_NAME;
  const storeName = options.storeName ?? DEFAULT_STORE_NAME;
  const version = options.version ?? DEFAULT_VERSION;

  const memoryFallback = new Map<string, unknown>();
  let dbPromise: Promise<IDBDatabase | null> | null = null;
  let forceMemory = false;

  const openDb = (): Promise<IDBDatabase | null> => {
    if (forceMemory || !isIndexedDbAvailable()) {
      return Promise.resolve(null);
    }
    if (dbPromise) {
      return dbPromise;
    }

    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(dbName, version);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          forceMemory = true;
          resolve(null);
        };
        req.onblocked = () => {
          resolve(null);
        };
      } catch {
        forceMemory = true;
        resolve(null);
      }
    });

    return dbPromise;
  };

  const withStore = async <R>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<R>,
  ): Promise<{ ok: true; value: R } | { ok: false }> => {
    const db = await openDb();
    if (!db) return { ok: false };

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = run(store);
        req.onsuccess = () => resolve({ ok: true, value: req.result });
        req.onerror = () => resolve({ ok: false });
        tx.onerror = () => resolve({ ok: false });
        tx.onabort = () => resolve({ ok: false });
      } catch {
        resolve({ ok: false });
      }
    });
  };

  return {
    async get<T>(key: string): Promise<T | undefined> {
      const res = await withStore<unknown>('readonly', (store) => store.get(key));
      if (res.ok) {
        return res.value as T | undefined;
      }
      return memoryFallback.get(key) as T | undefined;
    },

    async set<T>(key: string, value: T): Promise<boolean> {
      const res = await withStore<IDBValidKey>('readwrite', (store) => store.put(value, key));
      if (res.ok) {
        memoryFallback.delete(key);
        return true;
      }
      memoryFallback.set(key, value);
      return false;
    },

    async delete(key: string): Promise<boolean> {
      memoryFallback.delete(key);
      const res = await withStore<undefined>('readwrite', (store) => store.delete(key));
      return res.ok;
    },

    async clear(): Promise<boolean> {
      memoryFallback.clear();
      const res = await withStore<undefined>('readwrite', (store) => store.clear());
      return res.ok;
    },

    async keys(): Promise<string[]> {
      const res = await withStore<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
      if (res.ok) {
        return res.value.map((k) => String(k));
      }
      return Array.from(memoryFallback.keys());
    },

    async getStats(): Promise<KvStoreStats> {
      const db = await openDb();
      if (db) {
        const res = await withStore<number>('readonly', (store) => store.count());
        if (res.ok) {
          return { backend: 'indexeddb', entryCount: res.value };
        }
      }
      return { backend: 'memory', entryCount: memoryFallback.size };
    },
  };
}

const defaultKvStore = createKvStore();

export const idbGet = <T>(key: string): Promise<T | undefined> => defaultKvStore.get<T>(key);
export const idbSet = <T>(key: string, value: T): Promise<boolean> => defaultKvStore.set<T>(key, value);
export const idbDelete = (key: string): Promise<boolean> => defaultKvStore.delete(key);
export const idbClear = (): Promise<boolean> => defaultKvStore.clear();
export const idbKeys = (): Promise<string[]> => defaultKvStore.keys();
export const idbGetStats = (): Promise<KvStoreStats> => defaultKvStore.getStats();
