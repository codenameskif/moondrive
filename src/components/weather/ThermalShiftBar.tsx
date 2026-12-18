import React from 'react';

interface ThermalShiftBarProps {
  /** 0..100% position along the 5 thermal-shift zones */
  positionPct: number;
  compact?: boolean;
  showCenterTick?: boolean;
}

const SEGMENTS = [
  '#7C72FF', // Much cooler
  '#38BDF8', // Cooler
  '#94A3B8', // Similar / neutral
  '#F59E0B', // Warmer
  '#EF4444', // Much warmer
];

export const ThermalShiftBar: React.FC<ThermalShiftBarProps> = ({
  positionPct,
  compact = false,
  showCenterTick = true,
}) => {
  const clamped = Math.max(2, Math.min(98, positionPct));

  return (
    <div
      aria-hidden="true"
      className={`relative w-full flex items-center select-none ${compact ? 'h-3' : 'h-4'}`}
    >
      <div
        className={`w-full grid grid-cols-5 gap-[2px] rounded-full overflow-hidden ${
          compact ? 'h-[4px]' : 'h-[5px]'
        }`}
      >
        {SEGMENTS.map((color) => (
          <span key={color} className="block h-full" style={{ backgroundColor: color }} />
        ))}
      </div>

      {showCenterTick && (
        <span
          className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-zinc-400/70 dark:bg-zinc-500/70 ${
            compact ? 'w-[1.5px] h-[8px]' : 'w-[1.5px] h-[10px]'
          }`}
        />
      )}

      <span
        className={`absolute -translate-x-1/2 rounded-full bg-zinc-900 dark:bg-white ring-2 ring-white dark:ring-[#2A2D36] shadow-sm transition-[left] duration-300 ${
          compact ? 'w-[3px] h-[11px]' : 'w-[3.5px] h-[14px]'
        }`}
        style={{ left: `${clamped}%` }}
      />
    </div>
  );
};
