import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { computeEffectiveBrightness } from './useAutoNightMode';
import { sanitizeLauncherSettings } from '../utils/validation';

describe('ILL headlights & head-unit settings behavior', () => {
  it('dims brightness immediately when nightOnHeadlights and headlightsOn are true', () => {
    const noon = new Date('2026-06-15T12:00:00');
    const dayResult = computeEffectiveBrightness(
      80,
      { ...DEFAULT_SETTINGS.themeSettings, autoBrightness: true, nightOnHeadlights: true },
      noon,
      500,
      false,
    );
    expect(dayResult.stage).toBe('day');
    expect(dayResult.brightness).toBe(80);

    const illNightResult = computeEffectiveBrightness(
      80,
      { ...DEFAULT_SETTINGS.themeSettings, autoBrightness: true, nightOnHeadlights: true },
      noon,
      500,
      true,
    );
    expect(illNightResult.stage).toBe('night');
    expect(illNightResult.brightness).toBe(36);

    const illDisabledResult = computeEffectiveBrightness(
      80,
      { ...DEFAULT_SETTINGS.themeSettings, autoBrightness: true, nightOnHeadlights: false },
      noon,
      500,
      true,
    );
    expect(illDisabledResult.stage).toBe('day');
    expect(illDisabledResult.brightness).toBe(80);
  });

  it('sanitizes obdWifiAddress, nightOnHeadlights, and autoFetchCovers cleanly', () => {
    const sanitized = sanitizeLauncherSettings(
      {
        obdWifiAddress: '  192.168.1.50:35000  ',
        themeSettings: {
          ...DEFAULT_SETTINGS.themeSettings,
          nightOnHeadlights: false,
        },
        mediaSettings: {
          ...DEFAULT_SETTINGS.mediaSettings,
          autoFetchCovers: false,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(sanitized.obdWifiAddress).toBe('192.168.1.50:35000');
    expect(sanitized.themeSettings.nightOnHeadlights).toBe(false);
    expect(sanitized.mediaSettings.autoFetchCovers).toBe(false);

    const fallback = sanitizeLauncherSettings(
      {
        obdWifiAddress: '   ',
      },
      DEFAULT_SETTINGS,
    );
    expect(fallback.obdWifiAddress).toBe('192.168.0.10:35000');
    expect(fallback.themeSettings.nightOnHeadlights).toBe(true);
    expect(fallback.mediaSettings.autoFetchCovers).toBe(true);
  });
});
