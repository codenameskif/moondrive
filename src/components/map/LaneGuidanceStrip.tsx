import React from 'react';
import type { RouteLaneItem } from '../../utils/mapRouting';
import type { SmartLaneSource } from '../../utils/laneChoice';
import { t, useLang } from '../../utils/i18n';

export const LANE_ARROW_VIEWBOX = '0 0 36 28';

type NormalizedIndication =
  | 'straight'
  | 'left'
  | 'slight left'
  | 'sharp left'
  | 'right'
  | 'slight right'
  | 'sharp right'
  | 'uturn'
  | 'merge to left'
  | 'merge to right';

export interface LaneBranchGeometry {
  indication: NormalizedIndication;
  branchPath: string;
  headPath: string;
  tip: [number, number];
}

export interface LaneGlyphGeometry {
  isMulti: boolean;
  stemX: number;
  trunkPath: string | null;
  branches: LaneBranchGeometry[];
}

export function normalizeLaneIndication(raw: string): NormalizedIndication {
  const token = raw.trim().toLowerCase().replace(/_/g, ' ');
  switch (token) {
    case 'left':
      return 'left';
    case 'sharp left':
      return 'sharp left';
    case 'slight left':
      return 'slight left';
    case 'right':
      return 'right';
    case 'sharp right':
      return 'sharp right';
    case 'slight right':
      return 'slight right';
    case 'uturn':
    case 'u turn':
    case 'reverse':
      return 'uturn';
    case 'merge to left':
      return 'merge to left';
    case 'merge to right':
      return 'merge to right';
    case 'straight':
    case 'through':
    case 'none':
    default:
      return 'straight';
  }
}

function isLeftDirection(ind: NormalizedIndication): boolean {
  return (
    ind === 'left' ||
    ind === 'slight left' ||
    ind === 'sharp left' ||
    ind === 'uturn' ||
    ind === 'merge to left'
  );
}

function isRightDirection(ind: NormalizedIndication): boolean {
  return (
    ind === 'right' ||
    ind === 'slight right' ||
    ind === 'sharp right' ||
    ind === 'merge to right'
  );
}

function getSingleArrowGeometry(indication: NormalizedIndication): LaneBranchGeometry {
  switch (indication) {
    case 'left':
      return {
        indication,
        branchPath: 'M24 23.5V13.5Q24 10 20.5 10H11.5',
        headPath: 'M16 5.5 11.5 10 16 14.5',
        tip: [11.5, 10],
      };
    case 'sharp left':
      return {
        indication,
        branchPath: 'M23 23.5V10L12.5 18.5',
        headPath: 'M12.5 12.8V18.5H18.2',
        tip: [12.5, 18.5],
      };
    case 'slight left':
      return {
        indication,
        branchPath: 'M22 23.5V15.5L13.5 7',
        headPath: 'M13.5 13V7H19.5',
        tip: [13.5, 7],
      };
    case 'right':
      return {
        indication,
        branchPath: 'M12 23.5V13.5Q12 10 15.5 10H24.5',
        headPath: 'M20 5.5 24.5 10 20 14.5',
        tip: [24.5, 10],
      };
    case 'sharp right':
      return {
        indication,
        branchPath: 'M13 23.5V10L23.5 18.5',
        headPath: 'M23.5 12.8V18.5H17.8',
        tip: [23.5, 18.5],
      };
    case 'slight right':
      return {
        indication,
        branchPath: 'M14 23.5V15.5L22.5 7',
        headPath: 'M22.5 13V7H16.5',
        tip: [22.5, 7],
      };
    case 'uturn':
      return {
        indication,
        branchPath: 'M25 23.5V11a5.5 5.5 0 0 0-11 0v8',
        headPath: 'M10.3 15.2 14 19l3.7-3.8',
        tip: [14, 19],
      };
    case 'merge to left':
      return {
        indication,
        branchPath: 'M23 23.5c0-6.5-8-6.5-8-14V5.5',
        headPath: 'M11 9.5 15 5.5l4 4',
        tip: [15, 5.5],
      };
    case 'merge to right':
      return {
        indication,
        branchPath: 'M13 23.5c0-6.5 8-6.5 8-14V5.5',
        headPath: 'M17 9.5 21 5.5l4 4',
        tip: [21, 5.5],
      };
    case 'straight':
    default:
      return {
        indication: 'straight',
        branchPath: 'M18 23.5V5.5',
        headPath: 'M13 10.5 18 5.5l5 5',
        tip: [18, 5.5],
      };
  }
}

function getMultiArrowBranch(
  indication: NormalizedIndication,
  stemX: number,
  trunkTopY: number,
  opts: {
    isThreeWay: boolean;
    hasLeftAndRight: boolean;
    hasLeft: boolean;
    hasRight: boolean;
    hasSlightLeft: boolean;
    hasSlightRight: boolean;
  },
): LaneBranchGeometry {
  const { isThreeWay, hasLeftAndRight, hasSlightLeft, hasSlightRight } = opts;

  switch (indication) {
    case 'straight':
      if (isThreeWay) {
        return {
          indication,
          branchPath: `M${stemX} ${trunkTopY}V5.2`,
          headPath: `M${stemX - 3.6} 8.9 ${stemX} 5.2 ${stemX + 3.6} 8.9`,
          tip: [stemX, 5.2],
        };
      }
      return {
        indication,
        branchPath: `M${stemX} ${trunkTopY}V5.5`,
        headPath: `M${stemX - 3.8} 9.4 ${stemX} 5.5 ${stemX + 3.8} 9.4`,
        tip: [stemX, 5.5],
      };
    case 'right': {
      if (isThreeWay) {
        const tipX = 30.8;
        const y = hasSlightRight ? 17.6 : 14.8;
        return {
          indication,
          branchPath: `M${stemX} ${hasSlightRight ? 20 : 19}Q${stemX} ${y} ${stemX + 4.5} ${y}H${tipX}`,
          headPath: `M${tipX - 3.6} ${y - 3.6} ${tipX} ${y} ${tipX - 3.6} ${y + 3.6}`,
          tip: [tipX, y],
        };
      }
      if (hasLeftAndRight) {
        const tipX = 30;
        const y = hasSlightRight ? 17.4 : 13.5;
        return {
          indication,
          branchPath: `M${stemX} ${hasSlightRight ? 20 : 19}Q${stemX} ${y} ${stemX + 5} ${y}H${tipX}`,
          headPath: `M${tipX - 4} ${y - 4} ${tipX} ${y} ${tipX - 4} ${y + 4}`,
          tip: [tipX, y],
        };
      }
      const tipX = 28.5;
      const y = hasSlightRight ? 17.8 : 14.2;
      return {
        indication,
        branchPath: `M${stemX} ${hasSlightRight ? 20.4 : 18.5}Q${stemX} ${y} ${stemX + 4.5} ${y}H${tipX}`,
        headPath: `M${tipX - 3.6} ${y - 3.6} ${tipX} ${y} ${tipX - 3.6} ${y + 3.6}`,
        tip: [tipX, y],
      };
    }
    case 'left': {
      if (isThreeWay) {
        const tipX = 5.2;
        const y = hasSlightLeft ? 17.6 : 14.8;
        return {
          indication,
          branchPath: `M${stemX} ${hasSlightLeft ? 20 : 19}Q${stemX} ${y} ${stemX - 4.5} ${y}H${tipX}`,
          headPath: `M${tipX + 3.6} ${y - 3.6} ${tipX} ${y} ${tipX + 3.6} ${y + 3.6}`,
          tip: [tipX, y],
        };
      }
      if (hasLeftAndRight) {
        const tipX = 6;
        const y = hasSlightLeft ? 17.4 : 13.5;
        return {
          indication,
          branchPath: `M${stemX} ${hasSlightLeft ? 20 : 19}Q${stemX} ${y} ${stemX - 5} ${y}H${tipX}`,
          headPath: `M${tipX + 4} ${y - 4} ${tipX} ${y} ${tipX + 4} ${y + 4}`,
          tip: [tipX, y],
        };
      }
      const tipX = 7.5;
      const y = hasSlightLeft ? 17.8 : 14.2;
      return {
        indication,
        branchPath: `M${stemX} ${hasSlightLeft ? 20.4 : 18.5}Q${stemX} ${y} ${stemX - 4.5} ${y}H${tipX}`,
        headPath: `M${tipX + 3.6} ${y - 3.6} ${tipX} ${y} ${tipX + 3.6} ${y + 3.6}`,
        tip: [tipX, y],
      };
    }
    case 'slight right': {
      const tipX = isThreeWay ? 29.5 : 27.5;
      const tipY = opts.hasRight ? 6.2 : isThreeWay ? 7.8 : 8.2;
      const startY = hasLeftAndRight ? 18.5 : 18;
      return {
        indication,
        branchPath: `M${stemX} ${startY}Q${stemX} 14.4 ${stemX + 3.5} 12.2L${tipX} ${tipY}`,
        headPath: `M${tipX - 5.2} ${tipY - 0.5} ${tipX} ${tipY} ${tipX - 1.8} ${tipY + 4.8}`,
        tip: [tipX, tipY],
      };
    }
    case 'slight left': {
      const tipX = isThreeWay ? 6.5 : 8.5;
      const tipY = opts.hasLeft ? 6.2 : isThreeWay ? 7.8 : 8.2;
      const startY = hasLeftAndRight ? 18.5 : 18;
      return {
        indication,
        branchPath: `M${stemX} ${startY}Q${stemX} 14.4 ${stemX - 3.5} 12.2L${tipX} ${tipY}`,
        headPath: `M${tipX + 5.2} ${tipY - 0.5} ${tipX} ${tipY} ${tipX + 1.8} ${tipY + 4.8}`,
        tip: [tipX, tipY],
      };
    }
    case 'sharp right': {
      const tipX = Math.min(31, stemX + 15);
      return {
        indication,
        branchPath: `M${stemX} ${trunkTopY}V12L${tipX} 19`,
        headPath: `M${tipX - 4.3} 19.6 ${tipX} 19 ${tipX - 1.7} 15`,
        tip: [tipX, 19],
      };
    }
    case 'sharp left': {
      const tipX = Math.max(5, stemX - 15);
      return {
        indication,
        branchPath: `M${stemX} ${trunkTopY}V12L${tipX} 19`,
        headPath: `M${tipX + 4.3} 19.6 ${tipX} 19 ${tipX + 1.7} 15`,
        tip: [tipX, 19],
      };
    }
    case 'uturn': {
      const radius = hasLeftAndRight ? 4.8 : 5.5;
      const leftX = stemX - radius * 2;
      return {
        indication,
        branchPath: `M${stemX} ${trunkTopY}V11.5A${radius} ${radius} 0 0 0 ${leftX} 11.5V19`,
        headPath: `M${leftX - 3.4} 15.4 ${leftX} 19 ${leftX + 3.4} 15.4`,
        tip: [leftX, 19],
      };
    }
    case 'merge to left': {
      const tipX = Math.max(9.5, stemX - 8);
      return {
        indication,
        branchPath: `M${stemX} ${trunkTopY}C${stemX} 13 ${tipX} 13 ${tipX} 6.5`,
        headPath: `M${tipX - 3.2} 9.7 ${tipX} 6.5 ${tipX + 3.2} 9.7`,
        tip: [tipX, 6.5],
      };
    }
    case 'merge to right': {
      const tipX = Math.min(26.5, stemX + 8);
      return {
        indication,
        branchPath: `M${stemX} ${trunkTopY}C${stemX} 13 ${tipX} 13 ${tipX} 6.5`,
        headPath: `M${tipX - 3.2} 9.7 ${tipX} 6.5 ${tipX + 3.2} 9.7`,
        tip: [tipX, 6.5],
      };
    }
  }
}

export function buildLaneGlyphGeometry(rawIndications: string[]): LaneGlyphGeometry {
  const unique: NormalizedIndication[] = [];
  for (const raw of rawIndications) {
    const normalized = normalizeLaneIndication(raw);
    if (!unique.includes(normalized)) unique.push(normalized);
  }
  if (unique.length === 0) unique.push('straight');

  if (unique.length === 1) {
    const single = getSingleArrowGeometry(unique[0]);
    return {
      isMulti: false,
      stemX: 18,
      trunkPath: null,
      branches: [single],
    };
  }

  const hasLeft = unique.some(isLeftDirection);
  const hasRight = unique.some(isRightDirection);
  const hasStraight = unique.includes('straight');
  const hasLeftAndRight = hasLeft && hasRight;
  const isThreeWay = hasLeftAndRight && hasStraight;
  const hasSlightLeft = unique.includes('slight left');
  const hasSlightRight = unique.includes('slight right');

  const stemX = hasLeftAndRight ? 18 : hasRight ? 12 : hasLeft ? 24 : 18;
  const trunkTopY = hasLeftAndRight ? 18.5 : 17.5;

  const branches = unique.map((ind) =>
    getMultiArrowBranch(ind, stemX, trunkTopY, {
      isThreeWay,
      hasLeftAndRight,
      hasLeft,
      hasRight,
      hasSlightLeft,
      hasSlightRight,
    }),
  );

  return {
    isMulti: true,
    stemX,
    trunkPath: `M${stemX} 23.5V${trunkTopY}`,
    branches,
  };
}

function getLaneHintLabel(lanes: RouteLaneItem[]): string | null {
  const count = lanes.length;
  if (count < 2) return null;
  const validIndices: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (lanes[i].valid) validIndices.push(i);
  }
  if (validIndices.length === 0) return null;
  if (validIndices.length === count) return t('Любая полоса');

  const avg = validIndices.reduce((sum, idx) => sum + idx, 0) / validIndices.length;
  const mid = (count - 1) / 2;

  if (validIndices.length === 1) {
    if (validIndices[0] === 0) return t('Держитесь левой полосы');
    if (validIndices[0] === count - 1) return t('Держитесь правой полосы');
    return t('Держитесь центральной полосы');
  }
  if (avg < mid) return t('Любая из левых полос');
  if (avg > mid) return t('Любая из правых полос');
  return t('Держитесь центральной полосы');
}

export interface LaneGuidanceStripProps {
  lanes: RouteLaneItem[];
  source?: SmartLaneSource;
}

export const LaneGuidanceStrip: React.FC<LaneGuidanceStripProps> = ({ lanes, source }) => {
  useLang();
  if (lanes.length === 0) return null;

  const baseHint = getLaneHintLabel(lanes);
  const straightLabel = t('Прямо');
  const hintLabel =
    source === 'through'
      ? baseHint
        ? `${straightLabel} · ${baseHint}`
        : t('Двигайтесь прямо')
      : baseHint;

  const isCrowded = lanes.length >= 6;
  const isWide = lanes.length >= 4;
  const cellSizeClass = isCrowded
    ? 'min-w-[34px] max-w-[44px] h-10 px-0.5'
    : isWide
      ? 'min-w-[38px] max-w-[48px] h-11 px-1'
      : 'min-w-[42px] max-w-[54px] h-11 px-1';
  const activeSvgSizeClass = isCrowded ? 'w-[28px] h-[22px]' : 'w-8 h-[25px]';
  const inactiveSvgSizeClass = isCrowded ? 'w-[23px] h-[18px]' : 'w-[26px] h-[20px]';

  return (
    <div data-testid="lane-guidance-strip" className="premium-lane-strip pointer-events-auto self-start rounded-xl bg-[#0f2942] dark:bg-[#0d1f33] px-2.5 pt-1.5 pb-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.32)] flex flex-col gap-1">
      <div
        role="list"
        aria-label={t('Рекомендуемые полосы движения')}
        className="premium-lane-list flex items-stretch justify-center gap-0"
      >
        {lanes.map((lane, idx) => {
          const isActive = lane.valid;
          const geometry = buildLaneGlyphGeometry(lane.indications);
          const normalizedIndications = lane.indications.map(normalizeLaneIndication);
          const normalizedValidIndication = lane.validIndication
            ? normalizeLaneIndication(lane.validIndication)
            : null;
          const hasExplicitPrimary = Boolean(
            isActive &&
              normalizedValidIndication &&
              normalizedIndications.includes(normalizedValidIndication),
          );
          const primaryNormalized = hasExplicitPrimary
            ? normalizedValidIndication!
            : normalizedIndications[0] ?? 'straight';
          const orderedBranches = [...geometry.branches].sort((a, b) => {
            if (a.indication === primaryNormalized) return 1;
            if (b.indication === primaryNormalized) return -1;
            return 0;
          });

          const primaryBranches = hasExplicitPrimary
            ? orderedBranches.filter((b) => b.indication === primaryNormalized)
            : orderedBranches;
          const secondaryBranches = hasExplicitPrimary
            ? orderedBranches.filter((b) => b.indication !== primaryNormalized)
            : [];

          return (
            <div
              key={`${idx}-${lane.indications.join(',')}`}
              role="listitem"
              aria-current={isActive ? 'true' : undefined}
              className={`premium-lane-cell relative flex-1 ${cellSizeClass} flex items-center justify-center ${
                idx > 0 ? 'border-l border-dashed border-sky-200/30' : ''
              } ${
                isActive
                  ? 'text-white bg-gradient-to-t from-sky-400/32 via-sky-400/14 to-transparent rounded-lg shadow-[inset_0_0_12px_rgba(56,189,248,0.25)]'
                  : 'text-sky-100/40'
              }`}
            >
              <svg
                viewBox={LANE_ARROW_VIEWBOX}
                className={isActive ? activeSvgSizeClass : inactiveSvgSizeClass}
                fill="none"
                stroke="currentColor"
                strokeWidth={isActive ? (geometry.isMulti ? 2.8 : 3.2) : geometry.isMulti ? 2.3 : 2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {secondaryBranches.length > 0 && (
                  <g opacity={0.38} data-lane-layer="secondary">
                    {secondaryBranches.map((branch) => (
                      <React.Fragment key={branch.indication}>
                        <path d={branch.branchPath} />
                        <path d={branch.headPath} />
                      </React.Fragment>
                    ))}
                  </g>
                )}
                <g
                  data-lane-layer="primary"
                  className={isActive ? 'drop-shadow-[0_0_3px_rgba(125,211,252,0.45)]' : undefined}
                >
                  {geometry.trunkPath && <path d={geometry.trunkPath} />}
                  {primaryBranches.map((branch) => (
                    <React.Fragment key={branch.indication}>
                      <path d={branch.branchPath} />
                      <path d={branch.headPath} />
                    </React.Fragment>
                  ))}
                </g>
              </svg>
              {isActive && (
                <span data-lane-indicator className="absolute bottom-0.5 left-1.5 right-1.5 h-[3px] rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
              )}
            </div>
          );
        })}
      </div>
      {hintLabel && (
        <div className="text-center text-[11px] font-semibold tracking-wide text-sky-50 leading-tight px-1">
          {hintLabel}
        </div>
      )}
    </div>
  );
};
