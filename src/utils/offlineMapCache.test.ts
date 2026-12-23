import { describe, expect, it } from 'vitest';
import {
  bboxAroundPoint,
  bboxAroundRoute,
  buildTileUrlFromTemplate,
  enumerateBboxTiles,
  enumerateRouteCorridorTiles,
  estimatePackSizeBytes,
  formatBytesCompact,
  latLngToTileXY,
  loadOfflinePacks,
  saveOfflinePacks,
  unwrapMdCacheUrl,
  wrapMdCacheUrl,
} from './offlineMapCache';

describe('offlineMapCache', () => {
  it('computes Web Mercator tile coordinates and wraps/unwraps mdcache URLs cleanly', () => {
    const moscow = latLngToTileXY(55.751244, 37.618423, 10);
    expect(moscow.x).toBe(619);
    expect(moscow.y).toBe(320);

    const raw = 'https://tiles.openfreemap.org/planet/10/618/320.pbf';
    const wrapped = wrapMdCacheUrl(raw);
    expect(wrapped).toBe(`mdcache://${raw}`);
    expect(wrapMdCacheUrl(wrapped)).toBe(wrapped);
    expect(unwrapMdCacheUrl(wrapped)).toBe(raw);
    expect(wrapMdCacheUrl('pmtiles://local:region.pmtiles')).toBe('pmtiles://local:region.pmtiles');
  });

  it('builds area and route bounding boxes and enumerates tiles with cap enforcement', () => {
    const areaBox = bboxAroundPoint(55.75, 37.62, 10);
    expect(areaBox[0]).toBeLessThan(37.62);
    expect(areaBox[2]).toBeGreaterThan(37.62);
    expect(areaBox[1]).toBeLessThan(55.75);
    expect(areaBox[3]).toBeGreaterThan(55.75);

    const small = enumerateBboxTiles(areaBox, 8, 10, 500);
    expect(small.truncated).toBe(false);
    expect(small.tiles.length).toBeGreaterThan(0);

    const capped = enumerateBboxTiles(areaBox, 8, 14, 15);
    expect(capped.truncated).toBe(true);
    expect(capped.tiles.length).toBe(15);

    const routeCoords: [number, number][] = [
      [55.75, 37.60],
      [55.82, 37.65],
      [55.90, 37.72],
    ];
    const routeBox = bboxAroundRoute(routeCoords, 5);
    expect(routeBox[1]).toBeLessThan(55.75);
    expect(routeBox[3]).toBeGreaterThan(55.90);

    const corridor = enumerateRouteCorridorTiles(routeCoords, 5, 8, 11, 500);
    expect(corridor.tiles.length).toBeGreaterThan(0);
    expect(corridor.truncated).toBe(false);
  });

  it('estimates pack size, formats bytes, expands templates, and persists metadata', () => {
    const est = estimatePackSizeBytes(100);
    expect(est).toBe(100 * 42 * 1024);
    expect(formatBytesCompact(512)).toBe('1 КБ');
    expect(formatBytesCompact(2.5 * 1024 * 1024)).toBe('2.5 МБ');
    expect(
      buildTileUrlFromTemplate('https://example.com/{z}/{x}/{y}.pbf', { z: 10, x: 5, y: 7 }),
    ).toBe('https://example.com/10/5/7.pbf');

    const mem = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mem.set(k, v);
        },
        removeItem: (k: string) => {
          mem.delete(k);
        },
      },
    });
    try {
      saveOfflinePacks([
        {
          id: 'area-1',
          name: 'Москва 25 км',
          kind: 'area',
          bbox: [37.4, 55.6, 37.8, 55.9],
          minZoom: 6,
          maxZoom: 12,
          tileCount: 42,
          downloadedCount: 42,
          bytes: 1_500_000,
          createdAt: 1_700_000_000_000,
        },
      ]);
      const loaded = loadOfflinePacks();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].name).toBe('Москва 25 км');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });
});
