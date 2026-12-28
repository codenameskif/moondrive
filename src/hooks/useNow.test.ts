// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNow } from './useNow';

afterEach(() => vi.useRealTimers());
describe('clock lifecycle', () => {
  it('stops while native app is paused and refreshes immediately on resume', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const { result, unmount } = renderHook(() => useNow(1000));
    act(() => vi.advanceTimersByTime(1100));
    expect(result.current.getTime()).toBeGreaterThan(10_000);
    act(() => window.dispatchEvent(new CustomEvent('moondrive:lifecycle', {detail:{foreground:false}})));
    const previous = result.current.getTime();
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.getTime()).toBe(previous);
    act(() => window.dispatchEvent(new CustomEvent('moondrive:lifecycle', {detail:{foreground:true}})));
    expect(result.current.getTime()).toBe(Date.now());
    unmount();
  });
});

it('pauses across browser pagehide and restarts on pageshow without duplicate timers', () => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  const { result, unmount } = renderHook(() => useNow(1000));
  act(() => window.dispatchEvent(new Event('pagehide')));
  const previous = result.current.getTime();
  act(() => vi.advanceTimersByTime(5000));
  expect(result.current.getTime()).toBe(previous);
  act(() => window.dispatchEvent(new Event('pageshow')));
  expect(result.current.getTime()).toBe(Date.now());
  act(() => window.dispatchEvent(new Event('pageshow')));
  expect(vi.getTimerCount()).toBe(1);
  unmount();
});
