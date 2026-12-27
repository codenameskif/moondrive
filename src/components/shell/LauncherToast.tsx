import React from 'react';
import { Zap } from 'lucide-react';

interface LauncherToastProps {
  title: string;
  subtitle: string;
  onDismiss: () => void;
}

export const LauncherToast = React.memo<LauncherToastProps>(({ title, subtitle, onDismiss }) => (
  <button
    type="button"
    onClick={onDismiss}
    role="status"
    aria-live="polite"
    className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-[85] max-w-[min(420px,92vw)] px-3.5 py-2 rounded-2xl bg-white/97 dark:bg-[#1a1f28]/97 text-zinc-900 dark:text-white shadow-[0_8px_24px_rgba(0,0,0,0.22)] flex items-center gap-2.5 text-left cursor-pointer"
  >
    <span className="w-7 h-7 rounded-xl bg-[var(--accent-color)]/15 text-[var(--accent-color)] flex items-center justify-center shrink-0">
      <Zap className="w-3.5 h-3.5" />
    </span>
    <span className="min-w-0">
      <span className="block text-xs font-bold truncate leading-tight">{title}</span>
      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate leading-tight mt-0.5">
        {subtitle}
      </span>
    </span>
  </button>
));
