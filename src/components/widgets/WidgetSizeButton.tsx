import React from 'react';
import { Columns2, LayoutGrid, Maximize2 } from 'lucide-react';
import type { WidgetSize } from '../../types/launcher';

interface WidgetSizeButtonProps {
  size: WidgetSize;
  onCycle: () => void;
}

export const WidgetSizeButton: React.FC<WidgetSizeButtonProps> = ({ size, onCycle }) => {
  const meta =
    size === 'compact'
      ? {
          icon: <LayoutGrid className="w-3.5 h-3.5" />,
          label: '1/6',
          title: 'Компактный (1/6) · Нажмите для колонки',
        }
      : size === 'column'
        ? {
            icon: <Columns2 className="w-3.5 h-3.5" />,
            label: '1/3',
            title: 'Колонка (1/3) · Нажмите на весь экран',
          }
        : {
            icon: <Maximize2 className="w-3.5 h-3.5" />,
            label: 'Весь',
            title: 'Весь экран · Нажмите для 1/6',
          };

  return (
    <button
      type="button"
      onClick={onCycle}
      title={meta.title}
      aria-label={meta.title}
      className={`min-h-[30px] px-2 rounded-xl inline-flex items-center gap-1 text-[10px] font-mono-tabular font-semibold car-transition cursor-pointer shrink-0 ${
        size === 'compact'
          ? 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800'
          : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
      }`}
    >
      {meta.icon}
      <span>{meta.label}</span>
    </button>
  );
};
