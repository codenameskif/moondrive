import React from 'react';

export interface SegmentedSwitchOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

interface SegmentedSwitchProps<T extends string | number> {
  value: T;
  options: readonly SegmentedSwitchOption<T>[];
  onChange: (value: T) => void;
  size?: 'xs' | 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'min-h-[30px] px-2.5 text-[11px]',
  sm: 'min-h-[34px] px-3 text-xs',
  md: 'min-h-[40px] px-3.5 text-xs sm:text-[13px]',
};

export function SegmentedSwitch<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
  fullWidth = false,
  className = '',
  ariaLabel,
}: SegmentedSwitchProps<T>) {
  const count = Math.max(1, options.length);
  const activeIndex = options.findIndex((opt) => opt.value === value);

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`relative p-1 rounded-full bg-zinc-200/75 dark:bg-[#22252D] border border-zinc-200/70 dark:border-zinc-700 select-none ${
        fullWidth ? 'grid w-full' : 'inline-grid max-w-full'
      } ${className}`}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {activeIndex >= 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-full bg-white dark:bg-zinc-700 shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:shadow-none dark:ring-1 dark:ring-zinc-600/80 transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{
            width: `calc((100% - 8px) / ${count})`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        />
      )}

      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.ariaLabel ?? opt.title}
            title={opt.title}
            disabled={opt.disabled}
            onClick={() => {
              if (!opt.disabled) onChange(opt.value);
            }}
            className={`relative z-10 min-w-0 rounded-full flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)] ${SIZE_CLASSES[size]} ${
              active
                ? 'text-zinc-900 dark:text-white font-semibold'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 font-medium'
            }`}
          >
            {opt.icon && <span className="shrink-0 flex items-center">{opt.icon}</span>}
            {opt.label !== undefined && opt.label !== null && opt.label !== '' && (
              <span className="truncate">{opt.label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
