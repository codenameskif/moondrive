// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { sanitizeCockpitSettings } from './cockpit';
import { persistProfile, recoverProfile } from './profileRecovery';

afterEach(() => localStorage.clear());

it.each(['redmoon', 'sakura', 'kitsune', 'crane'] as const)('retains %s on restart and desktop restore', background => {
  const settings = {
    ...DEFAULT_SETTINGS,
    themeSettings: { ...DEFAULT_SETTINGS.themeSettings, backgroundStyle: background },
  };
  expect(persistProfile(settings)).toBe(true);
  expect(recoverProfile(localStorage).settings.themeSettings.backgroundStyle).toBe(background);
  const layout = sanitizeCockpitSettings({ desktops: [{ id: 'classic', background }] });
  expect(layout.desktops.find(d => d.id === 'classic')?.background).toBe(background);
});
