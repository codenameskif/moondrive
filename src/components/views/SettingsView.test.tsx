// @vitest-environment jsdom
import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import { createInitialObdState } from '../../utils/obdDiagnostics';
import { setLanguage } from '../../utils/i18n';
import { SettingsView, type SettingsCategory } from './SettingsView';

function makeSettingsViewProps(
  activeCategory: SettingsCategory,
  onCategoryChange: (cat: SettingsCategory) => void,
): React.ComponentProps<typeof SettingsView> {
  return {
    settings: DEFAULT_SETTINGS,
    isDark: false,
    nightReason: 'day',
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
    obdState: createInitialObdState(),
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
    savedCityName: null,
    weatherData: null,
    weatherLoading: false,
    gpsActive: false,
    activeCategory,
    onCategoryChange,
    onSearchCities: vi.fn(async () => []),
    onSelectCity: vi.fn(),
    onUseAutoLocation: vi.fn(),
    onRefreshWeather: vi.fn(),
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
    onUpdateSettings: vi.fn(),
    onResetDefaults: vi.fn(),
    onTestDrivingMode: vi.fn(),
    githubUpdate: {
      checking: false,
      hasUpdate: false,
      latestRelease: null,
      error: null,
      currentVersion: '1.0.0',
      checkNow: vi.fn(async () => {}),
    } as unknown as React.ComponentProps<typeof SettingsView>['githubUpdate'],
  };
}

function SettingsViewHarness({ initial = 'view' }: { initial?: SettingsCategory }) {
  const [category, setCategory] = useState<SettingsCategory>(initial);
  return <SettingsView {...makeSettingsViewProps(category, setCategory)} />;
}

describe('SettingsView separate top-level categories', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('renders Экран, Строка состояния, Карта и погода, and Музыка as separate sidebar tabs without nested switches', () => {
    render(<SettingsViewHarness />);

    const viewBtn = screen.getByRole('button', { name: 'Экран' });
    const barBtn = screen.getByRole('button', { name: 'Строка состояния' });
    const wxBtn = screen.getByRole('button', { name: 'Карта и погода' });
    const mediaBtn = screen.getByRole('button', { name: 'Звук и музыка' });
    const maintBtn = screen.getByRole('button', { name: 'Автомобиль' });

    expect(viewBtn).toBeTruthy();
    expect(barBtn).toBeTruthy();
    expect(wxBtn).toBeTruthy();
    expect(mediaBtn).toBeTruthy();
    expect(maintBtn).toBeTruthy();

    expect(screen.queryByRole('button', { name: 'Экран и панель' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Навигация и медиа' })).toBeNull();

    // Default tab is Экран, no sub-section radiogroup, no nightReason subtitle, brightness slider is at the top
    expect(screen.queryByRole('radiogroup', { name: 'Разделы экрана и панели' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Экран' })).toBeTruthy();
    expect(screen.queryByText('day')).toBeNull();
    const brightnessSlider = screen.getByRole('slider', { name: 'Яркость экрана' });
    const layoutHeading = screen.getByText('Макет главного экрана');
    expect(
      Boolean(brightnessSlider.compareDocumentPosition(layoutHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // Click Строка состояния directly from sidebar
    fireEvent.click(barBtn);
    expect(screen.queryByRole('radiogroup', { name: 'Разделы экрана и панели' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Строка состояния' })).toBeTruthy();

    // Click Карта и погода directly from sidebar
    fireEvent.click(wxBtn);
    expect(screen.queryByRole('radiogroup', { name: 'Разделы навигации и медиа' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Карта и погода' })).toBeTruthy();

    // Click Музыка directly from sidebar
    fireEvent.click(mediaBtn);
    expect(screen.queryByRole('radiogroup', { name: 'Разделы навигации и медиа' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Звук и музыка' })).toBeTruthy();

    // Авто и безопасность retains its sub-section switcher
    fireEvent.click(maintBtn);
    expect(screen.getByRole('radiogroup', { name: 'Разделы авто и безопасности' })).toBeTruthy();

    // Основное, Связь и авто, and Копия и сброс are separate sidebar tabs without nested switch
    const systemBtn = screen.getByRole('button', { name: 'Общие' });
    const connectionsBtn = screen.getByRole('button', { name: 'Подключения' });
    const backupBtn = screen.getByRole('button', { name: 'Копия и сброс' });

    expect(systemBtn).toBeTruthy();
    expect(connectionsBtn).toBeTruthy();
    expect(backupBtn).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Подключения и ГУ' })).toBeNull();

    fireEvent.click(systemBtn);
    expect(screen.queryByRole('radiogroup', { name: 'Разделы системы' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Общие' })).toBeTruthy();

    fireEvent.click(connectionsBtn);
    expect(screen.queryByRole('radiogroup', { name: 'Разделы системы' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Подключения' })).toBeTruthy();

    fireEvent.click(backupBtn);
    expect(screen.queryByRole('radiogroup', { name: 'Разделы системы' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Копия и сброс' })).toBeTruthy();
  });

  it('filters settings via search bar, jumps to matched category, and supports Done on mileage reminder', () => {
    const onUpdateSettings = vi.fn();
    const baseProps = makeSettingsViewProps('view', vi.fn());

    function InteractiveHarness() {
      const [category, setCategory] = useState<SettingsCategory>('view');
      return (
        <SettingsView
          {...baseProps}
          activeCategory={category}
          onCategoryChange={setCategory}
          onUpdateSettings={onUpdateSettings}
        />
      );
    }

    render(<InteractiveHarness />);

    const searchInput = screen.getByRole('searchbox', { name: 'Поиск по настройкам' });
    fireEvent.change(searchInput, { target: { value: 'несуществующийзапрос123' } });
    expect(screen.getByText('Ничего не найдено по запросу «несуществующийзапрос123»')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'пробег' } });
    const resultsRegion = screen.getByRole('region', { name: 'Результаты поиска' });
    expect(resultsRegion).toBeInTheDocument();

    const reminderMatch = screen.getByRole('button', { name: /Напоминания по пробегу/i });
    fireEvent.click(reminderMatch);

    // Search clears and active tab switches to Авто и безопасность (maint)
    expect((searchInput as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('heading', { name: 'Обслуживание' })).toBeInTheDocument();
    expect(screen.getByText('Напоминания по пробегу')).toBeInTheDocument();

    const doneButtons = screen.getAllByRole('button', { name: 'Выполнено' });
    expect(doneButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(doneButtons[0]);
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);
    const updater = onUpdateSettings.mock.calls[0][0] as (prev: typeof DEFAULT_SETTINGS) => typeof DEFAULT_SETTINGS;
    const updated = updater(DEFAULT_SETTINGS);
    expect(updated.maintenanceSettings.log.length).toBeGreaterThan(DEFAULT_SETTINGS.maintenanceSettings.log.length);
  });

  it('shows Классика (default) and Такси presets, removes widget stylization section, and edits Taxi banner text', () => {
    const onUpdateSettings = vi.fn();
    function InteractiveLayoutHarness() {
      const [settings, setSettings] = useState(DEFAULT_SETTINGS);
      const handleUpdate = (updater: (prev: typeof DEFAULT_SETTINGS) => typeof DEFAULT_SETTINGS) => {
        onUpdateSettings(updater);
        setSettings((prev) => updater(prev));
      };
      return (
        <SettingsView
          {...makeSettingsViewProps('view', vi.fn())}
          settings={settings}
          onUpdateSettings={handleUpdate}
        />
      );
    }

    render(<InteractiveLayoutHarness />);

    expect(screen.queryByText('Стилизация виджетов на главном экране')).toBeNull();
    expect(screen.queryByRole('button', { name: /Компактный формат/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Расширенный формат/i })).toBeNull();

    const classicBtn = screen.getByRole('button', { name: /Классика/i });
    const taxiBtn = screen.getByRole('button', { name: /Такси/i });
    expect(classicBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(classicBtn).getByText('По умолчанию')).toBeInTheDocument();
    expect(taxiBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(taxiBtn);
    expect(taxiBtn).toHaveAttribute('aria-pressed', 'true');
    const presetUpdater = onUpdateSettings.mock.calls[0][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    const taxiLayout = presetUpdater(DEFAULT_SETTINGS).launcherLayout;
    expect(taxiLayout.homePreset).toBe('three-columns');
    expect(taxiLayout.homeWidgets).toEqual(['media', 'clock_weather', 'speed_trip']);

    const bannerInput = screen.getByLabelText('Текст или номер на плашке');
    fireEvent.change(bannerInput, { target: { value: '+7 777 123-45-67' } });
    const textUpdater = onUpdateSettings.mock.calls[1][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(textUpdater(DEFAULT_SETTINGS).launcherLayout.taxiBannerText).toBe('+7 777 123-45-67');

    const searchInput = screen.getByRole('searchbox', { name: 'Поиск по настройкам' });
    fireEvent.change(searchInput, { target: { value: 'такси' } });
    expect(
      screen.getByRole('button', { name: /Макет главного экрана/i }),
    ).toBeInTheDocument();
  });

  it('toggles button click sound in Основное tab and finds it via Settings search', () => {
    const onUpdateSettings = vi.fn();
    const props = {
      ...makeSettingsViewProps('system', vi.fn()),
      onUpdateSettings,
    };
    render(<SettingsView {...props} />);

    const soundToggle = screen.getByRole('switch', { name: /Звук нажатия кнопок/i });
    expect(soundToggle).toHaveAttribute('aria-checked', 'true');

    const glassRadio = screen.getByRole('radio', { name: 'Стекло' });
    expect(glassRadio).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(glassRadio);
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);
    const styleUpdater = onUpdateSettings.mock.calls[0][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(styleUpdater(DEFAULT_SETTINGS).systemSettings.touchSoundStyle).toBe('glass');

    fireEvent.click(soundToggle);
    expect(onUpdateSettings).toHaveBeenCalledTimes(2);
    const updater = onUpdateSettings.mock.calls[1][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(updater(DEFAULT_SETTINGS).systemSettings.touchSoundsEnabled).toBe(false);

    const searchInput = screen.getByRole('searchbox', { name: 'Поиск по настройкам' });
    fireEvent.change(searchInput, { target: { value: 'звук' } });
    expect(
      screen.getByRole('button', { name: /Звук нажатия кнопок/i }),
    ).toBeInTheDocument();
  });

  it('toggles parking expiry alert and selects melody in Музыка tab', () => {
    const onUpdateSettings = vi.fn();
    render(
      <SettingsView
        {...makeSettingsViewProps('media', vi.fn())}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    expect(screen.getByText('Оповещение парковки')).toBeInTheDocument();
    const parkingToggle = screen.getByRole('switch', { name: /Сигнал окончания парковки/i });
    expect(parkingToggle).toHaveAttribute('aria-checked', 'true');

    const bellRadio = screen.getByRole('radio', { name: 'Колокольчик' });
    const parkingBlock = bellRadio.closest('[data-no-global-click-sound="true"]') as HTMLElement;
    expect(within(parkingBlock).queryByRole('button', { name: 'Тест' })).toBeNull();
    fireEvent.click(bellRadio);
    const soundUpdater = onUpdateSettings.mock.calls[0][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(soundUpdater(DEFAULT_SETTINGS).audioSettings.parkingAlertSound).toBe('bell');

    fireEvent.click(parkingToggle);
    const toggleUpdater = onUpdateSettings.mock.calls[1][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(toggleUpdater(DEFAULT_SETTINGS).audioSettings.parkingAlertEnabled).toBe(false);
  });

  it('renders О программе as a separate sidebar tab matching the layout without update channel row', () => {
    const onUpdateSettings = vi.fn();
    function InteractiveAboutHarness() {
      const [category, setCategory] = useState<SettingsCategory>('view');
      return (
        <SettingsView
          {...makeSettingsViewProps(category, setCategory)}
          onUpdateSettings={onUpdateSettings}
        />
      );
    }

    render(<InteractiveAboutHarness />);

    const aboutTabBtn = screen.getByRole('button', { name: 'О программе' });
    fireEvent.click(aboutTabBtn);

    expect(screen.getByRole('heading', { name: 'О программе' })).toBeInTheDocument();
    expect(screen.getByText('MOONDRIVE')).toBeInTheDocument();
    expect(screen.getByText('MoonDrive · Auto Head Unit UI')).toBeInTheDocument();
    expect(screen.queryByText('Официальная загрузка')).toBeNull();
    expect(screen.getByText('Версия')).toBeInTheDocument();
    expect(screen.getByText('Android головного устройства')).toBeInTheDocument();
    expect(screen.getByText('Журнал сбоев')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Система и обновления'}));
    expect(screen.getByText('ОБНОВЛЕНИЯ')).toBeInTheDocument();
    expect(screen.queryByText('Канал обновлений')).toBeNull();
    expect(screen.getByText('Проверить обновления')).toBeInTheDocument();

    const autoCheckSwitch = screen.getByRole('switch', { name: /Проверять обновления автоматически/i });
    expect(autoCheckSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(autoCheckSwitch);
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);
    const updater = onUpdateSettings.mock.calls[0][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(updater(DEFAULT_SETTINGS).systemSettings.autoCheckUpdates).toBe(false);

    fireEvent.click(aboutTabBtn);
    // Clicking crash logs jumps to Система и обновления -> Диагностика
    fireEvent.click(screen.getByRole('button', { name: /Журнал сбоев/i }));
    expect(screen.getByRole('radio', { name: 'Диагностика' })).toHaveAttribute('aria-checked', 'true');
  });

  it('toggles autoOptimizeDb in Копия и сброс tab and renders manual compact button', () => {
    const onUpdateSettings = vi.fn();
    function InteractiveBackupHarness() {
      const [category, setCategory] = useState<SettingsCategory>('view');
      const [settings, setSettings] = useState(DEFAULT_SETTINGS);
      const handleUpdate = (updater: (prev: typeof DEFAULT_SETTINGS) => typeof DEFAULT_SETTINGS) => {
        onUpdateSettings(updater);
        setSettings((prev) => updater(prev));
      };
      return (
        <SettingsView
          {...makeSettingsViewProps(category, setCategory)}
          settings={settings}
          onUpdateSettings={handleUpdate}
        />
      );
    }

    render(<InteractiveBackupHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Копия и сброс' }));

    expect(screen.getByText('Локальная база данных')).toBeInTheDocument();
    const dbSwitch = screen.getByRole('switch', { name: /Автооптимизация базы данных/i });
    expect(dbSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(dbSwitch);
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);
    const updater = onUpdateSettings.mock.calls[0][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(updater(DEFAULT_SETTINGS).systemSettings.autoOptimizeDb).toBe(false);
    expect(screen.getByRole('button', { name: 'Сжать' })).toBeInTheDocument();
  });

  it('renders Жесты tab without swap/split controls, expands single active zone to 100%, switches sensitivity, and indexes in search', () => {
    const onUpdateSettings = vi.fn();
    function InteractiveGesturesHarness() {
      const [category, setCategory] = useState<SettingsCategory>('view');
      const [settings, setSettings] = useState(DEFAULT_SETTINGS);
      const handleUpdate = (updater: (prev: typeof DEFAULT_SETTINGS) => typeof DEFAULT_SETTINGS) => {
        onUpdateSettings(updater);
        setSettings((prev) => updater(prev));
      };
      return (
        <SettingsView
          {...makeSettingsViewProps(category, setCategory)}
          settings={settings}
          onUpdateSettings={handleUpdate}
        />
      );
    }

    render(<InteractiveGesturesHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Жесты и кнопки' }));
    expect(screen.getByRole('heading', { name: 'Жесты и кнопки' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Поменять местами' })).not.toBeInTheDocument();
    expect(screen.queryByText('Разделение экрана')).not.toBeInTheDocument();
    expect(screen.getAllByText('50%')).toHaveLength(2);

    // Disable right zone -> left zone expands to 100%
    const rightGroup = screen.getByRole('radiogroup', { name: 'Правая зона (вверх / вниз)' });
    fireEvent.click(within(rightGroup).getByRole('radio', { name: 'Откл.' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.queryByText('50%')).not.toBeInTheDocument();

    // Switch sensitivity to high
    fireEvent.click(screen.getByRole('radio', { name: /Высокая/i }));
    const sensUpdater = onUpdateSettings.mock.calls[1][0] as (
      prev: typeof DEFAULT_SETTINGS,
    ) => typeof DEFAULT_SETTINGS;
    expect(sensUpdater(DEFAULT_SETTINGS).swipeGestures?.sensitivity).toBe('high');

    // Search finds Gestures tab
    const searchInput = screen.getByRole('searchbox', { name: 'Поиск по настройкам' });
    fireEvent.change(searchInput, { target: { value: 'свайп' } });
    expect(
      screen.getByRole('button', { name: /Жесты свайпа по экрану/i }),
    ).toBeInTheDocument();
  });

  it('removes manual resolution picker from Основное and duplicate swipe toggle from Музыка', () => {
    function Harness() {
      const [category, setCategory] = useState<SettingsCategory>('system');
      return <SettingsView {...makeSettingsViewProps(category, setCategory)} />;
    }

    render(<Harness />);
    expect(screen.queryByText('Профиль разрешения (масштаб сетки)')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Профиль разрешения' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Звук и музыка' }));
    expect(screen.queryByText('Жестовое управление свайпами')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Экран' }));
    expect(screen.queryByText('Виджет «Эко-рейтинг» на главном экране')).not.toBeInTheDocument();
  });

  it('uses uniform px-5 py-4 padding on standalone settings toggle cards across tabs', () => {
    function Harness() {
      const [category, setCategory] = useState<SettingsCategory>('media');
      return <SettingsView {...makeSettingsViewProps(category, setCategory)} />;
    }

    const { container } = render(<Harness />);
    const standaloneSwitches = Array.from(container.querySelectorAll('button[role="switch"]')).filter(
      (btn) => btn.className.includes('rounded-xl'),
    );
    expect(standaloneSwitches.length).toBeGreaterThan(0);
    for (const sw of standaloneSwitches) {
      expect(sw.className).toContain('px-5');
      expect(sw.className).toContain('py-4');
    }

    fireEvent.click(screen.getByRole('button', { name: 'Автомобиль' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Безопасность' }));
    const safeSwitches = Array.from(container.querySelectorAll('button[role="switch"]')).filter(
      (btn) => btn.className.includes('w-full') && btn.className.includes('rounded-xl'),
    );
    expect(safeSwitches.length).toBeGreaterThan(0);
    for (const sw of safeSwitches) {
      expect(sw.className).toContain('px-5');
      expect(sw.className).toContain('py-4');
    }
  });
});
