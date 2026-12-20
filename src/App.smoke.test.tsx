// @vitest-environment jsdom
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, it, vi } from 'vitest';
import App from './App';

describe('App runtime diagnostics', () => {
  afterEach(() => {
    delete (window as { MoonDriveBridge?: unknown }).MoonDriveBridge;
    vi.useRealTimers();
    localStorage.clear();
  });

  it('sync render with MoonDriveBridge', () => {
    const errors: string[] = [];
    const errSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
      const msg = args.map(String).join(' ');
      errors.push(msg);
      process.stderr.write('[ERR] ' + msg.slice(0, 220) + '\n');
    });
    (window as { MoonDriveBridge?: unknown }).MoonDriveBridge = {
      getModuleStates: () => JSON.stringify({ telemetry: { connected: true } }),
      getTelemetry: () => JSON.stringify({ connected: true, speedKmh: 0, rpm: 800 }),
    };

    try {
      render(<App />);
    } catch (e) {
      process.stderr.write('[THROW] ' + String(e) + '\n');
    } finally {
      errSpy.mockRestore();
    }

    const depthError = errors.find((msg) => /Maximum update depth/i.test(msg));
    if (depthError) {
      throw new Error(`Caught in native bridge mode: ${depthError}`);
    }
  });

  it('sync render and interactions in pure browser mode', async () => {
    const errors: string[] = [];
    const errSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
      const msg = args.map(String).join(' ');
      errors.push(msg);
      process.stderr.write('[ERR] ' + msg.slice(0, 220) + '\n');
    });

    try {
      process.stderr.write('1: render\n');
      render(<App />);
      process.stderr.write('2: rendered, flushes\n');
      await act(async () => {
        await new Promise((r) => setTimeout(r, 100));
      });
      process.stderr.write('3: buttons\n');
      const buttons = screen.queryAllByRole('button');
      process.stderr.write('3a: count=' + buttons.length + '\n');
      for (let i = 0; i < Math.min(buttons.length, 15); i++) {
        const btn = buttons[i];
        process.stderr.write('click ' + i + ': ' + (btn.getAttribute('aria-label') || btn.textContent?.slice(0, 25)) + '\n');
        fireEvent.click(btn);
      }
      process.stderr.write('4: done\n');
    } finally {
      errSpy.mockRestore();
    }

    const depthError = errors.find((msg) => /Maximum update depth/i.test(msg));
    if (depthError) {
      throw new Error(`Caught in browser mode: ${depthError}`);
    }
  });
});
