// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { roadCommand, useRoad } from './useRoad';
import { BOX, TRACE, write } from '../utils/road';
import { DEFAULT_SETTINGS, EMPTY_TELEMETRY } from '../data/defaults';
import { RoadPanels } from '../components/views/settings/RoadPanels';
import { setLanguage } from '../utils/i18n';
import {
  getNavigationGain,
  getSystemSoundGainScale,
  setNavigationGain,
  setSystemSoundVolumePct,
} from '../utils/soundAlert';
const gps = {
  available: true,
  latitude: 51,
  longitude: 71,
  speedKmh: 50,
  altitudeM: null,
  accuracyM: 5,
  headingDeg: 90,
  error: null,
};
const options = {
  gps,
  profile: DEFAULT_SETTINGS,
  car: EMPTY_TELEMETRY,
  speed: 50,
  values: {},
  codes: [],
  simulate: false,
  action: vi.fn(),
};
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  delete window.MoonDriveBridge;
  vi.clearAllMocks();
});
it('records only when enabled, handles manual wheel event and erases buffer', () => {
  vi.useFakeTimers();
  const { rerender } = renderHook(
    (recorder: boolean) =>
      useRoad({ ...options, profile: { ...DEFAULT_SETTINGS, recorder, wheel: { '87:tap': 'record' } } }),
    { initialProps: false },
  );
  act(() => {
    roadCommand('record');
  });
  expect(localStorage.getItem(BOX)).toBeNull();
  rerender(true);
  act(() => {
    vi.advanceTimersByTime(2500);
    window.dispatchEvent(new CustomEvent('md-wheel', { detail: '87:tap' }));
  });
  expect(JSON.parse(localStorage.getItem(BOX)!)[0].rows).toHaveLength(3);
  act(() => {
    roadCommand('clear');
    vi.advanceTimersByTime(8000);
  });
  expect(localStorage.getItem(BOX)).toBeNull();
});
it('starts TrackBack from a snapshot and returns to normal map on stop', () => {
  vi.useFakeTimers();
  write(TRACE, [
    { lat: 51, lng: 71.1, speedKmh: 1, timestamp: 1 },
    { lat: 51, lng: 71, speedKmh: 2, timestamp: 2 },
  ]);
  const { result } = renderHook(() => useRoad(options));
  act(() => {
    roadCommand('back');
  });
  expect(options.action).toHaveBeenCalledWith('map');
  expect(result.current.path?.[0].lng).toBe(71);
  act(() => {
    vi.advanceTimersByTime(1100);
  });
  expect(result.current.progress).toContain('°');
  act(() => {
    roadCommand('stop');
  });
  expect(result.current.path).toBeUndefined();
  expect(JSON.parse(localStorage.getItem(TRACE)!)[0].lng).toEqual(71.1);
});
it('captures an Android key and assigns its short press without modifying other bindings', async () => {
  await setLanguage('ru');
  const wheelKeys = vi.fn(() => true);
  window.MoonDriveBridge = { wheelKeys } as NonNullable<typeof window.MoonDriveBridge>;
  const update = vi.fn();
  render(<RoadPanels tab="gestures" settings={DEFAULT_SETTINGS} update={update} />);
  fireEvent.click(screen.getByText('Обучить кнопку'));
  expect(wheelKeys).toHaveBeenCalledWith('{}', true);
  act(() => {
    window.dispatchEvent(new CustomEvent('md-learn', { detail: '87' }));
  });
  fireEvent.click(screen.getAllByRole('combobox')[0]);
  fireEvent.click(screen.getByRole('option',{name:'Карта'}));
  expect(update.mock.calls[0][0]({ ...DEFAULT_SETTINGS, wheel: { '88:tap': 'home' } }).wheel).toEqual({
    '87:tap': 'map',
    '88:tap': 'home',
  });
});
it('keeps navigation and UI sound levels independent', () => {
  setNavigationGain(10);
  setSystemSoundVolumePct(80);
  expect(getNavigationGain()).toBe(0.1);
  expect(getSystemSoundGainScale()).toBe(0.8);
});
