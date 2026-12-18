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
import { sanitizeLauncherSettings } from './validation';

describe('Settings 5-tab grouping & backwards-compatible routing', () => {
  it('maps every SettingsCategory into its simplified 5-tab group', () => {
    const expected: Record<SettingsCategory, string> = {
      view: 'view',
      bar: 'view',
      wx: 'wx',
      media: 'wx',
      maint: 'maint',
      kit: 'maint',
      safe: 'maint',
      system: 'system',
      apk: 'apk',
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
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(custom.mediaSettings.autoPauseOnSleep).toBe(false);
    expect(custom.mediaSettings.autoResumeOnWake).toBe(true);
    expect(custom.systemSettings.obdAutoReconnect).toBe(false);
    expect(custom.systemSettings.tpmsAutoReconnect).toBe(false);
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
