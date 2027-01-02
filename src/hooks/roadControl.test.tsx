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

it('appends long recordings in parts and keeps committed points across interrupted writes', async()=>{
  const {appendTrack,read}=await import('../utils/road');
  const points=Array.from({length:520},(_,i)=>({lat:49+i/10000,lng:70,timestamp:i,speedKmh:20}));
  expect(appendTrack(points.slice(0,260),0)).toBe(true);
  const original=Storage.prototype.setItem;
  const put=vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,key:string,value:string){
    if(key===TRACE)throw Error('storage limit');
    return original.call(this,key,value);
  });
  try {
    expect(appendTrack(points,260)).toBe(false);
    expect(put.mock.calls.some(([key])=>key===TRACE+':part:0')).toBe(false);
    expect(read(TRACE,[])).toEqual(points.slice(0,260));
  } finally {put.mockRestore()}
  expect(appendTrack(points,260)).toBe(true);
  expect(read(TRACE,[])).toEqual(points);
  expect(write(TRACE,[])).toBe(true);
  expect(localStorage.getItem(TRACE+':part:0')).toBeNull();
});
