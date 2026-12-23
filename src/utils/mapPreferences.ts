export type MapMarkerStyle = 'prism' | 'arrow' | 'car' | 'dot';
export type MapMarkerSize = 'sm' | 'md' | 'lg';
export type MapMarkerOffset = 'center' | 'bottom' | 'left' | 'right';
export type MapPerfMode = 'auto' | 'eco' | 'max';

export interface MapPreferences {
  markerStyle: MapMarkerStyle;
  markerSize: MapMarkerSize;
  markerGlow: boolean;
  markerOffset: MapMarkerOffset;
  perfMode: MapPerfMode;
  show3dBuildings: boolean;
  showHouseNumbers: boolean;
  smoothAnimations: boolean;
  headlightBeam: boolean;
  headlightBeamNightOnly: boolean;
  showHazards: boolean;
  showSharpBends: boolean;
  autoReroute: boolean;
  autoZoom: boolean;
  flattenAtTurns: boolean;
  showWeatherRadar: boolean;
  showWeatherAlerts: boolean;
  soundAlerts: boolean;
}

export const MAP_PREFS_STORAGE_KEY = 'moondrive:map-prefs:v1';

export const DEFAULT_MAP_PREFERENCES: MapPreferences = {
  markerStyle: 'prism',
  markerSize: 'md',
  markerGlow: true,
  markerOffset: 'bottom',
  perfMode: 'auto',
  show3dBuildings: true,
  showHouseNumbers: true,
  smoothAnimations: true,
  headlightBeam: true,
  headlightBeamNightOnly: true,
  showHazards: true,
  showSharpBends: true,
  autoReroute: true,
  autoZoom: true,
  flattenAtTurns: true,
  showWeatherRadar: true,
  showWeatherAlerts: true,
  soundAlerts: true,
};

const VALID_STYLES: ReadonlySet<string> = new Set(['prism', 'arrow', 'car', 'dot']);
const VALID_SIZES: ReadonlySet<string> = new Set(['sm', 'md', 'lg']);
const VALID_OFFSETS: ReadonlySet<string> = new Set(['center', 'bottom', 'left', 'right']);
const VALID_PERFS: ReadonlySet<string> = new Set(['auto', 'eco', 'max']);

export function loadMapPreferences(): MapPreferences {
  try {
    const raw = localStorage.getItem(MAP_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_MAP_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Record<keyof MapPreferences, unknown>>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_MAP_PREFERENCES;

    const markerStyle =
      typeof parsed.markerStyle === 'string' && VALID_STYLES.has(parsed.markerStyle)
        ? (parsed.markerStyle as MapMarkerStyle)
        : DEFAULT_MAP_PREFERENCES.markerStyle;
    const markerSize =
      typeof parsed.markerSize === 'string' && VALID_SIZES.has(parsed.markerSize)
        ? (parsed.markerSize as MapMarkerSize)
        : DEFAULT_MAP_PREFERENCES.markerSize;
    const markerOffset =
      typeof parsed.markerOffset === 'string' && VALID_OFFSETS.has(parsed.markerOffset)
        ? (parsed.markerOffset as MapMarkerOffset)
        : DEFAULT_MAP_PREFERENCES.markerOffset;
    const perfMode =
      typeof parsed.perfMode === 'string' && VALID_PERFS.has(parsed.perfMode)
        ? (parsed.perfMode as MapPerfMode)
        : DEFAULT_MAP_PREFERENCES.perfMode;

    return {
      markerStyle,
      markerSize,
      markerGlow:
        typeof parsed.markerGlow === 'boolean'
          ? parsed.markerGlow
          : DEFAULT_MAP_PREFERENCES.markerGlow,
      markerOffset,
      perfMode,
      show3dBuildings:
        typeof parsed.show3dBuildings === 'boolean'
          ? parsed.show3dBuildings
          : DEFAULT_MAP_PREFERENCES.show3dBuildings,
      showHouseNumbers:
        typeof parsed.showHouseNumbers === 'boolean'
          ? parsed.showHouseNumbers
          : DEFAULT_MAP_PREFERENCES.showHouseNumbers,
      smoothAnimations:
        typeof parsed.smoothAnimations === 'boolean'
          ? parsed.smoothAnimations
          : DEFAULT_MAP_PREFERENCES.smoothAnimations,
      headlightBeam:
        typeof parsed.headlightBeam === 'boolean'
          ? parsed.headlightBeam
          : DEFAULT_MAP_PREFERENCES.headlightBeam,
      headlightBeamNightOnly:
        typeof parsed.headlightBeamNightOnly === 'boolean'
          ? parsed.headlightBeamNightOnly
          : DEFAULT_MAP_PREFERENCES.headlightBeamNightOnly,
      showHazards:
        typeof parsed.showHazards === 'boolean'
          ? parsed.showHazards
          : DEFAULT_MAP_PREFERENCES.showHazards,
      showSharpBends:
        typeof parsed.showSharpBends === 'boolean'
          ? parsed.showSharpBends
          : DEFAULT_MAP_PREFERENCES.showSharpBends,
      autoReroute:
        typeof parsed.autoReroute === 'boolean'
          ? parsed.autoReroute
          : DEFAULT_MAP_PREFERENCES.autoReroute,
      autoZoom:
        typeof parsed.autoZoom === 'boolean'
          ? parsed.autoZoom
          : DEFAULT_MAP_PREFERENCES.autoZoom,
      flattenAtTurns:
        typeof parsed.flattenAtTurns === 'boolean'
          ? parsed.flattenAtTurns
          : DEFAULT_MAP_PREFERENCES.flattenAtTurns,
      showWeatherRadar:
        typeof parsed.showWeatherRadar === 'boolean'
          ? parsed.showWeatherRadar
          : DEFAULT_MAP_PREFERENCES.showWeatherRadar,
      showWeatherAlerts:
        typeof parsed.showWeatherAlerts === 'boolean'
          ? parsed.showWeatherAlerts
          : DEFAULT_MAP_PREFERENCES.showWeatherAlerts,
      soundAlerts:
        typeof parsed.soundAlerts === 'boolean'
          ? parsed.soundAlerts
          : DEFAULT_MAP_PREFERENCES.soundAlerts,
    };
  } catch {
    return DEFAULT_MAP_PREFERENCES;
  }
}

export function saveMapPreferences(prefs: MapPreferences): void {
  try {
    localStorage.setItem(MAP_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function getMarkerPixelSize(size: MapMarkerSize): number {
  switch (size) {
    case 'sm':
      return 52;
    case 'lg':
      return 84;
    default:
      return 68;
  }
}

export interface ResolvedMapRenderConfig {
  isEco: boolean;
  effective3dBuildings: boolean;
  effectiveAnimations: boolean;
  effectiveGlow: boolean;
  effectiveBeam: boolean;
  fadeDurationMs: number;
  pixelRatioCap: number;
}

export function resolveMapRenderConfig(
  prefs: MapPreferences,
  isCoarsePointer: boolean,
): ResolvedMapRenderConfig {
  const isEco = prefs.perfMode === 'eco';
  const isMax = prefs.perfMode === 'max';

  const effective3dBuildings = isEco ? false : prefs.show3dBuildings;
  const effectiveAnimations = isEco ? false : prefs.smoothAnimations;
  const effectiveGlow = isEco ? false : prefs.markerGlow;
  const effectiveBeam = isEco ? false : prefs.headlightBeam;

  const fadeDurationMs = isEco || !effectiveAnimations ? 0 : isCoarsePointer ? 0 : 140;
  const pixelRatioCap = isEco ? 1 : isMax ? 2 : isCoarsePointer ? 1.25 : 2;

  return {
    isEco,
    effective3dBuildings,
    effectiveAnimations,
    effectiveGlow,
    effectiveBeam,
    fadeDurationMs,
    pixelRatioCap,
  };
}

/**
 * Returns MapLibre camera padding in pixels so the vehicle marker sits lower
 * or shifted horizontally, exposing more road ahead for driving.
 */
export function getCameraPaddingForOffset(
  offset: MapMarkerOffset,
  containerWidth: number,
  containerHeight: number,
): { top: number; bottom: number; left: number; right: number } {
  const w = Math.max(200, containerWidth || 800);
  const h = Math.max(200, containerHeight || 500);
  switch (offset) {
    case 'bottom':
      // Push visual center down (~30% of viewport height) to reveal road ahead
      return { top: Math.round(h * 0.34), bottom: 0, left: 0, right: 0 };
    case 'left':
      // Shift marker slightly left (e.g. when right card/controls or driver preference)
      return { top: Math.round(h * 0.14), bottom: 0, left: 0, right: Math.round(w * 0.24) };
    case 'right':
      // Shift marker right to keep it clear of top-left search/route card
      return { top: Math.round(h * 0.14), bottom: 0, left: Math.round(w * 0.24), right: 0 };
    default:
      return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

export function buildCarMarkerMarkup(
  style: MapMarkerStyle,
  pixelSize: number,
  showGlow: boolean,
  showBeam: boolean,
  isDark: boolean,
): string {
  const beamHtml = showBeam
    ? `<path d="M34 34 L15 2 Q34 -5 53 2 Z" fill="url(#md-beam)"/>`
    : '';
  const glowHtml = showGlow
    ? `<circle cx="34" cy="34" r="24" fill="url(#md-puck-glow)"/>`
    : '';
  const defs = `
    <defs>
      <radialGradient id="md-puck-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#3b82f6" stop-opacity="${isDark ? 0.38 : 0.28}"/>
        <stop offset="68%" stop-color="#2e7bff" stop-opacity="${isDark ? 0.16 : 0.1}"/>
        <stop offset="100%" stop-color="#2e7bff" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="md-beam" x1="50%" y1="100%" x2="50%" y2="0%">
        <stop offset="0%" stop-color="${isDark ? '#93c5fd' : '#60a5fa'}" stop-opacity="${isDark ? 0.42 : 0.24}"/>
        <stop offset="100%" stop-color="#60a5fa" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="md-wing-l" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#8ec5ff"/>
        <stop offset="100%" stop-color="#2f7dff"/>
      </linearGradient>
      <linearGradient id="md-wing-r" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#2a72f5"/>
        <stop offset="100%" stop-color="#1140ad"/>
      </linearGradient>
      <linearGradient id="md-car-body" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#f8fafc"/>
        <stop offset="100%" stop-color="#cbd5e1"/>
      </linearGradient>
    </defs>
  `;

  let shapeHtml = '';
  if (style === 'arrow') {
    shapeHtml = `
      <circle cx="34" cy="34" r="18" fill="rgba(15,23,42,0.42)" stroke="rgba(255,255,255,0.85)" stroke-width="1.6"/>
      <path d="M34 14 L46 44 L34 38 L22 44 Z" fill="#3b82f6" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
    `;
  } else if (style === 'car') {
    shapeHtml = `
      <ellipse cx="34" cy="36" rx="12" ry="20" fill="rgba(0,0,0,0.34)"/>
      <rect x="23" y="14" width="22" height="40" rx="8" fill="url(#md-car-body)" stroke="#0f172a" stroke-width="1.2"/>
      <path d="M26 24 Q34 19 42 24 L40 31 L28 31 Z" fill="#1e293b"/>
      <path d="M27 42 L41 42 L42 47 Q34 49 26 47 Z" fill="#334155"/>
      <rect x="27" y="30" width="14" height="12" rx="3" fill="#e2e8f0" opacity="0.9"/>
      <rect x="25" y="14.5" width="5" height="2.4" rx="1" fill="#fde68a"/>
      <rect x="38" y="14.5" width="5" height="2.4" rx="1" fill="#fde68a"/>
      <rect x="25" y="51" width="5.5" height="2.2" rx="1" fill="#ef4444"/>
      <rect x="37.5" y="51" width="5.5" height="2.2" rx="1" fill="#ef4444"/>
    `;
  } else if (style === 'dot') {
    shapeHtml = `
      <circle cx="34" cy="34" r="14" fill="rgba(59,130,246,0.22)" stroke="rgba(147,197,253,0.7)" stroke-width="1.5"/>
      <circle cx="34" cy="34" r="8.5" fill="#3b82f6" stroke="#ffffff" stroke-width="2.6"/>
      <path d="M34 16 L39 24 L29 24 Z" fill="#3b82f6" stroke="#ffffff" stroke-width="1.2" stroke-linejoin="round"/>
    `;
  } else {
    // Classic TRON / MoonDrive 3D prism puck
    shapeHtml = `
      <circle cx="34" cy="34" r="19" fill="rgba(16, 28, 56, 0.35)" stroke="rgba(125, 185, 255, 0.72)" stroke-width="1.5"/>
      <path d="M34 17 L48 48 L34 42 L20 48 Z" fill="rgba(0, 0, 0, 0.45)" transform="translate(0, 3.5)"/>
      <path d="M34 15 L47.5 45.5 L34 39.5 L20.5 45.5 Z" fill="#0c3288" stroke="#0a2466" stroke-width="1.2" stroke-linejoin="round" transform="translate(0, 2.8)"/>
      <path d="M34 13 L20.5 44 L34 37.5 Z" fill="url(#md-wing-l)"/>
      <path d="M34 13 L47.5 44 L34 37.5 Z" fill="url(#md-wing-r)"/>
      <path d="M34 13 L47.5 44 L34 37.5 L20.5 44 Z" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
      <line x1="34" y1="14.5" x2="34" y2="37.5" stroke="rgba(255,255,255,0.72)" stroke-width="1.2" stroke-linecap="round"/>
    `;
  }

  return `
    <div style="position:relative;width:${pixelSize}px;height:${pixelSize}px;display:grid;place-items:center;">
      <svg width="${pixelSize}" height="${pixelSize}" viewBox="0 0 68 68" style="overflow:visible;">
        ${defs}
        ${beamHtml}
        ${glowHtml}
        ${shapeHtml}
      </svg>
    </div>
  `;
}
