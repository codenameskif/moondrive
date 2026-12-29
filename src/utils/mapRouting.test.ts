import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAP_SHORTCUTS_STORAGE_KEY,
  clearRecentDestinations,
  clearMapPlaceQueryCache,
  extractManeuverLanes,
  loadMapShortcuts,
  loadRecentDestinations,
  removeRecentDestination,
  resolveLaneGuidanceForManeuver,
  saveRecentDestination,
  searchMapPlaces,
} from './mapRouting';
import {
  MAP_PREFS_STORAGE_KEY,
  loadMapPreferences,
} from './mapPreferences';
import {
  buildQuickPoiOverpassQuery,
  parseQuickPoiElements,
} from './osmPoiSearch';

describe('searchMapPlaces proximity bounds', () => {
  afterEach(() => {
    clearMapPlaceQueryCache();
    vi.restoreAllMocks();
  });

  it('sends a local bbox to Photon and sorts results closest-first around Almaty', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [37.6173, 55.7558] },
              properties: { name: 'АЗС Москва', city: 'Москва', country: 'Россия' },
            },
            {
              geometry: { coordinates: [76.9126, 43.2389] },
              properties: { name: 'Helios', city: 'Алматы', country: 'Казахстан' },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const results = await searchMapPlaces('АЗС', 43.238, 76.889);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.hostname).toBe('photon.komoot.io');
    expect(url.searchParams.get('lang')).toBeNull();
    expect(url.searchParams.get('limit')).toBe('15');
    expect(url.searchParams.get('bbox')).toBeTruthy();
    expect(results[0].name).toBe('Helios');
    expect(results[1].name).toBe('АЗС Москва');
    expect(await searchMapPlaces('АЗС', 43.238, 76.889)).toEqual(results);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to bounded Nominatim viewbox when Photon returns empty', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      // Photon bounded
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ features: [] }), { status: 200 }),
      )
      // Photon wide
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ features: [] }), { status: 200 }),
      )
      // Nominatim bounded
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              name: 'Qazaq Oil',
              display_name: 'Qazaq Oil, Алматы, Казахстан',
              lat: '43.240',
              lon: '76.900',
            },
          ]),
          { status: 200 },
        ),
      );

    const results = await searchMapPlaces('АЗС', 43.238, 76.889);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const nomUrl = new URL(String(fetchMock.mock.calls[2][0]));
    expect(nomUrl.hostname).toBe('nominatim.openstreetmap.org');
    expect(nomUrl.searchParams.get('viewbox')).toBeTruthy();
    expect(nomUrl.searchParams.get('bounded')).toBe('1');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Qazaq Oil');
  });
});

describe('OSRM lane guidance helpers', () => {
  it('parses lanes from intersections[0] and caps at 8 lanes', () => {
    const lanes = extractManeuverLanes([
      {
        lanes: [
          { indications: ['left'], valid: true, valid_indication: 'left' },
          { indications: ['straight', 'left'], valid: true, valid_indication: 'left' },
          { indications: ['straight'], valid: false },
          { indications: ['right'], valid: false },
        ],
      },
    ]);

    expect(lanes).toEqual([
      { indications: ['left'], valid: true, validIndication: 'left' },
      { indications: ['straight', 'left'], valid: true, validIndication: 'left' },
      { indications: ['straight'], valid: false },
      { indications: ['right'], valid: false },
    ]);
  });

  it('shows lane guidance only within maxShowDistanceM of the maneuver', () => {
    const maneuver = {
      type: 'turn',
      modifier: 'left',
      streetName: 'Avenue',
      distanceMeters: 600,
      label: 'Поверните налево',
      lanes: [
        { indications: ['left'], valid: true },
        { indications: ['straight'], valid: false },
      ],
    };

    expect(resolveLaneGuidanceForManeuver(maneuver, 650, 500)).toBeNull();
    expect(resolveLaneGuidanceForManeuver(maneuver, 320, 500)).toHaveLength(2);
    expect(resolveLaneGuidanceForManeuver(maneuver, null, 500)).toHaveLength(2);
  });
});

describe('Head-unit shortcuts, quick POIs, and house numbers preference', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };

  afterEach(() => {
    store.clear();
    vi.unstubAllGlobals();
  });

  it('appends parking, car_wash, and tyres shortcuts while keeping saved home coords', () => {
    vi.stubGlobal('localStorage', mockStorage);
    localStorage.setItem(
      MAP_SHORTCUTS_STORAGE_KEY,
      JSON.stringify([
        { id: 'home', label: 'Дом', kind: 'home', lat: 43.238, lng: 76.889 },
        { id: 'work', label: 'Работа', kind: 'work', lat: null, lng: null },
        { id: 'fuel', label: 'АЗС', kind: 'fuel', lat: null, lng: null, searchQuery: 'АЗС' },
        { id: 'repair', label: 'СТО', kind: 'repair', lat: null, lng: null, searchQuery: 'автосервис' },
      ]),
    );

    const loaded = loadMapShortcuts();
    expect(loaded[0].lat).toBe(43.238);
    expect(loaded.map((s) => s.id)).toEqual([
      'home',
      'work',
      'fuel',
      'repair',
      'parking',
      'car_wash',
      'tyres',
      'pharmacy',
      'hospital',
    ]);
  });

  it('defaults showHouseNumbers to true and respects saved false value', () => {
    vi.stubGlobal('localStorage', mockStorage);
    expect(loadMapPreferences().showHouseNumbers).toBe(true);
    localStorage.setItem(
      MAP_PREFS_STORAGE_KEY,
      JSON.stringify({ showHouseNumbers: false }),
    );
    expect(loadMapPreferences().showHouseNumbers).toBe(false);
  });

  it('builds Overpass queries and parses parking, car_wash, and tyres sorted by distance', () => {
    expect(buildQuickPoiOverpassQuery(43.238, 76.889, 'parking')).toContain('"amenity"="parking"');
    expect(buildQuickPoiOverpassQuery(43.238, 76.889, 'car_wash')).toContain('"amenity"="car_wash"');
    expect(buildQuickPoiOverpassQuery(43.238, 76.889, 'tyres')).toContain('"shop"="tyres"');
    expect(buildQuickPoiOverpassQuery(43.238, 76.889, 'pharmacy')).toContain('"amenity"="pharmacy"');
    expect(buildQuickPoiOverpassQuery(43.238, 76.889, 'hospital')).toContain('hospital|clinic');

    const parsed = parseQuickPoiElements(
      [
        {
          type: 'node',
          id: 1,
          lat: 43.245,
          lon: 76.895,
          tags: { amenity: 'parking', access: 'private', name: 'Private lot' },
        },
        {
          type: 'way',
          id: 2,
          center: { lat: 43.242, lon: 76.892 },
          tags: { amenity: 'parking', parking: 'underground' },
        },
        {
          type: 'node',
          id: 3,
          lat: 43.239,
          lon: 76.89,
          tags: { amenity: 'parking', name: 'Mega Park', opening_hours: '24/7' },
        },
      ],
      'parking',
      43.238,
      76.889,
    );

    expect(parsed).toHaveLength(2);
    expect(parsed[0].name).toBe('Mega Park');
    expect(parsed[0].is24h).toBe(true);
    expect(parsed[1].name).toBe('Подземная парковка');
  });

  it('saves, deduplicates, removes, and clears recent destinations', () => {
    vi.stubGlobal('localStorage', mockStorage);
    saveRecentDestination({ name: 'Mega Alma-Ata', lat: 43.201, lng: 76.892, address: 'Розыбакиева' });
    saveRecentDestination({ name: 'Dostyk Plaza', lat: 43.233, lng: 76.956 });
    saveRecentDestination({ name: 'Mega Alma-Ata', lat: 43.2011, lng: 76.8921, address: 'Розыбакиева 247А' });

    const list = loadRecentDestinations();
    expect(list).toHaveLength(2);
    expect(list[0].name).toBe('Mega Alma-Ata');
    expect(list[0].address).toBe('Розыбакиева 247А');

    const afterRemove = removeRecentDestination(43.233, 76.956);
    expect(afterRemove).toHaveLength(1);

    clearRecentDestinations();
    expect(loadRecentDestinations()).toEqual([]);
  });
});

