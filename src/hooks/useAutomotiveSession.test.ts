// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ActiveScreen } from '../types/launcher';
import { AUTOMOTIVE_SESSION_KEY, readSessionScreen } from '../utils/automotiveCore';
import { useAutomotiveSession } from './useAutomotiveSession';

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();localStorage.clear();});
it('checkpoints on screen change and sleep, keeps latest screen after wake without extra timers',()=>{
  vi.useFakeTimers();
  const heartbeat=vi.fn(()=>true);
  vi.stubGlobal('MoonDriveBridge',{getAutomotiveCore:()=>({schemaVersion:1}),notifyUiHeartbeat:heartbeat});
  const {rerender,unmount}=renderHook(({screen}:{screen:ActiveScreen})=>useAutomotiveSession(screen),{initialProps:{screen:'home'} as {screen:ActiveScreen}});
  expect(heartbeat).toHaveBeenCalledTimes(1);
  rerender({screen:'map'});
  const life=(foreground:boolean)=>act(()=>window.dispatchEvent(new CustomEvent('moondrive:lifecycle',{detail:{foreground}})));
  life(false);
  expect(readSessionScreen(localStorage)).toBe('map');
  act(()=>vi.advanceTimersByTime(90_000));
  expect(heartbeat).toHaveBeenCalledTimes(1);
  life(true);
  life(true);
  expect(readSessionScreen(localStorage)).toBe('map');
  expect(heartbeat).toHaveBeenCalledTimes(2);
  act(()=>vi.advanceTimersByTime(30_000));
  expect(heartbeat).toHaveBeenCalledTimes(3);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
