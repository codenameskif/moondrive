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
  const uid = React.useId();
  return (
    <div
      data-toggle-card={grouped ? 'grouped' : 'standalone'}
      className={`relative w-full min-h-[56px] flex items-center justify-between gap-4 text-left car-transition ${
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
        <div className="flex items-center text-sm font-medium text-zinc-900 dark:text-zinc-100">
          <span id={uid}>{label}</span>
          {help && (
            <span className="relative z-10 shrink-0 -my-2">
              <FeatureHelp topic={help} />
            </span>
          )}
        </div>
        {hint && (
          <div id={uid + '-hint'} className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {hint}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={uid}
        aria-describedby={hint ? uid + '-hint' : undefined}
        disabled={disabled}
        className="shrink-0 cursor-pointer before:absolute before:inset-0 before:rounded-xl"
        onClick={() => onChange(!checked)}
      >
        <ToggleTrack checked={checked} disabled={disabled} />
      </button>
    </div>
  );
};
