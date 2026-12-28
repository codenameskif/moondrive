import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { setLanguage } from '../utils/i18n';

// UI tests are deterministic and never send device GPS coordinates to live services.
// Tests for weather/maps/network set their own fetch mock explicitly.
vi.stubGlobal('fetch', async () => { throw new Error('Network disabled in offline UI QA'); });
if (typeof navigator !== 'undefined') {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined });
}

// Язык не должен утекать из одного теста в другой.
// Сбрасываем на русский (язык ключей) после каждого теста.
afterEach(() => {
  void setLanguage('ru');
});

if (typeof window !== 'undefined') {
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
  });

  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }

  if (!window.ResizeObserver) {
    window.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  if (typeof HTMLCanvasElement !== 'undefined') {
    const noop = () => {};
    const gradientStub = () => ({ addColorStop: noop });
    HTMLCanvasElement.prototype.getContext = ((contextId: string) => {
      if (contextId !== '2d') return null;
      return new Proxy(
        {
          createLinearGradient: gradientStub,
          createRadialGradient: gradientStub,
          measureText: () => ({ width: 10 }),
          getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        },
        {
          get(target, prop, receiver) {
            if (prop in target) {
              return Reflect.get(target, prop, receiver);
            }
            return noop;
          },
          set() {
            return true;
          },
        },
      );
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  }

  if (typeof HTMLMediaElement !== 'undefined') {
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      writable: true,
      value: () => {},
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      writable: true,
      value: () => Promise.resolve(),
    });
  }
}
