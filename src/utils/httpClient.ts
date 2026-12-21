export interface ResilientFetchOptions extends Omit<RequestInit, 'signal'> {
  /** Caller abort signal. Never retried if aborted. */
  signal?: AbortSignal;
  /** Per-attempt timeout in milliseconds. Set to 0 to disable. */
  timeoutMs?: number;
  /** Number of retry attempts after initial failure. Defaults to 1 for GET/HEAD, 0 otherwise. */
  retries?: number;
  /** Base delay for exponential backoff in milliseconds. */
  retryDelayMs?: number;
  /** Deduplicate concurrent identical GET requests. Defaults to true for GET. */
  dedupe?: boolean;
  /** Status codes eligible for retry. */
  retryStatuses?: readonly number[];
}

export interface ResilientJsonOptions extends ResilientFetchOptions {
  /** Optional in-memory TTL cache duration for GET JSON responses. */
  cacheTtlMs?: number;
  /** Optional stale grace period after TTL expires (returns stale data on network failure). */
  staleIfErrorMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_DELAY_MS = 350;
const DEFAULT_RETRY_STATUSES: readonly number[] = [408, 425, 429, 500, 502, 503, 504];
const MAX_JSON_CACHE_ENTRIES = 64;

interface CacheEntry {
  value: unknown;
  cachedAt: number;
  expiresAt: number;
  staleUntil: number;
}

const jsonCache = new Map<string, CacheEntry>();
const inFlightJson = new Map<string, Promise<unknown>>();
const inFlightResponse = new Map<string, Promise<Response>>();

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { name?: unknown }).name === 'AbortError';
}

function getMethod(options?: ResilientFetchOptions): string {
  return (options?.method ?? 'GET').toUpperCase();
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = globalThis.setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function createAttemptSignal(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let didTimeout = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    timeoutMs > 0
      ? globalThis.setTimeout(() => {
          didTimeout = true;
          controller.abort(new DOMException(`Request timed out after ${timeoutMs}ms`, 'AbortError'));
        }, timeoutMs)
      : null;

  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      if (timer !== null) globalThis.clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    },
  };
}

function setJsonCache(key: string, value: unknown, ttlMs: number, staleIfErrorMs: number): void {
  if (ttlMs <= 0) return;
  const now = Date.now();
  if (jsonCache.size >= MAX_JSON_CACHE_ENTRIES && !jsonCache.has(key)) {
    const oldestKey = jsonCache.keys().next().value;
    if (oldestKey !== undefined) {
      jsonCache.delete(oldestKey);
    }
  }
  jsonCache.delete(key);
  jsonCache.set(key, {
    value,
    cachedAt: now,
    expiresAt: now + ttlMs,
    staleUntil: now + ttlMs + Math.max(0, staleIfErrorMs),
  });
}

/**
 * Performs fetch with per-attempt timeout, exponential backoff retries on
 * transient failures, and optional deduplication for concurrent GET requests.
 */
export async function fetchWithResilience(
  url: string,
  options: ResilientFetchOptions = {},
): Promise<Response> {
  const method = getMethod(options);
  const isIdempotent = method === 'GET' || method === 'HEAD';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? (isIdempotent ? 1 : 0);
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const retryStatuses = options.retryStatuses ?? DEFAULT_RETRY_STATUSES;
  const dedupe = options.dedupe ?? (method === 'GET' && !options.signal);
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    throw externalSignal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  const run = async (): Promise<Response> => {
    let lastError: unknown;
    const maxAttempts = Math.max(1, retries + 1);

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (externalSignal?.aborted) {
        throw externalSignal.reason ?? new DOMException('Aborted', 'AbortError');
      }

      const { signal, cleanup, timedOut } = createAttemptSignal(externalSignal, timeoutMs);
      const {
        timeoutMs: _timeoutMs,
        retries: _retries,
        retryDelayMs: _retryDelayMs,
        dedupe: _dedupe,
        retryStatuses: _retryStatuses,
        signal: _signal,
        ...fetchInit
      } = options;

      try {
        const res = await fetch(url, { ...fetchInit, signal });
        const status = typeof res.status === 'number' ? res.status : undefined;
        const canRetryStatus =
          attempt < maxAttempts - 1 &&
          status !== undefined &&
          !res.ok &&
          retryStatuses.includes(status);

        if (canRetryStatus) {
          await sleep(retryDelayMs * Math.pow(2, attempt), externalSignal);
          continue;
        }
        return res;
      } catch (err) {
        lastError = err;
        const externalAborted = Boolean(externalSignal?.aborted);
        if (externalAborted || (isAbortError(err) && !timedOut())) {
          throw err;
        }
        if (attempt >= maxAttempts - 1) {
          throw err;
        }
        await sleep(retryDelayMs * Math.pow(2, attempt), externalSignal);
      } finally {
        cleanup();
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Request failed');
  };

  if (dedupe && method === 'GET' && !externalSignal) {
    const existing = inFlightResponse.get(url);
    if (existing) return existing;
    const promise = run().finally(() => {
      inFlightResponse.delete(url);
    });
    inFlightResponse.set(url, promise);
    return promise;
  }

  return run();
}

/**
 * Fetches JSON with timeout, retries, GET deduplication, and optional TTL / stale-if-error caching.
 */
export async function fetchJsonResilient<T>(
  url: string,
  options: ResilientJsonOptions = {},
): Promise<T | null> {
  const method = getMethod(options);
  const isGet = method === 'GET';
  const cacheTtlMs = isGet ? (options.cacheTtlMs ?? 0) : 0;
  const staleIfErrorMs = isGet ? (options.staleIfErrorMs ?? 0) : 0;
  const now = Date.now();

  if (isGet && cacheTtlMs > 0) {
    const cached = jsonCache.get(url);
    if (cached && now < cached.expiresAt) {
      return cached.value as T;
    }
  }

  const dedupeKey = isGet && !options.signal && options.dedupe !== false ? url : null;
  if (dedupeKey) {
    const pending = inFlightJson.get(dedupeKey);
    if (pending) return (await pending) as T | null;
  }

  const task = (async (): Promise<T | null> => {
    try {
      const res = await fetchWithResilience(url, {
        ...options,
        dedupe: false,
      });
      if (!res.ok) {
        if (isGet && staleIfErrorMs > 0) {
          const stale = jsonCache.get(url);
          if (stale && Date.now() < stale.staleUntil) {
            return stale.value as T;
          }
        }
        return null;
      }
      const data = (await res.json()) as T;
      if (isGet && cacheTtlMs > 0) {
        setJsonCache(url, data, cacheTtlMs, staleIfErrorMs);
      }
      return data;
    } catch (err) {
      if (options.signal?.aborted) {
        throw err;
      }
      if (isGet && staleIfErrorMs > 0) {
        const stale = jsonCache.get(url);
        if (stale && Date.now() < stale.staleUntil) {
          return stale.value as T;
        }
      }
      throw err;
    }
  })();

  if (dedupeKey) {
    inFlightJson.set(dedupeKey, task);
    try {
      return await task;
    } finally {
      inFlightJson.delete(dedupeKey);
    }
  }

  return task;
}

/** Clears internal caches and in-flight maps (useful for tests or manual cache resets). */
export function clearHttpClientCache(): void {
  jsonCache.clear();
  inFlightJson.clear();
  inFlightResponse.clear();
}

export function getHttpClientCacheStats(): { entries: number; inFlight: number } {
  return {
    entries: jsonCache.size,
    inFlight: inFlightJson.size + inFlightResponse.size,
  };
}
