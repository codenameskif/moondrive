import React from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { WidgetSize } from '../../types/launcher';

interface WidgetSizeButtonProps {
  size: WidgetSize;
  onCycle: () => void;
}

export const WidgetSizeButton: React.FC<WidgetSizeButtonProps> = ({ size, onCycle }) => {
  const isFull = size === 'full';
  const label = isFull ? 'Вернуть виджет в сетку' : 'Развернуть виджет на весь экран';

  return (
    <button
      type="button"
      onClick={onCycle}
      title={label}
      aria-label={label}
      className={`w-8 h-8 rounded-xl inline-flex items-center justify-center car-transition cursor-pointer shrink-0 ${
        isFull
          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 hover:opacity-90'
          : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border border-zinc-200/80 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-800'
      }`}
    >
      {isFull ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
    </button>
  );
};
