import { FeatureHelp } from '../../../FeatureHelp';
import React from 'react';
import { ToggleTrack } from '../../../ToggleSwitch';

export const ToggleCard: React.FC<{
  label: string;
  help?: import('../../../helpTopics').HelpTopic;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  grouped?: boolean;
  disabled?: boolean;
}> = ({ label, help, hint, checked, onChange, grouped = false, disabled = false }) => {
  const toggle = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`w-full min-h-[56px] flex items-center justify-between gap-4 text-left car-transition ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${
        grouped
          ? `py-3.5 px-2 ${disabled ? '' : 'hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]'}`
          : `px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#333742] ${
              disabled ? '' : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70'
            }`
      }`}
    >
      <div className="min-w-0">
        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</div>
        {hint && <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{hint}</div>}
      </div>
      <ToggleTrack checked={checked} disabled={disabled} />
    </button>
  );
  return help ? (
    <div className="flex items-center gap-1 min-w-0">
      <div className="flex-1 min-w-0">{toggle}</div>
      <FeatureHelp topic={help} />
    </div>
  ) : (
    toggle
  );
};
