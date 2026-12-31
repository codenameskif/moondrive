import React from 'react';
import {AdaptiveWall} from './AdaptiveWall';
import {raster,type Frame} from '../utils/wallpaper';
import type { BackgroundStyle } from '../types/launcher';

interface LauncherBackgroundProps {
  style: BackgroundStyle;
  variant?: 'home' | 'driving';
  idPrefix?: string;
  preview?: boolean;
}

const WAVE_STRANDS = Array.from({ length: 13 }, (_, idx) => {
  const t = idx / 12;
  const yStart = 315 - t * 145;
  const c1x = 250 + t * 130;
  const c1y = 65 + t * 125;
  const c2x = 650 + t * 115;
  const c2y = 280 - t * 145;
  const xEnd = 1340;
  const yEnd = 55 + t * 210;
  return {
    d: `M -60 ${yStart} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${xEnd} ${yEnd}`,
    accent: idx === 4 || idx === 6 || idx === 8,
    opacity: idx % 3 === 0 ? 0.28 : 0.16,
  };
});

const WAVE_PARTICLES: Array<[number, number, number, boolean?]> = [
  [150, 220, 3],
  [225, 180, 2],
  [305, 155, 4.2, true],
  [395, 165, 2.5],
  [485, 185, 3.2],
  [580, 208, 4.5, true],
  [675, 205, 2.4],
  [765, 184, 3.4],
  [855, 158, 4.8, true],
  [950, 132, 3],
  [1045, 114, 4.2, true],
  [1140, 102, 2.8],
  [1215, 128, 3.5],
  [715, 134, 2.2],
  [440, 118, 2.6],
  [910, 215, 2.5],
];

interface SphereDot {
  x: number;
  y: number;
  z: number;
  alpha: number;
  size: number;
}

function buildWireframeSphereDots(
  radius: number,
  latSteps: number,
  lonDensity: number,
  tiltRad: number,
  rollRad: number,
): SphereDot[] {
  const dots: SphereDot[] = [];
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);

  for (let i = 1; i < latSteps; i++) {
    const lat = -Math.PI / 2 + (Math.PI * i) / latSteps;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const count = Math.max(8, Math.round(lonDensity * cosLat));

    for (let j = 0; j < count; j++) {
      const lon = (Math.PI * 2 * j) / count;
      const x0 = radius * cosLat * Math.sin(lon);
      const y0 = radius * sinLat;
      const z0 = radius * cosLat * Math.cos(lon);

      const y1 = y0 * cosT - z0 * sinT;
      const z1 = y0 * sinT + z0 * cosT;
      const x2 = x0 * cosR - y1 * sinR;
      const y2 = x0 * sinR + y1 * cosR;

      const zn = z1 / radius;
      const rim = Math.pow(Math.max(0, 1 - Math.abs(zn)), 0.72);
      const frontBoost = zn >= 0 ? 1 : 0.36;
      const alpha = Math.min(1, (0.24 + rim * 0.76) * frontBoost);

      dots.push({
        x: Number(x2.toFixed(1)),
        y: Number(y2.toFixed(1)),
        z: Number(zn.toFixed(3)),
        alpha: Number(alpha.toFixed(3)),
        size: Number((0.75 + (zn >= 0 ? 0.45 : 0) + rim * 0.35).toFixed(2)),
      });
    }
  }
  return dots;
}

function buildTiltedRingDots(
  radii: number[],
  countBase: number,
  tiltRad: number,
  rollRad: number,
): SphereDot[] {
  const dots: SphereDot[] = [];
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);

  radii.forEach((r, idx) => {
    const count = countBase + idx * 10;
    for (let j = 0; j < count; j++) {
      const a = (Math.PI * 2 * j) / count;
      const x0 = r * Math.cos(a);
      const y0 = 0;
      const z0 = r * Math.sin(a);

      const y1 = y0 * cosT - z0 * sinT;
      const z1 = y0 * sinT + z0 * cosT;
      const x2 = x0 * cosR - y1 * sinR;
      const y2 = x0 * sinR + y1 * cosR;
      const zn = z1 / r;

      dots.push({
        x: Number(x2.toFixed(1)),
        y: Number(y2.toFixed(1)),
        z: Number(zn.toFixed(3)),
        alpha: Number((zn >= 0 ? 0.62 - idx * 0.1 : 0.28 - idx * 0.05).toFixed(3)),
        size: Number((0.95 - idx * 0.12).toFixed(2)),
      });
    }
  });
  return dots;
}

const ORBIT_CX = 640;
const ORBIT_CY = 278;
const ORBIT_RINGS = [
  { rx: 102, ry: 34, accent: false, dashed: false },
  { rx: 148, ry: 49, accent: false, dashed: false },
  { rx: 202, ry: 67, accent: false, dashed: false },
  { rx: 266, ry: 88, accent: true, dashed: false },
  { rx: 336, ry: 112, accent: false, dashed: false },
  { rx: 416, ry: 138, accent: false, dashed: true },
  { rx: 500, ry: 166, accent: false, dashed: false },
  { rx: 586, ry: 195, accent: false, dashed: false },
];

const HERO_SPHERE_DOTS = buildWireframeSphereDots(62, 12, 34, 0.34, -0.09);
const SATURN_SPHERE_DOTS = buildWireframeSphereDots(28, 9, 22, 0.32, -0.18);
const SATURN_RING_DOTS = buildTiltedRingDots([42, 49, 56], 46, 1.24, -0.18);
const GHOST_SPHERE_DOTS = buildWireframeSphereDots(32, 8, 20, 0.3, 0.08);

const ORBIT_STARS: Array<[number, number, number, number]> = Array.from({ length: 88 }, (_, i) => {
  // Deterministic pseudo-random scatter across upper rim and deep space
  const s1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  const s2 = Math.sin(i * 78.233 + 1.2345) * 24634.6345;
  const s3 = Math.sin(i * 45.164 + 7.891) * 19283.4712;
  const fx = s1 - Math.floor(s1);
  const fy = s2 - Math.floor(s2);
  const fr = s3 - Math.floor(s3);
  const x = Math.round(fx * 1280);
  const y = Math.round(fy * 720);
  const r = Number((0.65 + fr * 1.1).toFixed(2));
  const a = Number((0.12 + fr * 0.28).toFixed(2));
  return [x, y, r, a];
});

interface SakuraBlossomProps {
  x: number;
  y: number;
  scale?: number;
  rotate?: number;
  petalFill: string;
  petalEdge?: string;
  centerFill: string;
  opacity?: number;
}

const SAKURA_PETAL_PATH =
  'M 0 0 C -3.8 -2.8 -6.6 -7.4 -5.2 -12.6 C -4.2 -16 -1.8 -16.8 0 -14.2 C 1.8 -16.8 4.2 -16 5.2 -12.6 C 6.6 -7.4 3.8 -2.8 0 0 Z';

const SakuraBlossom: React.FC<SakuraBlossomProps> = ({
  x,
  y,
  scale = 1,
  rotate = 0,
  petalFill,
  petalEdge,
  centerFill,
  opacity = 1,
}) => (
  <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`} opacity={opacity}>
    {[0, 72, 144, 216, 288].map((deg) => (
      <path
        key={deg}
        d={SAKURA_PETAL_PATH}
        transform={`rotate(${deg})`}
        fill={petalFill}
        stroke={petalEdge}
        strokeWidth={petalEdge ? 0.55 : undefined}
        strokeLinejoin="round"
      />
    ))}
    <circle cx={0} cy={0} r={2.2} fill={centerFill} opacity={0.92} />
    {[0, 60, 120, 180, 240, 300].map((deg) => {
      const rad = (deg * Math.PI) / 180;
      const sx = Math.cos(rad) * 4.4;
      const sy = Math.sin(rad) * 4.4;
      return (
        <g key={deg}>
          <line x1={0} y1={0} x2={sx} y2={sy} stroke={centerFill} strokeWidth={0.55} opacity={0.8} />
          <circle cx={sx} cy={sy} r={0.75} fill={centerFill} />
        </g>
      );
    })}
  </g>
);

const SAKURA_BLOSSOMS: Array<[number, number, number, number, number?]> = [
  // Top-left sweeping branch
  [44, 48, 0.92, -16],
  [92, 34, 0.74, 22],
  [136, 46, 0.98, 12],
  [184, 34, 0.68, -28],
  [218, 58, 0.84, 34],
  [252, 78, 0.58, 18],
  [168, 72, 0.62, -12],
  [76, 86, 0.68, 28],
  [272, 28, 0.54, -8, 0.88],
  // Mid-right asymmetric branch
  [1238, 258, 0.9, 14],
  [1198, 274, 0.72, -24],
  [1168, 294, 0.94, 28],
  [1132, 306, 0.6, -12],
  [1216, 308, 0.66, 38],
  [1106, 326, 0.5, 8, 0.86],
];

const SAKURA_BUDS: Array<[number, number, number, number]> = [
  [308, 24, 0.78, 42],
  [288, 66, 0.72, 118],
  [116, 94, 0.72, 134],
  [34, 82, 0.66, 152],
  [1262, 288, 0.74, -120],
  [1146, 268, 0.68, -58],
  [1090, 316, 0.66, -104],
];

const DRIFTING_PETALS: Array<[number, number, number, number, number]> = [
  [364, 98, 0.62, 118, 0.72],
  [292, 146, 0.54, -142, 0.58],
  [148, 154, 0.58, 64, 0.64],
  [106, 262, 0.48, -48, 0.48],
  [448, 44, 0.46, 86, 0.44],
  [1028, 212, 0.52, -124, 0.56],
  [1062, 376, 0.6, 136, 0.62],
  [1182, 368, 0.5, -72, 0.5],
  [932, 548, 0.48, 152, 0.36],
  [318, 524, 0.52, -108, 0.38],
];

interface DragonJapaneseOverlayProps {
  theme: 'light' | 'dark';
  uid: string;
  preview: boolean;
  isDriving: boolean;
}

const DragonJapaneseOverlay: React.FC<DragonJapaneseOverlayProps> = ({
  theme,
  uid,
  preview,
  isDriving,
}) => {
  const isDark = theme === 'dark';
  const patId = `seigaiha-${theme}-${uid}`;
  const maskId = `seigaiha-mask-${theme}-${uid}`;
  const gTL = `seigaiha-gtl-${theme}-${uid}`;
  const gTR = `seigaiha-gtr-${theme}-${uid}`;
  const gBL = `seigaiha-gbl-${theme}-${uid}`;
  const gBR = `seigaiha-gbr-${theme}-${uid}`;
  const gB = `seigaiha-gb-${theme}-${uid}`;

  const waveStroke = isDark ? '#d8e0e6' : '#2f353b';
  const waveAccentStroke = isDark ? '#c45662' : '#9c3a44';
  const waveOpacity = preview ? (isDark ? 0.24 : 0.22) : isDriving ? (isDark ? 0.13 : 0.11) : isDark ? 0.2 : 0.16;

  const branchStroke = isDark ? '#2b333a' : '#24292e';
  const branchHighlight = isDark ? '#8c9ca8' : '#4a525a';
  const branchOpacity = preview ? 0.94 : isDriving ? 0.54 : 0.82;

  const petalFill = isDark ? '#b8505b' : '#cf6f7b';
  const petalEdge = isDark ? '#e69ea6' : '#8f343e';
  const petalCenter = isDark ? '#e3c083' : '#b88b47';
  const blossomOpacity = preview ? 0.95 : isDriving ? 0.58 : 0.84;

  // Classic Seigaiha concentric arcs (tile 72x36, staggered rows of 4 concentric arcs).
  const renderWaveFan = (cx: number, cy: number, key: string, accent = false) => {
    const color = accent ? waveAccentStroke : waveStroke;
    return (
      <g key={key} transform={`translate(${cx} ${cy})`} fill="none" stroke={color}>
        <path d="M -36 0 A 36 36 0 0 1 36 0" strokeWidth={1.15} opacity={0.82} />
        <path d="M -27 0 A 27 27 0 0 1 27 0" strokeWidth={0.95} opacity={0.62} />
        <path d="M -18 0 A 18 18 0 0 1 18 0" strokeWidth={0.85} opacity={0.48} />
        <path d="M -9 0 A 9 9 0 0 1 9 0" strokeWidth={0.8} opacity={0.38} />
      </g>
    );
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1280 720"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full select-none pointer-events-none"
    >
      <defs>
        <pattern
          id={patId}
          width={72}
          height={36}
          patternUnits="userSpaceOnUse"
        >
          {/* Back row fans */}
          {renderWaveFan(0, 18, 'b0')}
          {renderWaveFan(72, 18, 'b1')}
          {/* Staggered middle row fans */}
          {renderWaveFan(36, 36, 'm0', true)}
          {/* Foreground lower wrap */}
          {renderWaveFan(0, 54, 'f0')}
          {renderWaveFan(72, 54, 'f1')}
        </pattern>

        <radialGradient id={gBL} cx="14%" cy="94%" r="36%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={0.92} />
          <stop offset="52%" stopColor="#ffffff" stopOpacity={0.5} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={gBR} cx="94%" cy="94%" r="28%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={0.72} />
          <stop offset="55%" stopColor="#ffffff" stopOpacity={0.28} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={gTL} cx="6%" cy="8%" r="24%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={0.78} />
          <stop offset="58%" stopColor="#ffffff" stopOpacity={0.28} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={gTR} cx="95%" cy="10%" r="20%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={0.55} />
          <stop offset="60%" stopColor="#ffffff" stopOpacity={0.18} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
        </radialGradient>
        <linearGradient id={gB} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={0} />
          <stop offset="62%" stopColor="#ffffff" stopOpacity={0} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity={0.52} />
        </linearGradient>

        <mask id={maskId}>
          <rect width={1280} height={720} fill="#000000" />
          <rect width={1280} height={720} fill={`url(#${gBL})`} />
          <rect width={1280} height={720} fill={`url(#${gBR})`} />
          <rect width={1280} height={720} fill={`url(#${gTL})`} />
          <rect width={1280} height={720} fill={`url(#${gTR})`} />
          <rect width={1280} height={720} fill={`url(#${gB})`} />
        </mask>
      </defs>

      {/* Masked Seigaiha wave tapestry along calm outer margins */}
      <rect
        width={1280}
        height={720}
        fill={`url(#${patId})`}
        mask={`url(#${maskId})`}
        opacity={waveOpacity}
      />

      {/* Top-left sakura branch silhouette */}
      <g opacity={branchOpacity} strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M -18 58 C 28 50, 74 36, 132 42 C 178 46, 212 62, 260 80"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 6.5 : 5.5}
        />
        <path
          d="M -18 58 C 28 50, 74 36, 132 42 C 178 46, 212 62, 260 80"
          fill="none"
          stroke={branchHighlight}
          strokeWidth={1.3}
          opacity={isDark ? 0.55 : 0.35}
          transform="translate(0 -1.5)"
        />
        <path
          d="M 142 42 C 188 26, 240 20, 304 25"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 3.2 : 2.6}
        />
        <path
          d="M 76 40 C 86 60, 102 76, 118 93"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 2.6 : 2.1}
        />
        <path
          d="M 218 62 C 242 58, 266 60, 286 66"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 2 : 1.7}
        />
        <path
          d="M 26 52 C 30 66, 33 74, 34 81"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 1.8 : 1.5}
        />
      </g>

      {/* Mid-right asymmetric sakura branch silhouette */}
      <g opacity={branchOpacity * 0.94} strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M 1298 242 C 1252 252, 1212 272, 1168 294 C 1138 308, 1114 316, 1086 320"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 5.2 : 4.4}
        />
        <path
          d="M 1298 242 C 1252 252, 1212 272, 1168 294 C 1138 308, 1114 316, 1086 320"
          fill="none"
          stroke={branchHighlight}
          strokeWidth={1.1}
          opacity={isDark ? 0.5 : 0.3}
          transform="translate(0 -1.2)"
        />
        <path
          d="M 1206 276 C 1184 266, 1164 264, 1144 269"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 2.2 : 1.9}
        />
        <path
          d="M 1236 262 C 1246 276, 1254 283, 1262 288"
          fill="none"
          stroke={branchStroke}
          strokeWidth={isDark ? 2 : 1.7}
        />
      </g>

      {/* Cherry blossom buds */}
      <g opacity={blossomOpacity}>
        {SAKURA_BUDS.map(([x, y, scale, rotate], idx) => (
          <path
            key={idx}
            d="M 0 0 C -3 -2 -3.4 -6.8 0 -10.5 C 3.4 -6.8 3 -2 0 0 Z"
            transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}
            fill={petalFill}
            stroke={petalEdge}
            strokeWidth={0.5}
          />
        ))}
      </g>

      {/* Notched 5-petal sakura blossoms */}
      <g opacity={blossomOpacity}>
        {SAKURA_BLOSSOMS.map(([x, y, scale, rotate, opVal], idx) => (
          <SakuraBlossom
            key={idx}
            x={x}
            y={y}
            scale={scale}
            rotate={rotate}
            petalFill={petalFill}
            petalEdge={petalEdge}
            centerFill={petalCenter}
            opacity={opVal ?? 1}
          />
        ))}
      </g>

      {/* Gently drifting sakura petals in the open margins */}
      <g opacity={preview ? 0.92 : isDriving ? 0.45 : 0.72}>
        {DRIFTING_PETALS.map(([x, y, scale, rotate, opVal], idx) => (
          <path
            key={idx}
            d={SAKURA_PETAL_PATH}
            transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}
            fill={petalFill}
            opacity={opVal}
          />
        ))}
      </g>
    </svg>
  );
};

export const LauncherBackground: React.FC<LauncherBackgroundProps> = React.memo(props => (
  <AdaptiveWall kind={props.style} preview={props.preview} driving={props.variant==='driving'}>
    {(url,dark,frame)=><WallArt {...props} url={url} dark={dark} frame={frame}/>}
  </AdaptiveWall>
));

const WallArt: React.FC<LauncherBackgroundProps & {url:string;dark:boolean;frame:Frame}> = React.memo(({
  url,dark,frame,
  style,
  variant = 'home',
  idPrefix,
  preview = false,
}) => {
  const uid = idPrefix ?? variant;
  const isDriving = variant === 'driving';
  const boost = preview
    ? style === 'aero'
      ? 1.55
      : 1.65
    : style === 'aero'
      ? isDriving
        ? 1.15
        : 1
      : isDriving
        ? 0.48
        : 0.54;
  const op = (base: number) => Math.min(0.92, Number((base * boost).toFixed(3)));

  if (style === 'dragon') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full overflow-hidden bg-[#f2f2f0] dark:bg-[#111619]"
      >
        {/* Light Theme Sumi-e Dragon */}
        <img
          src={dark||isDriving?undefined:url} style={{objectPosition:frame.x+'% '+frame.y+'%'}}
          alt=""
          referrerPolicy="no-referrer"
          className={`block dark:hidden w-full h-full object-cover object-[52%_44%] select-none pointer-events-none brightness-[0.91] ${
            preview ? 'opacity-96' : isDriving ? 'opacity-52' : 'opacity-72'
          }`}
        />
        <div className="block dark:hidden pointer-events-none absolute inset-0">
          <DragonJapaneseOverlay theme="light" uid={uid} preview={preview} isDriving={isDriving} />
        </div>
        {preview ? (
          <div className="block dark:hidden pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(17,22,25,0.08)_56%,rgba(17,22,25,0.18)_100%)]" />
        ) : (
          <>
            <div
              className={`block dark:hidden pointer-events-none absolute inset-0 ${
                isDriving ? 'bg-[#111619]/14' : 'bg-[#111619]/10'
              }`}
            />
            <div
              className={`block dark:hidden pointer-events-none absolute inset-0 ${
                isDriving ? 'bg-[#f2f2f0]/30' : 'bg-[#f2f2f0]/12'
              }`}
            />
            <div className="block dark:hidden pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(242,242,240,0.12)_0%,rgba(242,242,240,0)_22%,rgba(242,242,240,0.1)_68%,rgba(242,242,240,0.44)_100%)]" />
          </>
        )}

        {/* Dark Theme Ink-Wave Dragon */}
        <img
          src={dark||isDriving?url:undefined} style={{objectPosition:frame.x+'% '+frame.y+'%'}}
          alt=""
          referrerPolicy="no-referrer"
          className={`hidden dark:block w-full h-full object-cover object-[52%_44%] select-none pointer-events-none ${
            preview ? 'opacity-88' : isDriving ? 'opacity-44' : 'opacity-64'
          }`}
        />
        <div className="hidden dark:block pointer-events-none absolute inset-0">
          <DragonJapaneseOverlay theme="dark" uid={uid} preview={preview} isDriving={isDriving} />
        </div>
        {preview ? (
          <div className="hidden dark:block pointer-events-none absolute inset-0 bg-[#111619]/22 bg-[radial-gradient(ellipse_at_center,rgba(17,22,25,0)_52%,rgba(17,22,25,0.38)_100%)]" />
        ) : (
          <>
            <div
              className={`hidden dark:block pointer-events-none absolute inset-0 ${
                isDriving ? 'bg-[#111619]/56' : 'bg-[#111619]/38'
              }`}
            />
            <div className="hidden dark:block pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(17,22,25,0.36)_0%,rgba(17,22,25,0)_22%,rgba(17,22,25,0.22)_68%,rgba(17,22,25,0.66)_100%)]" />
          </>
        )}
      </div>
    );
  }

  if (raster(style)) {
    const flipClass = style === 'kitsune' ? '-scale-x-100' : '';

    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full overflow-hidden bg-[#f2f2f0] dark:bg-[#0b1116]"
      >
        <img
          src={url} style={{objectPosition:(flipClass?100-frame.x:frame.x)+'% '+frame.y+'%'}}
          alt=""
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover ${flipClass} select-none pointer-events-none ${
            preview
              ? 'opacity-92 dark:opacity-90'
              : isDriving
                ? 'opacity-36 dark:opacity-46'
                : 'opacity-54 dark:opacity-68'
          }`}
        />
        {preview ? (
          <>
            <div className="block dark:hidden pointer-events-none absolute inset-0 bg-[#f2f2f0]/14 bg-[radial-gradient(ellipse_at_center,rgba(11,17,22,0)_54%,rgba(11,17,22,0.28)_100%)]" />
            <div className="hidden dark:block pointer-events-none absolute inset-0 bg-[#0b1116]/16 bg-[radial-gradient(ellipse_at_center,rgba(11,17,22,0)_52%,rgba(11,17,22,0.36)_100%)]" />
          </>
        ) : (
          <>
            {/* Light theme soft veil keeps dark text readable over the deep-ink artwork */}
            <div
              className={`block dark:hidden pointer-events-none absolute inset-0 ${
                isDriving ? 'bg-[#f2f2f0]/44' : 'bg-[#f2f2f0]/28'
              }`}
            />
            <div className="block dark:hidden pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(242,242,240,0.36)_0%,rgba(242,242,240,0.08)_26%,rgba(242,242,240,0.18)_70%,rgba(242,242,240,0.52)_100%)]" />
            {/* Dark theme ink scrim matches dragon */}
            <div
              className={`hidden dark:block pointer-events-none absolute inset-0 ${
                isDriving ? 'bg-[#0b1116]/54' : 'bg-[#0b1116]/34'
              }`}
            />
            <div className="hidden dark:block pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(11,17,22,0.36)_0%,rgba(11,17,22,0)_24%,rgba(11,17,22,0.22)_68%,rgba(11,17,22,0.68)_100%)]" />
          </>
        )}
      </div>
    );
  }

  if (style === 'wave') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id={`bgWaveGlow-${uid}`} cx="62%" cy="22%" r="58%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.15)} />
            <stop offset="55%" stopColor="var(--accent-color)" stopOpacity={op(0.04)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`bgWaveAccent-${uid}`} x1="0%" y1="35%" x2="100%" y2="15%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.08)} />
            <stop offset="48%" stopColor="var(--accent-color)" stopOpacity={op(0.42)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity={op(0.2)} />
          </linearGradient>
        </defs>

        <rect width="1280" height="720" fill={`url(#bgWaveGlow-${uid})`} />

        {/* Ambient bokeh rings inspired by fiber-optic wave */}
        <g fill="currentColor">
          <circle cx="960" cy="95" r="34" fillOpacity={op(0.035)} />
          <circle cx="1030" cy="145" r="22" fillOpacity={op(0.045)} />
          <circle cx="885" cy="135" r="26" fillOpacity={op(0.03)} />
          <circle cx="290" cy="295" r="24" fillOpacity={op(0.03)} />
          <circle cx="420" cy="315" r="16" fillOpacity={op(0.035)} />
        </g>

        {/* Parametric twisting ribbon strands */}
        <g fill="none">
          {WAVE_STRANDS.map((strand, i) => (
            <path
              key={i}
              d={strand.d}
              stroke={strand.accent ? `url(#bgWaveAccent-${uid})` : 'currentColor'}
              strokeOpacity={strand.accent ? 1 : op(strand.opacity)}
              strokeWidth={strand.accent ? (preview ? 2.2 : 1.55) : preview ? 1.35 : 1}
            />
          ))}
        </g>

        {/* Luminous data particles along the crest */}
        <g>
          {WAVE_PARTICLES.map(([x, y, r, isAccent], i) => (
            <g key={i}>
              <circle
                cx={x}
                cy={y}
                r={r * (preview ? 2.6 : 2.1)}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.18) : op(0.08)}
              />
              <circle
                cx={x}
                cy={y}
                r={preview ? r * 1.4 : r}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.82) : op(0.4)}
              />
            </g>
          ))}
        </g>
      </svg>
    );
  }

  if (style === 'circuit') {
    const sw = preview ? 1.8 : 1.25;
    const swAccent = preview ? 2.4 : 1.65;
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id={`bgCircuitGlow-${uid}`} cx="78%" cy="28%" r="52%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.13)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1280" height="720" fill={`url(#bgCircuitGlow-${uid})`} />

        {/* Secondary neutral PCB buses */}
        <g fill="none" stroke="currentColor" strokeOpacity={op(0.14)} strokeWidth={sw}>
          <path d="M -20 120 H 210 L 260 170 H 440 L 490 120 H 690" />
          <path d="M -20 148 H 195 L 250 203 H 455 L 510 148 H 660" />
          <path d="M -20 530 H 180 L 235 475 H 410 L 460 525 H 640" />
          <path d="M -20 562 H 165 L 220 507 H 395 L 445 557 H 590" />
          <path d="M 1300 180 H 1040 L 985 235 H 820 L 765 180 H 650" />
          <path d="M 1300 212 H 1055 L 1000 267 H 835 L 780 212" />
          <path d="M 1300 540 H 1010 L 950 480 H 780 L 725 535 H 580" />
          <path d="M 330 -20 V 110 L 380 160 V 310" />
          <path d="M 920 -20 V 130 L 870 180 V 340" />
          <path d="M 850 740 V 580 L 800 530 V 420" />
        </g>

        {/* Primary accent signal traces */}
        <g fill="none" stroke="var(--accent-color)" strokeOpacity={op(0.36)} strokeWidth={swAccent}>
          <path d="M -20 350 H 240 L 305 285 H 555 L 615 345 H 885 L 945 285 H 1300" />
          <path d="M 180 740 V 590 L 245 525 H 495 L 550 470 H 750 L 810 410 H 1080 L 1140 350 H 1300" />
          <path d="M 615 -20 V 115 L 675 175 H 860 L 915 230" />
        </g>

        {/* Microchip core silhouette */}
        <g fill="none" stroke="currentColor" strokeOpacity={op(0.16)} strokeWidth={sw}>
          <rect x="580" y="290" width="120" height="120" rx="14" />
          <rect x="604" y="314" width="72" height="72" rx="8" stroke="var(--accent-color)" strokeOpacity={op(0.32)} />
        </g>

        {/* Solder pads & vias */}
        <g>
          {[
            [210, 120, false],
            [690, 120, false],
            [660, 148, false],
            [640, 525, false],
            [590, 557, false],
            [380, 310, false],
            [870, 340, false],
            [780, 212, false],
            [580, 535, false],
            [800, 420, false],
            [305, 285, true],
            [555, 285, true],
            [885, 345, true],
            [945, 285, true],
            [495, 525, true],
            [750, 470, true],
            [1080, 410, true],
            [915, 230, true],
          ].map(([x, y, isAccent], i) => (
            <g key={i}>
              <circle
                cx={x as number}
                cy={y as number}
                r={preview ? 6.5 : 5}
                fill="none"
                stroke={isAccent ? 'var(--accent-color)' : 'currentColor'}
                strokeOpacity={isAccent ? op(0.48) : op(0.22)}
                strokeWidth={sw}
              />
              <circle
                cx={x as number}
                cy={y as number}
                r={preview ? 3 : 2.2}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.75) : op(0.32)}
              />
            </g>
          ))}
        </g>
      </svg>
    );
  }

  if (style === 'topo') {
    const sw = preview ? 1.65 : 1.15;
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id={`bgTopoGlow-${uid}`} cx="74%" cy="32%" r="54%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.12)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1280" height="720" fill={`url(#bgTopoGlow-${uid})`} />

        {/* Terrain peak 1 (top-right ridge) */}
        <g fill="none">
          {[1, 1.32, 1.68, 2.08, 2.52, 3.0].map((scale, idx) => (
            <path
              key={`r1-${idx}`}
              d="M 940 160 C 1010 115, 1110 140, 1135 205 C 1160 270, 1085 335, 995 320 C 905 305, 870 205, 940 160 Z"
              transform={`translate(${1010 * (1 - scale)}, ${220 * (1 - scale)}) scale(${scale})`}
              stroke={idx === 2 ? 'var(--accent-color)' : 'currentColor'}
              strokeOpacity={idx === 2 ? op(0.32) : op(0.13 - idx * 0.012)}
              strokeWidth={sw / scale}
            />
          ))}
        </g>

        {/* Terrain peak 2 (bottom-left ridge) */}
        <g fill="none">
          {[1, 1.38, 1.82, 2.3, 2.85].map((scale, idx) => (
            <path
              key={`r2-${idx}`}
              d="M 185 450 C 260 400, 355 430, 385 505 C 415 580, 330 645, 240 620 C 150 595, 110 500, 185 450 Z"
              transform={`translate(${265 * (1 - scale)}, ${525 * (1 - scale)}) scale(${scale})`}
              stroke={idx === 1 ? 'var(--accent-color)' : 'currentColor'}
              strokeOpacity={idx === 1 ? op(0.28) : op(0.12 - idx * 0.014)}
              strokeWidth={sw / scale}
            />
          ))}
        </g>

        {/* Cross-canvas elevation isolines */}
        <g fill="none" stroke="currentColor" strokeOpacity={op(0.095)} strokeWidth={sw}>
          <path d="M -60 230 C 180 185, 420 290, 680 195 C 900 115, 1120 45, 1340 85" />
          <path d="M -60 285 C 195 240, 435 345, 695 250 C 915 170, 1135 100, 1340 140" />
          <path
            d="M -60 340 C 210 295, 450 400, 710 305 C 930 225, 1150 155, 1340 195"
            stroke="var(--accent-color)"
            strokeOpacity={op(0.24)}
          />
          <path d="M -60 395 C 225 350, 465 455, 725 360 C 945 280, 1165 210, 1340 250" />
        </g>

        {/* Map coordinate cross markers */}
        <g stroke="currentColor" strokeOpacity={op(0.2)} strokeWidth={preview ? 1.5 : 1}>
          {[
            [320, 160],
            [640, 360],
            [960, 540],
            [180, 260],
          ].map(([cx, cy], i) => (
            <g key={i}>
              <line x1={cx - 7} y1={cy} x2={cx + 7} y2={cy} />
              <line x1={cx} y1={cy - 7} x2={cx} y2={cy + 7} />
            </g>
          ))}
        </g>
      </svg>
    );
  }

  if (style === 'hex') {
    const sw = preview ? 1.5 : 1;
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <pattern id={`bgHexPat-${uid}`} width="84" height="96" patternUnits="userSpaceOnUse">
            <path
              d="M 42 0 L 84 24 L 84 72 L 42 96 L 0 72 L 0 24 Z"
              fill="none"
              stroke="currentColor"
              strokeOpacity={op(0.12)}
              strokeWidth={sw}
            />
            <path
              d="M 42 48 L 84 72 M 42 48 L 0 72 M 42 48 L 42 0"
              fill="none"
              stroke="currentColor"
              strokeOpacity={op(0.05)}
              strokeWidth={sw * 0.85}
            />
          </pattern>
          <radialGradient id={`bgHexMaskGrad-${uid}`} cx="58%" cy="42%" r="64%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
            <stop offset="65%" stopColor="#ffffff" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.1" />
          </radialGradient>
          <mask id={`bgHexMask-${uid}`}>
            <rect width="1280" height="720" fill={`url(#bgHexMaskGrad-${uid})`} />
          </mask>
          <radialGradient id={`bgHexGlow-${uid}`} cx="70%" cy="30%" r="52%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.14)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1280" height="720" fill={`url(#bgHexGlow-${uid})`} />
        <rect
          width="1280"
          height="720"
          fill={`url(#bgHexPat-${uid})`}
          mask={`url(#bgHexMask-${uid})`}
        />

        {/* Highlighted accent honeycomb cluster */}
        <g>
          {[
            [798, 192, true],
            [882, 192, false],
            [840, 264, true],
            [924, 264, false],
            [294, 480, true],
            [252, 408, false],
            [336, 408, false],
          ].map(([cx, cy, isAccent], i) => {
            const x = cx as number;
            const y = cy as number;
            const pts = `${x},${y - 48} ${x + 42},${y - 24} ${x + 42},${y + 24} ${x},${y + 48} ${x - 42},${y + 24} ${x - 42},${y - 24}`;
            return (
              <polygon
                key={i}
                points={pts}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.12) : op(0.05)}
                stroke={isAccent ? 'var(--accent-color)' : 'currentColor'}
                strokeOpacity={isAccent ? op(0.36) : op(0.18)}
                strokeWidth={preview ? 1.7 : 1.15}
              />
            );
          })}
        </g>
      </svg>
    );
  }

  if (style === 'radar') {
    const cx = 810;
    const cy = 330;
    const sw = preview ? 1.65 : 1.15;
    const ticks = Array.from({ length: 12 }, (_, idx) => {
      const deg = idx * 30;
      const rad = (deg * Math.PI) / 180;
      return {
        x1: cx + Math.cos(rad) * 288,
        y1: cy + Math.sin(rad) * 288,
        x2: cx + Math.cos(rad) * 306,
        y2: cy + Math.sin(rad) * 306,
      };
    });

    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id={`bgRadarGlow-${uid}`} cx="63%" cy="46%" r="54%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.16)} />
            <stop offset="55%" stopColor="var(--accent-color)" stopOpacity={op(0.04)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`bgRadarSweep-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.28)} />
            <stop offset="65%" stopColor="var(--accent-color)" stopOpacity={op(0.09)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1280" height="720" fill={`url(#bgRadarGlow-${uid})`} />

        {/* Radar sweep sector */}
        <path
          d={`M ${cx} ${cy} L ${cx + 312} ${cy - 255} A 402 402 0 0 1 ${cx + 398} ${cy - 54} Z`}
          fill={`url(#bgRadarSweep-${uid})`}
        />
        <line
          x1={cx}
          y1={cy}
          x2={cx + 312}
          y2={cy - 255}
          stroke="var(--accent-color)"
          strokeOpacity={op(0.45)}
          strokeWidth={preview ? 2.2 : 1.5}
        />

        {/* Concentric telemetry rings */}
        <g fill="none">
          <circle cx={cx} cy={cy} r="76" stroke="currentColor" strokeOpacity={op(0.1)} strokeWidth={sw} />
          <circle
            cx={cx}
            cy={cy}
            r="148"
            stroke="currentColor"
            strokeOpacity={op(0.11)}
            strokeWidth={sw}
            strokeDasharray="5 7"
          />
          <circle
            cx={cx}
            cy={cy}
            r="224"
            stroke="var(--accent-color)"
            strokeOpacity={op(0.26)}
            strokeWidth={preview ? 1.85 : 1.3}
          />
          <circle
            cx={cx}
            cy={cy}
            r="300"
            stroke="currentColor"
            strokeOpacity={op(0.12)}
            strokeWidth={sw}
            strokeDasharray="3 9"
          />
          <circle cx={cx} cy={cy} r="395" stroke="currentColor" strokeOpacity={op(0.08)} strokeWidth={sw} />
        </g>

        {/* Crosshairs & compass ticks */}
        <g fill="none" stroke="currentColor" strokeOpacity={op(0.1)} strokeWidth={sw * 0.9}>
          <line x1={cx - 420} y1={cy} x2={cx + 420} y2={cy} />
          <line x1={cx} y1={cy - 420} x2={cx} y2={cy + 420} />
          {ticks.map((tk, i) => (
            <line key={i} x1={tk.x1} y1={tk.y1} x2={tk.x2} y2={tk.y2} strokeOpacity={op(0.22)} />
          ))}
        </g>

        {/* Target blips */}
        <g>
          {[
            [cx + 175, cy - 110, 4.4, true],
            [cx + 258, cy - 42, 3.4, true],
            [cx - 170, cy - 105, 3, false],
            [cx - 95, cy + 125, 3.2, false],
          ].map(([bx, by, r, isAccent], i) => (
            <g key={i}>
              <circle
                cx={bx as number}
                cy={by as number}
                r={(r as number) * (preview ? 2.8 : 2.3)}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.18) : op(0.08)}
              />
              <circle
                cx={bx as number}
                cy={by as number}
                r={preview ? (r as number) * 1.45 : (r as number)}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.84) : op(0.36)}
              />
            </g>
          ))}
        </g>
      </svg>
    );
  }

  if (style === 'horizon') {
    const horizonY = 290;
    const vx = 640;
    const sw = preview ? 1.6 : 1.1;
    const depthRows = [304, 326, 358, 404, 466, 548, 650];
    const rays = [-280, -20, 220, 440, 840, 1060, 1300, 1560];

    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id={`bgHorizonGlow-${uid}`} cx="50%" cy="40%" r="54%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.18)} />
            <stop offset="52%" stopColor="var(--accent-color)" stopOpacity={op(0.05)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`bgHorizonBeam-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity="0" />
            <stop offset="28%" stopColor="var(--accent-color)" stopOpacity={op(0.35)} />
            <stop offset="50%" stopColor="var(--accent-color)" stopOpacity={op(0.65)} />
            <stop offset="72%" stopColor="var(--accent-color)" stopOpacity={op(0.35)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1280" height="720" fill={`url(#bgHorizonGlow-${uid})`} />

        {/* Subtle sky beacons */}
        <g fill="currentColor">
          {[
            [180, 96, 1.8],
            [330, 150, 1.4],
            [495, 78, 2],
            [815, 108, 1.6],
            [1020, 74, 2.1],
            [1145, 165, 1.5],
          ].map(([sx, sy, sr], i) => (
            <circle key={i} cx={sx} cy={sy} r={preview ? sr * 1.4 : sr} fillOpacity={op(0.28)} />
          ))}
        </g>

        {/* Glowing horizon line */}
        <line
          x1="0"
          y1={horizonY}
          x2="1280"
          y2={horizonY}
          stroke={`url(#bgHorizonBeam-${uid})`}
          strokeWidth={preview ? 2.4 : 1.7}
        />

        {/* Perspective depth bands */}
        <g fill="none" stroke="currentColor" strokeWidth={sw}>
          {depthRows.map((ry, idx) => (
            <line
              key={ry}
              x1="0"
              y1={ry}
              x2="1280"
              y2={ry}
              strokeOpacity={op(0.06 + idx * 0.015)}
            />
          ))}
        </g>

        {/* Vanishing perspective rays & highway lane guides */}
        <g fill="none">
          {rays.map((bx, i) => {
            const isLane = bx === 440 || bx === 840;
            return (
              <line
                key={i}
                x1={vx}
                y1={horizonY}
                x2={bx}
                y2="720"
                stroke={isLane ? 'var(--accent-color)' : 'currentColor'}
                strokeOpacity={isLane ? op(0.38) : op(0.11)}
                strokeWidth={isLane ? (preview ? 2.2 : 1.55) : sw}
              />
            );
          })}
          {/* Dashed highway centerline */}
          <line
            x1={vx}
            y1={horizonY + 8}
            x2={vx}
            y2="720"
            stroke="var(--accent-color)"
            strokeOpacity={op(0.28)}
            strokeWidth={preview ? 2 : 1.35}
            strokeDasharray="10 14"
          />
        </g>
      </svg>
    );
  }

  if (style === 'orbit') {
    const sw = preview ? 1.55 : 1.05;
    const dotScale = preview ? 1.45 : 1;

    const orbitPos = (ringIdx: number, angleRad: number) => ({
      x: Number((ORBIT_CX + ORBIT_RINGS[ringIdx].rx * Math.cos(angleRad)).toFixed(1)),
      y: Number((ORBIT_CY + ORBIT_RINGS[ringIdx].ry * Math.sin(angleRad)).toFixed(1)),
    });

    const saturn = orbitPos(5, 2.16);
    const ghost = orbitPos(4, -0.2);
    const beaconInner = orbitPos(0, -0.46);
    const beaconOuter = orbitPos(6, -1.86);
    const innerRight = orbitPos(1, 0.56);
    const midLeft = orbitPos(2, 2.42);
    const midRight = orbitPos(3, -0.34);
    const outerBottomRight = orbitPos(6, 0.84);
    const outerRight = orbitPos(7, 0.2);

    const glassPlanets = [
      { ...innerRight, r: 12, accent: true },
      { ...midLeft, r: 11.5, accent: false },
      { ...midRight, r: 14, accent: false },
      { ...outerBottomRight, r: 16, accent: true },
      { ...outerRight, r: 15, accent: false },
    ];

    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id={`bgOrbitCoreGlow-${uid}`} cx="50%" cy="38.6%" r="36%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.2)} />
            <stop offset="42%" stopColor="var(--accent-color)" stopOpacity={op(0.06)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`bgOrbitSphereFill-${uid}`} cx="42%" cy="34%" r="65%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.18)} />
            <stop offset="58%" stopColor="var(--accent-color)" stopOpacity={op(0.05)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`bgOrbitPlanetFill-${uid}`} cx="36%" cy="32%" r="72%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.22)} />
            <stop offset="65%" stopColor="var(--accent-color)" stopOpacity={op(0.45)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity={op(0.65)} />
          </radialGradient>
          <radialGradient id={`bgOrbitPlanetNeutral-${uid}`} cx="36%" cy="32%" r="72%">
            <stop offset="0%" stopColor="currentColor" stopOpacity={op(0.06)} />
            <stop offset="68%" stopColor="currentColor" stopOpacity={op(0.18)} />
            <stop offset="100%" stopColor="currentColor" stopOpacity={op(0.32)} />
          </radialGradient>
        </defs>

        {/* Deep ambient halo around the central orbital system */}
        <rect width="1280" height="720" fill={`url(#bgOrbitCoreGlow-${uid})`} />

        {/* Subtle cosmic dust / star field */}
        <g fill="currentColor">
          {(preview ? ORBIT_STARS.filter((_, i) => i % 4 === 0) : ORBIT_STARS).map(([sx, sy, sr, sa], i) => (
            <circle key={i} cx={sx} cy={sy} r={preview ? sr * 1.2 : sr} fillOpacity={op(sa)} />
          ))}
        </g>

        {/* Tilted orbital plane (-14 deg bottom-left to top-right) */}
        <g transform={`rotate(-14 ${ORBIT_CX} ${ORBIT_CY})`}>
          {/* Concentric tilted orbital rings */}
          <g fill="none">
          {ORBIT_RINGS.map((ring, idx) => (
            <ellipse
              key={idx}
              cx={ORBIT_CX}
              cy={ORBIT_CY}
              rx={ring.rx}
              ry={ring.ry}
              stroke={ring.accent ? 'var(--accent-color)' : 'currentColor'}
              strokeOpacity={
                ring.accent
                  ? op(0.32)
                  : op(Math.max(0.08, 0.22 - idx * 0.017))
              }
              strokeWidth={ring.accent ? sw * 1.2 : sw}
              strokeDasharray={ring.dashed ? '6 8' : undefined}
            />
          ))}
        </g>

        {!preview && (
          <g transform={`translate(${ghost.x}, ${ghost.y})`} fill="currentColor">
            {GHOST_SPHERE_DOTS.map((d, i) => (
              <circle
                key={i}
                cx={d.x}
                cy={d.y}
                r={d.size * 0.85 * dotScale}
                fillOpacity={op(d.alpha * 0.22)}
              />
            ))}
          </g>
        )}

        {/* Saturn-like planet with rings (lower-left) */}
        <g transform={`translate(${saturn.x}, ${saturn.y})`}>
          {preview ? (
            <>
              <ellipse cx="0" cy="0" rx="52" ry="15" transform="rotate(-12)" fill="none" stroke="var(--accent-color)" strokeOpacity={op(0.45)} strokeWidth="2.2" />
              <circle cx="0" cy="0" r="28" fill="currentColor" fillOpacity={op(0.22)} stroke="currentColor" strokeOpacity={op(0.35)} strokeWidth="1.6" />
            </>
          ) : (
            <>
              {/* Back half of rings */}
              <g fill="var(--accent-color)">
                {SATURN_RING_DOTS.filter((d) => d.z < 0).map((d, i) => (
                  <circle
                    key={i}
                    cx={d.x}
                    cy={d.y}
                    r={d.size * dotScale}
                    fillOpacity={op(d.alpha * 0.45)}
                  />
                ))}
              </g>
              {/* Dotted body */}
              <circle cx="0" cy="0" r="28" fill="var(--accent-color)" fillOpacity={op(0.04)} />
              <g fill="currentColor">
                {SATURN_SPHERE_DOTS.map((d, i) => (
                  <circle
                    key={i}
                    cx={d.x}
                    cy={d.y}
                    r={d.size * 0.92 * dotScale}
                    fillOpacity={op(d.alpha * 0.42)}
                  />
                ))}
              </g>
              {/* Front half of rings */}
              <g fill="var(--accent-color)">
                {SATURN_RING_DOTS.filter((d) => d.z >= 0).map((d, i) => (
                  <circle
                    key={i}
                    cx={d.x}
                    cy={d.y}
                    r={d.size * dotScale}
                    fillOpacity={op(d.alpha * 0.52)}
                  />
                ))}
              </g>
            </>
          )}
        </g>

        {/* Central sphere */}
        <g transform={`translate(${ORBIT_CX}, ${ORBIT_CY})`}>
          <circle cx="0" cy="0" r="62" fill={`url(#bgOrbitSphereFill-${uid})`} />
          <circle
            cx="0"
            cy="0"
            r="63.5"
            fill="none"
            stroke="var(--accent-color)"
            strokeOpacity={op(0.38)}
            strokeWidth={preview ? 2.6 : 1.1}
          />
          {preview ? (
            <>
              <ellipse cx="0" cy="0" rx="62" ry="22" fill="none" stroke="var(--accent-color)" strokeOpacity={op(0.35)} strokeWidth="1.8" strokeDasharray="3 6" />
              <ellipse cx="0" cy="0" rx="62" ry="44" fill="none" stroke="currentColor" strokeOpacity={op(0.28)} strokeWidth="1.4" strokeDasharray="3 7" />
              <ellipse cx="0" cy="0" rx="28" ry="62" fill="none" stroke="currentColor" strokeOpacity={op(0.25)} strokeWidth="1.4" strokeDasharray="3 7" />
            </>
          ) : (
            <g>
              {HERO_SPHERE_DOTS.map((d, i) => (
                <circle
                  key={i}
                  cx={d.x}
                  cy={d.y}
                  r={d.size * dotScale}
                  fill={d.z > 0.15 ? 'var(--accent-color)' : 'currentColor'}
                  fillOpacity={op(d.alpha * (d.z > 0.15 ? 0.85 : 0.55))}
                />
              ))}
            </g>
          )}
        </g>

        {/* Luminous small beacon moons */}
        {[
          { ...beaconInner, r: 5 },
          { ...beaconOuter, r: 4.5 },
        ].map((moon, i) => (
          <g key={i}>
            <circle
              cx={moon.x}
              cy={moon.y}
              r={moon.r * (preview ? 2.8 : 2.4)}
              fill="var(--accent-color)"
              fillOpacity={op(0.22)}
            />
            <circle
              cx={moon.x}
              cy={moon.y}
              r={preview ? moon.r * 1.45 : moon.r}
              fill="var(--accent-color)"
              fillOpacity={op(0.9)}
            />
          </g>
        ))}

        {/* Orbiting translucent rim-lit planets */}
        {glassPlanets.map((p, i) => {
          const r = preview ? p.r * 1.2 : p.r;
          return (
            <g key={i}>
              {p.accent && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r * 1.7}
                  fill="var(--accent-color)"
                  fillOpacity={op(0.12)}
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={r}
                fill={p.accent ? `url(#bgOrbitPlanetFill-${uid})` : `url(#bgOrbitPlanetNeutral-${uid})`}
                stroke={p.accent ? 'var(--accent-color)' : 'currentColor'}
                strokeOpacity={p.accent ? op(0.75) : op(0.45)}
                strokeWidth={preview ? 1.8 : 1.15}
              />
              {/* Subtle specular crescent highlight */}
              <path
                d={`M ${(p.x - r * 0.52).toFixed(1)} ${(p.y - r * 0.25).toFixed(1)} A ${r} ${r} 0 0 1 ${(p.x + r * 0.2).toFixed(1)} ${(p.y - r * 0.62).toFixed(1)}`}
                fill="none"
                stroke="#ffffff"
                strokeOpacity={op(0.28)}
                strokeWidth={preview ? 1.2 : 0.85}
                strokeLinecap="round"
              />
              </g>
            );
          })}
        </g>
      </svg>
    );
  }

  // Default: 'aero' (Classic MoonDrive aerodynamic contours + instrument arcs + dot matrix)
  if (isDriving) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
      >
        <path
          d="M -80 180 C 260 40, 520 300, 840 170 C 1060 80, 1210 150, 1360 110"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
        <path
          d="M -60 540 C 240 420, 580 650, 920 480 C 1100 390, 1230 430, 1360 500"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.38"
        />
        <path
          d="M 110 -40 C 30 220, 30 500, 120 760"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.32"
        />
        <path
          d="M 1170 -40 C 1250 220, 1250 500, 1160 760"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.32"
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1280 720"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full"
    >
      <defs>
        <radialGradient id={`homeBgAccentGlow-${uid}`} cx="76%" cy="24%" r="48%">
          <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.11)} />
          <stop offset="55%" stopColor="var(--accent-color)" stopOpacity={op(0.03)} />
          <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`homeBgNeutralGlow-${uid}`} cx="18%" cy="32%" r="45%">
          <stop offset="0%" stopColor="currentColor" stopOpacity={op(0.045)} />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <pattern id={`homeBgDots-${uid}`} width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r={preview ? 1.35 : 1} fill="currentColor" fillOpacity={op(0.11)} />
        </pattern>
        <linearGradient id={`homeBgDotFade-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <mask id={`homeBgDotMask-${uid}`}>
          <rect width="1280" height="720" fill={`url(#homeBgDotFade-${uid})`} />
        </mask>
      </defs>

      {/* Soft ambient glow & subtle Nothing-inspired dot matrix */}
      <rect width="1280" height="720" fill={`url(#homeBgAccentGlow-${uid})`} />
      <rect width="1280" height="720" fill={`url(#homeBgNeutralGlow-${uid})`} />
      <rect width="1280" height="720" fill={`url(#homeBgDots-${uid})`} mask={`url(#homeBgDotMask-${uid})`} />

      {/* Precision geometric instrument arcs */}
      <g fill="none" stroke="currentColor">
        <circle cx="980" cy="150" r="210" strokeOpacity={op(0.07)} strokeWidth={preview ? 1.5 : 1} />
        <circle
          cx="980"
          cy="150"
          r="285"
          strokeOpacity={op(0.065)}
          strokeWidth={preview ? 1.5 : 1}
          strokeDasharray="4 8"
        />
        <circle cx="980" cy="150" r="365" strokeOpacity={op(0.05)} strokeWidth={preview ? 1.4 : 1} />
        <line x1="980" y1="138" x2="980" y2="162" strokeOpacity={op(0.12)} strokeWidth="1" />
        <line x1="968" y1="150" x2="992" y2="150" strokeOpacity={op(0.12)} strokeWidth="1" />
      </g>

      {/* Flowing parallel aerodynamic contour stripes */}
      <g fill="none">
        <path
          d="M -120 390 C 160 220, 470 430, 810 235 C 1030 108, 1210 155, 1400 70"
          stroke="currentColor"
          strokeOpacity={op(0.06)}
          strokeWidth={preview ? 1.7 : 1.2}
        />
        <path
          d="M -120 412 C 168 242, 478 452, 818 257 C 1038 130, 1218 177, 1400 92"
          stroke="currentColor"
          strokeOpacity={op(0.075)}
          strokeWidth={preview ? 1.7 : 1.2}
        />
        <path
          d="M -120 434 C 176 264, 486 474, 826 279 C 1046 152, 1226 199, 1400 114"
          stroke="var(--accent-color)"
          strokeOpacity={op(0.26)}
          strokeWidth={preview ? 2.4 : 1.6}
        />
        <path
          d="M -120 456 C 184 286, 494 496, 834 301 C 1054 174, 1234 221, 1400 136"
          stroke="currentColor"
          strokeOpacity={op(0.085)}
          strokeWidth={preview ? 1.7 : 1.2}
        />
        <path
          d="M -120 478 C 192 308, 502 518, 842 323 C 1062 196, 1242 243, 1400 158"
          stroke="currentColor"
          strokeOpacity={op(0.065)}
          strokeWidth={preview ? 1.6 : 1.2}
        />
        <path
          d="M -120 500 C 200 330, 510 540, 850 345 C 1070 218, 1250 265, 1400 180"
          stroke="currentColor"
          strokeOpacity={op(0.055)}
          strokeWidth={preview ? 1.5 : 1.1}
        />
        <path
          d="M -120 522 C 208 352, 518 562, 858 367 C 1078 240, 1258 287, 1400 202"
          stroke="var(--accent-color)"
          strokeOpacity={op(0.14)}
          strokeWidth={preview ? 1.7 : 1.15}
        />
      </g>

      {/* Crisp speed lines in upper-left open canvas */}
      <g fill="none" stroke="currentColor" strokeOpacity={op(0.065)} strokeWidth={preview ? 1.5 : 1}>
        <line x1="64" y1="78" x2="210" y2="78" />
        <line x1="64" y1="88" x2="152" y2="88" />
        <line x1="64" y1="98" x2="112" y2="98" />
      </g>
    </svg>
  );
});
