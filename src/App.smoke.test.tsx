// @vitest-environment jsdom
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
      // Click only local UI controls. Navigation geometry is covered by the Cockpit plan tests;
      // the smoke does not test live mapping; the generic smoke must not invoke geolocation or a routing endpoint.
      for (const name of ['Minimal', 'Performance', 'Classic', 'Cockpit']) {
        const button = screen.getByRole('button', { name });
        fireEvent.click(button);
        if (button.getAttribute('aria-pressed') !== 'true') throw new Error('Failed workspace switch: ' + name);
      }
      const center = document.querySelector<HTMLButtonElement>('.cockpit-control-btn');
      if (!center) throw new Error('Control center entry point missing');
      fireEvent.click(center);
      const dialog = screen.getByRole('dialog');
      if (!dialog) throw new Error('Control center did not open');
      fireEvent.keyDown(document, { key: 'Escape' });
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
