import { t } from './i18n';

export interface MapPlaceResult {
  name: string;
  address?: string;
  lat: number;
  lng: number;
}

export interface RouteManeuver {
  type: string;
  modifier?: string;
  streetName: string;
  distanceMeters: number;
  cumDistanceM?: number;
  location?: [number, number]; // [lat, lng]
  label: string;
}

export interface MapRouteResult {
  coords: [number, number][]; // [lat, lng]
  distanceMeters: number;
  durationMillis: number;
  nextManeuver: RouteManeuver | null;
  steps: RouteManeuver[];
}

export interface MapShortcutItem {
  id: string;
  label: string;
  kind: 'home' | 'work' | 'fuel' | 'repair' | 'custom';
  lat: number | null;
  lng: number | null;
  address?: string;
  searchQuery?: string;
}

export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

export function formatRouteDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  if (meters < 1000) return t('{} м', Math.round(meters / 10) * 10);
  const km = meters / 1000;
  return t('{} км', km < 10 ? km.toFixed(1) : Math.round(km));
}

export function formatRouteDuration(millis: number): string {
  if (!Number.isFinite(millis) || millis <= 0) return '—';
  const totalMin = Math.max(1, Math.round(millis / 60_000));
  if (totalMin < 60) return t('{} мин', totalMin);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? t('{} ч {} мин', h, m) : t('{} ч', h);
}

export function formatManeuverLabel(type: string, modifier?: string, streetName?: string): string {
  const streetSuffix = streetName ? ` · ${streetName}` : '';
  if (type === 'arrive') return t('Вы прибываете в пункт назначения');
  if (type === 'roundabout' || type === 'rotary') {
    return t('Круговое движение') + streetSuffix;
  }
  switch (modifier) {
    case 'left':
      return t('Поверните налево') + streetSuffix;
    case 'sharp left':
      return t('Резко налево') + streetSuffix;
    case 'slight left':
      return t('Держитесь левее') + streetSuffix;
    case 'right':
      return t('Поверните направо') + streetSuffix;
    case 'sharp right':
      return t('Резко направо') + streetSuffix;
    case 'slight right':
      return t('Держитесь правее') + streetSuffix;
    case 'uturn':
      return t('Разворот') + streetSuffix;
    default:
      return (type === 'depart' ? t('Начните движение') : t('Двигайтесь прямо')) + streetSuffix;
  }
}

export async function searchMapPlaces(
  query: string,
  lat: number,
  lon: number,
): Promise<MapPlaceResult[]> {
  const q = query.trim();
  if (!q) return [];

  // Fast proximity-aware search via Komoot Photon (no API key required)
  try {
    const photonUrl = new URL('https://photon.komoot.io/api/');
    photonUrl.searchParams.set('q', q);
    photonUrl.searchParams.set('lat', lat.toFixed(3));
    photonUrl.searchParams.set('lon', lon.toFixed(3));
    photonUrl.searchParams.set('limit', '6');
    const res = await fetch(photonUrl.toString(), { signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            street?: string;
            housenumber?: string;
            city?: string;
            town?: string;
            village?: string;
            country?: string;
          };
        }>;
      };
      const items: MapPlaceResult[] = [];
      for (const f of data.features || []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const [plng, plat] = coords;
        if (!Number.isFinite(plat) || !Number.isFinite(plng)) continue;
        const p = f.properties;
        const streetLine = [p?.street, p?.housenumber].filter(Boolean).join(' ');
        const locality = p?.city || p?.town || p?.village;
        const address = [streetLine, locality, p?.country].filter(Boolean).join(', ') || undefined;
        items.push({
          name: p?.name || streetLine || locality || q,
          address,
          lat: plat,
          lng: plng,
        });
      }
      if (items.length > 0) return items;
    }
  } catch {
    // Fall through to Nominatim
  }

  try {
    const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
    nomUrl.searchParams.set('format', 'jsonv2');
    nomUrl.searchParams.set('accept-language', 'ru');
    nomUrl.searchParams.set('limit', '6');
    nomUrl.searchParams.set('q', q);
    const res = await fetch(nomUrl.toString(), { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      display_name?: string;
      name?: string;
      lat?: string;
      lon?: string;
    }>;
    const out: MapPlaceResult[] = [];
    for (const r of rows) {
      const plat = Number(r.lat);
      const plng = Number(r.lon);
      if (!Number.isFinite(plat) || !Number.isFinite(plng)) continue;
      const parts = (r.display_name || '').split(',').map((s) => s.trim());
      out.push({
        name: r.name || parts[0] || q,
        address: r.display_name || undefined,
        lat: plat,
        lng: plng,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function computeMapRoutes(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
): Promise<MapRouteResult[]> {
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&steps=true&alternatives=true`;
    const res = await fetch(osrmUrl, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
        legs?: Array<{
          steps?: Array<{
            distance?: number;
            name?: string;
            maneuver?: { type?: string; modifier?: string; location?: [number, number] };
          }>;
        }>;
      }>;
    };

    const rawRoutes = data.routes ?? [];
    const results: MapRouteResult[] = [];

    for (const route of rawRoutes.slice(0, 3)) {
      const rawCoords = route?.geometry?.coordinates;
      if (!rawCoords || rawCoords.length < 2) continue;

      const rawSteps = route?.legs?.[0]?.steps ?? [];
      let cumDist = 0;
      const steps: RouteManeuver[] = [];
      for (let idx = 0; idx < rawSteps.length; idx++) {
        const s = rawSteps[idx];
        const type = s.maneuver?.type ?? 'continue';
        const modifier = s.maneuver?.modifier;
        const streetName = (s.name ?? '').trim();
        const distanceMeters = s.distance ?? 0;
        const stepCum = cumDist;
        cumDist += distanceMeters;

        if (idx > 0 && type === 'depart') continue;

        const loc = s.maneuver?.location;
        steps.push({
          type,
          modifier,
          streetName,
          distanceMeters,
          cumDistanceM: stepCum,
          ...(loc && loc.length === 2 ? { location: [loc[1], loc[0]] as [number, number] } : {}),
          label: formatManeuverLabel(type, modifier, streetName),
        });
      }

      const nextManeuver =
        steps.find((s) => s.type !== 'depart' && s.distanceMeters >= 15) ??
        steps[1] ??
        steps[0] ??
        null;

      results.push({
        coords: rawCoords.map(([lng, lat]) => [lat, lng]),
        distanceMeters: route.distance ?? 0,
        durationMillis: (route.duration ?? 0) * 1000,
        nextManeuver,
        steps,
      });
    }

    results.sort((a, b) => a.durationMillis - b.durationMillis);
    return results;
  } catch {
    return [];
  }
}

export async function computeMapRoute(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
): Promise<MapRouteResult | null> {
  const routes = await computeMapRoutes(originLat, originLng, destLat, destLng);
  return routes[0] ?? null;
}

export const MAP_SHORTCUTS_STORAGE_KEY = 'moondrive:map-shortcuts:v1';

export const DEFAULT_MAP_SHORTCUTS: MapShortcutItem[] = [
  { id: 'home', label: 'Дом', kind: 'home', lat: null, lng: null },
  { id: 'work', label: 'Работа', kind: 'work', lat: null, lng: null },
  { id: 'fuel', label: 'АЗС', kind: 'fuel', lat: null, lng: null, searchQuery: 'АЗС' },
  { id: 'repair', label: 'СТО', kind: 'repair', lat: null, lng: null, searchQuery: 'автосервис' },
];

export function loadMapShortcuts(): MapShortcutItem[] {
  try {
    const raw = localStorage.getItem(MAP_SHORTCUTS_STORAGE_KEY);
    if (!raw) return DEFAULT_MAP_SHORTCUTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_MAP_SHORTCUTS;
    return parsed
      .filter((x): x is MapShortcutItem => Boolean(x && typeof x.id === 'string' && typeof x.label === 'string'))
      .slice(0, 6);
  } catch {
    return DEFAULT_MAP_SHORTCUTS;
  }
}

export function saveMapShortcuts(items: MapShortcutItem[]): void {
  try {
    localStorage.setItem(MAP_SHORTCUTS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}
