// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TopStatusBar } from './TopStatusBar';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { setLanguage } from '../utils/i18n';
import type {
  CanBusStatus,
  CarTelemetry,
  GpsReading,
  HardwareModules,
  NetworkLiveStatus,
  StatusBarSettings,
} from '../types/launcher';

const baseTelemetry: CarTelemetry = {
  gear: 'P',
  speedKmh: 0,
  rpm: 800,
  avgSpeedKmh: 34,
  tripKm: 12.4,
  odometerKm: 54000,
  driveMinutes: 20,
  fuelLevelPct: 62,
  tripFuelLiters: 1.1,
  batterySoc: null,
  voltage12v: 13.8,
  coolantTempC: 88,
  outsideTempC: 18,
  cabinTempC: 22,
  doorsLocked: true,
  trunkOpen: false,
  headlightsOn: false,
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

const baseCanStatus: CanBusStatus = {
  connected: false,
  source: 'disconnected',
  adapterName: null,
  protocol: null,
  baudRate: null,
  dtcCount: 0,
  dtcCodes: [],
  lastFrameAt: null,
  error: null,
};

const allDisconnectedHardware: HardwareModules = {
  wifiEnabled: false,
  wifiSsid: '',
  hotspotEnabled: false,
  bluetoothEnabled: false,
  bluetoothDevice: '',
  gsmEnabled: false,
  gsmOperator: '',
  airplaneMode: false,
  gpsEnabled: false,
};

const offlineNetwork: NetworkLiveStatus = {
  online: false,
  connectionType: null,
  effectiveType: null,
  downlinkMbps: null,
};

const noGps: GpsReading = {
  available: false,
  latitude: null,
  longitude: null,
  headingDeg: null,
  altitudeM: null,
  speedKmh: null,
  accuracyM: null,
  satellites: null,
  error: null,
};

function renderBar(overrides: {
  statusBarSettings?: Partial<StatusBarSettings>;
  hardware?: Partial<HardwareModules>;
  network?: Partial<NetworkLiveStatus>;
  gps?: Partial<GpsReading>;
  warningsCount?: number;
}) {
  const statusBarSettings: StatusBarSettings = {
    ...DEFAULT_SETTINGS.statusBarSettings,
    iconOrder: ['weather', 'maint', 'alerts', 'data', 'gsm', 'wifi', 'bt', 'gps', 'hotspot', 'theme'],
    hiddenIcons: [],
    ...overrides.statusBarSettings,
  };

  return render(
    <TopStatusBar
      now={new Date('2026-12-21T10:30:00')}
      telemetry={baseTelemetry}
      canStatus={baseCanStatus}
      warningsCount={overrides.warningsCount ?? 0}
      hardware={{ ...allDisconnectedHardware, ...overrides.hardware }}
      network={{ ...offlineNetwork, ...overrides.network }}
      gps={{ ...noGps, ...overrides.gps }}
      weather={{
        temperatureC: 24,
        apparentTempC: 24,
        humidityPct: 40,
        windKmh: 6,
        weatherCode: 1,
        isDay: true,
        locationLabel: 'Almaty',
        updatedAt: Date.now(),
        hourly3h: [],
        hourly12h: [],
        daily5d: [],
      }}
      isDark={false}
      themeMode="light"
      currentLux={null}
      statusBarSettings={statusBarSettings}
      onOpenConnections={vi.fn()}
      onQuickToggleNight={vi.fn()}
      onOpenMaintenance={vi.fn()}
      onOpenWeatherSettings={vi.fn()}
      onOpenCalendar={vi.fn()}
    />,
  );
}

describe('TopStatusBar skins and showOnlyActive', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('renders pill skin by default', () => {
    const { container } = renderBar({});
    const header = container.querySelector('header');
    expect(header).toHaveAttribute('data-status-bar-style', 'pill');
  });

  it('renders a single right-aligned system pill capsule when no OBD metrics are shown', () => {
    const { container } = renderBar({
      statusBarSettings: {
        style: 'pill',
        iconOrder: ['weather', 'wifi', 'bt'],
        hiddenIcons: [],
      },
    });
    const header = container.querySelector('header');
    expect(header).toHaveAttribute('data-status-bar-style', 'pill');
    expect(header?.className).toContain('justify-end');
    expect(header?.querySelector('[data-pill-group="obd"]')).not.toBeInTheDocument();
    const sysPill = header?.querySelector('[data-pill-group="system"]');
    expect(sysPill).toBeInTheDocument();
    expect(sysPill?.className).toContain('md-topbar-pill');
    expect(sysPill?.className).toContain('h-[40px]');
    const wifiBtn = screen.getByRole('button', { name: 'Wi-Fi' });
    expect(wifiBtn.className).toContain('rounded-full');
    expect(wifiBtn.className).toContain('w-8');
    expect(wifiBtn.querySelector('svg')?.getAttribute('class')).toContain('w-4');
    expect(screen.getByRole('button', { name: 'Bluetooth' }).className).toContain('rounded-full');
  });

  it('splits OBD metrics and system icons into two separate pill capsules', () => {
    const { container } = renderBar({
      statusBarSettings: {
        style: 'pill',
        iconOrder: ['fuel', 'weather', 'wifi'],
        hiddenIcons: [],
      },
    });
    const header = container.querySelector('header');
    expect(header?.className).toContain('justify-between');
    const obdPill = header?.querySelector('[data-pill-group="obd"]');
    const sysPill = header?.querySelector('[data-pill-group="system"]');
    expect(obdPill).toBeInTheDocument();
    expect(sysPill).toBeInTheDocument();
    expect(obdPill?.className).toContain('md-topbar-pill');
    expect(sysPill?.className).toContain('md-topbar-pill');
    expect(obdPill?.textContent).toContain('62%');
    expect(sysPill?.querySelector('button[aria-label="Wi-Fi"]')).toBeInTheDocument();
    expect(header?.querySelectorAll('.md-topbar-pill')).toHaveLength(2);
  });

  it('shows disconnected icons when showOnlyActive is false', () => {
    renderBar({
      statusBarSettings: { showOnlyActive: false },
    });
    expect(screen.getByRole('button', { name: 'Bluetooth' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wi-Fi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Точка доступа' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Предупреждения' })).toBeInTheDocument();
    expect(screen.getByTitle('Передача данных')).toBeInTheDocument();
    expect(screen.getByTitle(/GPS/)).toBeInTheDocument();
    expect(screen.getByTitle(/Сеть:/)).toBeInTheDocument();
  });

  it('hides inactive/disconnected icons and keeps static ones when showOnlyActive is true', () => {
    renderBar({
      statusBarSettings: { showOnlyActive: true },
    });
    expect(screen.queryByRole('button', { name: 'Bluetooth' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wi-Fi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Точка доступа' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Предупреждения' })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Передача данных')).not.toBeInTheDocument();
    expect(screen.queryByTitle(/GPS/)).not.toBeInTheDocument();
    expect(screen.queryByTitle(/Сеть:/)).not.toBeInTheDocument();

    // Static widgets stay visible
    expect(screen.getByTitle(/24°C/)).toBeInTheDocument();
    expect(screen.getByTitle('Статус обслуживания')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Переключить тему День / Ночь' })).toBeInTheDocument();
  });

  it('shows active Bluetooth/Wi-Fi and airplane mode GSM when showOnlyActive is true', () => {
    const { rerender } = renderBar({
      statusBarSettings: { showOnlyActive: true },
      hardware: { bluetoothEnabled: true, wifiEnabled: true, airplaneMode: false },
      network: { online: true, effectiveType: '4g' },
      warningsCount: 2,
    });
    expect(screen.getByRole('button', { name: 'Bluetooth' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wi-Fi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Предупреждения' })).toBeInTheDocument();

    rerender(
      <TopStatusBar
        now={new Date('2026-12-21T10:30:00')}
        telemetry={baseTelemetry}
        canStatus={baseCanStatus}
        warningsCount={0}
        hardware={{
          ...allDisconnectedHardware,
          bluetoothEnabled: true,
          wifiEnabled: true,
          airplaneMode: true,
        }}
        network={{ ...offlineNetwork, online: true }}
        gps={noGps}
        isDark={false}
        themeMode="light"
        currentLux={null}
        statusBarSettings={{
          ...DEFAULT_SETTINGS.statusBarSettings,
          showOnlyActive: true,
          iconOrder: ['gsm', 'wifi', 'bt'],
          hiddenIcons: [],
        }}
        onOpenConnections={vi.fn()}
        onQuickToggleNight={vi.fn()}
      />,
    );
    expect(screen.getByTitle('Режим полёта')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bluetooth' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wi-Fi' })).not.toBeInTheDocument();
  });

  it('omits dangling clock border-l when showOnlyActive hides all system icons', () => {
    renderBar({
      statusBarSettings: {
        style: 'pill',
        showClock: true,
        showOnlyActive: true,
        iconOrder: ['bt', 'wifi', 'hotspot'],
        hiddenIcons: [],
      },
    });
    const clockBtn = screen.getByRole('button', { name: 'Открыть календарь' });
    expect(clockBtn.className).not.toContain('border-l');
  });
});
