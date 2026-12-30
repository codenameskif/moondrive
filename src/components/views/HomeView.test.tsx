// @vitest-environment jsdom
import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import { useLocalSettings } from '../../hooks/useLocalSettings';
import type { CarTelemetry, HomeLayoutPreset, LauncherLayout, WidgetId } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { LauncherOverlayContext } from '../LauncherOverlayContext';
import { HomeView } from './HomeView';

const TEST_TELEMETRY: CarTelemetry = {
  gear: 'P',
  speedKmh: 0,
  rpm: 820,
  avgSpeedKmh: 42,
  tripKm: 18.4,
  odometerKm: 124500,
  driveMinutes: 25,
  fuelLevelPct: 64,
  tripFuelLiters: 1.6,
  batterySoc: 85,
  voltage12v: 14.1,
  coolantTempC: 88,
  outsideTempC: 18,
  cabinTempC: 21,
  doorsLocked: true,
  trunkOpen: false,
  headlightsOn: false,
  seatHeatLeft: 0,
  seatHeatRight: 0,
  recirculation: false,
  defrostFront: false,
  tiresBar: {
    fl: { bar: 2.3, tempC: 26 },
    fr: { bar: 2.3, tempC: 26 },
    rl: { bar: 2.2, tempC: 25 },
    rr: { bar: 2.2, tempC: 25 },
  },
};

const makeHomeProps = (layoutOverride?: Partial<LauncherLayout>) => ({
  now: new Date('2026-04-01T12:30:00Z'),
  layout: {
    ...DEFAULT_SETTINGS.launcherLayout,
    homeWidgets: ['media', 'vehicle_tpms', 'clock_weather'] as WidgetId[],
    ...layoutOverride,
  },
  driverName: 'Skif',
  vehicleName: 'MoonCar',
  telemetry: TEST_TELEMETRY,
  canStatus: {
    connected: false,
    source: 'disconnected' as const,
    protocol: null,
    adapterName: null,
    baudRate: null,
    dtcCount: null,
    dtcCodes: [],
    lastFrameAt: null,
    error: null,
  },
  obdEvents: [],
  gps: {
    available: false,
    latitude: null,
    longitude: null,
    speedKmh: null,
    headingDeg: null,
    altitudeM: null,
    accuracyM: null,
    error: null,
  },
  vehicleSettings: DEFAULT_SETTINGS.vehicleSettings,
  audioSettings: DEFAULT_SETTINGS.audioSettings,
  maintenanceSettings: DEFAULT_SETTINGS.maintenanceSettings,
  firstAidSettings: DEFAULT_SETTINGS.firstAidSettings,
  safetySettings: DEFAULT_SETTINGS.safetySettings,
  language: 'ru' as const,
  tempUnit: 'c' as const,
  reduceMotion: true,
  tracks: [],
  currentTrack: null,
  isPlaying: false,
  activeSource: 'local' as const,
  fmFrequency: '101.2',
  fmPresets: [],
  isLiked: false,
  weather: null,
  weatherLoading: false,
  weatherError: null,
  onRefreshWeather: vi.fn(),
  onTogglePlay: vi.fn(),
  onPrevTrack: vi.fn(),
  onNextTrack: vi.fn(),
  onSeekTrack: vi.fn(),
  onToggleLike: vi.fn(),
  onSourceChange: vi.fn(),
  onSelectTrack: vi.fn(),
  onAddAudioFiles: vi.fn(),
  onAudioChange: vi.fn(),
  readSpectrum: () => false,
  readWaveform: () => false,
  onOpenFullMedia: vi.fn(),
  onOpenVehicleView: vi.fn(),
});

function StatefulHomeHarness({
  preset = 'bottom-row',
  widgets = ['media', 'vehicle_tpms', 'clock_weather'],
  onExpandChange,
}: {
  preset?: HomeLayoutPreset;
  widgets?: WidgetId[];
  onExpandChange?: (id: WidgetId | null) => void;
}) {
  const [expandedWidget, setExpandedWidget] = useState<WidgetId | null>(null);
  const props = makeHomeProps({ homePreset: preset, homeWidgets: widgets });

  return (
    <HomeView
      {...props}
      expandedWidget={expandedWidget}
      onToggleExpandWidget={(id) => {
        setExpandedWidget((prev) => {
          const next = prev === id ? null : id;
          onExpandChange?.(next);
          return next;
        });
      }}
    />
  );
}

describe('HomeView widget switching UI', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  it('expands a widget from bottom-row grid to full screen and collapses back', () => {
    const onExpandChange = vi.fn();
    const { container } = render(
      <StatefulHomeHarness preset="bottom-row" onExpandChange={onExpandChange} />,
    );

    const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-widget-slot]'));
    expect(cards).toHaveLength(3);

    fireEvent.click(cards[0]);
    expect(onExpandChange).toHaveBeenCalledTimes(1);
    expect(onExpandChange.mock.calls[0][0]).not.toBeNull();

    const collapseBtn = screen.getByRole('button', {
      name: 'Вернуть виджет в сетку',
    });
    expect(collapseBtn).toBeInTheDocument();
    fireEvent.click(collapseBtn);
    expect(onExpandChange).toHaveBeenLastCalledWith(null);
    expect(container.querySelectorAll('[data-widget-slot]')).toHaveLength(3);
  });

  it('cycles between different widgets across grid presets', () => {
    const onToggleExpandWidget = vi.fn();
    const props = makeHomeProps({
      homePreset: 'three-columns',
      homeWidgets: ['media', 'vehicle_tpms', 'clock_weather', 'speed_trip'],
    });

    const { container } = render(
      <HomeView
        {...props}
        expandedWidget={null}
        onToggleExpandWidget={onToggleExpandWidget}
      />,
    );

    const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-widget-slot]'));
    expect(cards.length).toBeGreaterThanOrEqual(3);

    fireEvent.click(cards[0]);
    fireEvent.click(cards[1]);
    fireEvent.click(cards[2]);

    expect(onToggleExpandWidget).toHaveBeenCalledTimes(3);
    const toggledIds = onToggleExpandWidget.mock.calls.map((c) => c[0]);
    expect(new Set(toggledIds).size).toBe(3);
  });

  it('applies compact vs expanded home widget styling and extra widget details', () => {
    const compactProps = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgetStyle: 'compact',
      homeWidgets: ['media', 'clock_weather', 'speed_trip'],
    });
    const { container, rerender } = render(
      <HomeView {...compactProps} expandedWidget={null} onToggleExpandWidget={vi.fn()} />,
    );

    expect(container.querySelector('[data-home-widget-style="compact"]')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'В избранное' })).toBeNull();
    expect(screen.queryByText('Средняя')).toBeNull();

    const expandedProps = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgetStyle: 'expanded',
      homeWidgets: ['media', 'clock_weather', 'speed_trip'],
    });
    rerender(
      <HomeView {...expandedProps} expandedWidget={null} onToggleExpandWidget={vi.fn()} />,
    );

    expect(container.querySelector('[data-home-widget-style="expanded"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'В избранное' })).toBeInTheDocument();
    expect(screen.getByText('Средняя')).toBeInTheDocument();
    expect(screen.getByText(/Ощущ\./)).toBeInTheDocument();
  });

  it('adapts horizontal bottom-row grid cleanly for 2 widgets vs 3 widgets and ultrawide', () => {
    const twoWidgetProps = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'speed_trip'],
    });
    const { container, rerender } = render(
      <HomeView {...twoWidgetProps} expandedWidget={null} onToggleExpandWidget={vi.fn()} />,
    );
    const gridTwo = container.querySelector('.grid') as HTMLElement;
    expect(gridTwo.className).toContain('md:grid-cols-2');
    expect(gridTwo.className).toContain('lg:grid-rows-[minmax(0,1fr)_184px]');

    const threeWidgetProps = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'speed_trip'],
    });
    rerender(
      <HomeView {...threeWidgetProps} expandedWidget={null} onToggleExpandWidget={vi.fn()} />,
    );
    const gridThree = container.querySelector('.grid') as HTMLElement;
    expect(gridThree.className).toContain('md:grid-cols-3');

    rerender(
      <HomeView
        {...threeWidgetProps}
        formFactor="ultrawide"
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
      />,
    );
    const gridWide = container.querySelector('.grid') as HTMLElement;
    expect(gridWide.className).toContain('grid-rows-[auto_minmax(160px,1fr)]');
  });
});

describe('HomeView long-tap widget picker and AppsWidget', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('enters inline widget edit mode on long-tap with replace buttons and no swap arrows', () => {
    vi.useFakeTimers();
    const onReplaceWidget = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'speed_trip'],
    });

    const host = document.createElement('div');
    host.className = 'pointer-events-none absolute inset-0 z-50';
    document.body.appendChild(host);

    const { container } = render(
      <LauncherOverlayContext.Provider
        value={{ frameEl: null, modalHostEl: host, dropdownHostEl: null }}
      >
        <HomeView
          {...props}
          expandedWidget={null}
          onToggleExpandWidget={vi.fn()}
          onReplaceWidget={onReplaceWidget}
        />
      </LauncherOverlayContext.Provider>,
    );

    const speedSlot = container.querySelector('[data-widget-slot="speed_trip"]') as HTMLElement;
    expect(speedSlot).toBeTruthy();

    // Short press does not enter edit mode or open picker
    fireEvent.pointerDown(speedSlot, { button: 0, clientX: 100, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.pointerUp(speedSlot);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Выбор виджета' })).toBeNull();

    // Drag cancels long press
    fireEvent.pointerDown(speedSlot, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(speedSlot, { clientX: 130, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Выбор виджета' })).toBeNull();

    // Real long press enters inline edit mode with floating controls above widgets
    fireEvent.pointerDown(speedSlot, { button: 0, clientX: 100, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Выбор виджета' })).toBeNull();

    expect(
      screen.queryByRole('button', {
        name: /Поменять местами/,
      }),
    ).toBeNull();

    // Replace button above widget opens WidgetPickerModal for that slot
    const replaceSpeedBtn = screen.getByRole('button', { name: 'Замена: Поездка и скорость' });
    fireEvent.click(replaceSpeedBtn);

    const dialog = screen.getByRole('dialog', { name: 'Выбор виджета' });
    expect(dialog).toBeInTheDocument();
    expect(dialog.className).toContain('pointer-events-auto');
    expect(dialog.parentElement).toBe(host);
    expect(within(dialog).getByText('Замена: Поездка и скорость')).toBeInTheDocument();

    const mediaOption = within(dialog).getByRole('button', { name: /Мультимедиа/ });
    const clockWeatherOption = within(dialog).getByRole('button', { name: /Время и погода/ });
    const speedOption = within(dialog).getByRole('button', { name: /Поездка и скорость/ });
    const appsOption = within(dialog).getByRole('button', { name: /Приложения/ });
    const clockOption = within(dialog).getByRole('button', { name: /^Часы/ });
    const weatherOption = within(dialog).getByRole('button', { name: /^Погода/ });
    const tpmsOption = within(dialog).getByRole('button', { name: /Авто и TPMS/ });
    const contactsOption = within(dialog).getByRole('button', { name: /Контакты/ });
    expect(mediaOption).toBeInTheDocument();
    expect(clockWeatherOption).toBeInTheDocument();
    expect(speedOption).toBeInTheDocument();
    expect(appsOption).toBeInTheDocument();
    expect(clockOption).toBeInTheDocument();
    expect(weatherOption).toBeInTheDocument();
    expect(tpmsOption).toBeInTheDocument();
    expect(contactsOption).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Отмена' })).toBeNull();

    fireEvent.click(appsOption);
    expect(onReplaceWidget).toHaveBeenCalledWith('speed_trip', 'apps');
    expect(screen.queryByRole('dialog', { name: 'Выбор виджета' })).toBeNull();

    // Edit mode stays open until Done or Escape
    const doneBtn = screen.getByRole('button', { name: 'Готово' });
    fireEvent.click(doneBtn);
    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeNull();

    // Escape also exits edit mode
    fireEvent.pointerDown(speedSlot, { button: 0, clientX: 100, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeNull();
    host.remove();
  });

  it('reorders widgets via shift-insert drag-and-drop inside inline edit mode', () => {
    vi.useFakeTimers();
    const onReplaceWidget = vi.fn();
    const onReorderWidget = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'speed_trip'],
    });

    const { container } = render(
      <HomeView
        {...props}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={onReplaceWidget}
        onReorderWidget={onReorderWidget}
      />,
    );

    const mediaSlot = container.querySelector('[data-widget-slot="media"]') as HTMLElement;
    const clockSlot = container.querySelector('[data-widget-slot="clock_weather"]') as HTMLElement;
    const speedSlot = container.querySelector('[data-widget-slot="speed_trip"]') as HTMLElement;
    expect(mediaSlot).toBeTruthy();
    expect(clockSlot).toBeTruthy();
    expect(speedSlot).toBeTruthy();

    const makeRect = (left: number) => ({
      x: left,
      y: 400,
      left,
      right: left + 200,
      top: 400,
      bottom: 600,
      width: 200,
      height: 200,
      toJSON: () => ({}),
    });
    vi.spyOn(mediaSlot, 'getBoundingClientRect').mockReturnValue(makeRect(0));
    vi.spyOn(clockSlot, 'getBoundingClientRect').mockReturnValue(makeRect(220));
    vi.spyOn(speedSlot, 'getBoundingClientRect').mockReturnValue(makeRect(440));

    // Enter inline edit mode via long press
    fireEvent.pointerDown(mediaSlot, { button: 0, pointerId: 1, clientX: 100, clientY: 500 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    const editRoot = container.querySelector('[data-widget-edit-mode="true"]');
    expect(editRoot).toBeTruthy();
    expect(editRoot).toHaveAttribute('data-gesture-ignore', 'true');

    // Hover highlight in edit mode before dragging
    fireEvent.pointerEnter(clockSlot);
    expect(clockSlot).toHaveAttribute('data-widget-hovered', 'true');
    fireEvent.pointerLeave(clockSlot);
    expect(clockSlot).not.toHaveAttribute('data-widget-hovered', 'true');

    // Drag media (1) over clock_weather (2) -> clock shifts to slot 1 (-220px), speed stays at slot 3
    fireEvent.pointerDown(mediaSlot, { button: 0, pointerId: 2, clientX: 100, clientY: 500 });
    fireEvent.pointerMove(mediaSlot, { pointerId: 2, clientX: 300, clientY: 500 });

    expect(mediaSlot).toHaveAttribute('data-widget-dragging', 'true');
    expect(clockSlot).toHaveAttribute('data-widget-drop-target', 'true');
    expect(container.querySelector('[data-widget-target-frame="clock_weather"]')).toBeTruthy();
    expect(clockSlot).toHaveAttribute('data-widget-preview-swapped', 'true');
    expect(clockSlot.style.transform).toBe('translate3d(-220px, 0px, 0px)');
    expect(speedSlot.style.transform).toBe('translate3d(0px, 0px, 0px)');
    expect(screen.queryByRole('button', { name: 'Замена: Поездка и скорость' })).toBeNull();

    // Continue dragging media (1) over speed_trip (3) -> clock STAYS at slot 1 (-220px), speed shifts to slot 2 (-220px)
    fireEvent.pointerMove(mediaSlot, { pointerId: 2, clientX: 520, clientY: 500 });
    expect(speedSlot).toHaveAttribute('data-widget-drop-target', 'true');
    expect(container.querySelector('[data-widget-target-frame="speed_trip"]')).toBeTruthy();
    expect(container.querySelector('[data-widget-target-frame="clock_weather"]')).toBeNull();
    expect(clockSlot).toHaveAttribute('data-widget-preview-swapped', 'true');
    expect(speedSlot).toHaveAttribute('data-widget-preview-swapped', 'true');
    expect(clockSlot.style.transform).toBe('translate3d(-220px, 0px, 0px)');
    expect(speedSlot.style.transform).toBe('translate3d(-220px, 0px, 0px)');

    // Drop commits shift-insert reorder and clears drag indicators while keeping edit mode open
    fireEvent.pointerUp(mediaSlot, { pointerId: 2, clientX: 520, clientY: 500 });
    expect(onReorderWidget).toHaveBeenCalledWith('media', 'speed_trip');
    expect(onReplaceWidget).not.toHaveBeenCalled();
    expect(mediaSlot).not.toHaveAttribute('data-widget-dragging', 'true');
    expect(speedSlot).not.toHaveAttribute('data-widget-drop-target', 'true');
    expect(container.querySelector('[data-widget-target-frame]')).toBeNull();
    expect(clockSlot).not.toHaveAttribute('data-widget-preview-swapped', 'true');
    expect(speedSlot).not.toHaveAttribute('data-widget-preview-swapped', 'true');
    expect(clockSlot.style.transform).toBe('');
    expect(speedSlot.style.transform).toBe('');
    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    expect(container.querySelector('[data-widget-edit-mode="true"]')).toBeNull();
    expect(container.querySelector('[data-gesture-ignore="true"]')).toBeNull();
  });

  it('plays settling fly animation on widget drop when motion is enabled', () => {
    vi.useFakeTimers();
    const onReorderWidget = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'speed_trip'],
    });

    const { container } = render(
      <HomeView
        {...props}
        reduceMotion={false}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={vi.fn()}
        onReorderWidget={onReorderWidget}
      />,
    );

    const mediaSlot = container.querySelector('[data-widget-slot="media"]') as HTMLElement;
    const clockSlot = container.querySelector('[data-widget-slot="clock_weather"]') as HTMLElement;
    const makeRect = (left: number) => ({
      x: left,
      y: 400,
      left,
      right: left + 200,
      top: 400,
      bottom: 600,
      width: 200,
      height: 200,
      toJSON: () => ({}),
    });
    vi.spyOn(mediaSlot, 'getBoundingClientRect').mockReturnValue(makeRect(0));
    vi.spyOn(clockSlot, 'getBoundingClientRect').mockReturnValue(makeRect(220));

    fireEvent.pointerDown(mediaSlot, { button: 0, pointerId: 1, clientX: 100, clientY: 500 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.pointerDown(mediaSlot, { button: 0, pointerId: 2, clientX: 100, clientY: 500 });
    fireEvent.pointerMove(mediaSlot, { pointerId: 2, clientX: 300, clientY: 500 });
    fireEvent.pointerUp(mediaSlot, { pointerId: 2, clientX: 300, clientY: 500 });

    expect(onReorderWidget).toHaveBeenCalledWith('media', 'clock_weather');
    expect(mediaSlot).toHaveAttribute('data-widget-settling', 'true');

    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(mediaSlot).not.toHaveAttribute('data-widget-settling', 'true');
  });

  it('persists reordered home widgets locally in localStorage across reloads', () => {
    localStorage.clear();
    const { result, unmount } = renderHook(() => useLocalSettings());

    act(() => {
      result.current.updateSettings((prev) => ({
        ...prev,
        launcherLayout: {
          ...prev.launcherLayout,
          homeWidgets: ['clock_weather', 'speed_trip', 'media'],
        },
      }));
    });

    const savedRaw = localStorage.getItem('moondrive_launcher_profile_v1');
    expect(savedRaw).toBeTruthy();
    expect(JSON.parse(savedRaw!).launcherLayout.homeWidgets).toEqual([
      'clock_weather',
      'speed_trip',
      'media',
    ]);
    unmount();

    const { result: reloaded } = renderHook(() => useLocalSettings());
    expect(reloaded.current.settings.launcherLayout.homeWidgets).toEqual([
      'clock_weather',
      'speed_trip',
      'media',
    ]);
  });


  it('paginates 6 apps per page with swipe and page controls and launches apps', async () => {
    const onNavigateScreen = vi.fn();
    const onToggleTheme = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'apps'],
      appsWidgetApps: [
        'navi',
        'media',
        'phone',
        'obd',
        'weather',
        'checklist',
        'kit',
        'settings',
        'theme',
      ],
    });

    render(
      <HomeView
        {...props}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onNavigateScreen={onNavigateScreen}
        onToggleTheme={onToggleTheme}
        onReplaceWidget={vi.fn()}
      />,
    );

    const appsSection = screen.getByRole('region', { name: 'Приложения' });
    expect(within(appsSection).queryByText('Приложения')).toBeNull();
    expect(within(appsSection).queryByText('1/2')).toBeNull();
    expect(within(appsSection).queryByRole('button', { name: 'Предыдущая страница' })).toBeNull();
    expect(within(appsSection).queryByRole('button', { name: 'Следующая страница' })).toBeNull();

    const tabs = within(appsSection).getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    // First page has 6 visible buttons (first page aria-hidden=false)
    const firstPage = appsSection.querySelector('[aria-hidden="false"]') as HTMLElement;
    expect(within(firstPage).getAllByRole('button')).toHaveLength(6);

    // Swipe left to page 2
    const viewport = within(appsSection).getByTestId('apps-widget-viewport');
    expect(viewport).toHaveAttribute('data-gesture-ignore', 'true');
    fireEvent.pointerDown(viewport, { button: 0, pointerId: 1, clientX: 200, clientY: 50 });
    fireEvent.pointerMove(viewport, { pointerId: 1, clientX: 120, clientY: 50 });
    fireEvent.pointerUp(viewport, { pointerId: 1, clientX: 120, clientY: 50 });

    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');

    const secondPage = appsSection.querySelector('[aria-hidden="false"]') as HTMLElement;
    expect(within(secondPage).getAllByRole('button')).toHaveLength(3);

    // Allow the post-swipe click-suppression tick to clear before next tap
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    fireEvent.click(within(secondPage).getByRole('button', { name: /Настройки/ }));
    expect(onNavigateScreen).toHaveBeenCalledWith('settings');

    // Pagination dot navigates back to page 1
    fireEvent.click(tabs[0]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('lets users manually add and remove apps via + slots and quick menu in AppsWidget', () => {
    const onUpdateAppsWidgetApps = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'apps'],
      appsWidgetApps: [],
    });

    const host = document.createElement('div');
    host.className = 'pointer-events-none absolute inset-0 z-50';
    document.body.appendChild(host);

    const { rerender } = render(
      <LauncherOverlayContext.Provider
        value={{ frameEl: null, modalHostEl: host, dropdownHostEl: null }}
      >
        <HomeView
          {...props}
          expandedWidget={null}
          onToggleExpandWidget={vi.fn()}
          onReplaceWidget={vi.fn()}
          onUpdateAppsWidgetApps={onUpdateAppsWidgetApps}
        />
      </LauncherOverlayContext.Provider>,
    );

    const appsSection = screen.getByRole('region', { name: 'Приложения' });
    const addButtons = within(appsSection).getAllByRole('button', { name: 'Добавить приложение' });
    expect(addButtons).toHaveLength(6);

    fireEvent.click(addButtons[0]);
    const dialog = screen.getByRole('dialog', { name: 'Выбор программы' });
    expect(dialog.parentElement?.parentElement).toBe(host);

    fireEvent.click(within(dialog).getByRole('button', { name: /Телефон/ }));
    expect(onUpdateAppsWidgetApps).toHaveBeenCalledWith(['phone']);
    expect(screen.queryByRole('dialog', { name: 'Выбор программы' })).toBeNull();

    // Rerender with the newly added app and remove it via context menu
    rerender(
      <LauncherOverlayContext.Provider
        value={{ frameEl: null, modalHostEl: host, dropdownHostEl: null }}
      >
        <HomeView
          {...makeHomeProps({
            homePreset: 'bottom-row',
            homeWidgets: ['media', 'clock_weather', 'apps'],
            appsWidgetApps: ['phone'],
          })}
          expandedWidget={null}
          onToggleExpandWidget={vi.fn()}
          onReplaceWidget={vi.fn()}
          onUpdateAppsWidgetApps={onUpdateAppsWidgetApps}
        />
      </LauncherOverlayContext.Provider>,
    );

    const phoneBtn = within(appsSection).getByRole('button', { name: /Телефон/ });
    fireEvent.contextMenu(phoneBtn);
    const menu = screen.getByRole('menu');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Убрать из виджета' }));
    expect(onUpdateAppsWidgetApps).toHaveBeenLastCalledWith([]);
    host.remove();
  });

  it('keeps 6 apps on a single page and creates page 2 only on long left overscroll swipe', () => {
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'apps'],
      appsWidgetApps: ['navi', 'media', 'phone', 'obd', 'weather', 'checklist'],
    });

    render(
      <HomeView
        {...props}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={vi.fn()}
        onUpdateAppsWidgetApps={vi.fn()}
      />,
    );

    const appsSection = screen.getByRole('region', { name: 'Приложения' });
    // No second page or dots automatically created for exactly 6 apps
    expect(within(appsSection).queryByRole('tablist')).toBeNull();
    const viewport = within(appsSection).getByTestId('apps-widget-viewport');
    expect(viewport).toHaveAttribute('data-gesture-ignore', 'true');

    // Short pull (< 82px) shows hint but does NOT add page 2
    fireEvent.pointerDown(viewport, { button: 0, pointerId: 11, clientX: 240, clientY: 50 });
    fireEvent.pointerMove(viewport, { pointerId: 11, clientX: 190, clientY: 50 });
    expect(within(appsSection).getByTestId('apps-widget-add-page-hint')).toHaveTextContent(
      'Новая стр.',
    );
    fireEvent.pointerUp(viewport, { pointerId: 11, clientX: 190, clientY: 50 });
    expect(within(appsSection).queryByRole('tablist')).toBeNull();

    // Long pull (>= 82px) arms hint ("Отпустите") and creates page 2 on release
    fireEvent.pointerDown(viewport, { button: 0, pointerId: 12, clientX: 240, clientY: 50 });
    fireEvent.pointerMove(viewport, { pointerId: 12, clientX: 140, clientY: 50 });
    expect(within(appsSection).getByTestId('apps-widget-add-page-hint')).toHaveTextContent(
      'Отпустите',
    );
    fireEvent.pointerUp(viewport, { pointerId: 12, clientX: 140, clientY: 50 });

    const tabs = within(appsSection).getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    const secondPage = appsSection.querySelector('[aria-hidden="false"]') as HTMLElement;
    expect(within(secondPage).getAllByRole('button', { name: 'Добавить приложение' })).toHaveLength(
      6,
    );

    // Swiping back collapses the unused draft page cleanly
    fireEvent.pointerDown(viewport, { button: 0, pointerId: 13, clientX: 80, clientY: 50 });
    fireEvent.pointerMove(viewport, { pointerId: 13, clientX: 170, clientY: 50 });
    fireEvent.pointerUp(viewport, { pointerId: 13, clientX: 170, clientY: 50 });
    expect(within(appsSection).queryByRole('tablist')).toBeNull();
  });

  it('renders ClockWidget, toggles digital/analog mode, and opens calendar', () => {
    const onOpenCalendar = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'clock'],
    });

    render(
      <HomeView
        {...props}
        timeFormat="24"
        onOpenCalendar={onOpenCalendar}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={vi.fn()}
      />,
    );

    const clockSection = screen.getByRole('region', { name: 'Часы' });
    const toggleBtn = within(clockSection).getByRole('button', { name: 'Переключить вид часов' });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(clockSection.querySelector('svg[viewBox="0 0 100 100"]')).toBeNull();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(clockSection.querySelector('svg[viewBox="0 0 100 100"]')).toBeTruthy();

    fireEvent.click(within(clockSection).getByRole('button', { name: 'Открыть календарь' }));
    expect(onOpenCalendar).toHaveBeenCalledTimes(1);
  });

  it('releases AppsWidget swipe cleanly when pointerup happens outside viewport or mouse buttons are 0', () => {
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'apps'],
      appsWidgetApps: [
        'navi',
        'media',
        'phone',
        'obd',
        'weather',
        'checklist',
        'settings',
      ],
    });

    render(
      <HomeView
        {...props}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={vi.fn()}
      />,
    );

    const appsSection = screen.getByRole('region', { name: 'Приложения' });
    const viewport = within(appsSection).getByTestId('apps-widget-viewport');
    const track = viewport.firstElementChild as HTMLElement;

    // Start dragging inside viewport, then release on window outside viewport
    fireEvent.pointerDown(viewport, { button: 0, pointerId: 7, clientX: 200, clientY: 50 });
    fireEvent.pointerMove(viewport, { pointerId: 7, pointerType: 'mouse', buttons: 1, clientX: 170, clientY: 50 });
    expect(track.style.transform).toContain('30px');

    fireEvent.pointerUp(window, { pointerId: 7, clientX: 170, clientY: 50 });
    expect(track.style.transform).not.toContain('30px');

    // Subsequent pointer move does NOT stick/drag the track
    fireEvent.pointerMove(viewport, { pointerId: 7, pointerType: 'mouse', buttons: 0, clientX: 120, clientY: 50 });
    expect(track.style.transform).toContain('+ 0px');

    // If a move arrives with mouse buttons === 0 mid-drag, it releases immediately
    fireEvent.pointerDown(viewport, { button: 0, pointerId: 8, clientX: 200, clientY: 50 });
    fireEvent.pointerMove(viewport, { pointerId: 8, pointerType: 'mouse', buttons: 1, clientX: 180, clientY: 50 });
    expect(track.style.transform).toContain('20px');

    fireEvent.pointerMove(viewport, { pointerId: 8, pointerType: 'mouse', buttons: 0, clientX: 120, clientY: 50 });
    expect(track.style.transform).toContain('+ 0px');
  });

  it('renders standalone WeatherWidget with current metrics, forecast strip, refresh, and full view trigger', () => {
    const onRefreshWeather = vi.fn();
    const onOpenFullWeather = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'weather'],
    });

    render(
      <HomeView
        {...props}
        weather={{
          temperatureC: 12,
          apparentTempC: 9,
          humidityPct: 65,
          windKmh: 14,
          weatherCode: 2,
          isDay: true,
          locationLabel: 'Алматы',
          updatedAt: Date.now(),
          hourly3h: [
            { timeLabel: '12:00', temperatureC: 13, weatherCode: 2, isDay: true },
            { timeLabel: '15:00', temperatureC: 16, weatherCode: 0, isDay: true },
            { timeLabel: '18:00', temperatureC: 11, weatherCode: 3, isDay: false },
          ],
          hourly12h: [],
          daily5d: [],
        }}
        onRefreshWeather={onRefreshWeather}
        onOpenFullWeather={onOpenFullWeather}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={vi.fn()}
      />,
    );

    const weatherSection = screen.getByRole('region', { name: 'Погода' });
    expect(within(weatherSection).getByText('Переменная облачность')).toBeInTheDocument();
    expect(within(weatherSection).getByText('+12°')).toBeInTheDocument();
    expect(within(weatherSection).getByText(/Ощущается как \+9°/)).toBeInTheDocument();
    expect(within(weatherSection).getByText(/Влажность 65%/)).toBeInTheDocument();
    expect(within(weatherSection).getByText(/Мин: \+11°/)).toBeInTheDocument();
    expect(within(weatherSection).getByText(/Макс: \+16°/)).toBeInTheDocument();

    fireEvent.click(within(weatherSection).getByRole('button', { name: 'Обновить погоду' }));
    expect(onRefreshWeather).toHaveBeenCalledTimes(1);

    fireEvent.click(within(weatherSection).getByText('+12°'));
    expect(onOpenFullWeather).toHaveBeenCalledTimes(1);
  });

  it('saves a parking spot with GPS, edits note, opens maps back to car, and confirms clearing', () => {
    vi.useFakeTimers();
    const onOpenMaps = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['parking', 'clock_weather', 'speed_trip'],
    });

    render(
      <HomeView
        {...props}
        gps={{
          ...props.gps,
          available: true,
          latitude: 43.238949,
          longitude: 76.889709,
        }}
        onOpenMaps={onOpenMaps}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={vi.fn()}
      />,
    );

    const parkingSection = screen.getByRole('region', { name: 'Парковка' });
    expect(within(parkingSection).getByText('Платная стоянка')).toBeInTheDocument();

    fireEvent.click(within(parkingSection).getByRole('button', { name: 'Запустить таймер' }));
    const timerValue = within(parkingSection).getByTestId('parking-timer-value');
    expect(timerValue).toHaveTextContent('00:00');
    expect(timerValue.className).toContain('text-[40px]');
    expect(within(parkingSection).queryByText('На стоянке')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(within(parkingSection).getByTestId('parking-timer-value')).toHaveTextContent('00:05');

    // Navigate back to saved car
    fireEvent.click(within(parkingSection).getByRole('button', { name: 'К машине' }));
    expect(onOpenMaps).toHaveBeenCalledTimes(1);

    // Two-tap reset confirmation
    fireEvent.click(within(parkingSection).getByRole('button', { name: 'Выехал' }));
    fireEvent.click(within(parkingSection).getByRole('button', { name: 'Точно?' }));
    expect(within(parkingSection).getByText('Платная стоянка')).toBeInTheDocument();
  });

  it('shows active warnings pill on HomeView across layouts and opens warnings modal', () => {
    const onOpenWarnings = vi.fn();
    const props = makeHomeProps({
      homePreset: 'three-columns',
      homeWidgets: ['media', 'vehicle_tpms', 'clock_weather'],
    });

    render(
      <HomeView
        {...props}
        telemetry={{
          ...TEST_TELEMETRY,
          voltage12v: 11.4,
        }}
        onOpenWarnings={onOpenWarnings}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
      />,
    );

    const alertsBtn = screen.getByTestId('home-alerts-button');
    expect(alertsBtn).toBeInTheDocument();
    fireEvent.click(alertsBtn);
    expect(onOpenWarnings).toHaveBeenCalledTimes(1);
  });

  it('switches home layout scenarios from inline edit mode when onApplyHomeScenario is provided', () => {
    vi.useFakeTimers();
    const onApplyHomeScenario = vi.fn();
    const props = makeHomeProps({
      homePreset: 'bottom-row',
      homeWidgets: ['media', 'clock_weather', 'map'],
    });

    const { container } = render(
      <HomeView
        {...props}
        expandedWidget={null}
        onToggleExpandWidget={vi.fn()}
        onReplaceWidget={vi.fn()}
        onApplyHomeScenario={onApplyHomeScenario}
      />,
    );

    const mapSlot = container.querySelector('[data-widget-slot="map"]') as HTMLElement;
    fireEvent.pointerDown(mapSlot, { button: 0, clientX: 100, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    const scenarioGroup = screen.getByRole('group', { name: 'Сценарий главного экрана' });
    const doneBtn = screen.getByRole('button', { name: 'Готово' });
    expect(scenarioGroup.parentElement?.className).toContain('flex-col');
    expect(
      scenarioGroup.compareDocumentPosition(doneBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(scenarioGroup).getByRole('button', { name: 'Город' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(scenarioGroup).getByRole('button', { name: 'Парковка' }));
    expect(onApplyHomeScenario).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'parking', widgets: ['parking', 'weather', 'apps'] }),
    );
  });
});

describe('MoonDrive Signature themes', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  it.each(['signature', 'obsidian'] as const)('preserves the wallpaper and widget layout in %s', (theme) => {
    const props = makeHomeProps({ homePreset: 'bottom-row', homeWidgets: ['media', 'parking', 'speed_trip'] });
    const expand = vi.fn();
    const { container, rerender } = render(<HomeView {...props} interfaceTheme={theme}
      backgroundStyle="kitsune" liveSpeedKmh={42} liveSpeedSource="GPS"
      expandedWidget={null} onToggleExpandWidget={expand} />);
    expect(container.querySelector('[data-signature-home]')).toHaveAttribute('data-signature-home', theme);
    expect(container.querySelector('[data-signature-wallpaper] img')).toHaveAttribute('src', expect.stringContaining('kitsune_bg'));
    expect(Array.from(container.querySelectorAll('[data-widget-slot]')).map(e => e.getAttribute('data-widget-slot')))
      .toEqual(['media', 'parking', 'speed_trip']);
    const gauge = container.querySelector('[data-signature-speed]')!;
    expect(gauge).toHaveTextContent('42');
    expect(gauge).toHaveTextContent('GPS');
    expect(Boolean(gauge.querySelector('svg'))).toBe(theme === 'obsidian');
    fireEvent.click(gauge);
    expect(expand).toHaveBeenCalledWith('speed_trip');
    rerender(<HomeView {...props} interfaceTheme="vision" backgroundStyle="kitsune"
      expandedWidget={null} onToggleExpandWidget={expand} />);
    expect(container.querySelector('[data-signature-home]')).toBeNull();
    expect(container.querySelector('[data-vision-wall="kitsune"]')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-widget-slot]')).toHaveLength(3);
  });

  it('shows unavailable speed honestly and opens existing parking without adding it permanently', () => {
    const props = makeHomeProps({ homePreset: 'bottom-row', homeWidgets: ['media', 'clock_weather', 'speed_trip'] });
    const expand = vi.fn();
    const { container } = render(<HomeView {...props} interfaceTheme="signature"
      liveSpeedKmh={null} liveSpeedSource={null} backgroundStyle="crane"
      expandedWidget={null} onToggleExpandWidget={expand} />);
    expect(container.querySelector('[data-signature-speed]')).toHaveAttribute('data-speed-available','false');
    expect(container.querySelector('.signature-speed-value')).toHaveTextContent('—');
    fireEvent.click(container.querySelector('.signature-parking')!);
    expect(expand).toHaveBeenCalledWith('parking');
    expect(container.querySelector('[data-widget-slot="parking"]')).toBeNull();
    expect(container.querySelector('[data-signature-wallpaper] img')).toHaveAttribute('src', expect.stringContaining('crane_bg'));
  });

  it('preserves a configured taxi layout when switching themes', () => {
    const props = makeHomeProps({ homePreset: 'three-columns', homeWidgets: ['media', 'parking', 'speed_trip'] });
    const { container } = render(<HomeView {...props} interfaceTheme="obsidian"
      expandedWidget={null} onToggleExpandWidget={vi.fn()} />);
    expect(container.querySelector('[data-home-theme="obsidian"]')).toBeInTheDocument();
    expect(container.querySelector('[data-taxi-preset="true"]')).toBeInTheDocument();
    expect(container.querySelector('[data-signature-home]')).toBeNull();
    expect(container.querySelectorAll('[data-widget-slot]')).toHaveLength(3);
  });
});
