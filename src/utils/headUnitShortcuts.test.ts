import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HEAD_UNIT_SHORTCUTS,
  resolveHeadUnitShortcut,
} from './headUnitShortcuts';
import type { InstalledAndroidApp } from '../types/nativeBridge';

const SAMPLE_APPS: InstalledAndroidApp[] = [
  { packageName: 'com.zjinnova.zlink', label: 'ZLink5', category: 'other' },
  { packageName: 'com.car.dvr', label: 'USB DVR', category: 'other' },
  { packageName: 'com.fyt.avm', label: '360 Panorama', category: 'other' },
  { packageName: 'com.custom.camera', label: 'My Camera', category: 'other' },
];

describe('headUnitShortcuts', () => {
  it('auto-detects known packages for CarPlay, Android Auto, DVR, and 360 camera', () => {
    expect(resolveHeadUnitShortcut('carplay', SAMPLE_APPS, DEFAULT_HEAD_UNIT_SHORTCUTS)).toMatchObject({
      source: 'auto',
      resolvedPkg: 'com.zjinnova.zlink',
    });
    expect(resolveHeadUnitShortcut('android_auto', SAMPLE_APPS, DEFAULT_HEAD_UNIT_SHORTCUTS)).toMatchObject({
      source: 'auto',
      resolvedPkg: 'com.zjinnova.zlink',
    });
    expect(resolveHeadUnitShortcut('dvr', SAMPLE_APPS, DEFAULT_HEAD_UNIT_SHORTCUTS)).toMatchObject({
      source: 'auto',
      resolvedPkg: 'com.car.dvr',
    });
    expect(resolveHeadUnitShortcut('cam360', SAMPLE_APPS, DEFAULT_HEAD_UNIT_SHORTCUTS)).toMatchObject({
      source: 'auto',
      resolvedPkg: 'com.fyt.avm',
    });
  });

  it('prefers manually configured package over auto-detection', () => {
    const res = resolveHeadUnitShortcut('cam360', SAMPLE_APPS, {
      ...DEFAULT_HEAD_UNIT_SHORTCUTS,
      cam360: { packageName: 'com.custom.camera', label: 'My Camera' },
    });
    expect(res.source).toBe('manual');
    expect(res.resolvedPkg).toBe('com.custom.camera');
    expect(res.matchedApp?.label).toBe('My Camera');
  });

  it('does not mistake ordinary camera, voice recorder or unrelated apps for vehicle modules', () => {
    const unrelated: InstalledAndroidApp[] = [
      { packageName: 'com.android.camera', label: 'Камера' },
      { packageName: 'com.sound.recorder', label: 'Диктофон' },
      { packageName: 'com.church.app', label: 'Church' },
    ];
    expect(resolveHeadUnitShortcut('cam360', unrelated).resolvedPkg).toBeNull();
    expect(resolveHeadUnitShortcut('dvr', unrelated).resolvedPkg).toBeNull();
    expect(resolveHeadUnitShortcut('android_auto', unrelated).resolvedPkg).toBeNull();
    expect(resolveHeadUnitShortcut('cam360', [{ packageName: 'com.oem.avm', label: '360 Camera' }]).resolvedPkg).toBe('com.oem.avm');
  });

  it('returns source=none when nothing matches', () => {
    const res = resolveHeadUnitShortcut('dvr', [], DEFAULT_HEAD_UNIT_SHORTCUTS);
    expect(res.source).toBe('none');
    expect(res.resolvedPkg).toBeNull();
  });
});
