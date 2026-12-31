// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { persistProfile, recoverProfile } from './profileRecovery';
import { budget, cleanWallpaper, contrast, resolveWall } from './wallpaper';
const theme = {
  ...DEFAULT_SETTINGS.themeSettings,
  backgroundStyle: 'crane' as const,
  wallpaper: { day: 'sakura' as const, night: 'redmoon' as const },
};
it('resolves theme, desktop and shared fallback', () => {
  expect(resolveWall(theme, true)).toBe('redmoon');
  expect(resolveWall(theme, false)).toBe('sakura');
  expect(resolveWall(theme, false, 'wave')).toBe('wave');
  expect(resolveWall({ ...theme, wallpaper: { ...theme.wallpaper, all: true } }, true, 'wave')).toBe('redmoon');
  expect(resolveWall({ ...theme, wallpaper: undefined }, false)).toBe('crane');
});
it('recovers photo references and independent frames', () => {
  const f = { x: 5, y: 55, zoom: 1.7, dim: 32 };
  expect(
    persistProfile({
      ...DEFAULT_SETTINGS,
      themeSettings: { ...theme, wallpaper: { day: 'photo1', night: 'photo2', frames: { 'day-photo1': f } } },
    }),
  ).toBe(true);
  expect(recoverProfile(localStorage).settings.themeSettings.wallpaper).toMatchObject({
    day: 'photo1',
    night: 'photo2',
    frames: { 'day-photo1': f },
  });
});
it('ignores invalid keys and limits unsafe geometry', () => {
  const a = cleanWallpaper({
    night: 'bad' as never,
    frames: { 'night-sakura': { x: -9, y: 110, zoom: 88, dim: NaN } },
  });
  expect(a?.night).toBeUndefined();
  expect(a?.frames?.['night-sakura']).toEqual({ x: 0, y: 100, zoom: 3, dim: 0 });
});
it('caps memory and applies shade only for insufficient contrast', () => {
  expect(budget(1920, 1080, 2, true, 2)).toBe('small');
  expect(budget(800, 480, 1, false)).toBe('small');
  expect(budget(1920, 1080, 1, false)).toBe('full');
  expect(contrast(25, true)).toBe(0);
  expect(contrast(230, false)).toBe(0);
  expect(contrast(240, true)).toBeGreaterThan(0);
  expect(contrast(40, false)).toBeGreaterThan(0);
});
