import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import {
  computeEffectiveBrightness,
  getLuxHysteresisExitThreshold,
  resolveLuxNightState,
} from './useAutoNightMode';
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

  it('applies lux hysteresis to avoid theme flicker near threshold', () => {
    // 120 lux threshold -> exit threshold is 120 + max(15, round(120 * 0.15)) = 138 lux
    expect(getLuxHysteresisExitThreshold(120)).toBe(138);
    // Low threshold enforces at least +15 lux deadband
    expect(getLuxHysteresisExitThreshold(40)).toBe(55);

    // Initial daylight above threshold stays light
    expect(resolveLuxNightState(125, 120, null)).toBe(false);
    expect(resolveLuxNightState(120, 120, false)).toBe(false);

    // Dropping below threshold enters dark mode
    expect(resolveLuxNightState(119, 120, false)).toBe(true);

    // Slight upward fluctuation inside deadband [120..137] stays dark
    expect(resolveLuxNightState(120, 120, true)).toBe(true);
    expect(resolveLuxNightState(137, 120, true)).toBe(true);

    // Crossing exit threshold returns to daylight mode
    expect(resolveLuxNightState(138, 120, true)).toBe(false);
    expect(resolveLuxNightState(220, 120, true)).toBe(false);
  });

  it('keeps auto-brightness synchronized when darkByLuxOverride stays dark inside hysteresis band', () => {
    const noon = new Date('2026-06-15T12:00:00');
    const settings = {
      ...DEFAULT_SETTINGS.themeSettings,
      autoBrightness: true,
      luxThreshold: 120,
      nightOnHeadlights: true,
    };

    const dimmedInDeadband = computeEffectiveBrightness(80, settings, noon, 128, false, true);
    expect(dimmedInDeadband.stage).toBe('lux-dark');
    expect(dimmedInDeadband.brightness).toBe(36);

    const brightAfterExit = computeEffectiveBrightness(80, settings, noon, 140, false, false);
    expect(brightAfterExit.stage).toBe('day');
    expect(brightAfterExit.brightness).toBe(80);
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

  it('disables backdrop blur and looping animations when eco/reduce-motion mode is enabled', async () => {
    const fs = await import('node:fs');
    const css = fs.readFileSync('src/index.css', 'utf8');
    expect(css).toContain('--md-card-blur: none;');
    expect(css).toContain('--md-chrome-blur: none;');
    expect(css).toContain('backdrop-filter: none !important;');
    expect(css).toContain('will-change: auto !important;');
    expect(css).toContain('.reduce-motion .vinyl-spinning');
  });
});
