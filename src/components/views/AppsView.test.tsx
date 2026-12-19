// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, INITIAL_CAN_STATUS } from '../../data/defaults';
import { createInitialObdState } from '../../utils/obdDiagnostics';
import { setLanguage } from '../../utils/i18n';
import { AppsView } from './AppsView';

function makeAppsProps(overrides?: Partial<React.ComponentProps<typeof AppsView>>) {
  return {
    resolutionPreset: 'auto' as const,
    canStatus: INITIAL_CAN_STATUS,
    obdState: createInitialObdState(),
    customPids: [],
    tempUnit: 'c' as const,
    thresholds: DEFAULT_SETTINGS.safetySettings.obdThresholds,
    obdAlertsEnabled: true,
    ramTotalGb: 4,
    readJsHeapMb: () => ({ usedMb: 48, limitMb: 512 }),
    dockApps: DEFAULT_SETTINGS.launcherLayout.dockApps,
    androidApps: [],
    onStartDemoObd: vi.fn(),
    onToggleDemoObd: vi.fn(),
    onConnectSerialObd: vi.fn(),
    onConnectBleObd: vi.fn(),
    onDisconnectCan: vi.fn(),
    onReadDtc: vi.fn(),
    onClearDtc: vi.fn(),
    onReadFreezeFrame: vi.fn(),
    onSendRawCommand: vi.fn(async () => ''),
    onClearObdLog: vi.fn(),
    onToggleShowPoll: vi.fn(),
    onUpdateCustomPids: vi.fn(),
    onNavigate: vi.fn(),
    quickMapApp: 'google' as const,
    onOpenMaps: vi.fn(),
    ...overrides,
  };
}

describe('AppsView theme toggle tile', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('renders a theme tile matching the app grid and toggles dark/light mode', () => {
    const onToggleTheme = vi.fn();
    const { rerender } = render(
      <AppsView {...makeAppsProps({ isDark: true, onToggleTheme })} />,
    );

    const themeBtn = screen.getByRole('button', { name: 'Переключить тему День / Ночь' });
    expect(themeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(themeBtn).toHaveTextContent('Тема');
    expect(themeBtn).toHaveTextContent('Тёмная');

    fireEvent.click(themeBtn);
    expect(onToggleTheme).toHaveBeenCalledTimes(1);

    rerender(<AppsView {...makeAppsProps({ isDark: false, onToggleTheme })} />);
    const lightBtn = screen.getByRole('button', { name: 'Переключить тему День / Ночь' });
    expect(lightBtn).toHaveAttribute('aria-pressed', 'false');
    expect(lightBtn).toHaveTextContent('Светлая');
  });

  it('allows pinning and unpinning the theme tile in the dock', () => {
    const onTogglePinApp = vi.fn();
    const { rerender } = render(
      <AppsView
        {...makeAppsProps({
          isDark: true,
          onToggleTheme: vi.fn(),
          onTogglePinApp,
          dockApps: ['navi', 'media', 'apps', 'settings'],
          maxDockApps: 8,
        })}
      />,
    );

    const themeCard = screen.getByRole('button', { name: 'Переключить тему День / Ночь' }).parentElement!;
    const pinBtn = themeCard.querySelector('button[aria-label="Закрепить в доке"]') as HTMLButtonElement;
    expect(pinBtn).toBeTruthy();
    fireEvent.click(pinBtn);
    expect(onTogglePinApp).toHaveBeenCalledWith('theme');

    rerender(
      <AppsView
        {...makeAppsProps({
          isDark: true,
          onToggleTheme: vi.fn(),
          onTogglePinApp,
          dockApps: ['navi', 'media', 'apps', 'settings', 'theme'],
          maxDockApps: 8,
        })}
      />,
    );

    const unpinBtn = screen
      .getByRole('button', { name: 'Переключить тему День / Ночь' })
      .parentElement!.querySelector('button[aria-label="Убрать из дока"]') as HTMLButtonElement;
    expect(unpinBtn).toBeTruthy();
  });
});
