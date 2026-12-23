import React from 'react';
import type { RouteLaneItem } from '../../utils/mapRouting';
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

export interface LaneGuidanceStripProps {
  lanes: RouteLaneItem[];
}

export const LaneGuidanceStrip: React.FC<LaneGuidanceStripProps> = ({ lanes }) => {
  useLang();
  if (lanes.length === 0) return null;

  return (
    <div
      role="list"
      aria-label={t('Рекомендуемые полосы движения')}
      className="flex items-stretch justify-center gap-0.5 rounded-xl bg-zinc-900/90 dark:bg-black/55 px-1.5 py-1 border border-white/10"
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
            className={`relative min-w-[28px] h-8 px-1 rounded-lg flex items-center justify-center ${
              idx > 0 ? 'border-l border-white/15' : ''
            } ${
              isActive
                ? 'text-white bg-white/10'
                : 'text-zinc-400/50'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={isActive ? 2.4 : 1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {secondary && (
                <g opacity={isActive && lane.validIndication ? 0.35 : 0.9}>
                  {renderLaneArrowPath(secondary)}
                </g>
              )}
              {renderLaneArrowPath(primary)}
            </svg>
            {isActive && (
              <span className="absolute bottom-0.5 left-1.5 right-1.5 h-0.5 rounded-full bg-[var(--accent-color)]" />
            )}
          </div>
        );
      })}
    </div>
  );
};
