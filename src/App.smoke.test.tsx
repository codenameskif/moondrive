// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { DEFAULT_SETTINGS } from './data/defaults';
import { setLanguage } from './utils/i18n';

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
      // Regression: a saved portrait preset must not constrain a landscape head unit.
      await setLanguage('ru');
      Object.defineProperty(window,'innerWidth',{configurable:true,value:800});
      Object.defineProperty(window,'innerHeight',{configurable:true,value:480});
      localStorage.setItem('moondrive_launcher_profile_v1',JSON.stringify({...DEFAULT_SETTINGS,systemSettings:{...DEFAULT_SETTINGS.systemSettings,language:'ru'},launcherLayout:{...DEFAULT_SETTINGS.launcherLayout,resolutionPreset:'1080x1920'}}));
      process.stderr.write('1: render\n');
      render(<App />);
      process.stderr.write('2: rendered, flushes\n');
      await act(async () => {
        await new Promise((r) => setTimeout(r, 100));
      });
      const shell=document.querySelector<HTMLElement>('.md-shell')!;
      expect(shell.dataset.formFactor).toBe('standard');
      expect(shell.style.width).toBe('');
      expect(shell.style.height).toBe('');
      expect(document.querySelector('.cockpit-toolbar')).toBeNull();
      expect(screen.queryByRole('button',{name:'Центр управления'})).not.toBeInTheDocument();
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
