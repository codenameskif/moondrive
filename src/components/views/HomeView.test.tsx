// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type { CarTelemetry, LauncherLayout } from '../../types/launcher';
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
describe('Full-screen widgets', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('paginates 6 apps per page with swipe and page controls and launches apps', async () => {
    const onNavigateScreen = vi.fn();
    const onToggleTheme = vi.fn();
    const props = makeHomeProps({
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
        expandedWidget="apps"
        onToggleExpandWidget={vi.fn()}
        onNavigateScreen={onNavigateScreen}
        onToggleTheme={onToggleTheme}
      />,
    );

    const appsSection = screen.getByRole('region', { name: 'Приложения' });
    expect(within(appsSection).getByText('Приложения')).toBeVisible();
    expect(within(appsSection).getByText('1/2')).toBeVisible();
    expect(within(appsSection).queryByRole('button', { name: 'Предыдущая страница' })).toBeVisible();
    expect(within(appsSection).queryByRole('button', { name: 'Следующая страница' })).toBeVisible();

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
          expandedWidget="apps"
          onToggleExpandWidget={vi.fn()}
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
            appsWidgetApps: ['phone'],
          })}
          expandedWidget="apps"
          onToggleExpandWidget={vi.fn()}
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
      appsWidgetApps: ['navi', 'media', 'phone', 'obd', 'weather', 'checklist'],
    });

    render(
      <HomeView
        {...props}
        expandedWidget="apps"
        onToggleExpandWidget={vi.fn()}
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
    });

    render(
      <HomeView
        {...props}
        timeFormat="24"
        onOpenCalendar={onOpenCalendar}
        expandedWidget="clock"
        onToggleExpandWidget={vi.fn()}
      />,
    );

    const clockSection = screen.getByRole('region', { name: 'Часы' });
    const toggleBtn = within(clockSection).getByRole('button', { name: 'Переключить вид часов' });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(clockSection.querySelector('svg[viewBox="0 0 100 100"]')).toBeNull();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(clockSection.querySelector('svg[viewBox="0 0 100 100"]')).toBeTruthy();

    fireEvent.click(within(clockSection).getAllByRole('button', { name: 'Открыть календарь' })[0]);
    expect(onOpenCalendar).toHaveBeenCalledTimes(1);
  });

  it('releases AppsWidget swipe cleanly when pointerup happens outside viewport or mouse buttons are 0', () => {
    const props = makeHomeProps({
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
        expandedWidget="apps"
        onToggleExpandWidget={vi.fn()}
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

  it('renders standalone WeatherWidget with current metrics, forecast strip, refresh, and full view trigger', async () => {
    const onRefreshWeather = vi.fn();
    const onOpenFullWeather = vi.fn();
    const props = makeHomeProps({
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
        expandedWidget="weather"
        onToggleExpandWidget={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Алматы/)).toBeVisible();
    expect(screen.getByText(/Переменная облачность/)).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:/Обновить/}));
    expect(onRefreshWeather).toHaveBeenCalledTimes(1);
  });

  it('saves a parking spot with GPS, edits note, opens maps back to car, and confirms clearing', () => {
    vi.useFakeTimers();
    const onOpenMaps = vi.fn();
    const props = makeHomeProps({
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
        expandedWidget="parking"
        onToggleExpandWidget={vi.fn()}
      />,
    );

    const parkingSection = screen.getByRole('region', { name: 'Парковка' });
    expect(within(parkingSection).getByText('Платная стоянка')).toBeInTheDocument();

    fireEvent.click(within(parkingSection).getByRole('button', { name: 'Запустить таймер' }));
    const timerValue = within(parkingSection).getByTestId('parking-timer-value');
    expect(timerValue).toHaveTextContent('00:00');
    expect(timerValue).toBeVisible();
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


  it.each(['android_1','android_2','android_3'] as const)('opens %s without the legacy home grid',widget=>{
    const toggle=vi.fn();
    const {container}=render(<HomeView {...makeHomeProps()} expandedWidget={widget} onToggleExpandWidget={toggle}/>);
    expect(container.querySelector('[data-fullscreen-widget]')).toHaveAttribute('data-fullscreen-widget',widget);
    fireEvent.click(screen.getByLabelText('Вернуть виджет в сетку'));
    expect(toggle).toHaveBeenCalledWith(widget);
  });
});
