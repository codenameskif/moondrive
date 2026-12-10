import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  formatBytesRu,
  normalizeGitHubRelease,
  parseReleaseNotesLines,
  parseVersionParts,
  pickPrimaryApkAsset,
  selectTargetRelease,
  toSafeHttpsUrl,
} from './githubUpdater';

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
});

describe('githubUpdater release normalization & asset picking', () => {
  it('rejects non-https URLs', () => {
    expect(toSafeHttpsUrl('https://github.com/codenameskif/moondrive')).toBe(
      'https://github.com/codenameskif/moondrive',
    );
    expect(toSafeHttpsUrl('http://github.com/codenameskif/moondrive')).toBeNull();
    expect(toSafeHttpsUrl('javascript:alert(1)')).toBeNull();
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

  it('skips draft releases and extracts apk asset metadata', () => {
    expect(
      normalizeGitHubRelease({
        id: 10,
        tag_name: 'MoonDrive_1.3',
        draft: true,
      }),
    ).toBeNull();

    const parsed = normalizeGitHubRelease({
      id: 476273881,
      tag_name: 'MoonDrive_1.2',
      name: 'MoonDrive_1.2',
      html_url: 'https://github.com/codenameskif/moondrive/releases/tag/MoonDrive_1.2',
      published_at: '2026-12-10T06:48:31Z',
      draft: false,
      prerelease: false,
      body: '## Изменения\n- Добавлен виджет аптечки\n**Full Changelog**: https://github.com/codenameskif/moondrive/compare/MoonDrive_1.1...MoonDrive_1.2',
      assets: [
        {
          id: 859076702,
          name: 'app-debug.apk',
          size: 4122384,
          content_type: 'application/vnd.android.package-archive',
          digest: 'sha256:08e4c03d7a837d01383b340efe105fe93f59540211eec0e199d07dc2b48f2b8e',
          download_count: 2,
          browser_download_url:
            'https://github.com/codenameskif/moondrive/releases/download/MoonDrive_1.2/app-debug.apk',
        },
      ],
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe('1.2');
    expect(parsed?.apkAsset?.name).toBe('app-debug.apk');
    expect(parsed?.apkAsset?.size).toBe(4122384);
  });

  it('selects highest stable release over newer prereleases by default', () => {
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
});
