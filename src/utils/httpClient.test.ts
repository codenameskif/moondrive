import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearHttpClientCache,
  fetchJsonResilient,
  fetchWithResilience,
  getHttpClientCacheStats,
} from './httpClient';

describe('httpClient', () => {
  beforeEach(() => {
    clearHttpClientCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearHttpClientCache();
  });

  it('retries transient HTTP 503 responses and succeeds on the next attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);

    const data = await fetchJsonResilient<{ ok: boolean }>('https://example.com/api', {
      retries: 2,
      retryDelayMs: 1,
    });
    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-retryable HTTP 404 responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal('fetch', fetchMock);

    const data = await fetchJsonResilient('https://example.com/missing', {
      retries: 2,
      retryDelayMs: 1,
    });
    expect(data).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent identical GET JSON requests', async () => {
    let resolveFetch!: (val: unknown) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const p1 = fetchJsonResilient<{ v: number }>('https://example.com/shared');
    const p2 = fetchJsonResilient<{ v: number }>('https://example.com/shared');
    expect(getHttpClientCacheStats().inFlight).toBe(1);

    resolveFetch({ ok: true, status: 200, json: async () => ({ v: 42 }) });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual({ v: 42 });
    expect(r2).toEqual({ v: 42 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getHttpClientCacheStats().inFlight).toBe(0);
  });

  it('serves cached JSON within TTL and falls back to stale entry on error', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ temp: 21 }) })
        .mockRejectedValueOnce(new Error('network down'));
      vi.stubGlobal('fetch', fetchMock);

      const url = 'https://example.com/weather';
      const first = await fetchJsonResilient<{ temp: number }>(url, {
        cacheTtlMs: 1000,
        staleIfErrorMs: 5000,
        retries: 0,
      });
      expect(first).toEqual({ temp: 21 });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Inside TTL: cache hit
      vi.advanceTimersByTime(500);
      const cached = await fetchJsonResilient<{ temp: number }>(url, {
        cacheTtlMs: 1000,
        staleIfErrorMs: 5000,
        retries: 0,
      });
      expect(cached).toEqual({ temp: 21 });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Past TTL, inside staleIfErrorMs: fetch fails -> stale value returned
      vi.advanceTimersByTime(1000);
      const stale = await fetchJsonResilient<{ temp: number }>(url, {
        cacheTtlMs: 1000,
        staleIfErrorMs: 5000,
        retries: 0,
      });
      expect(stale).toEqual({ temp: 21 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('respects external AbortSignal immediately without calling fetch', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchWithResilience('https://example.com/aborted', { signal: controller.signal }),
    ).rejects.toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retries on network rejection and throws after exhausting retries', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchWithResilience('https://example.com/flaky', { retries: 2, retryDelayMs: 1 }),
    ).rejects.toThrow('Failed to fetch');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
