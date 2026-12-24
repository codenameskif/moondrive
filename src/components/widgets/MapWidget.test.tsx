// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, WIDGET_CATALOG } from '../../data/defaults';
import type { GpsReading } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { clearGpsTrack, saveGpsTrack } from '../../utils/gpsTrack';
import { sanitizeLauncherSettings } from '../../utils/validation';
import { MapWidget, buildMiniMapTiles, latLonToWorldPx } from './MapWidget';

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

  it('computes Web Mercator coordinates and 3x3 Carto tile grid matching theme', () => {
    const origin = latLonToWorldPx(0, 0, 0);
    expect(origin.x).toBeCloseTo(128, 3);
    expect(origin.y).toBeCloseTo(128, 3);

    const dark = buildMiniMapTiles(51.1605, 71.4704, 15, true);
    expect(dark.tiles).toHaveLength(9);
    expect(dark.tiles[0].url).toContain('/dark_all/15/');

    const light = buildMiniMapTiles(51.1605, 71.4704, 14, false);
    expect(light.tiles[0].url).toContain('/light_all/14/');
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

  it('renders expanded full footer with track point count and button', () => {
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

    expect(screen.getByText(/Трек: 2 точек/)).toBeInTheDocument();
    expect(screen.getByText('миль/ч')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Открыть карту' })[0]);
    expect(onOpenMaps).toHaveBeenCalledTimes(1);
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
