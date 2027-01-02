// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { cleanWorkspace } from './workspace';
import { persistProfile, recoverProfile } from './profileRecovery';

afterEach(() => localStorage.clear());

it.each(['redmoon', 'sakura', 'kitsune', 'crane'] as const)('retains %s on restart and desktop restore', background => {
  const settings = {
    ...DEFAULT_SETTINGS,
    themeSettings: { ...DEFAULT_SETTINGS.themeSettings, backgroundStyle: background },
  };
  expect(persistProfile(settings)).toBe(true);
  expect(recoverProfile(localStorage).settings.themeSettings.backgroundStyle).toBe(background);
  const layout = cleanWorkspace({ pages: [{ id: 'original',theme:'original',wall:background }] });
  expect(layout.pages[0].wall).toBe(background);
});
