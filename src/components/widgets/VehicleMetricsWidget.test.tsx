// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LauncherOverlayContext } from '../LauncherOverlayContext';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import { setLanguage } from '../../utils/i18n';
import { sanitizeLauncherSettings } from '../../utils/validation';
import type { CarTelemetry, ObdDiagnosticsState } from '../../types/launcher';
import { VehicleMetricsWidget } from './VehicleMetricsWidget';

const SAMPLE_TELEMETRY: CarTelemetry = {
  gear: 'D',
  speedKmh: 60,
  rpm: 2100,
  avgSpeedKmh: 42,
  tripKm: 18,
  odometerKm: 120000,
  driveMinutes: 25,
  fuelLevelPct: 84,
  tripFuelLiters: 1.5,
  batterySoc: 78,
  voltage12v: 14.2,
  coolantTempC: 91,
  outsideTempC: 12,
  cabinTempC: 22,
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

const SAMPLE_OBD: ObdDiagnosticsState = {
  demo: true,
  vin: '',
  mil: null,
  readiness: null,
  dtc: null,
  dtcBusy: false,
  ff: null,
  ffBusy: false,
  values: {
    oil: 98,
    oilp: 2.4,
    cons: 8.5,
    volt: 14.2,
    tmp: 91,
  },
  history: {},
  minMax: {},
  log: [],
  showPoll: false,
  counters: { tx: 0, rx: 0, timeouts: 0 },
};

describe('VehicleMetricsWidget', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('renders 4 customizable metric tiles and lets users replace or swap metrics', () => {
    const onUpdateMetrics = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);

    render(
      <LauncherOverlayContext.Provider
        value={{ frameEl: null, modalHostEl: host, dropdownHostEl: null }}
      >
        <VehicleMetricsWidget
          size="compact"
          metrics={['range', 'fuelLiters', 'cabinTemp', 'voltage']}
          telemetry={SAMPLE_TELEMETRY}
          obdState={SAMPLE_OBD}
          vehicleSettings={DEFAULT_SETTINGS.vehicleSettings}
          maintenanceSettings={{ ...DEFAULT_SETTINGS.maintenanceSettings, tankLiters: 55 }}
          safetySettings={DEFAULT_SETTINGS.safetySettings}
          language="ru"
          onUpdateMetrics={onUpdateMetrics}
          onCycleSize={vi.fn()}
        />
      </LauncherOverlayContext.Provider>,
    );

    const section = screen.getByRole('region', { name: 'Показатели авто' });
    expect(within(section).getByText('544')).toBeInTheDocument();
    expect(within(section).getByText('46')).toBeInTheDocument();
    expect(within(section).getByText('22')).toBeInTheDocument();
    expect(within(section).getByText('14.2')).toBeInTheDocument();

    // Tap cabinTemp tile to switch it to oilTemp
    fireEvent.click(within(section).getByRole('button', { name: /Температура в салоне/ }));
    const dialog = screen.getByRole('dialog', { name: 'Выбор параметра' });
    expect(within(dialog).getAllByLabelText('Выбран')).toHaveLength(4);
    expect(within(dialog).queryByRole('button', { name: /Режим езды/ })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Температура масла/ }));
    expect(onUpdateMetrics).toHaveBeenCalledWith(['range', 'fuelLiters', 'oilTemp', 'voltage']);

    // Selecting an already used metric swaps slots instead of duplicating
    fireEvent.click(within(section).getByRole('button', { name: /Запас хода/ }));
    const dialog2 = screen.getByRole('dialog', { name: 'Выбор параметра' });
    fireEvent.click(within(dialog2).getByRole('button', { name: /Аккумулятор/ }));
    expect(onUpdateMetrics).toHaveBeenLastCalledWith([
      'voltage',
      'fuelLiters',
      'cabinTemp',
      'range',
    ]);

    host.remove();
  });

  it('sanitizes vehicleWidgetMetrics to 4 unique valid keys', () => {
    const sanitized = sanitizeLauncherSettings(
      {
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          homeWidgets: ['media', 'vehicle_metrics', 'clock_weather'],
          vehicleWidgetMetrics: [
            'oilTemp',
            'oilTemp',
            'voltage',
            'invalid' as never,
          ],
        },
      },
      DEFAULT_SETTINGS,
    );

    expect(sanitized.launcherLayout.homeWidgets).toContain('vehicle_metrics');
    expect(sanitized.launcherLayout.vehicleWidgetMetrics).toHaveLength(4);
    expect(sanitized.launcherLayout.vehicleWidgetMetrics?.slice(0, 2)).toEqual([
      'oilTemp',
      'voltage',
    ]);
  });
});
