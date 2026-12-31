// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setLanguage } from '../utils/i18n';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { ObdTelemetryConsole } from './ObdTelemetryConsole';
import type { CanBusStatus, ObdDiagnosticsState } from '../types/launcher';

const baseCan: CanBusStatus = {
  connected: true,
  source: 'demo-emu',
  adapterName: 'ELM327 v1.5',
  protocol: 'ISO 15765-4',
  baudRate: 500000,
  dtcCount: 0,
  dtcCodes: [],
  error: null,
  lastFrameAt: Date.now(),
};

const baseObd: ObdDiagnosticsState = {
  demo: true,
  values: {
    rpm: 1850,
    spd: 54,
    tmp: 91,
    volt: 13.9,
    iat: 28,
    load: 34,
  },
  history: {
    rpm: [1600, 1750, 1850],
    spd: [45, 50, 54],
    tmp: [88, 90, 91],
    volt: [13.7, 13.8, 13.9],
    iat: [26, 27, 28],
    load: [30, 32, 34],
  },
  minMax: {
    rpm: { min: 1600, max: 1850 },
    tmp: { min: 88, max: 91 },
    volt: { min: 13.7, max: 13.9 },
    iat: { min: 26, max: 28 },
    load: { min: 30, max: 34 },
  },
  dtc: { st: [], pe: [], pm: [], at: Date.now() },
  dtcBusy: false,
  mil: { on: false, n: 0 },
  vin: 'XTA21900000000001',
  log: [],
  showPoll: false,
  ff: null,
  ffBusy: false,
  readiness: null,
  counters: { tx: 0, rx: 0, timeouts: 0 },
};

describe('ObdTelemetryConsole', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('opens all five reference dialogs without sending diagnostic commands', () => {
    const command = vi.fn();
    const { container } = render(
      <ObdTelemetryConsole
        canStatus={baseCan}
        obdState={{ ...baseObd, readiness: { diesel: false, items: [{name:'EVAP',ready:false}] } }}
        customPids={[]}
        tempUnit="c"
        thresholds={DEFAULT_SETTINGS.safetySettings.obdThresholds}
        obdAlertsEnabled
        onStartDemo={vi.fn()}
        onToggleDemo={vi.fn()}
        onConnectSerialObd={vi.fn()}
        onConnectBleObd={vi.fn()}
        onDisconnectCan={vi.fn()}
        onReadDtc={command}
        onClearDtc={command}
        onReadFreezeFrame={command}
        onSendRawCommand={vi.fn(async () => 'OK')}
        onClearLog={vi.fn()}
        onToggleShowPoll={vi.fn()}
        onUpdateCustomPids={command}
      />,
    );

    function read(topic: string) {
      const opener = container.querySelector('[data-help="' + topic + '"]')!;
      expect(opener.parentElement?.closest('button')).toBeNull();
      fireEvent.click(opener);
      expect(screen.getByRole('dialog').textContent?.length).toBeGreaterThan(80);
      fireEvent.click(screen.getByRole('button', {name:'Понятно'}));
    }
    read('pid');
    fireEvent.click(screen.getByRole('button', { name: /Ошибки DTC/ }));
    read('dtc');
    read('freeze');
    read('ready');
    fireEvent.click(screen.getByRole('button', { name: /Свои PID/ }));
    read('custom');
    expect(command).not.toHaveBeenCalled();
  });

  it('renders readable hero KPIs, explicit min/max labels on extended sensors, and solid nav icons', () => {
    const { container } = render(
      <ObdTelemetryConsole
        canStatus={baseCan}
        obdState={baseObd}
        customPids={[]}
        tempUnit="c"
        thresholds={DEFAULT_SETTINGS.safetySettings.obdThresholds}
        obdAlertsEnabled
        onStartDemo={vi.fn()}
        onToggleDemo={vi.fn()}
        onConnectSerialObd={vi.fn()}
        onConnectBleObd={vi.fn()}
        onDisconnectCan={vi.fn()}
        onReadDtc={vi.fn()}
        onClearDtc={vi.fn()}
        onReadFreezeFrame={vi.fn()}
        onSendRawCommand={vi.fn(async () => 'OK')}
        onClearLog={vi.fn()}
        onToggleShowPoll={vi.fn()}
        onUpdateCustomPids={vi.fn()}
      />,
    );

    const heroValues = container.querySelectorAll('.text-3xl.font-bold');
    expect(heroValues.length).toBeGreaterThanOrEqual(4);

    // Explicit мин / макс labels appear across both hero cards and extended sensor grid.
    expect(screen.getAllByText(/^мин\s/).length).toBeGreaterThan(4);
    expect(screen.getAllByText(/^макс\s/).length).toBeGreaterThan(4);

    // Sidebar icons for live, bus, and custom tabs use filled solid SVGs.
    const liveTabSvg = screen.getByRole('button', { name: 'Датчики' }).querySelector('svg');
    const busTabSvg = screen.getByRole('button', { name: 'Шина данных' }).querySelector('svg');
    const customTabSvg = screen.getByRole('button', { name: /Свои PID/ }).querySelector('svg');
    expect(liveTabSvg?.getAttribute('fill')).toBe('currentColor');
    expect(busTabSvg?.getAttribute('fill')).toBe('currentColor');
    expect(customTabSvg?.getAttribute('fill')).toBe('currentColor');
  });

  it('uses unified p-4 cards, min-h-[44px] inputs, and solid icons across bus, dtc, custom, and log tabs', () => {
    const { container } = render(
      <ObdTelemetryConsole
        canStatus={baseCan}
        obdState={baseObd}
        customPids={[]}
        tempUnit="c"
        thresholds={DEFAULT_SETTINGS.safetySettings.obdThresholds}
        obdAlertsEnabled
        onStartDemo={vi.fn()}
        onToggleDemo={vi.fn()}
        onConnectSerialObd={vi.fn()}
        onConnectBleObd={vi.fn()}
        onDisconnectCan={vi.fn()}
        onReadDtc={vi.fn()}
        onClearDtc={vi.fn()}
        onReadFreezeFrame={vi.fn()}
        onSendRawCommand={vi.fn(async () => 'OK')}
        onClearLog={vi.fn()}
        onToggleShowPoll={vi.fn()}
        onUpdateCustomPids={vi.fn()}
      />,
    );

    // Bus tab header uses solid icon and p-4 rounded-2xl card.
    fireEvent.click(screen.getByRole('button', { name: 'Шина данных' }));
    const busHeading = screen.getByText('Единая шина данных (Vehicle Bus)');
    expect(busHeading.closest('.rounded-2xl')?.className).toContain('p-4');
    expect(busHeading.parentElement?.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');

    // DTC lookup input uses 44px touch height.
    fireEvent.click(screen.getByRole('button', { name: /Ошибки DTC/ }));
    const dtcInput = screen.getByPlaceholderText(/Код ошибки/);
    expect(dtcInput.className).toContain('min-h-[44px]');

    // Custom PID form inputs all use 44px touch height.
    fireEvent.click(screen.getByRole('button', { name: /Свои PID/ }));
    const customInputs = Array.from(container.querySelectorAll('form input'));
    expect(customInputs.length).toBeGreaterThanOrEqual(5);
    for (const input of customInputs) {
      expect(input.className).toContain('min-h-[44px]');
    }

    // Log tab wraps counters in p-4 rounded-2xl card and quick commands use min-h-[38px].
    fireEvent.click(screen.getByRole('button', { name: 'Журнал и отчёт' }));
    expect(screen.getByText(/TX:/).closest('.rounded-2xl')?.className).toContain('p-4');
    expect(screen.getByRole('button', { name: 'ATZ' }).className).toContain('min-h-[38px]');
  });
});
