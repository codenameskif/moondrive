import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { sanitizeLauncherSettings } from './validation';

describe('sanitizeLauncherSettings', () => {
  it('falls back to defaults when input is empty or contains invalid values', () => {
    const result = sanitizeLauncherSettings({}, DEFAULT_SETTINGS);
    expect(result.systemSettings.language).toBe(DEFAULT_SETTINGS.systemSettings.language);
    expect(result.vehicleSettings.speedUnit).toBe(DEFAULT_SETTINGS.vehicleSettings.speedUnit);
    expect(result.vehicleSettings.distanceUnit).toBe(DEFAULT_SETTINGS.vehicleSettings.distanceUnit);
    expect(result.launcherLayout.dockMaxApps).toBe(DEFAULT_SETTINGS.launcherLayout.dockMaxApps);
  });

  it('clamps numeric fields and rejects unknown enum values safely', () => {
    const result = sanitizeLauncherSettings(
      {
        audioSettings: {
          ...DEFAULT_SETTINGS.audioSettings,
          eqBands: [99, -99, 5, 0, 12],
        },
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          dockMaxApps: 99,
        },
        systemSettings: {
          ...DEFAULT_SETTINGS.systemSettings,
          language: 'zz' as typeof DEFAULT_SETTINGS.systemSettings.language,
        },
        vehicleSettings: {
          ...DEFAULT_SETTINGS.vehicleSettings,
          speedUnit: 'knots' as typeof DEFAULT_SETTINGS.vehicleSettings.speedUnit,
          distanceUnit: 'parsecs' as typeof DEFAULT_SETTINGS.vehicleSettings.distanceUnit,
        },
      },
      DEFAULT_SETTINGS,
    );

    expect(result.audioSettings.eqBands).toEqual([12, -12, 5, 0, 12]);
    expect(result.launcherLayout.dockMaxApps).toBe(10);
    expect(result.systemSettings.language).toBe(DEFAULT_SETTINGS.systemSettings.language);
    expect(result.vehicleSettings.speedUnit).toBe(DEFAULT_SETTINGS.vehicleSettings.speedUnit);
    expect(result.vehicleSettings.distanceUnit).toBe(DEFAULT_SETTINGS.vehicleSettings.distanceUnit);
  });

  it('preserves valid user settings across language, driverName, and units', () => {
    const result = sanitizeLauncherSettings(
      {
        driverName: 'Driver',
        vehicleName: 'Camry',
        systemSettings: {
          ...DEFAULT_SETTINGS.systemSettings,
          language: 'en',
        },
        vehicleSettings: {
          ...DEFAULT_SETTINGS.vehicleSettings,
          speedUnit: 'mph',
          distanceUnit: 'mi',
        },
      },
      DEFAULT_SETTINGS,
    );

    expect(result.driverName).toBe('Driver');
    expect(result.vehicleName).toBe('Camry');
    expect(result.systemSettings.language).toBe('en');
    expect(result.vehicleSettings.speedUnit).toBe('mph');
    expect(result.vehicleSettings.distanceUnit).toBe('mi');
  });

  it('sanitizes nested maintenanceSettings and safetySettings safely', () => {
    const result = sanitizeLauncherSettings(
      {
        maintenanceSettings: {
          ...DEFAULT_SETTINGS.maintenanceSettings,
          currentOdoKm: -500,
          oilIntervalKm: 10,
          tireType: 'flying' as typeof DEFAULT_SETTINGS.maintenanceSettings.tireType,
        },
        safetySettings: {
          ...DEFAULT_SETTINGS.safetySettings,
          speedLimitKmh: 9999,
          fatigueIntervalMinutes: 999 as typeof DEFAULT_SETTINGS.safetySettings.fatigueIntervalMinutes,
        },
      },
      DEFAULT_SETTINGS,
    );

    expect(result.maintenanceSettings.currentOdoKm).toBeGreaterThanOrEqual(0);
    expect(result.maintenanceSettings.oilIntervalKm).toBeGreaterThanOrEqual(100);
    expect(['winter', 'summer']).toContain(result.maintenanceSettings.tireType);
    expect(Number.isFinite(result.safetySettings.speedLimitKmh)).toBe(true);
  });
});

describe('interface theme migration', () => {
  it.each(['vision', 'signature', 'obsidian'] as const)('preserves %s without altering background or schedule', (theme) => {
    const settings = { ...DEFAULT_SETTINGS, themeSettings: {
      ...DEFAULT_SETTINGS.themeSettings, interfaceTheme: theme, backgroundStyle: 'kitsune' as const, mode: 'auto-time' as const
    }};
    const result = sanitizeLauncherSettings(settings, DEFAULT_SETTINGS);
    expect(result.themeSettings).toMatchObject({interfaceTheme:theme, backgroundStyle:'kitsune', mode:'auto-time'});
    expect(result.launcherLayout).toEqual(DEFAULT_SETTINGS.launcherLayout);
  });
  it('falls back to Vision for old or corrupted profiles', () => {
    for (const interfaceTheme of [undefined, 'unknown', 42]) {
      const settings = { ...DEFAULT_SETTINGS, themeSettings: {
        ...DEFAULT_SETTINGS.themeSettings, interfaceTheme: interfaceTheme as typeof DEFAULT_SETTINGS.themeSettings.interfaceTheme
      }};
      expect(sanitizeLauncherSettings(settings, DEFAULT_SETTINGS).themeSettings.interfaceTheme).toBe('vision');
    }
  });
});
