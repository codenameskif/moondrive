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
          ? 'text-zinc-900 dark:text-zinc-100 hover:opacity-75'
          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
      }`}
    >
      {isFull ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
    </button>
  );
};
