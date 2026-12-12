import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCoverQueryParts,
  clearCoverArtCache,
  fetchAlbumCoverArt,
  getCachedCoverArt,
  sanitizeCoverQueryPart,
} from './coverArt';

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

describe('coverArt', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    clearCoverArtCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('normalizes filenames and bracketed tags out of track queries', () => {
    expect(sanitizeCoverQueryPart('Daft Punk (feat. Pharrell Williams) [Official Audio].mp3')).toBe(
      'Daft Punk',
    );
    expect(sanitizeCoverQueryPart('Instant Crush (Remastered 2023)')).toBe('Instant Crush');

    const parts = buildCoverQueryParts('Bluetooth Audio', '  Midnight City [HQ].flac  ');
    expect(parts).toEqual({
      artist: '',
      title: 'Midnight City',
      cacheKey: '::midnight city',
    });
  });

  it('rejects placeholder titles and FM frequencies', () => {
    expect(buildCoverQueryParts('Unknown Artist', 'Нет активного трека')).toBeNull();
    expect(buildCoverQueryParts('Bluetooth AVRCP', 'Bluetooth Audio (A2DP)')).toBeNull();
    expect(buildCoverQueryParts('FM', 'FM 101.4')).toBeNull();
    expect(buildCoverQueryParts('Unknown', 'Track 01')).toBeNull();
  });

  it('fetches from iTunes, upscales artwork URL, and persists to localStorage cache', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: [
          {
            artistName: 'Daft Punk',
            trackName: 'Get Lucky',
            artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/100x100bb.jpg',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const url = await fetchAlbumCoverArt('Daft Punk', 'Get Lucky (feat. Nile Rodgers)');
    expect(url).toBe('https://is1-ssl.mzstatic.com/image/thumb/Music/300x300bb.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Second lookup hits in-memory/localStorage cache without another fetch
    const cachedUrl = await fetchAlbumCoverArt('Daft Punk', 'Get Lucky');
    expect(cachedUrl).toBe(url);
    expect(getCachedCoverArt('Daft Punk', 'Get Lucky')).toBe(url);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to MusicBrainz + Cover Art Archive when iTunes returns empty', async () => {
    const releaseId = '12345678-1234-1234-1234-1234567890ab';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          recordings: [{ releases: [{ id: releaseId }] }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
      });
    vi.stubGlobal('fetch', fetchMock);

    const url = await fetchAlbumCoverArt('Kino', 'Gruppa Krovi');
    expect(url).toBe(`https://coverartarchive.org/release/${releaseId}/front-250`);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('returns null when aborted before completion', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAlbumCoverArt('Artist', 'Title', controller.signal);
    expect(result).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
