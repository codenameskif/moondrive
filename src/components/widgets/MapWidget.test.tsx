// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, WIDGET_CATALOG } from '../../data/defaults';
import type { GpsReading } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { clearGpsTrack, saveGpsTrack } from '../../utils/gpsTrack';
import { sanitizeLauncherSettings } from '../../utils/validation';
import { MapWidget, latLonToWorldPx } from './MapWidget';

const SAMPLE_GPS: GpsReading = {
  available: true,
  latitude: 51.1605,
  longitude: 71.4704,
  headingDeg: 90,
  altitudeM: 350,
  speedKmh: 58,
  accuracyM: 8,
  satellites: 11,
  error: null,
};

describe('MapWidget', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    clearGpsTrack();
  });

  it('computes Web Mercator coordinates and does not render Carto API-key-gated tiles', () => {
    const origin = latLonToWorldPx(0, 0, 0);
    expect(origin.x).toBeCloseTo(128, 3);
    expect(origin.y).toBeCloseTo(128, 3);

    const { container } = render(
      <MapWidget
        size="compact"
        gps={SAMPLE_GPS}
        isDark
        onOpenMaps={vi.fn()}
        onCycleSize={vi.fn()}
      />,
    );

    const imgs = Array.from(container.querySelectorAll('img'));
    expect(imgs.some((img) => img.src.includes('cartocdn.com'))).toBe(false);
  });

  it('renders compact map widget with street, speed limit, compass, and open action', () => {
    const onOpenMaps = vi.fn();
    const onCycleSize = vi.fn();
    saveGpsTrack([
      { lat: 51.16, lng: 71.47, speedKmh: 40, timestamp: Date.now() - 2000 },
      { lat: 51.1605, lng: 71.4704, speedKmh: 58, timestamp: Date.now() - 500 },
    ]);

    render(
      <MapWidget
        size="compact"
        gps={SAMPLE_GPS}
        telemetrySpeedKmh={62}
        osmRoadInfo={{
          streetName: 'пр. Мангилик Ел',
          speedLimitKmh: 60,
          highwayClass: 'primary',
          inTunnel: false,
          upcomingHazard: null,
          tileCached: true,
        }}
        isDark
        onOpenMaps={onOpenMaps}
        onCycleSize={onCycleSize}
      />,
    );

    expect(screen.getByText('Карта')).toBeInTheDocument();
    expect(screen.getByText('пр. Мангилик Ел')).toBeInTheDocument();
    expect(screen.getByText('60')).toBeInTheDocument();
    expect(screen.getByText(/В 90°/)).toBeInTheDocument();
    expect(screen.getByText('62')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть карту' }));
    expect(onOpenMaps).toHaveBeenCalledTimes(1);
  });

  it('renders expanded full footer with track point count and opens map when clicking footer or button', () => {
    const onOpenMaps = vi.fn();
    saveGpsTrack([
      { lat: 51.16, lng: 71.47, speedKmh: 30, timestamp: Date.now() - 3000 },
      { lat: 51.161, lng: 71.471, speedKmh: 70, timestamp: Date.now() - 1000 },
    ]);

    render(
      <MapWidget
        size="full"
        gps={SAMPLE_GPS}
        telemetrySpeedKmh={null}
        speedUnit="mph"
        isDark={false}
        onOpenMaps={onOpenMaps}
        onCycleSize={vi.fn()}
      />,
    );

    const trackLabel = screen.getByText(/Трек: 2 точек/);
    expect(trackLabel).toBeInTheDocument();
    expect(screen.getByText('миль/ч')).toBeInTheDocument();

    fireEvent.click(trackLabel);
    expect(onOpenMaps).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole('button', { name: 'Открыть карту' })[0]);
    expect(onOpenMaps).toHaveBeenCalledTimes(2);
  });

  it('offers a reversible workspace scheme only when there is a real route', async () => {
    const {clearActiveRouteDestination,saveActiveRouteDestination}=await import('../../utils/mapNavigation');
    clearActiveRouteDestination();
    const widget=<MapWidget workspace size="column" gps={SAMPLE_GPS} isDark onOpenMaps={vi.fn()}/>;
    const first=render(widget);
    expect(screen.queryByRole('button',{name:'Схема маршрута'})).toBeNull();
    first.unmount();
    saveActiveRouteDestination({name:'Цель',lat:51.175,lng:71.49},0,{
      coords:[[51.1605,71.4704],[51.175,71.49]],distanceMeters:2400,durationMillis:240000
    });
    try{
      const {container}=render(widget);
      fireEvent.click(screen.getByRole('button',{name:'Схема маршрута'}));
      expect(container.querySelector('polyline[stroke-width="8"]')).not.toBeNull();
      fireEvent.click(screen.getByRole('button',{name:'Вернуться к карте'}));
      expect(screen.getByRole('button',{name:'Схема маршрута'})).toHaveAttribute('aria-pressed','false');
    }finally{clearActiveRouteDestination()}
  });

  it('mirrors active route polyline, destination marker, and remaining ETA/distance', async () => {
    const { clearActiveRouteDestination, saveActiveRouteDestination } = await import(
      '../../utils/mapNavigation'
    );
    clearActiveRouteDestination();
    saveActiveRouteDestination(
      { name: 'Аэропорт', lat: 51.175, lng: 71.49 },
      0,
      {
        coords: [
          [51.1605, 71.4704],
          [51.168, 71.48],
          [51.175, 71.49],
        ],
        distanceMeters: 2400,
        durationMillis: 4 * 60_000,
      },
    );

    const { container } = render(
      <MapWidget
        size="compact"
        gps={SAMPLE_GPS}
        isDark
        onOpenMaps={vi.fn()}
        onCycleSize={vi.fn()}
      />,
    );

    expect(screen.getByText('Аэропорт')).toBeInTheDocument();
    expect(screen.getByText(/4 мин · 2\.1 км/)).toBeInTheDocument();
    expect(container.querySelectorAll('polyline').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('circle[fill="#ef4444"]')).not.toBeNull();

    clearActiveRouteDestination();
  });

  it('displays turn-by-turn maneuver cue and arrival ETA on active route', async () => {
    const { clearActiveRouteDestination, saveActiveRouteDestination } = await import(
      '../../utils/mapNavigation'
    );
    clearActiveRouteDestination();
    saveActiveRouteDestination(
      { name: 'ТЦ Хан Шатыр', lat: 51.1325, lng: 71.4037 },
      0,
      {
        coords: [
          [51.1605, 71.4704],
          [51.158, 71.466],
          [51.1325, 71.4037],
        ],
        distanceMeters: 6200,
        durationMillis: 9 * 60_000,
        nextManeuver: {
          type: 'right',
          streetName: 'ул. Достык',
          label: 'Поверните направо на ул. Достык',
          distanceMeters: 420,
          cumDistanceM: 420,
          location: [51.158, 71.466],
        },
        steps: [
          {
            type: 'right',
            streetName: 'ул. Достык',
            label: 'Поверните направо на ул. Достык',
            distanceMeters: 420,
            cumDistanceM: 420,
            location: [51.158, 71.466],
          },
          {
            type: 'arrive',
            streetName: 'ТЦ Хан Шатыр',
            label: 'Вы прибыли в пункт назначения',
            distanceMeters: 5780,
            cumDistanceM: 6200,
            location: [51.1325, 71.4037],
          },
        ],
      },
    );

    render(
      <MapWidget
        size="column"
        gps={SAMPLE_GPS}
        isDark
        onOpenMaps={vi.fn()}
        onCycleSize={vi.fn()}
      />,
    );

    expect(screen.getByText(/Поверните направо на ул\. Достык/)).toBeInTheDocument();
    expect(screen.getByText(/через /)).toBeInTheDocument();
    expect(screen.getByText(/прибытие в \d{2}:\d{2}/)).toBeInTheDocument();

    clearActiveRouteDestination();
  });

  it('is registered in WIDGET_CATALOG and preserved by sanitizeLauncherSettings', () => {
    expect(WIDGET_CATALOG.map.title).toBe('Карта');
    const sanitized = sanitizeLauncherSettings(
      {
        ...DEFAULT_SETTINGS,
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          homeWidgets: ['media', 'map', 'speed_trip'],
        },
      },
      DEFAULT_SETTINGS,
    );
    expect(sanitized.launcherLayout.homeWidgets).toContain('map');
    expect(sanitized.launcherLayout.widgetSizes.map).toBe('compact');
  });
});
