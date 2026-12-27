// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addRecentApp, launchAndroidApp, matchesAppQuery, normalizeInstalledApps, selectDirectoryApps } from './appDirectory';
import type { InstalledAndroidApp } from '../types/nativeBridge';

const apps: InstalledAndroidApp[] = [
  { packageName: 'com.yandex.maps', label: 'Яндекс Карты', category: 'navi' },
  { packageName: 'com.radio.player', label: 'Radio', category: 'media' },
  { packageName: 'com.music', label: 'Music' },
];

afterEach(() => vi.unstubAllGlobals());

describe('app directory', () => {
  it('normalizes malformed lists, removes duplicates and unsafe icon URLs', () => {
    expect(normalizeInstalledApps([null, { label: 'Broken' }, ...apps, apps[0],
      { packageName: 'com.oem', label: ' ', iconDataUrl: 'https://invalid.test/image.png' }]))
      .toEqual([...apps.map((app) => ({ ...app, category: app.category ?? 'other', iconDataUrl: undefined })),
        { packageName: 'com.oem', label: 'com.oem', category: 'other', iconDataUrl: undefined }]);
  });
  it('searches case-insensitively across label and package', () => {
    expect(matchesAppQuery('  ЯНДЕКС maps ', 'Яндекс Карты', 'com.yandex.maps')).toBe(true);
    expect(selectDirectoryApps(apps, 'radio', 'all', new Set(), []).map((a) => a.packageName)).toEqual(['com.radio.player']);
  });
  it('filters pinned apps and sorts recent launches, skipping uninstalled ones', () => {
    expect(selectDirectoryApps(apps, '', 'pinned', new Set(['com.music']), []).map((a) => a.label)).toEqual(['Music']);
    expect(selectDirectoryApps(apps, '', 'recent', new Set(), ['missing', 'com.radio.player', 'com.music']).map((a) => a.label)).toEqual(['Radio', 'Music']);
  });
  it('moves a repeated launch to the front and limits session history', () => {
    expect(addRecentApp(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(addRecentApp(Array.from({ length: 12 }, (_, n) => String(n)), 'new')).toHaveLength(8);
  });
  it('honors confirmed native success and error, and catches exceptions', () => {
    const launchApp = vi.fn().mockReturnValueOnce('{"status":"success"}')
      .mockReturnValueOnce('{"status":"unavailable","code":"PACKAGE_NOT_FOUND"}')
      .mockImplementationOnce(() => { throw new Error('OEM failure'); })
      .mockReturnValueOnce(undefined);
    vi.stubGlobal('MoonDriveBridge', { launchApp });
    expect(launchAndroidApp('com.music').status).toBe('success');
    expect(launchAndroidApp('com.missing')).toMatchObject({ status: 'unavailable', code: 'PACKAGE_NOT_FOUND' });
    expect(launchAndroidApp('com.oem')).toMatchObject({ status: 'error', code: 'LAUNCH_ERROR' });
    expect(launchAndroidApp('com.legacy')).toMatchObject({ status: 'success', pending: true });
    expect(launchApp).toHaveBeenCalledWith('com.music');
  });
  it('returns unavailable rather than pretending to launch in a browser', () => {
    expect(launchAndroidApp('com.music')).toMatchObject({ status: 'unavailable', code: 'BRIDGE_UNAVAILABLE' });
  });
});
