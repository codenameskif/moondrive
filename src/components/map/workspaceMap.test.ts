// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { buildOpenFreeMapStyle } from './openFreeMapStyle';
import { workspaceMapStyle } from './workspaceMap';

it.each([true, false])('validates the Workspace vector style (dark=%s)', dark => {
  const original = buildOpenFreeMapStyle(dark ? 'dark' : 'light');
  const style = workspaceMapStyle(dark);
  expect(validateStyleMin(style).map(error => error.message)).toEqual([]);
  const poi = style.layers.find(layer => layer.id === 'poi-labels');
  expect(JSON.stringify(poi)).toContain('fuel');
  expect(JSON.stringify(poi)).toContain('cafe');
  expect(poi?.minzoom).toBeLessThanOrEqual(15);
  expect(buildOpenFreeMapStyle(dark ? 'dark' : 'light')).toEqual(original);
});
