// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setLanguage } from '../../utils/i18n';
import { MapView } from './MapView';
import type { CarTelemetry, GpsReading, OsmRoadMatch } from '../../types/launcher';

// Unit-test the map HUD without relying on a GPU. A separate test exercises
// the real failure handoff to the local schematic.
const renderer = vi.hoisted(() => ({ fail: false }));
vi.mock('../map/OpenFreeVectorMap', async () => {
  const { useEffect } = await import('react');
  return { OpenFreeVectorMap: ({ onUnavailable }: { onUnavailable?: () => void }) => {
    useEffect(() => { if (renderer.fail) onUnavailable?.(); }, [onUnavailable]);
    return <div data-testid="vector-renderer" />;
  } };
});

const baseGps: GpsReading = {
  available: true,
  latitude: 55.751244,
  longitude: 37.618423,
  headingDeg: 90,
  altitudeM: 140,
  speedKmh: 58,
  accuracyM: 5,
  error: null,
};

const baseTelemetry: CarTelemetry = {
  gear: 'D',
  speedKmh: 58,
  rpm: 1800,
  avgSpeedKmh: 42,
  tripKm: 12.4,
  odometerKm: 45120,
  driveMinutes: 18,
  fuelLevelPct: 68,
  tripFuelLiters: 1.2,
  batterySoc: null,
  voltage12v: 13.8,
  coolantTempC: 90,
  outsideTempC: 14,
  cabinTempC: 21,
  doorsLocked: true,
  trunkOpen: false,
  headlightsOn: true,
  seatHeatLeft: 0,
  seatHeatRight: 0,
  recirculation: false,
  defrostFront: false,
  tiresBar: {
    fl: { bar: 2.2, tempC: 24 },
    fr: { bar: 2.2, tempC: 24 },
    rl: { bar: 2.2, tempC: 23 },
    rr: { bar: 2.2, tempC: 23 },
  },
};

const baseOsm: OsmRoadMatch = {
  streetName: 'Тверская улица',
  speedLimitKmh: 60,
  highwayClass: 'primary',
  inTunnel: false,
  upcomingHazard: null,
  tileCached: true,
};

describe('MapView', () => {
  beforeEach(async () => {
    // Тесты ищут русские подписи: язык не должен зависеть от окружения
    renderer.fail = false;
    await setLanguage('ru');
    window.localStorage.removeItem('moondrive:active-route:v1');
    window.localStorage.removeItem('moondrive:gps-track:v1');
  });

  it('renders HUD telemetry and shortcuts independently of the vector renderer', () => {
    const { container } = render(
      <MapView
        isDark
        gps={baseGps}
        telemetry={baseTelemetry}
        osmRoadInfo={baseOsm}
        quickMapApp="yandex"
        speedUnit="kmh"
        language="ru"
      />,
    );

    expect(screen.getByTestId('vector-renderer')).toBeTruthy();
    expect(screen.getByText('58')).toBeTruthy();
    expect(screen.getByText('60')).toBeTruthy();
    expect(screen.getByText('Тверская улица')).toBeTruthy();
    expect(screen.getByText('Дом')).toBeTruthy();
    expect(screen.getByText('Работа')).toBeTruthy();
    expect(screen.queryByText('АЗС')).toBeNull();
    fireEvent.focus(screen.getByLabelText('Поиск адреса или места...'));
    expect(screen.getByText('АЗС')).toBeTruthy();
    expect(screen.getByText('СТО')).toBeTruthy();
    expect(screen.getByText('Мойка')).toBeTruthy();
    expect(screen.getByText('Парковка')).toBeTruthy();
    expect(screen.queryByText('Шиномонтаж')).toBeNull();
    expect(screen.getByText('Здесь появятся места, куда вы ездите')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Свернуть поиск'));
    expect(screen.queryByText('АЗС')).toBeNull();
    expect(screen.getByLabelText(/Открыть в/)).toBeTruthy();
    expect(screen.getByLabelText(/Компас\. В Курс 90°/)).toBeTruthy();
    expect(container.querySelector('.bg-zinc-50')).toBeNull();
  });

  it('switches to a real saved-route schematic and external navigator after renderer failure', () => {
    renderer.fail = true;
    render(<MapView isDark gps={baseGps} telemetry={baseTelemetry} quickMapApp="yandex" />);
    expect(screen.getByRole('region', { name: 'Схема маршрута' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Внешний навигатор' })).toBeTruthy();
    expect(screen.queryByTestId('vector-renderer')).toBeNull();
  });

  it('toggles 2D/3D mode without standalone pick-on-map button', () => {
    render(
      <MapView
        isDark={false}
        defaultView3D
        gps={baseGps}
        telemetry={baseTelemetry}
        osmRoadInfo={baseOsm}
        quickMapApp="google"
        speedUnit="kmh"
        language="ru"
      />,
    );

    const viewToggle = screen.getByLabelText('Переключить 2D/3D');
    expect(viewToggle.textContent).toBe('3D');
    fireEvent.click(viewToggle);
    expect(viewToggle.textContent).toBe('2D');

    expect(screen.queryByLabelText('Выбрать точку на карте')).toBeNull();
  });

  it('opens Places menu and starts assigning Home shortcut cleanly', () => {
    vi.spyOn(window.localStorage.__proto__, 'setItem');
    render(
      <MapView
        isDark
        gps={baseGps}
        telemetry={baseTelemetry}
        quickMapApp="2gis"
        language="ru"
      />,
    );

    fireEvent.click(screen.getByLabelText('Ещё места'));
    expect(screen.getByRole('dialog', { name: 'Места и точки' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Закладки' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'История' }));
    expect(screen.getByText('История поездок пуста')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Закладки' }));
    fireEvent.click(screen.getByLabelText('Изменить Дом'));
    expect(screen.getByText('Дом: нажмите на карту или выберите в поиске')).toBeTruthy();
    fireEvent.click(screen.getByText('Отменить'));
    expect(screen.queryByText('Дом: нажмите на карту или выберите в поиске')).toBeNull();
  });

  it('exposes my location button and shows notice when geolocation is unavailable', () => {
    render(
      <MapView
        isDark
        gps={{ ...baseGps, available: false, latitude: null, longitude: null }}
        telemetry={baseTelemetry}
        quickMapApp="yandex"
        language="ru"
      />,
    );

    const locBtn = screen.getByLabelText('Моё местоположение');
    expect(locBtn).toBeTruthy();
    fireEvent.click(locBtn);
    expect(screen.getByText('Не удалось определить местоположение')).toBeTruthy();
  });

  it('opens view & performance panel, customizes marker, and toggles eco mode', () => {
    window.localStorage.removeItem('moondrive:map-prefs:v1');
    render(
      <MapView
        isDark
        gps={baseGps}
        telemetry={baseTelemetry}
        quickMapApp="yandex"
        language="ru"
      />,
    );

    fireEvent.click(screen.getByLabelText('Вид и производительность'));
    expect(screen.getByRole('dialog', { name: 'Вид и производительность' })).toBeTruthy();

    fireEvent.click(screen.getByText('Стрелка'));
    fireEvent.click(screen.getByText('L'));
    fireEvent.click(screen.getByText('Правее'));

    fireEvent.click(screen.getByText('Эконом'));
    expect(screen.getByText('Эконом-режим')).toBeTruthy();
    expect((screen.getByRole('switch', { name: '3D-здания' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('switch', { name: 'Анимации' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('switch', { name: 'Свечение' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('switch', { name: 'Луч фар' }) as HTMLButtonElement).disabled).toBe(true);

    const saved = JSON.parse(window.localStorage.getItem('moondrive:map-prefs:v1') || '{}');
    expect(saved.markerStyle).toBe('arrow');
    expect(saved.markerSize).toBe('lg');
    expect(saved.markerOffset).toBe('right');
    expect(saved.perfMode).toBe('eco');

    fireEvent.click(screen.getByText('Сбросить вид карты'));
    const reset = JSON.parse(window.localStorage.getItem('moondrive:map-prefs:v1') || '{}');
    expect(reset.markerStyle).toBe('prism');
    expect(reset.perfMode).toBe('auto');
  });

  it('shows dismissible road weather alert and toggles radar preference', () => {
    window.localStorage.removeItem('moondrive:map-prefs:v1');
    render(
      <MapView
        isDark
        gps={baseGps}
        telemetry={{ ...baseTelemetry, outsideTempC: 0 }}
        osmRoadInfo={baseOsm}
        weather={{
          temperatureC: 1,
          apparentTempC: -2,
          humidityPct: 92,
          windKmh: 15,
          precipitationMm: 0.8,
          weatherCode: 61,
          isDay: true,
          locationLabel: 'Москва',
          updatedAt: Date.now(),
          hourly3h: [],
          hourly12h: [],
          daily5d: [],
        }}
        quickMapApp="yandex"
        language="ru"
      />,
    );

    expect(screen.getByText('Возможен гололёд')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Скрыть предупреждение'));
    expect(screen.queryByText('Возможен гололёд')).toBeNull();
  });

  it('restores saved active route destination on remount until cleared', () => {
    window.localStorage.setItem(
      'moondrive:active-route:v1',
      JSON.stringify({
        destination: { name: 'Красная площадь', lat: 55.7539, lng: 37.6208 },
        selectedRouteIndex: 0,
        savedAt: Date.now(),
      }),
    );

    const { unmount } = render(
      <MapView
        isDark
        gps={baseGps}
        telemetry={baseTelemetry}
        quickMapApp="yandex"
        language="ru"
      />,
    );

    expect(screen.getByText('Красная площадь')).toBeTruthy();
    unmount();

    // Still present after unmount / screen switch
    expect(window.localStorage.getItem('moondrive:active-route:v1')).toBeTruthy();

    render(
      <MapView
        isDark
        gps={baseGps}
        telemetry={baseTelemetry}
        quickMapApp="yandex"
        language="ru"
      />,
    );
    expect(screen.getByText('Красная площадь')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Сбросить маршрут'));
    expect(window.localStorage.getItem('moondrive:active-route:v1')).toBeNull();
  });

  it('shows verified lane arrows independently above the map, and hides stale or imprecise guidance', () => {
    const lat = baseGps.latitude!;
    const lng = baseGps.longitude!;
    const lanes = [
      { indications: ['left'], valid: false },
      { indications: ['straight', 'right'], valid: true, validIndication: 'right' },
      { indications: ['right'], valid: true },
    ];
    const fixture = {
      destination: { name: 'Пункт назначения', lat: lat + 0.003, lng: lng + 0.005 },
      selectedRouteIndex: 0,
      savedAt: Date.now(),
      route: {
        coords: [[lat, lng - 0.001], [lat, lng + 0.005], [lat + 0.003, lng + 0.005]],
        distanceMeters: 700, durationMillis: 70_000,
        steps: [
          { type: 'depart', label: 'Старт', streetName: '', distanceMeters: 380, cumDistanceM: 0 },
          { type: 'turn', modifier: 'right', label: 'Поверните направо · Тестовая улица',
            streetName: 'Тестовая улица', distanceMeters: 320, cumDistanceM: 380, lanes },
          { type: 'arrive', label: 'Пункт назначения', streetName: '', distanceMeters: 0, cumDistanceM: 700 },
        ],
      },
    };
    localStorage.setItem('moondrive:active-route:v1', JSON.stringify(fixture));
    const props = { isDark: true, telemetry: baseTelemetry, language: 'ru' as const, quickMapApp: 'yandex' as const };
    const { rerender } = render(<MapView {...props} gps={baseGps} />);
    const card = screen.getByTestId('route-guidance-card');
    const strip = screen.getByTestId('lane-guidance-strip');
    const trip = screen.getByTestId('route-trip-card');
    expect(card.contains(strip)).toBe(false);
    expect(card.parentElement?.contains(strip)).toBe(true);
    expect(trip.contains(screen.getByTestId('route-progress-bar'))).toBe(true);
    expect(trip.contains(screen.getByRole('button', { name: 'Сбросить маршрут' }))).toBe(true);
    expect(card.contains(screen.getByTestId('route-progress-bar'))).toBe(false);
    expect(strip.querySelectorAll('[role="listitem"]')).toHaveLength(3);
    expect(strip.querySelectorAll('[aria-current="true"]')).toHaveLength(2);
    rerender(<MapView {...props} gps={{ ...baseGps, accuracyM: 60 }} />);
    expect(screen.queryByTestId('lane-guidance-strip')).toBeNull();
    rerender(<MapView {...props} gps={{ ...baseGps, available: false, latitude: null, longitude: null }} />);
    expect(screen.queryByTestId('lane-guidance-strip')).toBeNull();
  });

  it('shows the corrected right arrow and text for an opposite maneuver at a verified route junction', () => {
    const lat=baseGps.latitude!, lng=baseGps.longitude!;
    const coords:[[number,number],[number,number],[number,number]]=[[lat-.001,lng],[lat+.002,lng],[lat+.002,lng+.004]];
    const turn = {type:'turn',modifier:'left',streetName:'Поворотная улица',
      label:'Поверните налево · Поворотная улица',distanceMeters:250,cumDistanceM:334,
      location:coords[1],lanes:[{indications:['left'],valid:true},{indications:['right'],valid:false}]};
    localStorage.setItem('moondrive:active-route:v1',JSON.stringify({
      destination:{name:'Пункт назначения',lat:coords[2][0],lng:coords[2][1]},
      savedAt:Date.now(),selectedRouteIndex:0,route:{coords,distanceMeters:585,durationMillis:70000,nextManeuver:turn,
        steps:[{type:'depart',label:'Старт',streetName:'',distanceMeters:334,cumDistanceM:0},turn,
          {type:'arrive',label:'Финиш',streetName:'',distanceMeters:0,cumDistanceM:585}]} }));
    const {container}=render(<MapView isDark={false} gps={{...baseGps,headingDeg:0}} telemetry={baseTelemetry}
      osmRoadInfo={baseOsm} language="ru" quickMapApp="yandex" />);
    const card=screen.getByTestId('route-guidance-card');
    expect(card.textContent).toContain('Поверните направо');
    expect(card.querySelector('.lucide-corner-up-right')).not.toBeNull();
    expect(card.querySelector('.lucide-corner-up-left')).toBeNull();
    expect(screen.queryByTestId('lane-guidance-strip')).toBeNull();
    expect(screen.getByTestId('route-trip-card').textContent).toContain(baseOsm.streetName);
  });

  it('renders maneuver label without ellipsis truncation on the active route card', () => {
    window.localStorage.setItem(
      'moondrive:active-route:v1',
      JSON.stringify({
        destination: {
          name: 'Длинное название улицы и ориентира для проверки переноса',
          lat: 55.7539,
          lng: 37.6208,
        },
        selectedRouteIndex: 0,
        savedAt: Date.now(),
      }),
    );

    render(
      <MapView
        isDark
        gps={baseGps}
        telemetry={baseTelemetry}
        quickMapApp="yandex"
        language="ru"
      />,
    );

    const label = screen.getByTestId('route-turn-label');
    expect(label.className).not.toContain('truncate');
    expect(label.className).toContain('break-words');
  });
});
