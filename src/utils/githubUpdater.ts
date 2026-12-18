import { getNativeBridge } from './nativeBridge';
import { getAppLocale, t } from './i18n';

export const APP_VERSION = '1.2.3';
export const GITHUB_OWNER = 'codenameskif';
export const GITHUB_REPO = 'moondrive';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_RELEASES_PAGE_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=10`;
export const GITHUB_LATEST_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const UPDATE_CHECK_CACHE_KEY = 'moondrive_github_update_cache_v1';
export const UPDATE_CHECK_TTL_MS = 8 * 60 * 60 * 1000;
export const UPDATE_ERROR_COOLDOWN_MS = 60 * 60 * 1000;

const TRUSTED_GITHUB_ASSET_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const GIT_SHA1_RE = /^[a-f0-9]{40}$/i;
const SAFE_TAG_NAME_RE = /^[A-Za-z0-9._/-]{1,128}$/;

export type GitHubTagVerificationStatus = 'verified' | 'unsigned' | 'unverified' | 'unknown';

export interface GitHubTagVerificationInfo {
  status: GitHubTagVerificationStatus;
  reason: string | null;
  objectType: 'tag' | 'commit' | null;
  objectSha: string | null;
  checkedAt: number;
}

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
  tagVerification?: GitHubTagVerificationInfo;
}

export interface GitHubUpdateCacheEntry {
  checkedAt: number;
  release: GitHubReleaseInfo | null;
  errorCooldownUntil?: number | null;
}

export interface ReleaseTrustEvaluation {
  originTrusted: boolean;
  sha256Hex: string | null;
  pinStatus: 'matched' | 'mismatch' | 'unconfigured';
  tagStatus: GitHubTagVerificationStatus;
  tagVerified: boolean;
  downloadAllowed: boolean;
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
  tag_verification?: unknown;
}

interface ParsedSemver {
  core: number[];
  prerelease: string[];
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

export function resolveConfiguredReleaseSha256Pin(): string | null {
  try {
    const envVal = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
      ?.VITE_GITHUB_RELEASE_SHA256;
    return parseSha256Hex(envVal);
  } catch {
    return null;
  }
}

export function toSafeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\t\0]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function toTrustedGitHubUrl(
  raw: unknown,
  kind: 'releasePage' | 'assetDownload',
): string | null {
  const safeUrl = toSafeHttpsUrl(raw);
  if (!safeUrl) return null;
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    const ownerRepoPrefix = `/${GITHUB_OWNER.toLowerCase()}/${GITHUB_REPO.toLowerCase()}`;

    if (kind === 'releasePage') {
      if (host === 'github.com' && path.startsWith(`${ownerRepoPrefix}/releases`)) {
        return parsed.toString();
      }
      return null;
    }

    if (host === 'github.com' && path.startsWith(`${ownerRepoPrefix}/releases/download/`)) {
      return parsed.toString();
    }
    if (host === 'api.github.com' && path.startsWith(`/repos${ownerRepoPrefix}/releases/assets/`)) {
      return parsed.toString();
    }
    if (TRUSTED_GITHUB_ASSET_HOSTS.has(host) && path.length > 1) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function parseSha256Hex(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const stripped = trimmed.replace(/^sha256:/i, '').trim();
  if (!SHA256_HEX_RE.test(stripped)) return null;
  return stripped.toLowerCase();
}

export function extractSha256FromReleaseBody(
  body: string | null | undefined,
  assetName?: string | null,
): string | null {
  if (typeof body !== 'string' || !body.trim()) return null;
  const lines = body.split(/\r?\n/);
  const cleanAsset = assetName?.trim().toLowerCase() ?? '';
  let fallbackHex: string | null = null;

  for (const line of lines) {
    const match = /\b(?:sha256[:\s]+)?([a-f0-9]{64})\b/i.exec(line);
    if (!match?.[1]) continue;
    const hex = match[1].toLowerCase();
    if (cleanAsset && line.toLowerCase().includes(cleanAsset)) {
      return hex;
    }
    if (!fallbackHex && /sha-?256|\.apk/i.test(line)) {
      fallbackHex = hex;
    }
  }
  return fallbackHex;
}

function parseSemver(raw: string | null | undefined): ParsedSemver | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const dottedMatch =
    /(?:^|[^0-9.])v?(\d+(?:\.\d+){1,3})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?(?:$|[^0-9A-Za-z.-])/i.exec(
      trimmed,
    );
  if (dottedMatch?.[1]) {
    const core = dottedMatch[1].split('.').map((part) => Number.parseInt(part, 10));
    const prerelease = dottedMatch[2]
      ? dottedMatch[2].split('.').filter((part) => part.length > 0)
      : [];
    return { core, prerelease };
  }

  const singleMatch =
    /^v?(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/i.exec(trimmed);
  if (singleMatch?.[1]) {
    const core = [Number.parseInt(singleMatch[1], 10), 0];
    const prerelease = singleMatch[2]
      ? singleMatch[2].split('.').filter((part) => part.length > 0)
      : [];
    return { core, prerelease };
  }

  return null;
}

export function parseVersionParts(raw: string | null | undefined): number[] | null {
  const parsed = parseSemver(raw);
  return parsed ? parsed.core : null;
}

export function formatVersionLabel(raw: string | null | undefined): string {
  const parts = parseVersionParts(raw);
  if (!parts || parts.length === 0) {
    return (raw ?? '').trim() || APP_VERSION;
  }
  return parts.join('.');
}

function comparePrereleaseIdentifiers(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  // A stable version always has higher precedence than a prerelease
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;

  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const segA = a[i];
    const segB = b[i];
    if (segA === undefined) return -1;
    if (segB === undefined) return 1;

    const isNumA = /^\d+$/.test(segA);
    const isNumB = /^\d+$/.test(segB);
    if (isNumA && isNumB) {
      const nA = Number.parseInt(segA, 10);
      const nB = Number.parseInt(segB, 10);
      if (nA > nB) return 1;
      if (nA < nB) return -1;
    } else if (isNumA !== isNumB) {
      // SemVer 2.0.0: numeric identifiers always have lower precedence than non-numeric
      return isNumA ? -1 : 1;
    } else if (segA !== segB) {
      return segA > segB ? 1 : -1;
    }
  }
  return 0;
}

export function compareVersions(a: string, b: string): number {
  const parsedA = parseSemver(a);
  const parsedB = parseSemver(b);
  if (!parsedA && !parsedB) return 0;
  if (!parsedA) return -1;
  if (!parsedB) return 1;

  const maxLen = Math.max(parsedA.core.length, parsedB.core.length);
  for (let i = 0; i < maxLen; i += 1) {
    const numA = parsedA.core[i] ?? 0;
    const numB = parsedB.core[i] ?? 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }

  return comparePrereleaseIdentifiers(parsedA.prerelease, parsedB.prerelease);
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

function normalizeTagVerification(raw: unknown): GitHubTagVerificationInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<GitHubTagVerificationInfo>;
  const validStatuses: GitHubTagVerificationStatus[] = [
    'verified',
    'unsigned',
    'unverified',
    'unknown',
  ];
  const status = validStatuses.includes(obj.status as GitHubTagVerificationStatus)
    ? (obj.status as GitHubTagVerificationStatus)
    : 'unknown';
  const objectType = obj.objectType === 'tag' || obj.objectType === 'commit' ? obj.objectType : null;
  const objectSha =
    typeof obj.objectSha === 'string' && GIT_SHA1_RE.test(obj.objectSha.trim())
      ? obj.objectSha.trim().toLowerCase()
      : null;
  return {
    status,
    reason: typeof obj.reason === 'string' && obj.reason.trim() ? obj.reason.trim() : null,
    objectType,
    objectSha,
    checkedAt:
      typeof obj.checkedAt === 'number' && Number.isFinite(obj.checkedAt) ? obj.checkedAt : 0,
  };
}

export function normalizeGitHubRelease(raw: unknown): GitHubReleaseInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as RawGitHubRelease;
  if (obj.draft === true) return null;

  const tagName = typeof obj.tag_name === 'string' ? obj.tag_name.trim() : '';
  if (!tagName) return null;

  const htmlUrl = toTrustedGitHubUrl(obj.html_url, 'releasePage') ?? GITHUB_RELEASES_PAGE_URL;
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0 ? obj.name.trim() : tagName;
  const body = typeof obj.body === 'string' ? obj.body : '';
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
      const downloadUrl = toTrustedGitHubUrl(a.browser_download_url, 'assetDownload');
      if (!assetName || !downloadUrl) return null;
      const normalizedHex = parseSha256Hex(a.digest);
      return {
        id: typeof a.id === 'number' ? a.id : 0,
        name: assetName,
        size: typeof a.size === 'number' && Number.isFinite(a.size) ? a.size : 0,
        downloadUrl,
        contentType: typeof a.content_type === 'string' ? a.content_type : '',
        digest: normalizedHex ? `sha256:${normalizedHex}` : null,
        downloadCount: typeof a.download_count === 'number' ? a.download_count : 0,
        updatedAt: typeof a.updated_at === 'string' ? a.updated_at : '',
      };
    })
    .filter((item): item is GitHubReleaseAsset => item !== null);

  let apkAsset = pickPrimaryApkAsset(assets);
  if (apkAsset && !apkAsset.digest) {
    const bodyHex = extractSha256FromReleaseBody(body, apkAsset.name);
    if (bodyHex) {
      apkAsset = { ...apkAsset, digest: `sha256:${bodyHex}` };
    }
  }

  const normalizedTagVerification = normalizeTagVerification(obj.tag_verification);

  return {
    id: typeof obj.id === 'number' ? obj.id : 0,
    tagName,
    name,
    version: formatVersionLabel(tagName) || formatVersionLabel(name),
    htmlUrl,
    publishedAt,
    body,
    prerelease: obj.prerelease === true,
    assets,
    apkAsset,
    ...(normalizedTagVerification ? { tagVerification: normalizedTagVerification } : {}),
  };
}

export function evaluateReleaseTrust(
  release: GitHubReleaseInfo | null | undefined,
  expectedSha256?: string | null,
): ReleaseTrustEvaluation {
  if (!release) {
    return {
      originTrusted: false,
      sha256Hex: null,
      pinStatus: 'unconfigured',
      tagStatus: 'unknown',
      tagVerified: false,
      downloadAllowed: false,
    };
  }

  const pageTrusted = toTrustedGitHubUrl(release.htmlUrl, 'releasePage') !== null;
  const apkTrusted = release.apkAsset
    ? toTrustedGitHubUrl(release.apkAsset.downloadUrl, 'assetDownload') !== null
    : true;
  const originTrusted = pageTrusted && apkTrusted;

  const sha256Hex = parseSha256Hex(release.apkAsset?.digest);
  const configuredPin =
    expectedSha256 !== undefined ? parseSha256Hex(expectedSha256) : resolveConfiguredReleaseSha256Pin();

  let pinStatus: 'matched' | 'mismatch' | 'unconfigured' = 'unconfigured';
  if (configuredPin) {
    pinStatus = sha256Hex !== null && sha256Hex === configuredPin ? 'matched' : 'mismatch';
  }

  const tagStatus: GitHubTagVerificationStatus = release.tagVerification?.status ?? 'unknown';
  const tagVerified = tagStatus === 'verified';

  return {
    originTrusted,
    sha256Hex,
    pinStatus,
    tagStatus,
    tagVerified,
    downloadAllowed: originTrusted && pinStatus !== 'mismatch',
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
    const release = parsed.release
      ? normalizeGitHubRelease({
          id: parsed.release.id,
          tag_name: parsed.release.tagName,
          name: parsed.release.name,
          html_url: parsed.release.htmlUrl,
          published_at: parsed.release.publishedAt,
          body: parsed.release.body,
          prerelease: parsed.release.prerelease,
          draft: false,
          tag_verification: parsed.release.tagVerification,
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
        })
      : null;
    const errorCooldownUntil =
      typeof parsed.errorCooldownUntil === 'number' && Number.isFinite(parsed.errorCooldownUntil)
        ? parsed.errorCooldownUntil
        : null;
    return {
      checkedAt: parsed.checkedAt,
      release,
      ...(errorCooldownUntil !== null ? { errorCooldownUntil } : {}),
    };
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

export async function verifyReleaseTagSignature(
  tagName: string,
  options?: { signal?: AbortSignal },
): Promise<GitHubTagVerificationInfo> {
  const checkedAt = Date.now();
  const cleanTag = tagName.trim();
  if (!SAFE_TAG_NAME_RE.test(cleanTag) || cleanTag.includes('..')) {
    return {
      status: 'unknown',
      reason: 'invalid_tag',
      objectType: null,
      objectSha: null,
      checkedAt,
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };

  try {
    const encodedTag = cleanTag.split('/').map(encodeURIComponent).join('/');
    const refUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/git/ref/tags/${encodedTag}`;
    const refRes = await fetch(refUrl, {
      method: 'GET',
      headers,
      signal: options?.signal,
      cache: 'no-store',
    });

    if (!refRes.ok) {
      return {
        status: 'unknown',
        reason: refRes.status === 403 || refRes.status === 429 ? 'rate_limit' : `http_${refRes.status}`,
        objectType: null,
        objectSha: null,
        checkedAt,
      };
    }

    const refData = (await refRes.json()) as {
      object?: { type?: unknown; sha?: unknown };
    };
    const objType = refData?.object?.type;
    const objSha =
      typeof refData?.object?.sha === 'string' && GIT_SHA1_RE.test(refData.object.sha)
        ? refData.object.sha.toLowerCase()
        : null;

    if (!objSha || (objType !== 'tag' && objType !== 'commit')) {
      return {
        status: 'unknown',
        reason: 'unsupported_ref_object',
        objectType: null,
        objectSha: null,
        checkedAt,
      };
    }

    const detailUrl =
      objType === 'tag'
        ? `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/git/tags/${objSha}`
        : `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/commits/${objSha}`;

    const detailRes = await fetch(detailUrl, {
      method: 'GET',
      headers,
      signal: options?.signal,
      cache: 'no-store',
    });
    if (!detailRes.ok) {
      return {
        status: 'unknown',
        reason:
          detailRes.status === 403 || detailRes.status === 429
            ? 'rate_limit'
            : `http_${detailRes.status}`,
        objectType: objType,
        objectSha: objSha,
        checkedAt,
      };
    }

    const detailJson = (await detailRes.json()) as {
      verification?: { verified?: unknown; reason?: unknown };
      commit?: { verification?: { verified?: unknown; reason?: unknown } };
    };
    const verification = objType === 'tag' ? detailJson.verification : detailJson.commit?.verification;
    const verified = verification?.verified === true;
    const reason =
      typeof verification?.reason === 'string' && verification.reason.trim()
        ? verification.reason.trim()
        : null;

    return {
      status: verified ? 'verified' : reason === 'unsigned' ? 'unsigned' : 'unverified',
      reason,
      objectType: objType,
      objectSha: objSha,
      checkedAt,
    };
  } catch {
    return {
      status: 'unknown',
      reason: 'network_error',
      objectType: null,
      objectSha: null,
      checkedAt,
    };
  }
}

export class GitHubRateLimitError extends Error {
  readonly resetAtMs: number | null;

  constructor(message: string, resetAtMs: number | null) {
    super(message);
    this.name = 'GitHubRateLimitError';
    this.resetAtMs = resetAtMs;
  }
}

function buildRateLimitError(res: Response): GitHubRateLimitError {
  const resetHeader = res.headers.get('x-ratelimit-reset');
  if (resetHeader) {
    const resetSec = Number.parseInt(resetHeader, 10);
    if (Number.isFinite(resetSec) && resetSec > 0) {
      const resetAtMs = resetSec * 1000;
      const resetTime = new Date(resetAtMs).toLocaleTimeString(getAppLocale(), {
        hour: '2-digit',
        minute: '2-digit',
      });
      return new GitHubRateLimitError(
        t(
          'Превышен лимит запросов GitHub API (сброс в {}). Можно открыть релизы вручную.',
          resetTime,
        ),
        resetAtMs,
      );
    }
  }
  return new GitHubRateLimitError(
    t('Превышен лимит запросов GitHub API. Попробуйте позже или откройте релизы вручную.'),
    null,
  );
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
      throw buildRateLimitError(res);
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

    let selected = selectTargetRelease(list, includePrereleases);
    if (!selected) {
      // Fallback to /releases/latest in case list filtering yielded nothing
      const latestRes = await fetch(GITHUB_LATEST_API_URL, {
        method: 'GET',
        headers,
        signal: controller.signal,
        cache: 'no-store',
      });
      if (latestRes.status === 403 || latestRes.status === 429) {
        throw buildRateLimitError(latestRes);
      }
      if (!latestRes.ok) {
        throw new Error(t('Опубликованные релизы на GitHub пока не найдены'));
      }
      const latestNormalized = normalizeGitHubRelease(await latestRes.json());
      if (!latestNormalized) {
        throw new Error(t('Не удалось распознать данные релиза GitHub'));
      }
      selected = latestNormalized;
    }

    const tagVerification = await verifyReleaseTagSignature(selected.tagName, {
      signal: controller.signal,
    });
    return {
      ...selected,
      tagVerification,
    };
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
