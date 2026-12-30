// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type { CanBusStatus, CarTelemetry, GpsReading } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { SpeedTripWidget } from './SpeedTripWidget';

const BASE_TELEMETRY: CarTelemetry = {
  gear: 'D',
  speedKmh: 84,
  rpm: 2350,
  avgSpeedKmh: 52,
  tripKm: 34.5,
  odometerKm: 98400,
  driveMinutes: 40,
  fuelLevelPct: 58,
  tripFuelLiters: 2.8,
  batterySoc: null,
  voltage12v: 14.2,
  coolantTempC: 90,
  outsideTempC: 12,
  cabinTempC: 21,
  doorsLocked: true,
  trunkOpen: false,
  headlightsOn: true,
  seatHeatLeft: 0,
  seatHeatRight: 0,
  recirculation: false,
  defrostFront: false,
  tiresBar: {
    fl: { bar: 2.3, tempC: 25 },
    fr: { bar: 2.3, tempC: 25 },
    rl: { bar: 2.2, tempC: 24 },
    rr: { bar: 2.2, tempC: 24 },
  },
};

const BASE_CAN: CanBusStatus = {
  connected: true,
  source: 'obd-ble',
  protocol: 'ISO 15765-4',
  adapterName: 'ELM327',
  baudRate: 38400,
  dtcCount: 0,
  dtcCodes: [],
  lastFrameAt: 1_700_000_000_000,
  error: null,
};

const BASE_GPS: GpsReading = {
  available: true,
  latitude: 43.24,
  longitude: 76.89,
  speedKmh: 82,
  headingDeg: 90,
  altitudeM: 800,
  accuracyM: 5,
  error: null,
};

describe('SpeedTripWidget', () => {
  beforeEach(() => {
    setLanguage('ru');
  });

  it('highlights overspeed in red without drop-shadow glow in compact mode', () => {
    render(
      <SpeedTripWidget
        size="compact"
        telemetry={BASE_TELEMETRY}
        canStatus={BASE_CAN}
        gps={BASE_GPS}
        speedUnit="kmh"
        distanceUnit="km"
        language="ru"
        safetySettings={{
          ...DEFAULT_SETTINGS.safetySettings,
          speedLimitAlert: true,
          speedLimitKmh: 60,
          osmRoadAssistEnabled: false,
        }}
        onCycleSize={vi.fn()}
      />,
    );

    const speedNode = screen.getByText('84');
    expect(speedNode).toHaveClass('text-red-500');
    expect(speedNode.className).not.toContain('drop-shadow');
    expect(screen.getByText('2350')).toBeInTheDocument();
    expect(screen.getByText('58%')).toBeInTheDocument();
  });

  it('renders column and full speedometer views with trip and OBD telemetry', () => {
    const { rerender } = render(
      <SpeedTripWidget
        size="column"
        telemetry={{ ...BASE_TELEMETRY, speedKmh: 60 }}
        canStatus={BASE_CAN}
        gps={BASE_GPS}
        speedUnit="kmh"
        distanceUnit="km"
        language="ru"
        onCycleSize={vi.fn()}
      />,
    );

    expect(screen.getByText('60')).toBeInTheDocument();
    expect(screen.getByText('2350')).toBeInTheDocument();
    expect(screen.getByText('14.2 В')).toBeInTheDocument();

    rerender(
      <SpeedTripWidget
        size="full"
        telemetry={{ ...BASE_TELEMETRY, speedKmh: 112 }}
        canStatus={BASE_CAN}
        gps={BASE_GPS}
        speedUnit="kmh"
        distanceUnit="km"
        language="ru"
        onCycleSize={vi.fn()}
      />,
    );

    expect(screen.getByText('112')).toBeInTheDocument();
    expect(screen.getByText('0 кодов')).toBeInTheDocument();
  });

  it('keeps taxi speed, parking timer and all telemetry in separate layout regions', () => {
    const {container}=render(<SpeedTripWidget size="column" taxiMode
      telemetry={{...BASE_TELEMETRY,speedKmh:8,tripKm:25.5,tripFuelLiters:2.24}}
      canStatus={BASE_CAN} gps={BASE_GPS} speedUnit="kmh" distanceUnit="km" language="ru"
      maintenanceSettings={{...DEFAULT_SETTINGS.maintenanceSettings,currency:'KZT',fuelPrice:205}}
      onCycleSize={vi.fn()}/>);
    const speed=container.querySelector('[data-taxi-speed-readout]')!;
    const metrics=container.querySelector('[data-taxi-speed-metrics]')!;
    expect(speed).toHaveTextContent('8');
    expect(speed.querySelector('.taxi-speed-value')).toHaveTextContent('8');
    expect(metrics.children).toHaveLength(4);
    expect(metrics).toHaveTextContent('25.5 км');
    expect(metrics).toHaveTextContent('459 ₸');
    expect(metrics.querySelector('.taxi-speed-metric-value')).toBeInTheDocument();
    expect(speed.nextElementSibling).toBe(metrics);
    expect(container.querySelector('[data-taxi-timer-card]')).toBeInTheDocument();
    expect(speed.closest('[data-taxi-speed-card]')).not.toHaveClass('overflow-hidden');
  });

});
