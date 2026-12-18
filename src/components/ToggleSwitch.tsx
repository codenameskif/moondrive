import React from 'react';

interface ToggleTrackProps {
  checked: boolean;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

export const ToggleTrack: React.FC<ToggleTrackProps> = ({
  checked,
  size = 'md',
  disabled = false,
  className = '',
}) => {
  const isSmall = size === 'sm';

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none ${
        isSmall ? 'w-[40px] h-[24px]' : 'w-[48px] h-[28px]'
      } ${
        checked
          ? ''
          : 'bg-zinc-300 dark:bg-zinc-700 ring-1 ring-inset ring-zinc-300/80 dark:ring-zinc-600/80'
      } ${disabled ? 'opacity-50' : ''} ${className}`}
      style={checked ? { backgroundColor: 'var(--accent-color)' } : undefined}
    >
      <span
        className={`pointer-events-none absolute top-[4px] left-0 rounded-full shadow-sm transition-transform duration-200 motion-reduce:transition-none ${
          checked ? '' : 'bg-white'
        } ${
          isSmall
            ? `w-[16px] h-[16px] ${checked ? 'translate-x-[20px]' : 'translate-x-[4px]'}`
            : `w-[20px] h-[20px] ${checked ? 'translate-x-[24px]' : 'translate-x-[4px]'}`
        }`}
        style={checked ? { backgroundColor: 'var(--accent-contrast)' } : undefined}
      />
    </span>
  );
};

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  size = 'md',
  className = '',
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`min-h-[44px] min-w-[48px] inline-flex items-center justify-center rounded-xl cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)] ${className}`}
    >
      <ToggleTrack checked={checked} size={size} disabled={disabled} />
    </button>
  );
};
