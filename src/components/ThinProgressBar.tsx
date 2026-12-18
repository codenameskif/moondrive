import React, { useRef } from 'react';

interface ThinProgressBarProps {
  value: number;
  max: number;
  onChange: (nextValue: number) => void;
  ariaLabel: string;
  showThumb?: boolean;
  disabled?: boolean;
  tone?: 'accent' | 'mono';
}

export const ThinProgressBar: React.FC<ThinProgressBarProps> = ({
  value,
  max,
  onChange,
  ariaLabel,
  showThumb = false,
  disabled = false,
  tone = 'accent',
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const safeMax = Math.max(1, max);
  const clamped = Math.min(safeMax, Math.max(0, value));
  const pct = disabled ? 0 : (clamped / safeMax) * 100;

  const seekFromClientX = (clientX: number) => {
    if (disabled) return;
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onChange(Math.round(ratio * safeMax));
  };

  const endDrag = (el?: HTMLDivElement | null, pointerId?: number) => {
    draggingRef.current = false;
    if (el && pointerId !== undefined) {
      try {
        if (el.hasPointerCapture(pointerId)) {
          el.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore on WebViews without full pointer capture support
      }
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={Math.round(clamped)}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (disabled) return;
        e.stopPropagation();
        draggingRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore on WebViews without full pointer capture support
        }
        seekFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (disabled || !draggingRef.current) return;
        if (e.pointerType === 'mouse' && e.buttons === 0) {
          endDrag(e.currentTarget, e.pointerId);
          return;
        }
        seekFromClientX(e.clientX);
      }}
      onPointerUp={(e) => endDrag(e.currentTarget, e.pointerId)}
      onPointerCancel={(e) => endDrag(e.currentTarget, e.pointerId)}
      onLostPointerCapture={() => {
        draggingRef.current = false;
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(safeMax, Math.round(clamped + 5)));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(0, Math.round(clamped - 5)));
        }
      }}
      className={`w-full py-2.5 touch-none select-none group focus:outline-none ${
        disabled ? 'opacity-45 cursor-default' : 'cursor-pointer'
      }`}
    >
      <div className="relative w-full h-[3px] group-hover:h-[4px] bg-zinc-200 dark:bg-zinc-700 rounded-full transition-[height] duration-150">
        <div
          className={`h-full rounded-full ${
            tone === 'mono' ? 'bg-zinc-900 dark:bg-white' : ''
          }`}
          style={{
            width: `${pct}%`,
            backgroundColor: tone === 'accent' ? 'var(--accent-color)' : undefined,
          }}
        />
        {showThumb && !disabled && (
          <span
            aria-hidden="true"
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[10px] h-[10px] rounded-full shadow-xs ${
              tone === 'mono' ? 'bg-zinc-900 dark:bg-white' : ''
            }`}
            style={{
              left: `${pct}%`,
              backgroundColor: tone === 'accent' ? 'var(--accent-color)' : undefined,
            }}
          />
        )}
      </div>
    </div>
  );
};
