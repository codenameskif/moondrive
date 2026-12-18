import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GITHUB_RELEASES_PAGE_URL,
  GitHubRateLimitError,
  UPDATE_CHECK_CACHE_KEY,
  UPDATE_CHECK_TTL_MS,
  compareVersions,
  evaluateReleaseTrust,
  extractSha256FromReleaseBody,
  fetchLatestGitHubRelease,
  formatBytesRu,
  normalizeGitHubRelease,
  parseReleaseNotesLines,
  parseSha256Hex,
  parseVersionParts,
  pickPrimaryApkAsset,
  readCachedUpdateState,
  selectTargetRelease,
  toSafeHttpsUrl,
  toTrustedGitHubUrl,
  verifyReleaseTagSignature,
} from './githubUpdater';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('githubUpdater version parsing & comparison', () => {
  it('parses MoonDrive release tag formats', () => {
    expect(parseVersionParts('MoonDrive-1.0')).toEqual([1, 0]);
    expect(parseVersionParts('MoonDrive_1.1')).toEqual([1, 1]);
    expect(parseVersionParts('MoonDrive_1.2')).toEqual([1, 2]);
    expect(parseVersionParts('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersionParts('1.2.0')).toEqual([1, 2, 0]);
    expect(parseVersionParts('')).toBeNull();
  });

  it('compares semantic and MoonDrive versions accurately', () => {
    expect(compareVersions('MoonDrive_1.2', '1.2.0')).toBe(0);
    expect(compareVersions('MoonDrive_1.3', '1.2.0')).toBe(1);
    expect(compareVersions('MoonDrive_1.2.1', 'MoonDrive_1.2')).toBe(1);
    expect(compareVersions('MoonDrive-1.0', 'MoonDrive_1.1')).toBe(-1);
  });

  it('handles SemVer corner cases (1.10 vs 1.9, prereleases, build metadata, zero padding)', () => {
    expect(compareVersions('1.10', '1.9')).toBe(1);
    expect(compareVersions('1.9', '1.10')).toBe(-1);
    expect(compareVersions('1.2.10', '1.2.9')).toBe(1);
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.2.2', '1.2.10')).toBe(-1);
    expect(compareVersions('2.0', '1.99.99')).toBe(1);
    expect(compareVersions('MoonDrive_1.10', 'MoonDrive_1.9')).toBe(1);
    expect(compareVersions('01.02.03', '1.2.3')).toBe(0);
    expect(compareVersions('v2', '1.9.9')).toBe(1);

    // Prerelease vs stable and numeric/lexical prerelease identifiers
    expect(compareVersions('1.3.0-beta', '1.3.0')).toBe(-1);
    expect(compareVersions('1.3.0', '1.3.0-beta')).toBe(1);
    expect(compareVersions('1.3.0-alpha', '1.3.0-beta')).toBe(-1);
    expect(compareVersions('1.3.0-rc.2', '1.3.0-rc.10')).toBe(-1);
    expect(compareVersions('1.3.0-1', '1.3.0-alpha')).toBe(-1);
    expect(compareVersions('1.3.0-alpha', '1.3.0-alpha.1')).toBe(-1);
    expect(compareVersions('MoonDrive_1.10-rc.1', 'MoonDrive_1.9')).toBe(1);
    expect(compareVersions('MoonDrive_1.10-rc.1', 'MoonDrive_1.10')).toBe(-1);

    // Build metadata must be ignored for precedence
    expect(compareVersions('1.2.2+build.1', '1.2.2+build.99')).toBe(0);
  });
});

describe('githubUpdater release normalization, URL pinning & integrity trust chain', () => {
  it('rejects non-https URLs and credential-bearing URLs', () => {
    expect(toSafeHttpsUrl('https://github.com/codenameskif/moondrive')).toBe(
      'https://github.com/codenameskif/moondrive',
    );
    expect(toSafeHttpsUrl('http://github.com/codenameskif/moondrive')).toBeNull();
    expect(toSafeHttpsUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeHttpsUrl('https://github.com@evil.example/apk')).toBeNull();
  });

  it('pins release pages and APK asset downloads strictly to official GitHub origins for codenameskif/moondrive', () => {
    expect(
      toTrustedGitHubUrl(
        'https://github.com/codenameskif/moondrive/releases/tag/MoonDrive_1.2',
        'releasePage',
      ),
    ).toBe('https://github.com/codenameskif/moondrive/releases/tag/MoonDrive_1.2');
    expect(
      toTrustedGitHubUrl(
        'https://github.com/attacker/moondrive/releases/tag/MoonDrive_1.2',
        'releasePage',
      ),
    ).toBeNull();
    expect(
      toTrustedGitHubUrl('https://evil.example/releases/MoonDrive_1.2', 'releasePage'),
    ).toBeNull();

    expect(
      toTrustedGitHubUrl(
        'https://github.com/codenameskif/moondrive/releases/download/MoonDrive_1.2/app-debug.apk',
        'assetDownload',
      ),
    ).toBe(
      'https://github.com/codenameskif/moondrive/releases/download/MoonDrive_1.2/app-debug.apk',
    );
    expect(
      toTrustedGitHubUrl(
        'https://objects.githubusercontent.com/github-production-release-asset/123/app.apk',
        'assetDownload',
      ),
    ).toBe(
      'https://objects.githubusercontent.com/github-production-release-asset/123/app.apk',
    );
    expect(
      toTrustedGitHubUrl('https://evil.example/payload.apk', 'assetDownload'),
    ).toBeNull();
    expect(
      toTrustedGitHubUrl(
        'https://github.com/otheruser/otherrepo/releases/download/v1.0/app.apk',
        'assetDownload',
      ),
    ).toBeNull();
  });

  it('drops untrusted asset URLs and normalizes SHA-256 digests cleanly', () => {
    const validHash = '08e4c03d7a837d01383b340efe105fe93f59540211eec0e199d07dc2b48f2b8e';
    const parsed = normalizeGitHubRelease({
      id: 476273881,
      tag_name: 'MoonDrive_1.2',
      name: 'MoonDrive_1.2',
      html_url: 'https://evil.example/fake-release',
      published_at: '2026-12-10T06:48:31Z',
      draft: false,
      prerelease: false,
      body: `## Изменения\n- SHA-256: ${validHash}`,
      assets: [
        {
          id: 1,
          name: 'evil-spoofed.apk',
          size: 1000,
          content_type: 'application/vnd.android.package-archive',
          browser_download_url: 'https://evil.example/evil-spoofed.apk',
        },
        {
          id: 2,
          name: 'moondrive-release.apk',
          size: 4122384,
          content_type: 'application/vnd.android.package-archive',
          digest: 'not-a-valid-digest',
          browser_download_url:
            'https://github.com/codenameskif/moondrive/releases/download/MoonDrive_1.2/moondrive-release.apk',
        },
      ],
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.htmlUrl).toBe(GITHUB_RELEASES_PAGE_URL);
    expect(parsed?.assets).toHaveLength(1);
    expect(parsed?.apkAsset?.name).toBe('moondrive-release.apk');
    // Invalid asset digest was replaced by validated SHA-256 extracted from release body
    expect(parsed?.apkAsset?.digest).toBe(`sha256:${validHash}`);
  });

  it('validates SHA-256 format and enforces expected SHA-256 pin in evaluateReleaseTrust', () => {
    const validHash = '08e4c03d7a837d01383b340efe105fe93f59540211eec0e199d07dc2b48f2b8e';
    const wrongHash = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

    expect(parseSha256Hex(`sha256:${validHash.toUpperCase()}`)).toBe(validHash);
    expect(parseSha256Hex('sha256:short')).toBeNull();
    expect(
      extractSha256FromReleaseBody(`sha256:${validHash}  moondrive-release.apk`, 'moondrive-release.apk'),
    ).toBe(validHash);

    const release = normalizeGitHubRelease({
      id: 10,
      tag_name: 'MoonDrive_1.3',
      html_url: 'https://github.com/codenameskif/moondrive/releases/tag/MoonDrive_1.3',
      assets: [
        {
          id: 20,
          name: 'moondrive-release.apk',
          size: 4_000_000,
          content_type: 'application/vnd.android.package-archive',
          digest: `sha256:${validHash}`,
          browser_download_url:
            'https://github.com/codenameskif/moondrive/releases/download/MoonDrive_1.3/moondrive-release.apk',
        },
      ],
    })!;

    const unpinned = evaluateReleaseTrust(release, null);
    expect(unpinned.originTrusted).toBe(true);
    expect(unpinned.pinStatus).toBe('unconfigured');
    expect(unpinned.downloadAllowed).toBe(true);

    const matched = evaluateReleaseTrust(release, validHash);
    expect(matched.pinStatus).toBe('matched');
    expect(matched.downloadAllowed).toBe(true);

    const mismatched = evaluateReleaseTrust(release, wrongHash);
    expect(mismatched.pinStatus).toBe('mismatch');
    expect(mismatched.downloadAllowed).toBe(false);
  });

  it('sanitizes tampered localStorage cache entries on readCachedUpdateState', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    });

    store.set(
      UPDATE_CHECK_CACHE_KEY,
      JSON.stringify({
        checkedAt: Date.now(),
        release: {
          id: 99,
          tagName: 'MoonDrive_9.9',
          name: 'MoonDrive_9.9',
          version: '9.9',
          htmlUrl: 'https://attacker.example/fake',
          publishedAt: '2026-12-12T00:00:00Z',
          body: '',
          prerelease: false,
          assets: [
            {
              id: 1,
              name: 'evil.apk',
              size: 123,
              downloadUrl: 'https://attacker.example/evil.apk',
              contentType: 'application/vnd.android.package-archive',
              digest: null,
              downloadCount: 0,
              updatedAt: '',
            },
          ],
        },
      }),
    );

    const cached = readCachedUpdateState();
    expect(cached?.release?.htmlUrl).toBe(GITHUB_RELEASES_PAGE_URL);
    expect(cached?.release?.assets).toEqual([]);
    expect(cached?.release?.apkAsset).toBeNull();
  });

  it('verifies signed GitHub tags and reports unsigned/invalid tags safely', async () => {
    const sha = 'a'.repeat(40);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ object: { type: 'tag', sha } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ verification: { verified: true, reason: 'valid' } }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const verifiedRes = await verifyReleaseTagSignature('MoonDrive_1.2');
    expect(verifiedRes.status).toBe('verified');
    expect(verifiedRes.objectType).toBe('tag');
    expect(verifiedRes.objectSha).toBe(sha);

    const unsignedFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ object: { type: 'commit', sha } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ commit: { verification: { verified: false, reason: 'unsigned' } } }),
      });
    vi.stubGlobal('fetch', unsignedFetch);

    const unsignedRes = await verifyReleaseTagSignature('MoonDrive_1.2');
    expect(unsignedRes.status).toBe('unsigned');

    const invalidTagRes = await verifyReleaseTagSignature('../evil?tag');
    expect(invalidTagRes.status).toBe('unknown');
    expect(invalidTagRes.reason).toBe('invalid_tag');
  });

  it('prefers non-debug APK when multiple APKs exist', () => {
    const picked = pickPrimaryApkAsset([
      {
        id: 1,
        name: 'app-debug.apk',
        size: 4000000,
        downloadUrl: 'https://github.com/codenameskif/moondrive/releases/download/v1.2/app-debug.apk',
        contentType: 'application/vnd.android.package-archive',
        digest: null,
        downloadCount: 1,
        updatedAt: '',
      },
      {
        id: 2,
        name: 'moondrive-release.apk',
        size: 3500000,
        downloadUrl:
          'https://github.com/codenameskif/moondrive/releases/download/v1.2/moondrive-release.apk',
        contentType: 'application/vnd.android.package-archive',
        digest: null,
        downloadCount: 5,
        updatedAt: '',
      },
    ]);
    expect(picked?.name).toBe('moondrive-release.apk');
  });

  it('skips draft releases and selects highest stable release over prereleases by default', () => {
    expect(
      normalizeGitHubRelease({
        id: 10,
        tag_name: 'MoonDrive_1.3',
        draft: true,
      }),
    ).toBeNull();

    const r1 = normalizeGitHubRelease({
      id: 1,
      tag_name: 'MoonDrive_1.2',
      prerelease: false,
      published_at: '2026-12-10T06:48:31Z',
      assets: [],
    })!;
    const r2 = normalizeGitHubRelease({
      id: 2,
      tag_name: 'MoonDrive_1.3-beta',
      prerelease: true,
      published_at: '2026-12-11T06:48:31Z',
      assets: [],
    })!;
    const r3 = normalizeGitHubRelease({
      id: 3,
      tag_name: 'MoonDrive_1.1',
      prerelease: false,
      published_at: '2026-12-08T06:48:31Z',
      assets: [],
    })!;

    expect(selectTargetRelease([r3, r2, r1], false)?.tagName).toBe('MoonDrive_1.2');
    expect(selectTargetRelease([r3, r2, r1], true)?.tagName).toBe('MoonDrive_1.3-beta');
  });

  it('formats notes and file sizes cleanly', () => {
    expect(
      parseReleaseNotesLines(
        '### Что нового\n- Добавлен **виджет** [Аптечка](https://example.com)\n**Full Changelog**: https://github.com/a/b',
      ),
    ).toEqual(['Что нового', 'Добавлен виджет Аптечка']);
    expect(formatBytesRu(4122384)).toBe('3.9 МБ');
  });

  it('uses an 8-hour auto-check TTL, preserves errorCooldownUntil, and parses rate-limit resetAtMs', async () => {
    expect(UPDATE_CHECK_TTL_MS).toBe(8 * 60 * 60 * 1000);

    const store = new Map<string, string>();
    const cooldownUntil = Date.now() + 30 * 60 * 1000;
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
      setTimeout,
      clearTimeout,
    });

    store.set(
      UPDATE_CHECK_CACHE_KEY,
      JSON.stringify({
        checkedAt: 1770000000000,
        release: null,
        errorCooldownUntil: cooldownUntil,
      }),
    );

    const cached = readCachedUpdateState();
    expect(cached?.errorCooldownUntil).toBe(cooldownUntil);

    const resetEpochSec = Math.floor((Date.now() + 10 * 60 * 1000) / 1000);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 403,
        headers: new Headers({ 'x-ratelimit-reset': String(resetEpochSec) }),
      }),
    );

    await expect(fetchLatestGitHubRelease()).rejects.toMatchObject({
      name: 'GitHubRateLimitError',
      resetAtMs: resetEpochSec * 1000,
    });
    expect(new GitHubRateLimitError('limit', 12345).resetAtMs).toBe(12345);
  });

  it('normalizes Aero TV and StradaOS update.json manifests and pins untrusted URLs', async () => {
    const mod = await import('./githubUpdater');
    const validHash = 'b3b9c2beca0e7a9d8dc0315c13ac22f74e30d5a841b204000fdab5ad902c64f6';

    const aeroStyle = mod.normalizeUpdateManifest(
      {
        versionCode: 12,
        versionName: '1.4.0',
        apkUrl: 'https://github.com/codenameskif/moondrive/releases/download/v1.4.0/MoonDrive-1.4.0.apk',
        size: 5_200_000,
        sha256: validHash,
        notes: 'Русский\nНовые функции\n\nEnglish\nNew features',
      },
      'release-manifest',
    );
    expect(aeroStyle?.version).toBe('1.4.0');
    expect(aeroStyle?.versionCode).toBe(12);
    expect(aeroStyle?.apkAsset?.digest).toBe(`sha256:${validHash}`);
    expect(aeroStyle?.source).toBe('release-manifest');

    const stradaStyle = mod.normalizeUpdateManifest(
      {
        version: '1.5.0',
        notes: 'Mejoras',
        url: 'https://github.com/codenameskif/moondrive/releases/tag/v1.5.0',
        apk: 'https://evil.example/hijacked.apk',
      },
      'github-raw',
    );
    expect(stradaStyle?.version).toBe('1.5.0');
    // Untrusted apk URL must be rejected
    expect(stradaStyle?.apkAsset).toBeNull();
  });

  it('extracts localized release notes for StradaOS markers and Aero TV headers and strips install footer', async () => {
    const mod = await import('./githubUpdater');

    const stradaBody =
      'Исправлено соединение\n---\nСкачать вручную\n[](#lang-en)\nFixed connection\n---\nDownload manually\n[](#lang-kk)\nБайланыс түзетілді';
    expect(mod.extractLocalizedReleaseNotes(stradaBody, 'en', { stripInstallFooter: true })).toBe(
      'Fixed connection',
    );
    expect(mod.extractLocalizedReleaseNotes(stradaBody, 'kk', { stripInstallFooter: true })).toBe(
      'Байланыс түзетілді',
    );

    const aeroBody = 'Русский\n- Пункт 1\n\nEnglish\n- Item 1\n\nҚазақша\n- Тапсырма 1';
    expect(mod.parseReleaseNotesLines(aeroBody, { lang: 'en' })).toEqual(['Item 1']);
    expect(mod.parseReleaseNotesLines(aeroBody, { lang: 'ru' })).toEqual(['Пункт 1']);
  });

  it('falls back to update.json manifests when GitHub REST API is rate-limited', async () => {
    const mod = await import('./githubUpdater');
    vi.stubGlobal('window', {
      setTimeout,
      clearTimeout,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('releases/latest/download/update.json')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            versionCode: 9,
            versionName: '1.3.0',
            apkUrl: 'https://github.com/codenameskif/moondrive/releases/download/v1.3.0/MoonDrive-1.3.0.apk',
            size: 4_100_000,
            sha256: 'a'.repeat(64),
            notes: 'English\nManifest release',
          }),
        };
      }
      if (url.includes('api.github.com')) {
        return {
          ok: false,
          status: 403,
          headers: new Headers(),
        };
      }
      return { ok: false, status: 404, headers: new Headers() };
    });
    vi.stubGlobal('fetch', fetchMock);

    const resolved = await mod.fetchLatestUpdateWithFallback();
    expect(resolved.version).toBe('1.3.0');
    expect(resolved.source).toBe('release-manifest');
    expect(resolved.apkAsset?.name).toBe('MoonDrive-1.3.0.apk');
  });

  it('persists and clears skipped update version cleanly', async () => {
    const mod = await import('./githubUpdater');
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });

    expect(mod.readSkippedUpdateVersion()).toBeNull();
    mod.writeSkippedUpdateVersion('1.4.0');
    expect(mod.readSkippedUpdateVersion()).toBe('1.4.0');
    mod.clearSkippedUpdateVersion();
    expect(mod.readSkippedUpdateVersion()).toBeNull();
  });
});
