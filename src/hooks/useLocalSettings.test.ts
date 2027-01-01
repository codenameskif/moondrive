// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { LauncherSettings } from '../types/launcher';
import { parseBackupPayload, buildBackupPayload } from '../utils/backup';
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
  it('preserves Taxi widgets, sizes, metrics, custom desktops and banner on upgrade without flags', () => {
    const custom: LauncherSettings = {
      ...DEFAULT_SETTINGS,
      launcherLayout: {
        ...DEFAULT_SETTINGS.launcherLayout,
        homePreset: 'three-columns',
        homeWidgets: ['media', 'clock_weather', 'map', 'weather'],
        widgetSizes: {...DEFAULT_SETTINGS.launcherLayout.widgetSizes, clock_weather: 'column', map: 'compact'},
        taxiBannerText: 'Тестовое такси',
        vehicleWidgetMetrics: ['range', 'cabinTemp', 'coolant', 'voltage'],
      },
      themeSettings: {...DEFAULT_SETTINGS.themeSettings, backgroundStyle: 'kitsune'},
      cockpitSettings: {
        ...DEFAULT_SETTINGS.cockpitSettings,
        desktops: [...DEFAULT_SETTINGS.cockpitSettings.desktops, {
          id: 'custom-drive', name: 'Drive', style: 'compact', background: 'crane',
          placements: [{widget:'map', x:0, y:0, w:2, h:2}],
          quickActions:['navi','connectivity'],
          vehicleWidgetMetrics: ['range', 'fuelLiters', 'cabinTemp', 'voltage'],
        }],
        activeDesktopId: 'custom-drive',
      },
      systemSettings: {...DEFAULT_SETTINGS.systemSettings, autoBackup: false},
    };
    localStorage.setItem('moondrive_launcher_profile_v1', JSON.stringify(custom));
    const first = renderHook(useLocalSettings);
    const expectPreserved = (settings: LauncherSettings) => {
      expect(settings.launcherLayout.homeWidgets).toEqual(custom.launcherLayout.homeWidgets);
      expect(settings.launcherLayout.widgetSizes.clock_weather).toBe('column');
      expect(settings.launcherLayout.vehicleWidgetMetrics).toEqual(custom.launcherLayout.vehicleWidgetMetrics);
      expect(settings.launcherLayout.taxiBannerText).toBe('Тестовое такси');
      expect(settings.launcherLayout.homePreset).toBe('three-columns');
      expect(settings.cockpitSettings.activeDesktopId).toBe('custom-drive');
      expect(settings.cockpitSettings.desktops.find(d => d.id === 'custom-drive')).toMatchObject({
        background:'crane', vehicleWidgetMetrics:['range','fuelLiters','cabinTemp','voltage'],
        placements:[{widget:'map', x:0, y:0, w:2, h:2}],
      });
      expect(settings.themeSettings.backgroundStyle).toBe('kitsune');
    };
    expectPreserved(first.result.current.settings);
    first.unmount();
    const second = renderHook(useLocalSettings);
    expectPreserved(second.result.current.settings);
    second.unmount();
    // Raw legacy v1 and current v2 backup formats both keep the user's choices.
    for (const payload of [custom, buildBackupPayload(custom)]) {
      const parsed = parseBackupPayload(JSON.stringify(payload));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expectPreserved(parsed.settings);
    }
  });

  it('keeps the new original 1.6 defaults for a fresh install', () => {
    const { result } = renderHook(useLocalSettings);
    expect(result.current.settings.launcherLayout.homeWidgets).toEqual(['media','engine_warmup','speed_trip']);
  });

  it('resets hazardous saved portrait preset while preserving the user desktop',()=>{
    const custom={...DEFAULT_SETTINGS,launcherLayout:{...DEFAULT_SETTINGS.launcherLayout,resolutionPreset:'1080x1920'},cockpitSettings:{...DEFAULT_SETTINGS.cockpitSettings,activeDesktopId:'classic'}};
    localStorage.setItem('moondrive_launcher_profile_v1',JSON.stringify(custom));
    const {result}=renderHook(useLocalSettings);
    expect(result.current.settings.launcherLayout.resolutionPreset).toBe('auto');
    expect(result.current.settings.cockpitSettings.activeDesktopId).toBe('classic');
  });
});

it('does not restore an already-persisted stale profile on pagehide before reload', () => {
  const key = 'moondrive_launcher_profile_v1';
  const original = {...DEFAULT_SETTINGS, systemSettings:{...DEFAULT_SETTINGS.systemSettings,autoBackup:false}};
  localStorage.setItem(key, JSON.stringify(original));
  const oldPage = renderHook(useLocalSettings);
  const imported = {...original, vehicleName:'Imported car', safetySettings:{...original.safetySettings,autoDrivingMode:false}};
  localStorage.setItem(key,JSON.stringify(imported));
  window.dispatchEvent(new Event('pagehide'));
  expect(JSON.parse(localStorage.getItem(key)!).vehicleName).toBe('Imported car');
  oldPage.unmount();
  const newPage = renderHook(useLocalSettings);
  expect(newPage.result.current.settings.vehicleName).toBe('Imported car');
  expect(newPage.result.current.settings.safetySettings.autoDrivingMode).toBe(false);
  newPage.unmount();
});

describe('2.4.0 appearance rollback', () => {
  it.each(['signature', 'obsidian'])('ignores obsolete style %s and keeps the user profile', (oldTheme) => {
    localStorage.clear();
    const custom = {
      ...DEFAULT_SETTINGS,
      driverName: 'Driver',
      themeSettings: {
        ...DEFAULT_SETTINGS.themeSettings, interfaceTheme: oldTheme,
        backgroundStyle: 'kitsune', mode: 'dark', accentColor: 'nothing-red', dockPosition: 'bottom',
      },
      launcherLayout: {
        ...DEFAULT_SETTINGS.launcherLayout, homeWidgets: ['media', 'parking', 'apps'],
      },
      maintenanceSettings: {...DEFAULT_SETTINGS.maintenanceSettings, currency: 'KZT'},
      systemSettings: {...DEFAULT_SETTINGS.systemSettings, autoBackup:false},
    };
    localStorage.setItem('moondrive_launcher_profile_v1', JSON.stringify(custom));
    const first = renderHook(useLocalSettings);
    const verify = (settings: LauncherSettings) => {
      expect(settings.themeSettings).not.toHaveProperty('interfaceTheme');
      expect(settings.themeSettings).toMatchObject({
        backgroundStyle: 'kitsune', mode: 'dark', accentColor: 'nothing-red', dockPosition: 'bottom',
      });
      expect(settings.driverName).toBe('Driver');
      expect(settings.launcherLayout.homeWidgets).toEqual(['media', 'parking', 'apps']);
      expect(settings.maintenanceSettings.currency).toBe('KZT');
    };
    verify(first.result.current.settings);
    first.unmount();
    const reopened = renderHook(useLocalSettings);
    verify(reopened.result.current.settings);
    reopened.unmount();
    const parsed = parseBackupPayload(JSON.stringify(custom));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) verify(parsed.settings);
  });
});

describe('initial brightness', () => {
  it('starts without a dim layer on a fresh software-only display', () => {
    const { result, unmount } = renderHook(useLocalSettings);
    expect(result.current.settings.audioSettings.brightness).toBe(100);
    unmount();
  });
  it.each([17, 70, 96])('preserves a saved brightness of %i', brightness => {
    localStorage.setItem('moondrive_launcher_profile_v1', JSON.stringify({
      ...DEFAULT_SETTINGS, audioSettings: { ...DEFAULT_SETTINGS.audioSettings, brightness },
    }));
    const { result, unmount } = renderHook(useLocalSettings);
    expect(result.current.settings.audioSettings.brightness).toBe(brightness);
    unmount();
  });
  it('lets a native window handle brightness without forcing maximum brightness', () => {
    const prev = window.MoonDriveBridge;
    try {
      Object.defineProperty(window, 'MoonDriveBridge', { configurable: true, writable: true,
        value: { setBrightness: () => '{}' } });
      const { result, unmount } = renderHook(useLocalSettings);
      expect(result.current.settings.audioSettings.brightness).toBe(DEFAULT_SETTINGS.audioSettings.brightness);
      unmount();
    } finally {
      window.MoonDriveBridge = prev;
    }
  });
});
