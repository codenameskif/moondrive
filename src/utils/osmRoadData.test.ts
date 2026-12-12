import { afterEach, describe, expect, it } from 'vitest';
import {
  clearOsmTileCache,
  getCachedOsmTile,
  getOsmCacheStats,
  getOsmTileKey,
  getRelevantTileKeys,
  matchRoadAndHazards,
  parseMaxspeedTag,
  parseOsmTileBounds,
  parseOverpassResponseToTile,
  saveOsmTileToCache,
} from './osmRoadData';

describe('osmRoadData', () => {
  afterEach(() => {
    clearOsmTileCache();
  });

  it('computes stable 0.02-deg tile keys, bounds, and border lookahead keys', () => {
    const key = getOsmTileKey(51.1694, 71.4491);
    expect(key).toBe('51.16:71.44');

    const bounds = parseOsmTileBounds(key);
    expect(bounds).toEqual({
      south: 51.16,
      west: 71.44,
      north: 51.18,
      east: 71.46,
    });

    // Near northern edge moving north -> includes tile above
    const lookahead = getRelevantTileKeys(51.179, 71.45, 0);
    expect(lookahead).toContain('51.16:71.44');
    expect(lookahead).toContain('51.18:71.44');
  });

  it('parses numeric, regional zone, and mph maxspeed tags accurately', () => {
    expect(parseMaxspeedTag({ maxspeed: '60' })).toBe(60);
    expect(parseMaxspeedTag({ maxspeed: '80;60' })).toBe(80);
    expect(parseMaxspeedTag({ maxspeed: 'RU:urban' })).toBe(60);
    expect(parseMaxspeedTag({ 'zone:maxspeed': 'KZ:rural' })).toBe(90);
    expect(parseMaxspeedTag({ maxspeed: '30 mph' })).toBe(50);
    expect(parseMaxspeedTag({ highway: 'living_street' })).toBe(20);
    expect(parseMaxspeedTag({ maxspeed: 'none' })).toBeNull();
  });

  it('compacts Overpass elements into road segments and camera/crossing/tunnel hazards', () => {
    const tile = parseOverpassResponseToTile('51.16:71.44', {
      elements: [
        {
          type: 'way',
          id: 101,
          tags: { highway: 'primary', name: 'пр. Мангилик Ел', maxspeed: '60' },
          geometry: [
            { lat: 51.165, lon: 71.445 },
            { lat: 51.17, lon: 71.445 },
          ],
        },
        {
          type: 'way',
          id: 102,
          tags: { highway: 'secondary', name: 'ул. Достык', maxspeed: '40' },
          geometry: [
            { lat: 51.167, lon: 71.44 },
            { lat: 51.167, lon: 71.45 },
          ],
        },
        {
          type: 'node',
          id: 201,
          lat: 51.168,
          lon: 71.445,
          tags: { highway: 'speed_camera', maxspeed: '60' },
        },
        {
          type: 'node',
          id: 202,
          lat: 51.162,
          lon: 71.445,
          tags: { railway: 'level_crossing' },
        },
      ],
    });

    expect(tile.ways).toHaveLength(2);
    expect(tile.hazards).toHaveLength(2);
    expect(tile.hazards.map((h) => h.kind)).toEqual(['camera', 'crossing']);

    // Heading north (0 deg) near intersection -> picks Мангилик Ел (north-south) and camera ahead at 51.168
    const northMatch = matchRoadAndHazards(51.1669, 71.445, 0, 50, [tile]);
    expect(northMatch.streetName).toBe('пр. Мангилик Ел');
    expect(northMatch.speedLimitKmh).toBe(60);
    expect(northMatch.upcomingHazard?.kind).toBe('camera');

    // Heading east (90 deg) -> picks Достык (east-west) and ignores north camera
    const eastMatch = matchRoadAndHazards(51.167, 71.445, 90, 40, [tile]);
    expect(eastMatch.streetName).toBe('ул. Достык');
    expect(eastMatch.speedLimitKmh).toBe(40);
    expect(eastMatch.upcomingHazard).toBeNull();
  });

  it('persists tiles in cache, reports stats, and clears cleanly', () => {
    const tile = parseOverpassResponseToTile('51.16:71.44', {
      elements: [
        {
          type: 'way',
          id: 301,
          tags: { highway: 'residential', name: 'ул. Сейфуллина', maxspeed: '40', tunnel: 'yes' },
          geometry: [
            { lat: 51.165, lon: 71.445 },
            { lat: 51.167, lon: 71.445 },
          ],
        },
      ],
    });

    saveOsmTileToCache(tile);
    const loaded = getCachedOsmTile('51.16:71.44');
    expect(loaded?.ways[0]?.name).toBe('ул. Сейфуллина');
    expect(loaded?.hazards[0]?.kind).toBe('tunnel');
    expect(getOsmCacheStats().tileCount).toBe(1);

    clearOsmTileCache();
    expect(getCachedOsmTile('51.16:71.44')).toBeNull();
    expect(getOsmCacheStats().tileCount).toBe(0);
  });
});
