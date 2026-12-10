import { getNativeBridge } from './nativeBridge';
import { getAppLocale, t } from './i18n';

export const APP_VERSION = '1.2.0';
export const GITHUB_OWNER = 'codenameskif';
export const GITHUB_REPO = 'moondrive';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_RELEASES_PAGE_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=10`;
export const GITHUB_LATEST_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const UPDATE_CHECK_CACHE_KEY = 'moondrive_github_update_cache_v1';
export const UPDATE_CHECK_TTL_MS = 15 * 60 * 1000;

export interface GitHubReleaseAsset {
  id: number;
  name: string;
  size: number;
  downloadUrl: string;
  contentType: string;
  digest: string | null;
  downloadCount: number;
  updatedAt: string;
}

export interface GitHubReleaseInfo {
  id: number;
  tagName: string;
  name: string;
  version: string;
  htmlUrl: string;
  publishedAt: string;
  body: string;
  prerelease: boolean;
  assets: GitHubReleaseAsset[];
  apkAsset: GitHubReleaseAsset | null;
}

export interface GitHubUpdateCacheEntry {
  checkedAt: number;
  release: GitHubReleaseInfo | null;
}

export interface RawGitHubAsset {
  id?: unknown;
  name?: unknown;
  size?: unknown;
  browser_download_url?: unknown;
  content_type?: unknown;
  digest?: unknown;
  download_count?: unknown;
  updated_at?: unknown;
}

export interface RawGitHubRelease {
  id?: unknown;
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  created_at?: unknown;
  body?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
}

export function resolveCurrentAppVersion(): string {
  try {
    const bridgeVersion = getNativeBridge()?.getAppVersion?.();
    if (typeof bridgeVersion === 'string') {
      const trimmed = bridgeVersion.trim();
      if (trimmed && parseVersionParts(trimmed)) {
        return trimmed;
      }
    }
  } catch {
    // Ignore bridge lookup errors and fall back to bundled version
  }
  return APP_VERSION;
}

export function toSafeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function parseVersionParts(raw: string | null | undefined): number[] | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const dottedMatch = /(?:^|[^0-9.])v?(\d+(?:\.\d+){1,3})(?:$|[^0-9.])/i.exec(trimmed);
  if (dottedMatch?.[1]) {
    return dottedMatch[1].split('.').map((part) => Number.parseInt(part, 10));
  }

  const singleMatch = /^v?(\d+)$/i.exec(trimmed);
  if (singleMatch?.[1]) {
    return [Number.parseInt(singleMatch[1], 10), 0];
  }

  return null;
}

export function formatVersionLabel(raw: string | null | undefined): string {
  const parts = parseVersionParts(raw);
  if (!parts || parts.length === 0) {
    return (raw ?? '').trim() || APP_VERSION;
  }
  return parts.join('.');
}

export function compareVersions(a: string, b: string): number {
  const partsA = parseVersionParts(a);
  const partsB = parseVersionParts(b);
  if (!partsA && !partsB) return 0;
  if (!partsA) return -1;
  if (!partsB) return 1;

  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}

export function pickPrimaryApkAsset(assets: GitHubReleaseAsset[]): GitHubReleaseAsset | null {
  const apkAssets = assets.filter(
    (asset) =>
      asset.name.toLowerCase().endsWith('.apk') ||
      asset.contentType === 'application/vnd.android.package-archive',
  );
  if (apkAssets.length === 0) return null;

  const releaseApk = apkAssets.find((asset) => !asset.name.toLowerCase().includes('debug'));
  return releaseApk ?? apkAssets[0];
}

export function normalizeGitHubRelease(raw: unknown): GitHubReleaseInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as RawGitHubRelease;
  if (obj.draft === true) return null;

  const tagName = typeof obj.tag_name === 'string' ? obj.tag_name.trim() : '';
  if (!tagName) return null;

  const htmlUrl = toSafeHttpsUrl(obj.html_url) ?? GITHUB_RELEASES_PAGE_URL;
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0 ? obj.name.trim() : tagName;
  const publishedAt =
    typeof obj.published_at === 'string' && obj.published_at.trim()
      ? obj.published_at.trim()
      : typeof obj.created_at === 'string'
        ? obj.created_at.trim()
        : '';

  const rawAssets = Array.isArray(obj.assets) ? obj.assets : [];
  const assets: GitHubReleaseAsset[] = rawAssets
    .map((item): GitHubReleaseAsset | null => {
      if (!item || typeof item !== 'object') return null;
      const a = item as RawGitHubAsset;
      const assetName = typeof a.name === 'string' ? a.name.trim() : '';
      const downloadUrl = toSafeHttpsUrl(a.browser_download_url);
      if (!assetName || !downloadUrl) return null;
      return {
        id: typeof a.id === 'number' ? a.id : 0,
        name: assetName,
        size: typeof a.size === 'number' && Number.isFinite(a.size) ? a.size : 0,
        downloadUrl,
        contentType: typeof a.content_type === 'string' ? a.content_type : '',
        digest: typeof a.digest === 'string' && a.digest.trim() ? a.digest.trim() : null,
        downloadCount: typeof a.download_count === 'number' ? a.download_count : 0,
        updatedAt: typeof a.updated_at === 'string' ? a.updated_at : '',
      };
    })
    .filter((item): item is GitHubReleaseAsset => item !== null);

  return {
    id: typeof obj.id === 'number' ? obj.id : 0,
    tagName,
    name,
    version: formatVersionLabel(tagName) || formatVersionLabel(name),
    htmlUrl,
    publishedAt,
    body: typeof obj.body === 'string' ? obj.body : '',
    prerelease: obj.prerelease === true,
    assets,
    apkAsset: pickPrimaryApkAsset(assets),
  };
}

export function selectTargetRelease(
  releases: GitHubReleaseInfo[],
  includePrereleases = false,
): GitHubReleaseInfo | null {
  if (releases.length === 0) return null;
  const filtered = includePrereleases
    ? releases
    : releases.filter((item) => !item.prerelease);
  const pool = filtered.length > 0 ? filtered : releases;

  return [...pool].sort((a, b) => {
    const versionCmp = compareVersions(b.version, a.version);
    if (versionCmp !== 0) return versionCmp;
    const timeA = Date.parse(a.publishedAt) || 0;
    const timeB = Date.parse(b.publishedAt) || 0;
    return timeB - timeA;
  })[0];
}

export function formatBytesRu(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return t('{} Б', bytes);
  if (bytes < 1024 * 1024) return t('{} КБ', (bytes / 1024).toFixed(1));
  return t('{} МБ', (bytes / (1024 * 1024)).toFixed(1));
}

export function formatReleaseDateRu(iso: string): string {
  if (!iso) return t('Дата не указана');
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return t('Дата не указана');
  return new Date(ms).toLocaleDateString(getAppLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatCheckedTimeRu(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return t('Ещё не проверялось');
  const date = new Date(timestamp);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const locale = getAppLocale();
  const timeStr = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (sameDay) {
    return t('Сегодня в {}', timeStr);
  }
  return `${date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
  })}, ${timeStr}`;
}

export function parseReleaseNotesLines(body: string): string[] {
  if (!body || !body.trim()) return [];
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/^[-*•]\s+/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1'),
    )
    .filter((line) => !/^full changelog:\s*https?:\/\//i.test(line));
}

export function readCachedUpdateState(): GitHubUpdateCacheEntry | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(UPDATE_CHECK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GitHubUpdateCacheEntry>;
    if (typeof parsed.checkedAt !== 'number' || !Number.isFinite(parsed.checkedAt)) {
      return null;
    }
    const release = parsed.release ? normalizeGitHubRelease({
      id: parsed.release.id,
      tag_name: parsed.release.tagName,
      name: parsed.release.name,
      html_url: parsed.release.htmlUrl,
      published_at: parsed.release.publishedAt,
      body: parsed.release.body,
      prerelease: parsed.release.prerelease,
      draft: false,
      assets: Array.isArray(parsed.release.assets)
        ? parsed.release.assets.map((a) => ({
            id: a.id,
            name: a.name,
            size: a.size,
            browser_download_url: a.downloadUrl,
            content_type: a.contentType,
            digest: a.digest,
            download_count: a.downloadCount,
            updated_at: a.updatedAt,
          }))
        : [],
    }) : null;
    return { checkedAt: parsed.checkedAt, release };
  } catch {
    return null;
  }
}

export function writeCachedUpdateState(entry: GitHubUpdateCacheEntry): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(UPDATE_CHECK_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

function buildRateLimitMessage(res: Response): string {
  const resetHeader = res.headers.get('x-ratelimit-reset');
  if (resetHeader) {
    const resetSec = Number.parseInt(resetHeader, 10);
    if (Number.isFinite(resetSec) && resetSec > 0) {
      const resetTime = new Date(resetSec * 1000).toLocaleTimeString(getAppLocale(), {
        hour: '2-digit',
        minute: '2-digit',
      });
      return t(
        'Превышен лимит запросов GitHub API (сброс в {}). Можно открыть релизы вручную.',
        resetTime,
      );
    }
  }
  return t('Превышен лимит запросов GitHub API. Попробуйте позже или откройте релизы вручную.');
}

export async function fetchLatestGitHubRelease(options?: {
  includePrereleases?: boolean;
  timeoutMs?: number;
}): Promise<GitHubReleaseInfo> {
  const includePrereleases = options?.includePrereleases ?? false;
  const timeoutMs = options?.timeoutMs ?? 12_000;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(t('Нет подключения к интернету'));
  }

  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };

    const res = await fetch(GITHUB_RELEASES_API_URL, {
      method: 'GET',
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });

    if (res.status === 403 || res.status === 429) {
      throw new Error(buildRateLimitMessage(res));
    }

    if (!res.ok) {
      throw new Error(t('GitHub API вернул ошибку {}', res.status));
    }

    const json = (await res.json()) as unknown;
    const list = Array.isArray(json)
      ? json
          .map((item) => normalizeGitHubRelease(item))
          .filter((item): item is GitHubReleaseInfo => item !== null)
      : [];

    const selected = selectTargetRelease(list, includePrereleases);
    if (selected) {
      return selected;
    }

    // Fallback to /releases/latest in case list filtering yielded nothing
    const latestRes = await fetch(GITHUB_LATEST_API_URL, {
      method: 'GET',
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });
    if (latestRes.status === 403 || latestRes.status === 429) {
      throw new Error(buildRateLimitMessage(latestRes));
    }
    if (!latestRes.ok) {
      throw new Error(t('Опубликованные релизы на GitHub пока не найдены'));
    }
    const latestNormalized = normalizeGitHubRelease(await latestRes.json());
    if (!latestNormalized) {
      throw new Error(t('Не удалось распознать данные релиза GitHub'));
    }
    return latestNormalized;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(t('Превышено время ожидания ответа от GitHub'));
    }
    if (err instanceof Error) {
      if (err.message === 'Failed to fetch') {
        throw new Error(t('Не удалось связаться с GitHub. Проверьте интернет-соединение.'));
      }
      throw err;
    }
    throw new Error(t('Неизвестная ошибка при проверке обновлений'));
  } finally {
    window.clearTimeout(timerId);
  }
}
