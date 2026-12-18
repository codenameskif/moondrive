import React from 'react';
import type { BackgroundStyle } from '../types/launcher';

interface LauncherBackgroundProps {
  style: BackgroundStyle;
  variant?: 'home' | 'driving';
  idPrefix?: string;
  preview?: boolean;
}

const PLEXUS_NODES: Array<[number, number, number, boolean?]> = [
  [65, 110, 2.5],
  [185, 68, 3],
  [310, 145, 4.2, true],
  [145, 240, 3.2],
  [275, 285, 2.5],
  [430, 82, 3],
  [540, 175, 4.5, true],
  [410, 245, 2.8],
  [680, 62, 2.6],
  [790, 158, 3.6],
  [645, 268, 2.8],
  [930, 95, 4.2, true],
  [1065, 172, 3.2],
  [1195, 78, 2.8],
  [1230, 255, 3.8],
  [85, 465, 3],
  [215, 395, 4, true],
  [360, 485, 2.6],
  [175, 615, 3.2],
  [335, 650, 2.8],
  [520, 560, 3.5],
  [735, 595, 4, true],
  [915, 445, 3.2],
  [1055, 370, 4.4, true],
  [1185, 485, 3],
  [995, 610, 3.4],
  [1140, 665, 2.8],
  [835, 675, 2.6],
];

const PLEXUS_EDGES: Array<[number, number, boolean?]> = [
  [0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [3, 4], [2, 4],
  [1, 5], [5, 2], [5, 6, true], [2, 7], [7, 6], [4, 7],
  [5, 8], [8, 6], [6, 9, true], [8, 9], [6, 10], [7, 10], [9, 10],
  [8, 11], [9, 11, true], [11, 12], [9, 12], [11, 13], [13, 12], [12, 14], [13, 14],
  [3, 15], [3, 16, true], [15, 16], [4, 16], [16, 17], [4, 17], [15, 18], [16, 18],
  [18, 19], [16, 19], [17, 19], [17, 20], [19, 20], [7, 17],
  [10, 21], [20, 21, true], [21, 22], [10, 22], [22, 23, true], [9, 23], [12, 23],
  [14, 23], [23, 24], [14, 24], [22, 25], [23, 25], [24, 25], [25, 26], [24, 26],
  [21, 27], [22, 27], [25, 27],
];

const PLEXUS_FACES: Array<[number, number, number, boolean?]> = [
  [0, 1, 2],
  [2, 3, 4, true],
  [1, 5, 2],
  [5, 6, 7, true],
  [6, 9, 10],
  [8, 9, 11],
  [9, 11, 12, true],
  [11, 12, 13],
  [12, 13, 14],
  [3, 15, 16],
  [16, 17, 19, true],
  [17, 19, 20],
  [20, 21, 22],
  [9, 12, 23],
  [22, 23, 25, true],
  [23, 24, 25],
  [21, 22, 27],
];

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

export const LauncherBackground: React.FC<LauncherBackgroundProps> = ({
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

  if (style === 'matte-black') {
    return <div aria-hidden="true" className="w-full h-full bg-[#121316]" />;
  }

  if (style === 'plexus') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id={`bgPlexusGlowA-${uid}`} cx="74%" cy="24%" r="54%">
            <stop offset="0%" stopColor="var(--accent-color)" stopOpacity={op(0.14)} />
            <stop offset="60%" stopColor="var(--accent-color)" stopOpacity={op(0.03)} />
            <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`bgPlexusGlowB-${uid}`} cx="22%" cy="68%" r="48%">
            <stop offset="0%" stopColor="currentColor" stopOpacity={op(0.06)} />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1280" height="720" fill={`url(#bgPlexusGlowA-${uid})`} />
        <rect width="1280" height="720" fill={`url(#bgPlexusGlowB-${uid})`} />

        {/* Faceted low-poly triangles */}
        <g>
          {PLEXUS_FACES.map(([a, b, c, isAccent], i) => {
            const p1 = PLEXUS_NODES[a];
            const p2 = PLEXUS_NODES[b];
            const p3 = PLEXUS_NODES[c];
            return (
              <polygon
                key={i}
                points={`${p1[0]},${p1[1]} ${p2[0]},${p2[1]} ${p3[0]},${p3[1]}`}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.11) : op(0.045)}
              />
            );
          })}
        </g>

        {/* Wireframe edges */}
        <g fill="none">
          {PLEXUS_EDGES.map(([a, b, isAccent], i) => {
            const p1 = PLEXUS_NODES[a];
            const p2 = PLEXUS_NODES[b];
            return (
              <line
                key={i}
                x1={p1[0]}
                y1={p1[1]}
                x2={p2[0]}
                y2={p2[1]}
                stroke={isAccent ? 'var(--accent-color)' : 'currentColor'}
                strokeOpacity={isAccent ? op(0.38) : op(0.15)}
                strokeWidth={isAccent ? (preview ? 2 : 1.35) : preview ? 1.4 : 1}
              />
            );
          })}
        </g>

        {/* Mesh vertices */}
        <g>
          {PLEXUS_NODES.map(([x, y, r, isAccent], i) => (
            <g key={i}>
              {isAccent && (
                <circle
                  cx={x}
                  cy={y}
                  r={r * (preview ? 2.8 : 2.3)}
                  fill="var(--accent-color)"
                  fillOpacity={op(0.16)}
                />
              )}
              <circle
                cx={x}
                cy={y}
                r={preview ? r * 1.45 : r}
                fill={isAccent ? 'var(--accent-color)' : 'currentColor'}
                fillOpacity={isAccent ? op(0.75) : op(0.32)}
              />
            </g>
          ))}
        </g>
      </svg>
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
};
