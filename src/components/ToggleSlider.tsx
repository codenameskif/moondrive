import React, { useRef, useState } from 'react';

export type ToggleSliderSize = 'sm' | 'md' | 'lg';

interface ToggleSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (nextValue: number) => void;
  ariaLabel: string;
  size?: ToggleSliderSize;
  disabled?: boolean;
  className?: string;
}

const SIZE_SPECS: Record<
  ToggleSliderSize,
  {
    hitClass: string;
    trackClass: string;
    thumbClass: string;
    thumbTopClass: string;
    trackPx: number;
    thumbPx: number;
    insetPx: number;
  }
> = {
  sm: {
    hitClass: 'min-h-[36px]',
    trackClass: 'h-[24px]',
    thumbClass: 'w-[16px] h-[16px]',
    thumbTopClass: 'top-[4px]',
    trackPx: 24,
    thumbPx: 16,
    insetPx: 4,
  },
  md: {
    hitClass: 'min-h-[40px]',
    trackClass: 'h-[28px]',
    thumbClass: 'w-[20px] h-[20px]',
    thumbTopClass: 'top-[4px]',
    trackPx: 28,
    thumbPx: 20,
    insetPx: 4,
  },
  lg: {
    hitClass: 'min-h-[48px]',
    trackClass: 'h-[48px]',
    thumbClass: 'w-[36px] h-[36px]',
    thumbTopClass: 'top-[6px]',
    trackPx: 48,
    thumbPx: 36,
    insetPx: 6,
  },
};

export const ToggleSlider: React.FC<ToggleSliderProps> = ({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  ariaLabel,
  size = 'md',
  disabled = false,
  className = '',
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const lastEmittedRef = useRef<number | null>(null);
  const [dragValue, setDragValue] = useState<number | null>(null);

  const spec = SIZE_SPECS[size];
  const safeSpan = Math.max(step, max - min);
  const activeValue = dragValue ?? value;
  const clamped = Math.min(max, Math.max(min, activeValue));
  const ratio = Math.min(1, Math.max(0, (clamped - min) / safeSpan));

  const snapValue = (raw: number) => {
    const stepped = min + Math.round((raw - min) / step) * step;
    const bounded = Math.min(max, Math.max(min, stepped));
    return Number.isInteger(step) ? Math.round(bounded) : Number(bounded.toFixed(4));
  };

  const updateFromClientX = (clientX: number) => {
    if (disabled) return;
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;

    const travel = Math.max(1, rect.width - spec.trackPx);
    const localRatio = Math.min(
      1,
      Math.max(0, (clientX - (rect.left + spec.trackPx / 2)) / travel),
    );
    const next = snapValue(min + localRatio * (max - min));
    setDragValue(next);
    if (next !== lastEmittedRef.current) {
      lastEmittedRef.current = next;
      onChange(next);
    }
  };

  const endDrag = (el?: HTMLDivElement | null, pointerId?: number) => {
    draggingRef.current = false;
    lastEmittedRef.current = null;
    setDragValue(null);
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

  const hasFill = ratio > 0;
  const isFull = ratio >= 1;
  const fillWidth = hasFill
    ? `calc(${spec.trackPx}px + (100% - ${spec.trackPx}px) * ${ratio})`
    : '0px';
  const thumbLeft = `calc(${spec.insetPx}px + (100% - ${spec.trackPx}px) * ${ratio})`;

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-disabled={disabled}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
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
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (disabled || !draggingRef.current) return;
        if (e.pointerType === 'mouse' && e.buttons === 0) {
          endDrag(e.currentTarget, e.pointerId);
          return;
        }
        updateFromClientX(e.clientX);
      }}
      onPointerUp={(e) => endDrag(e.currentTarget, e.pointerId)}
      onPointerCancel={(e) => endDrag(e.currentTarget, e.pointerId)}
      onLostPointerCapture={() => {
        draggingRef.current = false;
        setDragValue(null);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        const pageStep = Math.max(step, Math.round(safeSpan / 10 / step) * step);
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(snapValue(clamped + step));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(snapValue(clamped - step));
        } else if (e.key === 'PageUp') {
          e.preventDefault();
          onChange(snapValue(clamped + pageStep));
        } else if (e.key === 'PageDown') {
          e.preventDefault();
          onChange(snapValue(clamped - pageStep));
        } else if (e.key === 'Home') {
          e.preventDefault();
          onChange(min);
        } else if (e.key === 'End') {
          e.preventDefault();
          onChange(max);
        }
      }}
      className={`group flex items-center touch-none select-none focus:outline-none ${spec.hitClass} ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      <div
        ref={trackRef}
        className={`relative w-full ${spec.trackClass} rounded-full overflow-hidden bg-zinc-300 dark:bg-zinc-700 transition-colors duration-150 group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent-color)] ${
          isFull ? '' : 'ring-1 ring-inset ring-zinc-300/80 dark:ring-zinc-600/80'
        }`}
      >
        {/* Active accent pill fill */}
        <span
          aria-hidden="true"
          className={`absolute inset-y-0 left-0 rounded-full pointer-events-none ${
            hasFill ? 'opacity-100' : 'opacity-0'
          } ${draggingRef.current ? '' : 'transition-[width,opacity] duration-100'}`}
          style={{
            width: fillWidth,
            backgroundColor: 'var(--accent-color)',
          }}
        />

        {/* Circular toggle-style thumb */}
        <span
          aria-hidden="true"
          className={`absolute ${spec.thumbTopClass} ${spec.thumbClass} rounded-full shadow-sm pointer-events-none ${
            hasFill ? '' : 'bg-white'
          } ${draggingRef.current ? '' : 'transition-[left,background-color] duration-100'}`}
          style={{
            left: thumbLeft,
            backgroundColor: hasFill ? 'var(--accent-contrast)' : undefined,
          }}
        />
      </div>
    </div>
  );
};
