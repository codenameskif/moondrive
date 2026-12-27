// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { useLocalSettings } from './useLocalSettings';

afterEach(() => localStorage.clear());

describe('legacy profile migration', () => {
  it('preserves an existing profile even if migration flags are missing', () => {
    localStorage.clear();
    const custom = {
      ...DEFAULT_SETTINGS,
      launcherLayout: {
        ...DEFAULT_SETTINGS.launcherLayout,
        dockApps: ['media', 'apps'],
        homeWidgets: ['clock', 'media'],
        showHomeCompass: false,
        showHomeTpms: false,
      },
      themeSettings: { ...DEFAULT_SETTINGS.themeSettings, accentColor: 'nothing-red' },
      maintenanceSettings: { ...DEFAULT_SETTINGS.maintenanceSettings, tireCountry: 'ru', currency: 'RUB' },
      systemSettings: { ...DEFAULT_SETTINGS.systemSettings, autoBackup: false },
    };
    localStorage.setItem('moondrive_launcher_profile_v1', JSON.stringify(custom));
    const { result } = renderHook(useLocalSettings);
    expect(result.current.settings.launcherLayout.dockApps).toEqual(['media', 'apps']);
    expect(result.current.settings.launcherLayout.homeWidgets).toEqual(['clock', 'media']);
    expect(result.current.settings.launcherLayout.showHomeCompass).toBe(false);
    expect(result.current.settings.launcherLayout.showHomeTpms).toBe(false);
    expect(result.current.settings.themeSettings.accentColor).toBe('nothing-red');
    expect(result.current.settings.maintenanceSettings.currency).toBe('RUB');
    expect(localStorage.getItem('moondrive_home_preset_v1')).toBe('1');
  });
  it('resets hazardous saved portrait preset while preserving the user desktop',()=>{
    const custom={...DEFAULT_SETTINGS,launcherLayout:{...DEFAULT_SETTINGS.launcherLayout,resolutionPreset:'1080x1920'},cockpitSettings:{...DEFAULT_SETTINGS.cockpitSettings,activeDesktopId:'classic'}};
    localStorage.setItem('moondrive_launcher_profile_v1',JSON.stringify(custom));
    const {result}=renderHook(useLocalSettings);
    expect(result.current.settings.launcherLayout.resolutionPreset).toBe('auto');
    expect(result.current.settings.cockpitSettings.activeDesktopId).toBe('classic');
  });
});
