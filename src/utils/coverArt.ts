import { fetchWithResilience } from './httpClient';
import { idbDelete, idbGet, idbSet } from './idbStore';

const COVER_CACHE_KEY = 'moondrive_cover_cache_v1';
const MAX_PERSISTED_COVERS = 120;
const MAX_IDB_COVERS = 400;
const POSITIVE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;

interface PersistedCoverEntry {
  url: string;
  at: number;
}

interface MemoryCoverEntry {
  url: string | null;
  at: number;
}

const memoryCache = new Map<string, MemoryCoverEntry>();
const inFlightRequests = new Map<string, Promise<string | null>>();

function rememberCover(key:string,value:{url:string|null;at:number}){
  memoryCache.delete(key);memoryCache.set(key,value);
  while(memoryCache.size>MAX_IDB_COVERS)memoryCache.delete(memoryCache.keys().next().value!);
}

const IGNORED_TITLE_PATTERNS = [
  /^нет активного трека$/i,
  /^нет bt audio потока$/i,
  /^треки не выбраны$/i,
  /^внешний плеер$/i,
  /^android mediasession$/i,
  /^bluetooth audio(\s*\([^)]+\))?$/i,
  /^bluetooth avrcp$/i,
  /^no\s*title$/i,
  /^unknown(\s*title)?$/i,
  /^track\s*\d*$/i,
  /^fm(\s|\d|$)/i,
  /^usb(\s|$)/i,
];

const IGNORED_ARTIST_PATTERNS = [
  /^bluetooth audio(\s*\([^)]+\))?$/i,
  /^bluetooth avrcp$/i,
  /^android mediasession$/i,
  /^usb накопитель$/i,
  /^локальный файл$/i,
  /^неизвестный(\s+исполнитель)?$/i,
  /^unknown(\s+artist)?$/i,
  /^various\s+artists$/i,
];

export function sanitizeCoverQueryPart(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(
      /\s*[\[(](?:feat\.?|ft\.?|official\s*(?:audio|video|music\s*video|lyric\s*video)?|lyrics?|hq|hd|remastered(?:\s*\d{4})?|audio)[^\])]*[\])]/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCoverQueryParts(
  artist: string | undefined | null,
  title: string | undefined | null,
): { artist: string; title: string; cacheKey: string } | null {
  const cleanTitle = sanitizeCoverQueryPart(title);
  if (cleanTitle.length < 2 || !/[a-zа-яё0-9]/i.test(cleanTitle)) {
    return null;
  }
  if (IGNORED_TITLE_PATTERNS.some((re) => re.test(cleanTitle))) {
    return null;
  }

  let cleanArtist = sanitizeCoverQueryPart(artist);
  if (
    !cleanArtist ||
    cleanArtist.length < 2 ||
    IGNORED_ARTIST_PATTERNS.some((re) => re.test(cleanArtist))
  ) {
    cleanArtist = '';
  }

  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}`;
  return { artist: cleanArtist, title: cleanTitle, cacheKey };
}

function readPersistedCache(): Record<string, PersistedCoverEntry> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(COVER_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PersistedCoverEntry>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function writePersistedEntry(cacheKey: string, url: string) {
  try {
    if (typeof localStorage === 'undefined') return;
    const now = Date.now();
    const existing = readPersistedCache();
    const entries = Object.entries(existing).filter(
      ([key, val]) =>
        key !== cacheKey &&
        val &&
        typeof val.url === 'string' &&
        val.url.startsWith('https://') &&
        typeof val.at === 'number' &&
        now - val.at < POSITIVE_TTL_MS,
    );
    entries.push([cacheKey, { url, at: now }]);
    const trimmed = entries.slice(-MAX_PERSISTED_COVERS);
    const localPayload = Object.fromEntries(trimmed);
    try {
      localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(localPayload));
    } catch {
      // Ignore localStorage quota errors; IndexedDB mirror keeps larger history
    }
    const idbPayload = Object.fromEntries(entries.slice(-MAX_IDB_COVERS));
    void idbSet(COVER_CACHE_KEY, idbPayload);
  } catch {
    // Ignore storage errors
  }
}

/** Warms the in-memory cover art cache from IndexedDB (useful when localStorage was cleared or full). */
export async function hydrateCoverArtCache(): Promise<number> {
  const stored = await idbGet<Record<string, PersistedCoverEntry>>(COVER_CACHE_KEY);
  if (!stored || typeof stored !== 'object') return 0;
  const now = Date.now();
  let loaded = 0;
  for (const [key, val] of Object.entries(stored)) {
    if (
      val &&
      typeof val.url === 'string' &&
      val.url.startsWith('https://') &&
      typeof val.at === 'number' &&
      now - val.at < POSITIVE_TTL_MS &&
      !memoryCache.has(key)
    ) {
      rememberCover(key, { url: val.url, at: val.at });
      loaded += 1;
    }
  }
  return loaded;
}

export function getCachedCoverArt(
  artist: string | undefined | null,
  title: string | undefined | null,
): string | null | undefined {
  const parts = buildCoverQueryParts(artist, title);
  if (!parts) return null;

  const now = Date.now();
  const mem = memoryCache.get(parts.cacheKey);
  if (mem) {
    const ttl = mem.url ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS;
    if (now - mem.at < ttl) {
      return mem.url;
    }
    memoryCache.delete(parts.cacheKey);
  }

  const persisted = readPersistedCache()[parts.cacheKey];
  if (
    persisted &&
    typeof persisted.url === 'string' &&
    persisted.url.startsWith('https://') &&
    now - persisted.at < POSITIVE_TTL_MS
  ) {
    rememberCover(parts.cacheKey, { url: persisted.url, at: persisted.at });
    return persisted.url;
  }

  return undefined;
}

export function trimCoverArtMemory(){ memoryCache.clear(); }

export function clearCoverArtCache() {
  memoryCache.clear();
  inFlightRequests.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(COVER_CACHE_KEY);
    }
  } catch {
    // ignore
  }
  void idbDelete(COVER_CACHE_KEY);
}

interface ItunesSearchResult {
  results?: Array<{
    artistName?: string;
    trackName?: string;
    artworkUrl100?: string;
    artworkUrl60?: string;
  }>;
}

async function queryItunesCover(
  artist: string,
  title: string,
  signal: AbortSignal,
): Promise<string | null> {
  const term = artist ? `${artist} ${title}` : title;
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=4`;
  const res = await fetchWithResilience(url, {
    signal,
    timeoutMs: REQUEST_TIMEOUT_MS,
    retries: 1,
    dedupe: false,
  });
  if (!res.ok) return null;

  const data = (await res.json()) as ItunesSearchResult;
  const items = Array.isArray(data?.results) ? data.results : [];
  if (items.length === 0) return null;

  const lowerArtist = artist.toLowerCase();
  const lowerTitle = title.toLowerCase();
  const best =
    items.find((item) => {
      const itemArt = (item.artistName ?? '').toLowerCase();
      const itemTrack = (item.trackName ?? '').toLowerCase();
      const artistMatch = !lowerArtist || itemArt.includes(lowerArtist) || lowerArtist.includes(itemArt);
      const titleMatch = itemTrack.includes(lowerTitle) || lowerTitle.includes(itemTrack);
      return artistMatch && titleMatch;
    }) ?? items[0];

  const rawArtwork = best?.artworkUrl100 || best?.artworkUrl60;
  if (!rawArtwork || !rawArtwork.startsWith('https://')) return null;
  return rawArtwork.replace(/\/\d+x\d+bb\./, '/300x300bb.');
}

interface MusicBrainzSearchResult {
  recordings?: Array<{
    releases?: Array<{ id?: string }>;
  }>;
}

async function queryMusicBrainzCover(
  artist: string,
  title: string,
  signal: AbortSignal,
): Promise<string | null> {
  if (!artist) return null;
  const escapedArtist = artist.replace(/"/g, '');
  const escapedTitle = title.replace(/"/g, '');
  const mbQuery = `recording:"${escapedTitle}" AND artist:"${escapedArtist}"`;
  const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(mbQuery)}&fmt=json&limit=1`;
  const res = await fetchWithResilience(url, {
    signal,
    timeoutMs: REQUEST_TIMEOUT_MS,
    retries: 1,
    dedupe: false,
  });
  if (!res.ok) return null;

  const data = (await res.json()) as MusicBrainzSearchResult;
  const releaseId = data?.recordings?.[0]?.releases?.[0]?.id;
  if (!releaseId || !/^[a-f0-9-]{20,}$/i.test(releaseId)) return null;

  const coverUrl = `https://coverartarchive.org/release/${releaseId}/front-250`;
  const coverRes = await fetchWithResilience(coverUrl, {
    method: 'HEAD',
    signal,
    timeoutMs: REQUEST_TIMEOUT_MS,
    retries: 1,
    dedupe: false,
  });
  if (!coverRes.ok) return null;
  return coverUrl;
}

export async function fetchAlbumCoverArt(
  artist: string | undefined | null,
  title: string | undefined | null,
  externalSignal?: AbortSignal,
): Promise<string | null> {
  if (externalSignal?.aborted) return null;
  const parts = buildCoverQueryParts(artist, title);
  if (!parts) return null;

  const cached = getCachedCoverArt(artist, title);
  if (cached !== undefined) {
    return cached;
  }

  let promise = inFlightRequests.get(parts.cacheKey);
  if (!promise) {
    promise = (async () => {
      const controller = new AbortController();
      const timeoutId = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        let artworkUrl = await queryItunesCover(parts.artist, parts.title, controller.signal);
        if (!artworkUrl && parts.artist) {
          artworkUrl = await queryMusicBrainzCover(parts.artist, parts.title, controller.signal);
        }
        const now = Date.now();
        if (artworkUrl) {
          rememberCover(parts.cacheKey, { url: artworkUrl, at: now });
          writePersistedEntry(parts.cacheKey, artworkUrl);
        } else {
          rememberCover(parts.cacheKey, { url: null, at: now });
        }
        return artworkUrl;
      } catch {
        return null;
      } finally {
        globalThis.clearTimeout(timeoutId);
        inFlightRequests.delete(parts.cacheKey);
      }
    })();
    inFlightRequests.set(parts.cacheKey, promise);
  }

  if (!externalSignal) {
    return promise;
  }

  return new Promise<string | null>((resolve) => {
    const onAbort = () => resolve(null);
    externalSignal.addEventListener('abort', onAbort, { once: true });
    void promise.then((url) => {
      externalSignal.removeEventListener('abort', onAbort);
      resolve(externalSignal.aborted ? null : url);
    });
  });
}
