// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type { WeatherData } from '../../hooks/useWeather';
import type { CanBusStatus, CarTelemetry, GpsReading } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { RoadChecklistView } from './RoadChecklistView';
import { WeatherView } from './WeatherView';

const TELEMETRY: CarTelemetry = {
  gear: 'P',
  speedKmh: 0,
  rpm: 800,
  avgSpeedKmh: 40,
  tripKm: 12,
  odometerKm: 52300,
  driveMinutes: 20,
  fuelLevelPct: 70,
  tripFuelLiters: 1.2,
  batterySoc: 80,
  voltage12v: 13.8,
  coolantTempC: 88,
  outsideTempC: 5,
  cabinTempC: 21,
  doorsLocked: true,
  trunkOpen: false,
  headlightsOn: true,
  seatHeatLeft: 0,
  seatHeatRight: 0,
  recirculation: false,
  defrostFront: false,
  tiresBar: {
    fl: { bar: 2.3, tempC: 22 },
    fr: { bar: 2.3, tempC: 22 },
    rl: { bar: 2.2, tempC: 21 },
    rr: { bar: 2.2, tempC: 21 },
  },
};

const CAN_STATUS: CanBusStatus = {
  connected: true,
  source: 'obd-ble',
  protocol: 'ISO 15765-4',
  adapterName: 'ELM327 BT',
  baudRate: 38400,
  dtcCount: 0,
  dtcCodes: [],
  lastFrameAt: Date.now(),
  error: null,
};

const GPS: GpsReading = {
  available: true,
  latitude: 55.75,
  longitude: 37.61,
  speedKmh: 0,
  headingDeg: 90,
  accuracyM: 5,
  altitudeM: 140,
  error: null,
};

const WEATHER: WeatherData = {
  locationLabel: 'Москва',
  temperatureC: 4,
  apparentTempC: 1,
  humidityPct: 78,
  windKmh: 16,
  weatherCode: 3,
  isDay: true,
  updatedAt: Date.now(),
  currentHourIndex: 0,
  hourly3h: [],
  hourly12h: [],
  todayHours: [
    {
      timeIso: '2026-12-23T12:00',
      timeLabel: '12:00',
      hour: 12,
      temperatureC: 4,
      apparentTempC: 1,
      weatherCode: 3,
      isDay: true,
      precipProbPct: 20,
      precipitationMm: 0,
      windKmh: 16,
      windGustsKmh: 24,
      humidityPct: 78,
      dewPointC: 1,
    },
    {
      timeIso: '2026-12-23T13:00',
      timeLabel: '13:00',
      hour: 13,
      temperatureC: 5,
      apparentTempC: 2,
      weatherCode: 3,
      isDay: true,
      precipProbPct: 25,
      precipitationMm: 0,
      windKmh: 14,
      windGustsKmh: 21,
      humidityPct: 75,
      dewPointC: 1,
    },
  ],
  daily5d: [
    { dateIso: '2026-12-23', dayLabel: 'Сегодня', weatherCode: 3, tempMinC: 1, tempMaxC: 6, sunrise: '08:55', sunset: '15:58' },
  ],
};

describe('WeatherView & RoadChecklistView borderless contrast polish', () => {
  beforeEach(() => {
    setLanguage('ru');
  });

  it('renders WeatherView with high-contrast zinc-100/85 cards and crisp white/95 inner tiles', () => {
    const { container } = render(
      <WeatherView
        weather={WEATHER}
        weatherLoading={false}
        weatherError={null}
        gps={GPS}
        now={new Date('2026-12-23T12:00:00Z')}
        onRefreshWeather={vi.fn()}
      />,
    );

    expect(container.innerHTML).not.toMatch(/\bbg-zinc-50(?![0-9])/);
    expect(container.innerHTML).toContain('bg-zinc-100/85');
    expect(container.innerHTML).toContain('bg-white/95');

    const tomorrowBtn = screen.getByRole('button', { name: 'Завтра' });
    fireEvent.click(tomorrowBtn);
    expect(tomorrowBtn.className).toContain('bg-zinc-200/85');
  });

  it('renders RoadChecklistView without pale bg-zinc-50 tiles or cross/row border dividers', () => {
    const { container } = render(
      <RoadChecklistView
        now={new Date('2026-12-23T12:00:00Z')}
        telemetry={TELEMETRY}
        canStatus={CAN_STATUS}
        tempUnit="c"
        maintenanceSettings={DEFAULT_SETTINGS.maintenanceSettings}
        weather={WEATHER}
        weatherLoading={false}
        weatherError={null}
        safetySettings={DEFAULT_SETTINGS.safetySettings}
        onRefreshWeather={vi.fn()}
        onOpenTelemetry={vi.fn()}
      />,
    );

    expect(container.innerHTML).not.toMatch(/\bbg-zinc-50(?![0-9])/);
    expect(container.innerHTML).not.toContain('border-b border-zinc-200');
    expect(container.innerHTML).not.toContain('border-r sm:border-zinc-200');
    expect(container.innerHTML).not.toContain('border-t border-zinc-200');

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThan(0);
    fireEvent.click(checkboxes[0]);
    expect(checkboxes[0]).toHaveAttribute('aria-checked', 'true');
  });
});
