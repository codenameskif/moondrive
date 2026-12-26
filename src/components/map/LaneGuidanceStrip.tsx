import React from 'react';
import type { RouteLaneItem } from '../../utils/mapRouting';
import type { SmartLaneSource } from '../../utils/laneChoice';
import { t, useLang } from '../../utils/i18n';

function renderLaneArrowPath(indication: string): React.ReactNode {
  switch (indication) {
    case 'left':
      return (
        <>
          <path d="M13 19V11H6" />
          <path d="M9 7.5 5.5 11 9 14.5" />
        </>
      );
    case 'sharp left':
      return (
        <>
          <path d="M14 19V9l-8 7" />
          <path d="M6 11v5h5" />
        </>
      );
    case 'slight left':
      return (
        <>
          <path d="M13 19v-6L8 7" />
          <path d="M7.5 11.5 7.5 6.5h5" />
        </>
      );
    case 'right':
      return (
        <>
          <path d="M11 19V11h7" />
          <path d="m15 7.5 3.5 3.5L15 14.5" />
        </>
      );
    case 'sharp right':
      return (
        <>
          <path d="M10 19V9l8 7" />
          <path d="M18 11v5h-5" />
        </>
      );
    case 'slight right':
      return (
        <>
          <path d="M11 19v-6l5-6" />
          <path d="M16.5 11.5v-5h-5" />
        </>
      );
    case 'uturn':
      return (
        <>
          <path d="M15 19V9a3.5 3.5 0 0 0-7 0v6" />
          <path d="M5 12l3 3.5 3-3.5" />
        </>
      );
    case 'merge to left':
      return (
        <>
          <path d="M15 19c0-5-5-5-5-11V5" />
          <path d="M7 8.5 10 5l3 3.5" />
        </>
      );
    case 'merge to right':
      return (
        <>
          <path d="M9 19c0-5 5-5 5-11V5" />
          <path d="M11 8.5 14 5l3 3.5" />
        </>
      );
    case 'straight':
    case 'none':
    default:
      return (
        <>
          <path d="M12 19V5.5" />
          <path d="M8 9.5 12 5.5l4 4" />
        </>
      );
  }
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
  const hintLabel =
    source === 'through'
      ? baseHint
        ? `${t('Прямо')} · ${baseHint}`
        : t('Двигайтесь прямо')
      : baseHint;

  return (
    <div className="pointer-events-auto self-start rounded-2xl bg-[#0f2942] dark:bg-[#0d1f33] px-3 pt-2.5 pb-2 shadow-[0_12px_28px_rgba(0,0,0,0.28)] flex flex-col gap-1.5">
      <div
        role="list"
        aria-label={t('Рекомендуемые полосы движения')}
        className="flex items-stretch justify-center gap-0"
      >
        {lanes.map((lane, idx) => {
          const isActive = lane.valid;
          const primary =
            (lane.validIndication && lane.indications.includes(lane.validIndication)
              ? lane.validIndication
              : lane.indications[0]) ?? 'straight';
          const secondary =
            lane.indications.find((ind) => ind !== primary) ?? null;

          return (
            <div
              key={`${idx}-${lane.indications.join(',')}`}
              role="listitem"
              aria-current={isActive ? 'true' : undefined}
              className={`relative flex-1 min-w-[46px] max-w-[78px] h-12 px-2 flex items-center justify-center ${
                idx > 0 ? 'border-l border-dashed border-sky-200/30' : ''
              } ${
                isActive
                  ? 'text-white bg-gradient-to-t from-sky-400/30 via-sky-400/15 to-transparent rounded-lg shadow-[inset_0_0_16px_rgba(56,189,248,0.3)]'
                  : 'text-sky-100/38'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className={`${isActive ? 'w-8 h-8 drop-shadow-[0_0_8px_rgba(125,211,252,0.75)]' : 'w-6 h-6'}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={isActive ? 2.7 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {secondary && (
                  <g opacity={isActive && lane.validIndication ? 0.35 : 0.85}>
                    {renderLaneArrowPath(secondary)}
                  </g>
                )}
                {renderLaneArrowPath(primary)}
              </svg>
              {isActive && (
                <span className="absolute bottom-0.5 left-2 right-2 h-[3.5px] rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
              )}
            </div>
          );
        })}
      </div>
      {hintLabel && (
        <div className="text-center text-xs font-bold tracking-wide text-sky-50 leading-tight px-1">
          {hintLabel}
        </div>
      )}
    </div>
  );
};
