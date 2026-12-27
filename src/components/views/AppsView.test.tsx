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
    canStatus: INITIAL_CAN_STATUS,
    obdState: createInitialObdState(),
    customPids: [],
    tempUnit: 'c' as const,
    thresholds: DEFAULT_SETTINGS.safetySettings.obdThresholds,
    obdAlertsEnabled: true,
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

describe('AppsView directory', () => {
  const installed = [
    { packageName: 'com.yandex.maps', label: 'Яндекс Карты' },
    { packageName: 'com.radio.player', label: 'Radio Player' },
  ];
  beforeEach(async () => { await setLanguage('ru'); });

  it('searches labels and packages, resets on empty matches and invokes the selected app', () => {
    const onLaunchAndroidApp = vi.fn();
    render(<AppsView {...makeAppsProps({ androidApps: installed, onLaunchAndroidApp })} />);
    const search = screen.getByRole('searchbox', { name: 'Поиск приложений' });
    fireEvent.change(search, { target: { value: 'radio.player' } });
    expect(screen.queryByRole('button', { name: 'Яндекс Карты' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Radio Player' }));
    expect(onLaunchAndroidApp).toHaveBeenCalledWith('com.radio.player', 'Radio Player');
    fireEvent.change(search, { target: { value: 'missingxyz' } });
    expect(screen.getByText('Приложения не найдены')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Показать все приложения' }));
    expect(screen.getByRole('button', { name: 'Яндекс Карты' })).toBeInTheDocument();
  });

  it('returns from OBD diagnostics to the app catalogue', () => {
    const onNavigate = vi.fn();
    render(<AppsView {...makeAppsProps({ onNavigate })} />);
    fireEvent.click(screen.getByRole('button', { name: /OBD-II CAN/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть диагностику' }));
    expect(screen.getByRole('searchbox', { name: 'Поиск приложений' })).toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('filters docked apps and recent apps; clears session history through the callback', () => {
    const onClearRecentApps = vi.fn();
    render(<AppsView {...makeAppsProps({
      androidApps: installed,
      dockApps: ['media', 'android:com.yandex.maps'],
      recentApps: ['com.radio.player'],
      onClearRecentApps,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Закреплённые' }));
    expect(screen.getByRole('button', { name: 'Яндекс Карты' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Radio Player' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Недавние' }));
    expect(screen.getByRole('button', { name: 'Radio Player' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Яндекс Карты' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Очистить историю запусков' }));
    expect(onClearRecentApps).toHaveBeenCalledTimes(1);
  });
});
