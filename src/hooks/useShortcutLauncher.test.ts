// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useShortcutLauncher } from './useShortcutLauncher';
import { setLanguage } from '../utils/i18n';

beforeEach(async () => { await setLanguage('ru'); });
afterEach(() => vi.unstubAllGlobals());

describe('launcher feedback and recent apps', () => {
  it('records only confirmed launches, handles native failure and clears history', () => {
    const launchApp = vi.fn()
      .mockReturnValueOnce('{"status":"success"}')
      .mockReturnValueOnce('{"status":"unavailable","code":"PACKAGE_NOT_FOUND"}')
      .mockReturnValueOnce(undefined);
    vi.stubGlobal('MoonDriveBridge', { launchApp });
    const { result } = renderHook(() => useShortcutLauncher({
      androidApps: [{ packageName: 'com.music', label: 'Music' }],
    }));
    act(() => result.current.handleLaunchAndroidApp('com.music'));
    expect(result.current.recentApps).toEqual(['com.music']);
    act(() => result.current.handleLaunchAndroidApp('com.missing'));
    expect(result.current.shortcutToast?.sub).toBe('Приложение не установлено');
    expect(result.current.recentApps).toEqual(['com.music']);
    act(() => result.current.handleLaunchAndroidApp('com.legacy'));
    expect(result.current.recentApps).toEqual(['com.music']);
    act(() => result.current.clearRecentApps());
    expect(result.current.recentApps).toEqual([]);
  });
});
