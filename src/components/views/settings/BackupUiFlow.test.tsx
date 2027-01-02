// @vitest-environment jsdom
import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../data/defaults';
import type { LauncherSettings } from '../../../types/launcher';
import {
  BACKUP_EXTRA_KEYS,
  buildBackupPayload,
  saveAutoBackupSnapshot,
} from '../../../utils/backup';
import { setLanguage } from '../../../utils/i18n';
import { SettingsSecondaryTabs } from './SettingsSecondaryTabs';

function makeSecondaryTabsHarnessProps(
  settings: LauncherSettings,
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void,
): React.ComponentProps<typeof SettingsSecondaryTabs> {
  return {
    activeTab: 'backup',
    settings,
    network: {
      online: true,
      connectionType: 'wifi',
      effectiveType: '4g',
      downlinkMbps: 25,
    },
    canStatus: {
      connected: false,
      source: 'disconnected',
      protocol: null,
      adapterName: null,
      baudRate: null,
      dtcCount: null,
      dtcCodes: [],
      lastFrameAt: null,
      error: null,
    },
    obdEvents: [],
    savedBtDevices: [],
    androidPairedDevices: [],
    connectedBtDevices: [],
    capabilities: {
      canToggleWifi: true,
      canToggleHotspot: true,
      canToggleBluetooth: true,
      canToggleMobileData: true,
      canToggleAirplaneMode: false,
      canToggleGps: true,
      canSetVolume: true,
      canSetBrightness: false,
      canAccessBluetooth: true,
      canAccessLocation: true,
      canScanWifi: true,
      canRebootShutdown: false,
    },
    deviceFeatures: null,
    launcherStatus: null,
    systemEvents: [],
    anrTelemetry: null,
    onClearSystemEvents: vi.fn(),
    onClearAnrReports: vi.fn(),
    onRefreshSystemDiagnostics: vi.fn(),
    onRequestDefaultLauncher: vi.fn(() => ({ status: 'unavailable' as const })),
    permissionsState: null,
    permissionFeedback: null,
    onRecheckPermissions: vi.fn(() => null),
    onRequestPermission: vi.fn(() => ({ status: 'unavailable' as const })),
    onRequestAllRuntimePermissions: vi.fn(() => ({ status: 'unavailable' as const })),
    onOpenPermissionSettings: vi.fn(() => false),
    isNativeAndroid: false,
    headUnitPlatform: null,
    hardwareFeedback: null,
    onRefreshBluetooth: vi.fn(() => []),
    onConnectBtDevice: vi.fn(() => ({ status: 'unavailable' as const })),
    onSaveBtDevice: vi.fn(),
    onRemoveSavedBtDevice: vi.fn(),
    onToggleHardware: vi.fn(),
    onConnectSerialObd: vi.fn(),
    onConnectBleObd: vi.fn(),
    onConnectWifiObd: vi.fn(),
    onToggleDemoObd: vi.fn(),
    onOpenTelemetryModal: vi.fn(),
    onConnectWsCan: vi.fn(),
    onDisconnectCan: vi.fn(),
    onClearObdEvents: vi.fn(),
    onUpdateSettings,
    onResetDefaults: vi.fn(),
    onTestDrivingMode: vi.fn(),
  };
}

function StatefulBackupSettings({
  onSettingsChanged,
}: {
  onSettingsChanged?: (next: LauncherSettings) => void;
}) {
  const [settings, setSettings] = useState<LauncherSettings>(() => ({
    ...DEFAULT_SETTINGS,
    driverName: 'Skif',
    vehicleName: 'MoonCar',
  }));

  const handleUpdate = (updater: (prev: LauncherSettings) => LauncherSettings) => {
    setSettings((prev) => {
      const next = updater(prev);
      onSettingsChanged?.(next);
      return next;
    });
  };

  return <SettingsSecondaryTabs {...makeSecondaryTabsHarnessProps(settings, handleUpdate)} />;
}

describe('Settings backup import/export UI flow', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports full JSON backup and updates lastBackupAt timestamp', async () => {
    let capturedBlob: Blob | null = null;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
      capturedBlob = obj as Blob;
      return 'blob:moondrive-backup-test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const onSettingsChanged = vi.fn();
    render(<StatefulBackupSettings onSettingsChanged={onSettingsChanged} />);

    const full=screen.getByRole('checkbox',{name:/Полная копия/});
    expect(full).not.toBeChecked();
    fireEvent.click(full);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(full).not.toBeChecked();

    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlob).not.toBeNull();
    const exportedText = await capturedBlob!.text();
    const exportedJson = JSON.parse(exportedText);
    expect(exportedJson.format).toBe('moondrive-backup');
    expect(exportedJson.version).toBe(2);
    expect(exportedJson.settings.driverName).toBe('Skif');
    expect(exportedJson.settings.vehicleName).toBe('MoonCar');

    expect(onSettingsChanged).toHaveBeenCalled();
    const updated = onSettingsChanged.mock.calls.at(-1)?.[0] as LauncherSettings;
    expect(typeof updated.systemSettings.lastBackupAt).toBe('number');
    expect(screen.getByText(/Файл moondrive-backup-.* скачан/)).toBeInTheDocument();
  });

  it('imports JSON backup file and restores settings and extras', async () => {
    const onSettingsChanged = vi.fn();
    const { container } = render(<StatefulBackupSettings onSettingsChanged={onSettingsChanged} />);


    const backupBundle = buildBackupPayload(
      {
        ...DEFAULT_SETTINGS,
        driverName: 'Aida',
        vehicleName: 'Galaxy Cruiser',
      },
      {
        roadChecklistIds: ['fuel', 'tires'],
        fmPresets: [{ freq: '104.7', name: 'Autoradio' }],
        visualizerMode: 'orbit',
      },
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const backupFile = new File([JSON.stringify(backupBundle)], 'moondrive-backup.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [backupFile] } });

    await waitFor(() => {
      expect(
        screen.getByText(
          'Полная резервная копия восстановлена (настройки, ТО, контакты, радио, BT и чек-лист)',
        ),
      ).toBeInTheDocument();
    });

    const restored = onSettingsChanged.mock.calls.at(-1)?.[0] as LauncherSettings;
    expect(restored.driverName).toBe('Aida');
    expect(restored.vehicleName).toBe('Galaxy Cruiser');
    expect(JSON.parse(localStorage.getItem(BACKUP_EXTRA_KEYS.roadChecklist) || '[]')).toEqual([
      'fuel',
      'tires',
    ]);
    expect(JSON.parse(localStorage.getItem(BACKUP_EXTRA_KEYS.fmPresets) || '[]')).toEqual([
      { freq: '104.7', name: 'Autoradio' },
    ]);
    expect(localStorage.getItem(BACKUP_EXTRA_KEYS.visualizerMode)).toBe('orbit');
  });

  it('shows validation error when importing malformed JSON backup', async () => {
    const onSettingsChanged = vi.fn();
    const { container } = render(<StatefulBackupSettings onSettingsChanged={onSettingsChanged} />);


    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(['{not valid json'], 'broken.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByText('Некорректный JSON-файл копии')).toBeInTheDocument();
    });
    expect(onSettingsChanged).not.toHaveBeenCalled();
  });

  it('restores settings from local auto-backup after confirmation', () => {
    saveAutoBackupSnapshot({
      ...DEFAULT_SETTINGS,
      driverName: 'AutoRestored',
      vehicleName: 'BackupCar',
    });

    const onSettingsChanged = vi.fn();
    render(<StatefulBackupSettings onSettingsChanged={onSettingsChanged} />);

    fireEvent.click(screen.getByRole('button', { name: 'Восстановить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));

    expect(
      screen.getByText('Данные восстановлены из автоматической копии устройства'),
    ).toBeInTheDocument();
    const restored = onSettingsChanged.mock.calls.at(-1)?.[0] as LauncherSettings;
    expect(restored.driverName).toBe('AutoRestored');
    expect(restored.vehicleName).toBe('BackupCar');
  });
});
