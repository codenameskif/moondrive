import { afterEach, describe, expect, it, vi } from 'vitest';
import { SECONDARY_SCREEN_LOADERS, preloadSecondaryScreens, loadMapScreen } from './lazyScreens';

describe('lazyScreens', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('каждый отложенный экран загружается и отдаёт компонент', async () => {
    expect(SECONDARY_SCREEN_LOADERS.length).toBeGreaterThan(0);
    for (const load of SECONDARY_SCREEN_LOADERS) {
      const mod = await load();
      expect(mod.default).toBeTruthy();
    }
  }, 15_000);

  it('loads a local fallback when WebView has no BigInt support', async () => {
    vi.stubGlobal('BigInt', undefined);
    try {
      const screen = await loadMapScreen();
      expect(screen.default.name).toBe('MapRuntimeFallback');
    } finally { vi.unstubAllGlobals(); }
  });

  it('фоновая подгрузка отменяется и не падает', () => {
    vi.useFakeTimers();
    const cancel = preloadSecondaryScreens();
    vi.advanceTimersByTime(3000);
    expect(() => cancel()).not.toThrow();
  });
});
