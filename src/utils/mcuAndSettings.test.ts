import { describe, expect, it } from 'vitest';
import { shouldAutoOpenFirstRunWizard } from '../components/modals/FirstRunSetupModal';
import {
  resolveSettingsTopTab,
  type SettingsCategory,
} from '../components/views/SettingsView';
import {
  DEFAULT_SETTINGS,
  INITIAL_CAN_STATUS,
  INITIAL_TPMS_STATUS,
} from '../data/defaults';
import { parseBridgeOperationResult, parseBridgePayload } from './nativeBridge';
import {
  evaluateMaintenanceMileageReminders,
  markMaintenanceMileageDone,
} from './maintenance';
import { sanitizeLauncherSettings } from './validation';

describe('Settings 9-tab top-level routing', () => {
  it('maps every SettingsCategory into its separate top-level tab or grouped car/safety tab', () => {
    const expected: Record<SettingsCategory, string> = {
      view: 'view',
      bar: 'bar',
      wx: 'wx',
      media: 'media',
      gestures: 'gestures',
      automation: 'automation',
      maint: 'maint',
      kit: 'maint',
      safe: 'maint',
      system: 'system',
      connections: 'connections',
      backup: 'backup',
      apk: 'apk',
      about: 'about',
    };

    for (const [cat, topTab] of Object.entries(expected) as [SettingsCategory, string][]) {
      expect(resolveSettingsTopTab(cat)).toBe(topTab);
    }
  });
});

describe('FirstRunSetupModal driving safety gating', () => {
  it('auto-opens only on native Android when parked and not yet completed', () => {
    expect(
      shouldAutoOpenFirstRunWizard({
        isNativeAndroid: true,
        alreadyDone: false,
        drivingScreenMode: 'closed',
        liveSpeedKmh: 0,
        updateModalOpen: false,
      }),
    ).toBe(true);

    expect(
      shouldAutoOpenFirstRunWizard({
        isNativeAndroid: true,
        alreadyDone: false,
        drivingScreenMode: 'closed',
        liveSpeedKmh: null,
        updateModalOpen: false,
      }),
    ).toBe(true);

    // Blocked on web preview
    expect(
      shouldAutoOpenFirstRunWizard({
        isNativeAndroid: false,
        alreadyDone: false,
        drivingScreenMode: 'closed',
        liveSpeedKmh: 0,
        updateModalOpen: false,
      }),
    ).toBe(false);

    // Blocked once completed
    expect(
      shouldAutoOpenFirstRunWizard({
        isNativeAndroid: true,
        alreadyDone: true,
        drivingScreenMode: 'closed',
        liveSpeedKmh: 0,
        updateModalOpen: false,
      }),
    ).toBe(false);

    // Blocked while driving (> 5 km/h or driving screen active)
    expect(
      shouldAutoOpenFirstRunWizard({
        isNativeAndroid: true,
        alreadyDone: false,
        drivingScreenMode: 'closed',
        liveSpeedKmh: 18,
        updateModalOpen: false,
      }),
    ).toBe(false);

    expect(
      shouldAutoOpenFirstRunWizard({
        isNativeAndroid: true,
        alreadyDone: false,
        drivingScreenMode: 'auto',
        liveSpeedKmh: 0,
        updateModalOpen: false,
      }),
    ).toBe(false);

    // Blocked when OTA update modal is open
    expect(
      shouldAutoOpenFirstRunWizard({
        isNativeAndroid: true,
        alreadyDone: false,
        drivingScreenMode: 'closed',
        liveSpeedKmh: 0,
        updateModalOpen: true,
      }),
    ).toBe(false);
  });
});

describe('MCU sleep/wake media & OBD/TPMS auto-reconnect defaults and validation', () => {
  it('provides safe defaults and preserves explicit boolean overrides', () => {
    const fallback = sanitizeLauncherSettings({}, DEFAULT_SETTINGS);
    expect(fallback.mediaSettings.autoPauseOnSleep).toBe(true);
    expect(fallback.mediaSettings.autoResumeOnWake).toBe(false);
    expect(fallback.systemSettings.obdAutoReconnect).toBe(true);
    expect(fallback.systemSettings.tpmsAutoReconnect).toBe(true);
    expect(fallback.systemSettings.touchSoundsEnabled).toBe(true);
    expect(fallback.systemSettings.touchSoundStyle).toBe('ios');

    const custom = sanitizeLauncherSettings(
      {
        ...DEFAULT_SETTINGS,
        mediaSettings: {
          ...DEFAULT_SETTINGS.mediaSettings,
          autoPauseOnSleep: false,
          autoResumeOnWake: true,
        },
        systemSettings: {
          ...DEFAULT_SETTINGS.systemSettings,
          obdAutoReconnect: false,
          tpmsAutoReconnect: false,
          touchSoundsEnabled: false,
          touchSoundStyle: 'wood',
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(custom.mediaSettings.autoPauseOnSleep).toBe(false);
    expect(custom.mediaSettings.autoResumeOnWake).toBe(true);
    expect(custom.systemSettings.obdAutoReconnect).toBe(false);
    expect(custom.systemSettings.tpmsAutoReconnect).toBe(false);
    expect(custom.systemSettings.touchSoundsEnabled).toBe(false);
    expect(custom.systemSettings.touchSoundStyle).toBe('wood');

    const invalidStyle = sanitizeLauncherSettings(
      {
        ...DEFAULT_SETTINGS,
        systemSettings: {
          ...DEFAULT_SETTINGS.systemSettings,
          touchSoundStyle: 'laser' as never,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(invalidStyle.systemSettings.touchSoundStyle).toBe('ios');
  });

  it('initializes CAN/OBD and TPMS statuses with auto-reconnect ready', () => {
    expect(INITIAL_CAN_STATUS).toMatchObject({
      connected: false,
      reconnecting: false,
      reconnectAttempt: 0,
      autoReconnect: true,
      lastAddress: null,
    });
    expect(INITIAL_TPMS_STATUS).toMatchObject({
      connected: false,
      reconnecting: false,
      reconnectAttempt: 0,
      autoReconnect: true,
      lastAddress: null,
    });
  });

  it('parses native MCU and bridge operation payloads safely', () => {
    const mcu = parseBridgePayload<{
      platformVendor?: string;
      sleepState?: string;
      reverseGear?: boolean;
      mtcDetected?: boolean;
    }>(
      JSON.stringify({
        platformVendor: 'mtc',
        sleepState: 'sleeping',
        reverseGear: true,
        mtcDetected: true,
      }),
    );
    expect(mcu).toEqual({
      platformVendor: 'mtc',
      sleepState: 'sleeping',
      reverseGear: true,
      mtcDetected: true,
    });

    const op = parseBridgeOperationResult(
      JSON.stringify({ status: 'changed', operation: 'setObdAutoReconnect', enabled: true }),
    );
    expect(op).toMatchObject({
      status: 'success',
      operation: 'setObdAutoReconnect',
      enabled: true,
    });
  });
});

describe('Automatic mileage maintenance reminders & settings sanitization', () => {
  it('sanitizes autoSyncOdometer defaults and overrides', () => {
    const defaults = sanitizeLauncherSettings({}, DEFAULT_SETTINGS);
    expect(defaults.maintenanceSettings.autoSyncOdometer).toBe(false);
    expect(defaults.launcherLayout.homeWidgetStyle).toBe('compact');

    const enabled = sanitizeLauncherSettings(
      {
        ...DEFAULT_SETTINGS,
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          homeWidgetStyle: 'expanded',
        },
        maintenanceSettings: {
          ...DEFAULT_SETTINGS.maintenanceSettings,
          autoSyncOdometer: true,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(enabled.maintenanceSettings.autoSyncOdometer).toBe(true);
    expect(enabled.launcherLayout.homeWidgetStyle).toBe('expanded');

    const invalidStyle = sanitizeLauncherSettings(
      {
        ...DEFAULT_SETTINGS,
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          homeWidgetStyle: 'invalid' as never,
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(invalidStyle.launcherLayout.homeWidgetStyle).toBe('compact');
  });

  it('evaluates mileage reminders sorted by urgency and marks them done cleanly', () => {
    const maint = {
      ...DEFAULT_SETTINGS.maintenanceSettings,
      currentOdoKm: 132500,
      oilLastOdoKm: 124000,
      oilIntervalKm: 8000, // due 132000 -> -500 (crit)
      serviceLastOdoKm: 120000,
      serviceIntervalKm: 13000, // due 133000 -> +500 (warn)
      customItems: [
        {
          id: 'c-filters',
          title: 'Фильтры салона',
          mode: 'mileage' as const,
          intervalKm: 10000,
          intervalDays: 365,
          lastOdoKm: 130000, // due 140000 -> +7500 (ok)
          lastDateIso: '2026-01-01',
        },
      ],
    };

    const items = evaluateMaintenanceMileageReminders({
      odoKm: maint.currentOdoKm,
      maintenanceSettings: maint,
      language: 'ru',
    });

    expect(items.map((x) => x.id)).toEqual(['oil', 'service', 'custom-c-filters']);
    expect(items[0].level).toBe('crit');
    expect(items[0].remainingKm).toBe(-500);
    expect(items[1].level).toBe('warn');
    expect(items[1].remainingKm).toBe(500);
    expect(items[2].level).toBe('ok');

    const updated = markMaintenanceMileageDone(
      maint,
      { kind: 'oil' },
      132500,
      new Date('2026-05-10T10:00:00Z'),
    );
    expect(updated.oilLastOdoKm).toBe(132500);
    expect(updated.log[0]).toMatchObject({
      odoKm: 132500,
      dateIso: '2026-05-10',
    });
  });
});
