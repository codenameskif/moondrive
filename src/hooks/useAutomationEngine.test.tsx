// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import type { AutomationSettings, LauncherSettings } from '../types/launcher';
import { setLanguage } from '../utils/i18n';
import { useAutomationEngine, type AutomationSensorSnapshot } from './useAutomationEngine';

function cloneSettings(): LauncherSettings {
  return structuredClone(DEFAULT_SETTINGS);
}

describe('useAutomationEngine', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    delete document.documentElement.dataset.driveFocus;
  });

  it('fires on edge transition (BT connect) without firing on initial mount', () => {
    let profile = cloneSettings();
    const updateProfile = vi.fn((updater: (p: LauncherSettings) => LauncherSettings) => {
      profile = updater(profile);
    });
    const onTogglePlay = vi.fn();
    const onNavigateScreen = vi.fn();

    const automationSettings: AutomationSettings = {
      enabled: true,
      rules: [
        {
          id: 'bt-play',
          name: 'Bluetooth → Музыка',
          enabled: true,
          trigger: 'bt_connected',
          actions: [{ type: 'play_media' }],
        },
      ],
    };

    const baseSensors: AutomationSensorSnapshot = {
      btConnected: false,
      headlightsOn: false,
      speedKmh: 0,
      isDark: false,
      obdConnected: false,
      wifiConnected: true,
      isPlaying: false,
    };

    const { rerender } = renderHook(
      ({ sensors }) =>
        useAutomationEngine({
          settings: automationSettings,
          sensors,
          updateProfile,
          onTogglePlay,
          onNavigateScreen,
        }),
      { initialProps: { sensors: baseSensors } },
    );

    expect(onTogglePlay).not.toHaveBeenCalled();

    // Connect BT -> triggers play_media
    rerender({ sensors: { ...baseSensors, btConnected: true } });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);

    // Staying connected does not re-trigger
    rerender({ sensors: { ...baseSensors, btConnected: true, isPlaying: true } });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('applies night theme and 25% brightness when headlights turn on', () => {
    let profile = cloneSettings();
    const updateProfile = vi.fn((updater: (p: LauncherSettings) => LauncherSettings) => {
      profile = updater(profile);
    });

    const automationSettings: AutomationSettings = {
      enabled: true,
      rules: [
        {
          id: 'hl-night',
          name: 'Фары → Ночь и 25% яркости',
          enabled: true,
          trigger: 'headlights_on',
          actions: [
            { type: 'set_theme_dark' },
            { type: 'set_brightness', value: 25 },
          ],
        },
      ],
    };

    const baseSensors: AutomationSensorSnapshot = {
      btConnected: false,
      headlightsOn: false,
      speedKmh: 0,
      isDark: false,
      obdConnected: false,
      wifiConnected: true,
      isPlaying: false,
    };

    const { rerender } = renderHook(
      ({ sensors }) =>
        useAutomationEngine({
          settings: automationSettings,
          sensors,
          updateProfile,
          onTogglePlay: vi.fn(),
          onNavigateScreen: vi.fn(),
        }),
      { initialProps: { sensors: baseSensors } },
    );

    rerender({ sensors: { ...baseSensors, headlightsOn: true } });
    expect(profile.themeSettings.mode).toBe('dark');
    expect(profile.themeSettings.autoBrightness).toBe(false);
    expect(profile.audioSettings.brightness).toBe(25);
  });

  it('activates driveFocus above speed threshold with hysteresis and releases when stopped', () => {
    const automationSettings: AutomationSettings = {
      enabled: true,
      rules: [
        {
          id: 'speed-focus',
          name: 'Скорость > 15 км/ч',
          enabled: true,
          trigger: 'speed_above',
          triggerValue: 15,
          actions: [{ type: 'dim_extras' }],
        },
      ],
    };

    const baseSensors: AutomationSensorSnapshot = {
      btConnected: false,
      headlightsOn: false,
      speedKmh: 0,
      isDark: false,
      obdConnected: false,
      wifiConnected: true,
      isPlaying: false,
    };

    const { result, rerender } = renderHook(
      ({ sensors }) =>
        useAutomationEngine({
          settings: automationSettings,
          sensors,
          updateProfile: vi.fn(),
          onTogglePlay: vi.fn(),
          onNavigateScreen: vi.fn(),
        }),
      { initialProps: { sensors: baseSensors } },
    );

    expect(result.current.driveFocusActive).toBe(false);

    rerender({ sensors: { ...baseSensors, speedKmh: 18 } });
    expect(result.current.driveFocusActive).toBe(true);
    expect(document.documentElement.dataset.driveFocus).toBe('true');

    // Inside hysteresis band (12 km/h > 10 km/h): stays active
    rerender({ sensors: { ...baseSensors, speedKmh: 12 } });
    expect(result.current.driveFocusActive).toBe(true);

    // Drops below hysteresis (<= 10 km/h): releases cleanly
    rerender({ sensors: { ...baseSensors, speedKmh: 8 } });
    expect(result.current.driveFocusActive).toBe(false);
    expect(document.documentElement.dataset.driveFocus).toBeUndefined();

    // Manual test trigger activates immediately
    act(() => {
      result.current.runRuleNow('speed-focus');
    });
    expect(result.current.driveFocusActive).toBe(true);
    expect(result.current.toast?.ruleName).toBe('Скорость > 15 км/ч');
  });
});
