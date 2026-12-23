// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type { CanBusStatus, CarTelemetry, GpsReading } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { EngineWarmupCardWidget } from './EngineWarmupCardWidget';
import { HomeCompassWidget } from './HomeCompassWidget';
import { HomeTpmsWidget } from './HomeTpmsWidget';
import { MaintenanceCardWidget } from './MaintenanceCardWidget';
import { VehicleMetricsWidget } from './VehicleMetricsWidget';
import { VehicleTpmsWidget } from './VehicleTpmsWidget';

const TELEMETRY: CarTelemetry = {
  gear: 'D',
  speedKmh: 65,
  rpm: 1950,
  avgSpeedKmh: 45,
  tripKm: 24,
  odometerKm: 52300,
  driveMinutes: 30,
  fuelLevelPct: 72,
  tripFuelLiters: 2.1,
  batterySoc: 82,
  voltage12v: 14.1,
  coolantTempC: 58,
  outsideTempC: 6,
  cabinTempC: 21,
  doorsLocked: true,
  trunkOpen: false,
  headlightsOn: true,
  seatHeatLeft: 0,
  seatHeatRight: 0,
  recirculation: false,
  defrostFront: false,
  tiresBar: {
    fl: { bar: 2.3, tempC: 24 },
    fr: { bar: 2.3, tempC: 24 },
    rl: { bar: 2.2, tempC: 23 },
    rr: { bar: 2.2, tempC: 23 },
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
  speedKmh: 65,
  headingDeg: 90,
  accuracyM: 5,
  altitudeM: 140,
  error: null,
};

describe('Auto widgets landscape & borderless polish', () => {
  beforeEach(() => {
    setLanguage('ru');
  });

  it('renders HomeTpmsWidget and HomeCompassWidget without borders or rings', () => {
    const { container: tpmsContainer } = render(
      <HomeTpmsWidget telemetry={TELEMETRY} tpmsUnit="bar" />,
    );
    expect(tpmsContainer.innerHTML).not.toContain('border-r');
    expect(tpmsContainer.innerHTML).not.toContain('border-b');
    expect(tpmsContainer.innerHTML).not.toContain('ring-2');
    expect(tpmsContainer.innerHTML).toContain('text-[15px]');

    const { container: compassContainer } = render(
      <HomeCompassWidget gps={GPS} reduceMotion />,
    );
    expect(compassContainer.innerHTML).not.toContain('border-zinc-900/15');
    expect(compassContainer.innerHTML).toContain('bg-zinc-900/[0.06]');
    expect(screen.getByText(/90°/)).toBeInTheDocument();
  });

  it('renders VehicleTpmsWidget with enlarged digits and light-theme tonal surfaces', () => {
    const { container } = render(
      <VehicleTpmsWidget
        size="full"
        telemetry={TELEMETRY}
        canStatus={CAN_STATUS}
        tpmsUnit="bar"
        vehicleName="MoonDrive"
        onOpenVehicleView={vi.fn()}
        onCycleSize={vi.fn()}
      />,
    );
    expect(container.innerHTML).not.toContain('bg-zinc-50');
    expect(container.innerHTML).toContain('bg-zinc-100/85');
    expect(container.innerHTML).toContain('text-3xl sm:text-4xl');
  });

  it('renders EngineWarmupCardWidget, MaintenanceCardWidget, and VehicleMetricsWidget in horizontal full mode', () => {
    const { container: warmupContainer } = render(
      <EngineWarmupCardWidget
        size="full"
        telemetry={TELEMETRY}
        onCycleSize={vi.fn()}
      />,
    );
    expect(warmupContainer.innerHTML).toContain('md:grid-cols-[minmax(0,1.25fr)_minmax(240px,0.9fr)]');
    expect(warmupContainer.innerHTML).toContain('text-6xl sm:text-7xl');

    const { container: maintContainer } = render(
      <MaintenanceCardWidget
        size="full"
        now={new Date('2026-12-23T12:00:00Z')}
        telemetry={TELEMETRY}
        maintenanceSettings={DEFAULT_SETTINGS.maintenanceSettings}
        firstAidSettings={DEFAULT_SETTINGS.firstAidSettings}
        weather={null}
        onCycleSize={vi.fn()}
      />,
    );
    expect(maintContainer.innerHTML).toContain('md:grid-cols-[minmax(260px,42%)_minmax(0,1fr)]');
    expect(maintContainer.innerHTML).not.toContain('bg-zinc-50');

    const { container: metricsContainer } = render(
      <VehicleMetricsWidget
        size="full"
        telemetry={TELEMETRY}
        vehicleSettings={DEFAULT_SETTINGS.vehicleSettings}
        maintenanceSettings={DEFAULT_SETTINGS.maintenanceSettings}
        safetySettings={DEFAULT_SETTINGS.safetySettings}
        language="ru"
        onCycleSize={vi.fn()}
      />,
    );
    expect(metricsContainer.innerHTML).toContain('lg:grid-cols-4');
  });
});
