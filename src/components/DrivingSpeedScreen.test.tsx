// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrivingSpeedScreen } from './DrivingSpeedScreen';
import { setLanguage } from '../utils/i18n';

vi.mock('../utils/soundAlert', () => ({
  playSpeedLimitBeep: vi.fn(),
  primeAlertAudio: vi.fn(),
}));

const baseProps: React.ComponentProps<typeof DrivingSpeedScreen> = {
  open: true,
  isTestMode: false,
  timeFormat: '24',
  showSeconds: false,
  weather: null,
  tempUnit: 'c',
  speedKmh: 72,
  speedSource: 'OBD',
  speedUnit: 'kmh',
  language: 'ru',
  speedLimitAlert: true,
  speedLimitKmh: 80,
  roadAssistEnabled: true,
  backgroundStyle: 'aero',
  reduceMotion: true,
  volume: 35,
  isPlaying: true,
  currentTrack: {
    id: 'trk-1',
    title: 'Night Drive',
    artist: 'MoonDrive FM',
    album: 'MoonDrive Session',
    durationSec: 210,
    source: 'local',
    coverTint: '#38bdf8',
  },
  activeSource: 'local',
  onToggleMute: vi.fn(),
  onExitTest: vi.fn(),
  onUnlock: vi.fn(),
};

describe('DrivingSpeedScreen UI flows', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('distinguishes missing speed telemetry from a confirmed zero', () => {
    const { rerender } = render(<DrivingSpeedScreen {...baseProps} speedKmh={null} />);
    expect(screen.getByText('Нет данных скорости')).toBeInTheDocument();
    expect(screen.queryByText('OBD')).not.toBeInTheDocument();
    rerender(<DrivingSpeedScreen {...baseProps} speedKmh={0} />);
    expect(screen.queryByText('Нет данных скорости')).not.toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('does not render when closed', () => {
    render(<DrivingSpeedScreen {...baseProps} open={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('locks into driving screen, highlights overspeed, and exits test mode via exit button', () => {
    const onExitTest = vi.fn();
    render(
      <DrivingSpeedScreen
        {...baseProps}
        isTestMode
        speedKmh={105}
        speedLimitKmh={80}
        onExitTest={onExitTest}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Экран режима вождения' })).toBeInTheDocument();
    const speedReadout = screen.getByText('105');
    expect(speedReadout).toHaveClass('text-red-400');

    const exitBtn = screen.getByRole('button', { name: 'Завершить тест' });
    fireEvent.click(exitBtn);
    expect(onExitTest).toHaveBeenCalledTimes(1);
  });

  it('hides test-exit button in automatic driving lock and requires holding 1.5s to unlock', () => {
    const onUnlock = vi.fn();
    let nowMs = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

    const rafCallbacks = new Map<number, FrameRequestCallback>();
    let rafSeq = 1;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = rafSeq++;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });

    const flushRafAt = (ts: number) => {
      nowMs = ts;
      const pending = Array.from(rafCallbacks.entries());
      rafCallbacks.clear();
      for (const [, cb] of pending) {
        cb(ts);
      }
    };

    render(<DrivingSpeedScreen {...baseProps} isTestMode={false} onUnlock={onUnlock} />);

    expect(screen.queryByRole('button', { name: 'Завершить тест' })).not.toBeInTheDocument();
    const unlockBtn = screen.getByRole('button', {
      name: 'Снять блок, удерживайте полторы секунды',
    });

    // Releasing before 1500ms must NOT unlock
    fireEvent.pointerDown(unlockBtn);
    flushRafAt(1700); // 700ms elapsed
    fireEvent.pointerUp(unlockBtn);
    expect(onUnlock).not.toHaveBeenCalled();

    // Holding for >= 1500ms unlocks exactly once
    nowMs = 2000;
    fireEvent.pointerDown(unlockBtn);
    flushRafAt(2800); // 800ms elapsed
    expect(onUnlock).not.toHaveBeenCalled();
    flushRafAt(3550); // 1550ms elapsed
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard hold-to-unlock with Space key and mute toggle only while playing', () => {
    const onUnlock = vi.fn();
    const onToggleMute = vi.fn();
    let nowMs = 500;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

    const rafCallbacks = new Map<number, FrameRequestCallback>();
    let rafSeq = 1;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = rafSeq++;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });

    const { rerender } = render(
      <DrivingSpeedScreen
        {...baseProps}
        isPlaying={false}
        onToggleMute={onToggleMute}
        onUnlock={onUnlock}
      />,
    );

    const disabledMuteBtn = screen.getByRole('button', {
      name: 'Звук недоступен, музыка не играет',
    });
    expect(disabledMuteBtn).toBeDisabled();

    rerender(
      <DrivingSpeedScreen
        {...baseProps}
        isPlaying
        onToggleMute={onToggleMute}
        onUnlock={onUnlock}
      />,
    );
    const activeMuteBtn = screen.getByRole('button', { name: 'Выключить звук' });
    expect(activeMuteBtn).toBeEnabled();
    fireEvent.click(activeMuteBtn);
    expect(onToggleMute).toHaveBeenCalledTimes(1);

    const unlockBtn = screen.getByRole('button', {
      name: 'Снять блок, удерживайте полторы секунды',
    });
    fireEvent.keyDown(unlockBtn, { key: ' ' });
    const pending = Array.from(rafCallbacks.values());
    rafCallbacks.clear();
    pending.forEach((cb) => cb(2100));
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it('shows live speed-limit alert banner and trip stats when provided', () => {
    const { rerender } = render(
      <DrivingSpeedScreen
        {...baseProps}
        roadAssistEnabled={false}
        speedLimitAlert
        speedLimitKmh={80}
        speedKmh={105}
        tripKm={14.6}
        driveMinutes={22}
        avgSpeedKmh={54}
      />,
    );

    const alertBanner = screen.getByRole('status');
    expect(alertBanner).toHaveTextContent('Превышение лимита 80');
    expect(alertBanner).toHaveTextContent('+25 км/ч');

    const tripStats = screen.getByRole('region', { name: 'Статистика поездки' });
    expect(tripStats).toHaveTextContent('Путь');
    expect(tripStats).toHaveTextContent('14.6 км');
    expect(tripStats).toHaveTextContent('В пути');
    expect(tripStats).toHaveTextContent('22 м');
    expect(tripStats).toHaveTextContent('Средняя');
    expect(tripStats).toHaveTextContent('54 км/ч');

    rerender(
      <DrivingSpeedScreen
        {...baseProps}
        roadAssistEnabled={false}
        speedLimitAlert
        speedLimitKmh={80}
        speedKmh={76}
      />,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps the live RPM instrument centered between the road and trip wings', () => {
    const { container, rerender } = render(<DrivingSpeedScreen {...baseProps}
      speedKmh={52} obdConnected rpm={2200} roadSpeedLimitKmh={60}
      streetName="улица Сатпаева" upcomingHazard={{id:'camera-1',kind:'camera',distanceM:450,maxspeed:60,name:null}}
      tripKm={12.4} driveMinutes={24} avgSpeedKmh={31} />);
    const road = container.querySelector('[data-drive-wing="road"]')!;
    const gauge = container.querySelector('.vision-drive-gauge')!;
    const trip = container.querySelector('[data-drive-wing="trip"]')!;
    expect(road).toHaveTextContent('60');
    expect(road).toHaveTextContent('450');
    expect(road).toHaveTextContent('улица Сатпаева');
    expect(gauge).toHaveAttribute('data-drive-rpm', 'true');
    expect(gauge.querySelector('[data-drive-speed]')).toHaveTextContent('52');
    expect(gauge.querySelector('[data-rpm-tick="0"]')).toHaveTextContent('0');
    expect(gauge.querySelector('[data-rpm-tick="6000"]')).toHaveTextContent('6');
    expect(gauge.querySelector('.vision-drive-rpm')).toHaveTextContent(/2[ ,.\u00a0\u202f]*200/);
    expect(trip).toHaveTextContent('12.4 км');
    expect(trip).toHaveTextContent('31 км/ч');
    expect(container.querySelector('.vision-drive-backdrop')).toBeInTheDocument();
    rerender(<DrivingSpeedScreen {...baseProps} speedKmh={52} speedSource="GPS" obdConnected={false} rpm={2200} />);
    expect(gauge).toHaveAttribute('data-drive-rpm', 'false');
    expect(gauge.querySelector('[data-rpm-tick]')).toBeNull();
    expect(gauge.querySelector('.vision-drive-rpm')).toHaveTextContent('GPS');
    expect(gauge.querySelector('.vision-drive-rpm')).not.toHaveTextContent('об/мин');
  });

  it('keeps the mute button separate from the single centered player', () => {
    const { container, rerender } = render(<DrivingSpeedScreen {...baseProps} />);
    const footer = container.querySelector('.vision-drive-media')!;
    const player = footer.querySelector('.vision-drive-player')!;
    expect(player).toHaveTextContent('Night Drive');
    expect(footer.children.length).toBe(2);
    expect(footer.firstElementChild).toBe(screen.getByRole('button', {name:'Выключить звук'}));
    rerender(<DrivingSpeedScreen {...baseProps} currentTrack={null} isPlaying={false} />);
    expect(player).toHaveTextContent('Нет активного трека');
    expect(screen.getByRole('button', {name:'Звук недоступен, музыка не играет'})).toBeDisabled();
  });

});
