// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHeadUnitHardware } from './useHeadUnitHardware';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('GPS lifecycle', () => {
  it('removes stale speed and position without another event, then restores a fresh fix', () => {
    vi.useFakeTimers();
    const initial = {available:true, latitude:50, longitude:45, fixAgeMs:0, headingDeg:90, speedKmh:32};
    vi.stubGlobal('MoonDriveBridge', {getLocation: () => initial});
    const { result, unmount } = renderHook(() => useHeadUnitHardware(true, false));
    expect(result.current.gps.speedKmh).toBe(32);
    act(() => vi.advanceTimersByTime(15_001));
    expect(result.current.gps.available).toBe(true);
    expect(result.current.gps.speedKmh).toBeNull();
    // Satellite-only status cannot revive an old position.
    act(() => window.dispatchEvent(new CustomEvent('moondrive:gps', {detail:{satellites: 8}})));
    act(() => vi.advanceTimersByTime(15_000));
    expect(result.current.gps.available).toBe(false);
    expect(result.current.gps.latitude).toBeNull();
    act(() => window.dispatchEvent(new CustomEvent('moondrive:gps', {detail: initial})));
    expect(result.current.gps.available).toBe(true);
    expect(result.current.gps.speedKmh).toBe(32);
    unmount();
  });
});

it('restarts browser GPS after sleep and ignores callbacks from an old watch', () => {
  const callbacks: PositionCallback[] = [];
  const clearWatch = vi.fn();
  vi.stubGlobal('navigator', {
    onLine: true,
    geolocation: {
      watchPosition: (callback: PositionCallback) => {
        callbacks.push(callback);
        return callbacks.length;
      },
      clearWatch,
    },
  });
  const position = (latitude: number): GeolocationPosition => ({
    timestamp: Date.now(), toJSON: () => ({}),
    coords: { latitude, longitude: 45, accuracy: 6, altitude: null,
      altitudeAccuracy: null, heading: 90, speed: 10, toJSON: () => ({}) },
  });
  const { result, unmount } = renderHook(() => useHeadUnitHardware(true, false));
  expect(callbacks).toHaveLength(1);
  act(() => callbacks[0](position(50)));
  expect(result.current.gps.latitude).toBe(50);
  act(() => window.dispatchEvent(new CustomEvent('moondrive:lifecycle', {detail:{foreground:false}})));
  expect(clearWatch).toHaveBeenCalledWith(1);
  act(() => callbacks[0](position(51)));
  expect(result.current.gps.latitude).toBe(50);
  act(() => window.dispatchEvent(new CustomEvent('moondrive:lifecycle', {detail:{foreground:true}})));
  expect(callbacks).toHaveLength(2);
  act(() => callbacks[1](position(52)));
  expect(result.current.gps.latitude).toBe(52);
  unmount();
  expect(clearWatch).toHaveBeenCalledWith(2);
});
