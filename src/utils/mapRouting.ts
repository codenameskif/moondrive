import { rankAddressPlaces } from '../navigation/roadReadySearch';
import { normalizeLocalAddress } from '../navigation/experienceRouting';
import { readTomTomKey, TOMTOM_PROVIDER_ID } from './tomTomKey';
import { requestTomTomRoutes } from './tomTomRouting';
import { noteRouteProviderResult, routeProviderReady, validRoutePayload } from './navigationProviders';
import { routeWithLocalGraph } from '../navigation/graphStorage';
import type { Avoid } from '../navigation/offlineGraph';
import { fetchWithResilience } from './httpClient';
import { getAppLocale, t } from './i18n';
import { haversineDistanceMeters } from './osmRoadData';

export interface NavigationRouteOptions {
  waypoints?: { lat: number; lng: number }[];
  avoid?: Avoid[];
}
export interface MapPlaceResult extends NavigationRouteOptions {
  name: string;
  address?: string;
  distanceM?: number;
  lat: number;
  lng: number;
}

export interface RouteLaneItem {
  indications: string[];
  valid: boolean;
  validIndication?: string;
}

export interface RouteManeuver {
  type: string;
  modifier?: string;
  streetName: string;
  distanceMeters: number;
  cumDistanceM?: number;
  cumDurationMs?: number; // provider elapsed time up to this maneuver
  location?: [number, number]; // [lat, lng]
  lanes?: RouteLaneItem[];
  /** Runtime-only: a verified geometry contradicted the provider direction. */
  geometryCorrected?: true;
  label: string;
}

export interface RouteThroughLaneSection {
  startM: number;
  endM: number;
  location?: [number, number]; // [lat, lng]
  lanes: RouteLaneItem[];
}

export interface MapRouteResult {
  provider?: 'tomtom';
  coords: [number, number][]; // [lat, lng]
  distanceMeters: number;
  durationMillis: number;
  nextManeuver: RouteManeuver | null;
  steps: RouteManeuver[];
  throughLanes?: RouteThroughLaneSection[];
}

export interface MapShortcutItem {
  id: string;
  label: string;
  kind:
    | 'home'
    | 'work'
    | 'fuel'
    | 'repair'
    | 'parking'
    | 'car_wash'
    | 'tyres'
    | 'pharmacy'
    | 'hospital'
    | 'custom';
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

function buildSearchBbox(lat: number, lon: number, radiusDegLat: number): [number, number, number, number] {
  const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  const radiusDegLon = radiusDegLat / cosLat;
  return [
    Math.max(-180, lon - radiusDegLon), // west
    Math.max(-90, lat - radiusDegLat), // south
    Math.min(180, lon + radiusDegLon), // east
    Math.min(90, lat + radiusDegLat), // north
  ];
}

function sortPlacesByDistance(items: MapPlaceResult[], lat: number, lon: number): MapPlaceResult[] {
  return [...items].sort(
    (a, b) =>
      haversineDistanceMeters(lat, lon, a.lat, a.lng) -
      haversineDistanceMeters(lat, lon, b.lat, b.lng),
  );
}

const PLACE_CACHE_KEY = 'moondrive:navigation-places:v1';
function readPlaceCache(): MapPlaceResult[] {
  try { const values=JSON.parse(localStorage.getItem(PLACE_CACHE_KEY) || '[]'); return Array.isArray(values) ? values.filter(p=>typeof p?.name==='string' && (p.address===undefined||typeof p.address==='string') && Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180).slice(0,300) : []; } catch { return []; }
}
function cachePlaces(items: MapPlaceResult[]): void {
  try {
    const unique=new Map<string,MapPlaceResult>();
    for (const p of [...items, ...readPlaceCache()]) {const key=`${p.lat.toFixed(5)},${p.lng.toFixed(5)},${p.name}`;if(!unique.has(key))unique.set(key,p);}
    localStorage.setItem(PLACE_CACHE_KEY,JSON.stringify([...unique.values()].slice(0,300)));
  } catch { /* storage may be restricted */ }
}
function localPlaceSearch(query:string,lat:number,lon:number):MapPlaceResult[] {
  const norm=normalizeLocalAddress;
  const tokens=norm(query).split(' ').filter(Boolean);
  if (!tokens.length) return [];
  const shortcuts=loadMapShortcuts().filter(p=>p.lat!==null&&p.lng!==null).map(p=>({name:p.label,address:p.address,lat:p.lat!,lng:p.lng!}));
  const seen=new Set<string>();
  const candidates=[...shortcuts,...loadRecentDestinations(),...readPlaceCache()].filter(p=>{
    const key=`${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    if(seen.has(key)||!tokens.every(token=>{const words=norm(p.name+' '+(p.address??'')).split(' ');return /^\d/.test(token)?words.includes(token):words.some(w=>w.includes(token));}))return false;
    seen.add(key);return true;
  });
  return Number.isFinite(lat)&&Number.isFinite(lon)?rankAddressPlaces(candidates,query,lat,lon).slice(0,8):candidates.slice(0,8);
}
export function parseCoordinateRoute(input:string):MapPlaceResult|null {
  const [raw,avoidRaw,...extra]=input.split('!');
  if(extra.length)return null;
  const points=raw.split('>').map(p=>p.trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/));
  if(points.length>11||points.some(p=>!p))return null;
  const coordinates=points.map(p=>({lat:Number(p![1]),lng:Number(p![2])}));
  if(coordinates.some(p=>Math.abs(p.lat)>90||Math.abs(p.lng)>180))return null;
  const avoid=(avoidRaw?.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)??[]) as Avoid[];
  if(avoid.some(f=>!['toll','ferry','motorway','unpaved'].includes(f)))return null;
  const dest=coordinates[coordinates.length-1];
  return {...dest,name:`${dest.lat}, ${dest.lng}`, address:raw.trim(), ...(coordinates.length>1?{waypoints:coordinates.slice(0,-1)}:{}), ...(avoid.length?{avoid}:{})};
}

const queryCache = new Map<string, { at: number; items: MapPlaceResult[] }>();
export function clearMapPlaceQueryCache():void { queryCache.clear(); }
const QUERY_TTL_MS = 10 * 60_000;
function queryCacheKey(q: string, lang: string, lat: number, lon: number): string {
  const cell = Number.isFinite(lat) && Number.isFinite(lon) ? [lat.toFixed(2),lon.toFixed(2)].join(',') : 'global';
  return JSON.stringify([q.toLocaleLowerCase(),lang,cell]);
}
function rememberQuery(key: string, items: MapPlaceResult[]): void {
  if (!items.length) return;
  queryCache.delete(key);
  queryCache.set(key, { at: Date.now(), items });
  while (queryCache.size > 40) queryCache.delete(queryCache.keys().next().value!);
}

export async function searchMapPlaces(
  query: string,
  lat: number,
  lon: number,
  options: { signal?: AbortSignal; autocomplete?: boolean } = {},
): Promise<MapPlaceResult[]> {
  const q = query.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!q || options.signal?.aborted) return [];
  const parsed = parseCoordinateRoute(q);
  if (parsed) return [parsed];
  if (q.includes('>') || q.includes('!')) return [];
  const fallback = () => localPlaceSearch(q, lat, lon);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return fallback();
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=90 && Math.abs(lon)<=180;
  const lang = getAppLocale().split('-')[0] || 'ru';
  const key = queryCacheKey(q,lang,lat,lon);
  const cached = queryCache.get(key);
  if (cached && Date.now()-cached.at < QUERY_TTL_MS) return hasCoords
    ? rankAddressPlaces(cached.items,q,lat,lon) : [...cached.items];
  const cache = (items: MapPlaceResult[]) => {
    if (items.length && !options.signal?.aborted) { cachePlaces(items); rememberQuery(key,items); }
    return options.signal?.aborted ? [] : items;
  };
  const fetchPhoton = async (useBbox: boolean, queryText=q): Promise<MapPlaceResult[]> => {
    const photonUrl = new URL('https://photon.komoot.io/api/');
    photonUrl.searchParams.set('q', queryText);
    // Photon only supports default, de, en, fr; passing ru/kk returns HTTP 400.
    if (lang === 'en' || lang === 'de' || lang === 'fr') photonUrl.searchParams.set('lang', lang);
    if (hasCoords) {
      photonUrl.searchParams.set('lat', lat.toFixed(4));
      photonUrl.searchParams.set('lon', lon.toFixed(4));
      if (useBbox) {
        const [west, south, east, north] = buildSearchBbox(lat, lon, 0.8);
        photonUrl.searchParams.set(
          'bbox',
          `${west.toFixed(4)},${south.toFixed(4)},${east.toFixed(4)},${north.toFixed(4)}`,
        );
      }
    }
    photonUrl.searchParams.set('limit', hasCoords ? '15' : '8');
    const res = await fetchWithResilience(photonUrl.toString(), { timeoutMs: 7000, retries: 0, signal: options.signal });
    if (!res.ok) return [];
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
      if (!Number.isFinite(plat) || !Number.isFinite(plng) || Math.abs(plat)>90 || Math.abs(plng)>180) continue;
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
    return hasCoords ? rankAddressPlaces(items,q,lat,lon).slice(0, 6) : items.slice(0, 6);
  };

  // Fast proximity-aware search via Komoot Photon (no API key required).
  // Try a local bbox first so generic queries (e.g. "АЗС") stay in the user's region.
  try {
    if (hasCoords) {
      const localItems = await fetchPhoton(true);
      if (localItems.length > 0) return cache(localItems);
    }
    const wideItems = await fetchPhoton(false);
    if (wideItems.length > 0) return cache(wideItems);
    if(!options.autocomplete&&!options.signal?.aborted&&/[әғқңөұүһі]|улица|проспект|көшесі|даңғылы/i.test(q)){
      const alternate=normalizeLocalAddress(q);
      if(alternate&&alternate!==q.toLocaleLowerCase()){
        const regionItems=await fetchPhoton(hasCoords,alternate);
        if(regionItems.length)return cache(regionItems);
      }
    }
  } catch {
    // Fall through to Nominatim
  }

  if (options.signal?.aborted) return [];
  // The public Nominatim service is used only for explicit searches, not autocomplete.
  if (options.autocomplete) return fallback();
  const fetchNominatim = async (bounded: boolean): Promise<MapPlaceResult[]> => {
    const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
    nomUrl.searchParams.set('format', 'jsonv2');
    nomUrl.searchParams.set('accept-language', lang === 'kk' ? 'kk,ru,en' : lang);
    nomUrl.searchParams.set('limit', hasCoords ? '12' : '8');
    nomUrl.searchParams.set('q', q);
    if (hasCoords) {
      const [west, south, east, north] = buildSearchBbox(lat, lon, 0.8);
      nomUrl.searchParams.set(
        'viewbox',
        `${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)},${south.toFixed(4)}`,
      );
      if (bounded) {
        nomUrl.searchParams.set('bounded', '1');
      }
    }
    const res = await fetchWithResilience(nomUrl.toString(), { timeoutMs: 8000, retries: 0, signal: options.signal });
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
      if (!Number.isFinite(plat) || !Number.isFinite(plng) || Math.abs(plat)>90 || Math.abs(plng)>180) continue;
      const parts = (r.display_name || '').split(',').map((s) => s.trim());
      out.push({
        name: r.name || parts[0] || q,
        address: r.display_name || undefined,
        lat: plat,
        lng: plng,
      });
    }
    return hasCoords ? rankAddressPlaces(out,q,lat,lon).slice(0, 6) : out.slice(0, 6);
  };

  try {
    if (hasCoords) {
      const localRows = await fetchNominatim(true);
      if (localRows.length > 0) return cache(localRows);
    }
    const rows = await fetchNominatim(false);
    return rows.length ? cache(rows) : fallback();
  } catch {
    return options.signal?.aborted ? [] : fallback();
  }
}

export async function reverseGeocodeMapPlace(
  lat: number,
  lon: number,
): Promise<{ name: string; address?: string } | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const lang = getAppLocale().split('-')[0] || 'ru';
  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', lat.toFixed(6));
    url.searchParams.set('lon', lon.toFixed(6));
    url.searchParams.set('zoom', '18');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('accept-language', lang);
    const res = await fetchWithResilience(url.toString(), { timeoutMs: 6000, retries: 0 });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      display_name?: string;
      address?: {
        amenity?: string;
        shop?: string;
        building?: string;
        road?: string;
        house_number?: string;
        neighbourhood?: string;
        suburb?: string;
        city?: string;
        town?: string;
        village?: string;
      };
    };
    const addr = data.address;
    const streetLine = [addr?.road, addr?.house_number].filter(Boolean).join(', ');
    const displayFirst = (data.display_name || '').split(',')[0]?.trim();
    const name =
      data.name?.trim() ||
      addr?.amenity?.trim() ||
      addr?.shop?.trim() ||
      streetLine ||
      addr?.neighbourhood?.trim() ||
      addr?.suburb?.trim() ||
      addr?.city?.trim() ||
      addr?.town?.trim() ||
      addr?.village?.trim() ||
      displayFirst;
    if (!name) return null;
    const shortAddress =
      [
        streetLine && streetLine !== name ? streetLine : undefined,
        addr?.city || addr?.town || addr?.village,
      ]
        .filter(Boolean)
        .join(', ') || data.display_name || undefined;
    return { name, address: shortAddress };
  } catch {
    return null;
  }
}

interface RawOsrmIntersection {
  location?: [number, number]; // [lng, lat]
  lanes?: Array<{
    indications?: string[];
    valid?: boolean;
    valid_indication?: string;
  }>;
}

function parseRawIntersectionLanes(
  rawLanes?: RawOsrmIntersection['lanes'],
): RouteLaneItem[] | undefined {
  if (!Array.isArray(rawLanes) || rawLanes.length === 0) return undefined;
  const parsed: RouteLaneItem[] = [];
  for (const lane of rawLanes.slice(0, 8)) {
    if (!lane || typeof lane !== 'object') continue;
    const indications = Array.isArray(lane.indications)
      ? lane.indications.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [];
    if (indications.length === 0) continue;
    parsed.push({
      indications,
      valid: lane.valid === true,
      ...(typeof lane.valid_indication === 'string' && lane.valid_indication
        ? { validIndication: lane.valid_indication }
        : {}),
    });
  }
  return parsed.length > 0 ? parsed : undefined;
}

export function extractManeuverLanes(
  intersections?: RawOsrmIntersection[],
): RouteLaneItem[] | undefined {
  if (!Array.isArray(intersections) || intersections.length === 0) return undefined;
  // In OSRM v5, intersections[0] is the maneuver intersection. Fall back to any
  // intersection on the step with lane markings if [0] lacks them.
  const withLanes =
    intersections[0]?.lanes && intersections[0].lanes.length > 0
      ? intersections[0]
      : intersections.find((it) => Array.isArray(it?.lanes) && it.lanes.length > 0);
  return parseRawIntersectionLanes(withLanes?.lanes);
}

/**
 * Extracts intermediate straight-through junction lane sections along OSRM steps
 * (e.g. highway exits where some lanes peel off while you continue straight ahead).
 */
export function extractThroughLaneSections(
  rawSteps: Array<{
    distance?: number;
    maneuver?: { location?: [number, number] };
    intersections?: RawOsrmIntersection[];
  }>,
): RouteThroughLaneSection[] {
  const sections: RouteThroughLaneSection[] = [];
  let cumDist = 0;

  for (const step of rawSteps) {
    const stepDist = Number.isFinite(step.distance) ? Math.max(0, step.distance!) : 0;
    const stepStart = cumDist;
    const stepLoc = step.maneuver?.location;
    const intersections = step.intersections;

    if (Array.isArray(intersections) && intersections.length > 0) {
      for (let i = 0; i < intersections.length; i += 1) {
        const inter = intersections[i];
        const lanes = parseRawIntersectionLanes(inter?.lanes);
        if (!lanes || lanes.length < 2) continue;

        const hasValid = lanes.some((l) => l.valid);
        const hasInvalid = lanes.some((l) => !l.valid);
        if (!hasValid || !hasInvalid) continue;

        let offsetWithinStep = 0;
        if (i === 0) {
          offsetWithinStep = 0;
        } else if (inter.location && inter.location.length === 2 && stepLoc && stepLoc.length === 2) {
          const directDist = haversineDistanceMeters(
            stepLoc[1],
            stepLoc[0],
            inter.location[1],
            inter.location[0],
          );
          offsetWithinStep = Number.isFinite(directDist)
            ? Math.min(stepDist, Math.max(0, directDist))
            : (stepDist * i) / intersections.length;
        } else {
          offsetWithinStep = (stepDist * i) / intersections.length;
        }

        const endM = stepStart + offsetWithinStep;
        sections.push({
          startM: Math.max(0, endM - 180),
          endM,
          ...(inter.location && inter.location.length === 2
            ? { location: [inter.location[1], inter.location[0]] as [number, number] }
            : {}),
          lanes,
        });
      }
    }

    cumDist += stepDist;
  }

  return sections.sort((a, b) => a.endM - b.endM);
}

export function resolveLaneGuidanceForManeuver(
  maneuver: RouteManeuver | null | undefined,
  distanceToTurnM: number | null | undefined,
  maxShowDistanceM: number = 500,
): RouteLaneItem[] | null {
  if (!maneuver?.lanes || maneuver.lanes.length === 0) return null;
  if (
    typeof distanceToTurnM === 'number' &&
    Number.isFinite(distanceToTurnM) &&
    distanceToTurnM > maxShowDistanceM
  ) {
    return null;
  }
  return maneuver.lanes;
}

async function fetchRoutePayload(points: {lat:number;lng:number}[], options: NavigationRouteOptions & {signal?:AbortSignal;automatic?:boolean}):Promise<unknown> {
  // OSRM remains the built-in key-free provider; it cannot guarantee avoid flags.
  if(options.avoid?.length || options.signal?.aborted)return null;
  const primary='https://router.project-osrm.org/route/v1/driving';
  if(!routeProviderReady(primary))return null;
  const url=`${primary}/${points.map(p=>`${p.lng},${p.lat}`).join(';')}?overview=full&geometries=geojson&steps=true&alternatives=${points.length===2&&!options.automatic?'true':'false'}`;
  try {
    const response=await fetchWithResilience(url,{timeoutMs:9000,retries:0,signal:options.signal});
    if(options.signal?.aborted)return null;
    if(!response.ok){
      if(response.status===429||response.status>=500)noteRouteProviderResult(primary,false);
      return null;
    }
    const data=await response.json();
    if(options.signal?.aborted)return null;
    if(validRoutePayload(data)){noteRouteProviderResult(primary,true);return data;}
    if(!Array.isArray(data?.routes)||data.routes.length)noteRouteProviderResult(primary,false);
  } catch {if(!options.signal?.aborted)noteRouteProviderResult(primary,false);}
  return null;
}
export async function computeMapRoutes(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  options: NavigationRouteOptions & { signal?: AbortSignal; offline?: boolean; automatic?:boolean; trafficOnly?:boolean } = {},
): Promise<MapRouteResult[]> {
  if (options.signal?.aborted) return [];
  const points = [{lat: originLat, lng: originLng}, ...(options.waypoints ?? []), {lat: destLat, lng: destLng}];
  if (points.length > 12 || points.some(p => !Number.isFinite(p.lat) || !Number.isFinite(p.lng) || Math.abs(p.lat)>90 || Math.abs(p.lng)>180)) return [];
  // A saved personal key opt-in; no key, no TomTom requests. No custom server configuration.
  if(!options.offline&&routeProviderReady(TOMTOM_PROVIDER_ID)){
    const key=readTomTomKey();
    if(key){
      const reply=await requestTomTomRoutes(key,points,options.avoid??[],options.signal,false,options.automatic===true);
      if(options.signal?.aborted||reply.status==='aborted')return [];
      // A result from a key removed/replaced during the request must not
      // select TomTom or block the new credential.
      if(readTomTomKey()===key){
        if(reply.status==='ok'){
          noteRouteProviderResult(TOMTOM_PROVIDER_ID,true);
          return reply.routes.map(r=>{
            const steps=r.steps.map(step=>({...step,label:step.label||formatManeuverLabel(step.type,step.modifier,step.streetName)}));
            return {...r,steps,nextManeuver:steps.find(step=>step.type!=='depart')??null};
          });
        }
        // Invalid/expired key or quota: don't keep requesting on every reroute.
        if(reply.status==='invalid-key'||reply.status==='limit')noteRouteProviderResult(TOMTOM_PROVIDER_ID,false,Date.now(),15*60_000);
        else if(reply.status==='unavailable'||reply.status==='no-route')noteRouteProviderResult(TOMTOM_PROVIDER_ID,false);
      }
    }
  }
  if(options.trafficOnly)return []; // Traffic refresh must never replace a valid TomTom route with a fallback.
  try {
    const data = (options.offline ? null : await fetchRoutePayload(points, options)) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
        legs?: Array<{
          steps?: Array<{
            distance?: number;
            duration?: number;
            name?: string;
            maneuver?: { type?: string; modifier?: string; location?: [number, number] };
            intersections?: RawOsrmIntersection[];
          }>;
        }>;
      }>;
    };
    const rawRoutes = data?.routes ?? [];
    const results: MapRouteResult[] = [];

    for (const route of rawRoutes.slice(0, 3)) {
      if(!validRoutePayload({routes:[route]}))continue;
      const rawCoords = route?.geometry?.coordinates;
      if (!rawCoords || rawCoords.length < 2 || rawCoords.some(p => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) || !Number.isFinite(route.distance) || !Number.isFinite(route.duration) || (route.distance??0)<=0 || (route.duration??0)<=0) continue;

      const rawSteps = (Array.isArray(route.legs) ? route.legs.filter(leg=>leg && (!leg.steps || Array.isArray(leg.steps))) : []).reduce<NonNullable<NonNullable<typeof route.legs>[number]['steps']>>((all,leg,index,legs)=>all.concat((leg.steps??[]).filter(step=>step && typeof step==='object' && (step.maneuver?.type!=='arrive'||index===legs.length-1))),[]);
      let cumDist = 0, cumDuration = 0;
      let haveDurations = true;
      const steps: RouteManeuver[] = [];
      for (let idx = 0; idx < rawSteps.length; idx++) {
        const s = rawSteps[idx];
        if(!s || typeof s!=='object')continue;
        const type = typeof s.maneuver?.type==='string' ? s.maneuver.type : 'continue';
        const modifier = typeof s.maneuver?.modifier==='string' ? s.maneuver.modifier : undefined;
        const streetName = typeof s.name === 'string' ? s.name.trim() : '';
        const distanceMeters = Number.isFinite(s.distance) && (s.distance??0)>=0 ? s.distance! : 0;
        const stepCum = cumDist;
        const stepTime=haveDurations?cumDuration:undefined;
        if(typeof s.duration==='number'&&Number.isFinite(s.duration)&&s.duration>=0)cumDuration+=s.duration*1000;
        else haveDurations=false;
        cumDist += distanceMeters;

        if (idx > 0 && type === 'depart') continue;

        const loc = s.maneuver?.location;
        let lanes = extractManeuverLanes(s.intersections);
        if (!lanes && idx > 0) {
          const prevIntersections = rawSteps[idx - 1]?.intersections;
          if (Array.isArray(prevIntersections) && prevIntersections.length > 0) {
            // In OSRM v5, turn:lanes for entering step[idx] are often attached
            // to the final intersection(s) of the preceding approach step.
            const reversed = [...prevIntersections].reverse();
            lanes = extractManeuverLanes(reversed);
          }
        }
        steps.push({
          type,
          modifier,
          streetName,
          distanceMeters,
          cumDistanceM: stepCum,
          ...(stepTime!==undefined&&haveDurations?{cumDurationMs:stepTime}:{}),
          ...(Array.isArray(loc) && loc.length === 2 && loc.every(Number.isFinite) ? { location: [loc[1], loc[0]] as [number, number] } : {}),
          ...(lanes ? { lanes } : {}),
          label: formatManeuverLabel(type, modifier, streetName),
        });
      }

      const nextManeuver =
        steps.find((s) => s.type !== 'depart' && s.distanceMeters >= 15) ??
        steps[1] ??
        steps[0] ??
        null;

      const throughLanes = extractThroughLaneSections(rawSteps);

      results.push({
        coords: rawCoords.map(([lng, lat]) => [lat, lng]),
        distanceMeters: route.distance ?? 0,
        durationMillis: (route.duration ?? 0) * 1000,
        nextManeuver,
        steps,
        ...(throughLanes.length > 0 ? { throughLanes } : {}),
      });
    }

    results.sort((a, b) => a.durationMillis - b.durationMillis);
    if(results.length) return results;
  } catch { /* the local graph can still work */ }
  if(options.signal?.aborted)return [];
  const local=await routeWithLocalGraph(points.map(p=>[p.lat,p.lng]),options.avoid??[],options.signal);
  if(!local)return [];
  const steps=local.steps.map(s=>({...s,label:formatManeuverLabel(s.type,s.modifier,s.streetName)}));
  return [{coords:local.coords,distanceMeters:local.meters,durationMillis:local.seconds*1000,nextManeuver:steps[1]??null,steps}];
}

export const MAP_SHORTCUTS_STORAGE_KEY = 'moondrive:map-shortcuts:v1';

export const DEFAULT_MAP_SHORTCUTS: MapShortcutItem[] = [
  { id: 'home', label: 'Дом', kind: 'home', lat: null, lng: null },
  { id: 'work', label: 'Работа', kind: 'work', lat: null, lng: null },
  { id: 'fuel', label: 'АЗС', kind: 'fuel', lat: null, lng: null, searchQuery: 'АЗС' },
  { id: 'repair', label: 'СТО', kind: 'repair', lat: null, lng: null, searchQuery: 'автосервис' },
  { id: 'parking', label: 'Парковка', kind: 'parking', lat: null, lng: null, searchQuery: 'парковка' },
  { id: 'car_wash', label: 'Мойка', kind: 'car_wash', lat: null, lng: null, searchQuery: 'автомойка' },
  { id: 'tyres', label: 'Шиномонтаж', kind: 'tyres', lat: null, lng: null, searchQuery: 'шиномонтаж' },
  { id: 'pharmacy', label: 'Аптека', kind: 'pharmacy', lat: null, lng: null, searchQuery: 'аптека' },
  { id: 'hospital', label: 'Больница', kind: 'hospital', lat: null, lng: null, searchQuery: 'больница' },
];

const BUILTIN_POI_SHORTCUT_IDS = ['parking', 'car_wash', 'tyres', 'pharmacy', 'hospital'] as const;

export function loadMapShortcuts(): MapShortcutItem[] {
  try {
    const raw = localStorage.getItem(MAP_SHORTCUTS_STORAGE_KEY);
    if (!raw) return DEFAULT_MAP_SHORTCUTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_MAP_SHORTCUTS;
    const existing = parsed
      .filter((x): x is MapShortcutItem => Boolean(x && typeof x.id === 'string' && typeof x.label === 'string'));
    const existingIds = new Set(existing.map((item) => item.id));
    const missingBuiltins = DEFAULT_MAP_SHORTCUTS.filter(
      (item) =>
        (BUILTIN_POI_SHORTCUT_IDS as readonly string[]).includes(item.id) &&
        !existingIds.has(item.id),
    );
    return [...existing, ...missingBuiltins].slice(0, 24);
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

export const RECENT_DESTINATIONS_STORAGE_KEY = 'moondrive:recent-destinations:v1';

export interface RecentDestinationItem {
  name: string;
  address?: string;
  lat: number;
  lng: number;
  timestamp: number;
}

export function loadRecentDestinations(): RecentDestinationItem[] {
  try {
    const raw = localStorage.getItem(RECENT_DESTINATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentDestinationItem =>
          Boolean(
            x &&
              typeof x.name === 'string' &&
              typeof x.lat === 'number' &&
              typeof x.lng === 'number' &&
              Number.isFinite(x.lat) &&
              Number.isFinite(x.lng),
          ),
      )
      .slice(0, 8);
  } catch {
    return [];
  }
}

export function saveRecentDestination(place: {
  name: string;
  address?: string;
  lat: number;
  lng: number;
}): RecentDestinationItem[] {
  const existing = loadRecentDestinations();
  const isSameSpot = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
    Math.abs(a.lat - b.lat) < 0.00045 && Math.abs(a.lng - b.lng) < 0.00045;
  const entry: RecentDestinationItem = {
    name: place.name.trim() || `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`,
    ...(place.address ? { address: place.address } : {}),
    lat: place.lat,
    lng: place.lng,
    timestamp: Date.now(),
  };
  const next = [entry, ...existing.filter((item) => !isSameSpot(item, entry))].slice(0, 8);
  try {
    localStorage.setItem(RECENT_DESTINATIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function removeRecentDestination(lat: number, lng: number): RecentDestinationItem[] {
  const next = loadRecentDestinations().filter(
    (item) => !(Math.abs(item.lat - lat) < 0.00045 && Math.abs(item.lng - lng) < 0.00045),
  );
  try {
    localStorage.setItem(RECENT_DESTINATIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function clearRecentDestinations(): void {
  try {
    localStorage.removeItem(RECENT_DESTINATIONS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

