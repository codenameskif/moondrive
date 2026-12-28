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
