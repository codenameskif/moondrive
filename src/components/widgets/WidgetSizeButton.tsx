import React from 'react';
import { Minimize2 } from 'lucide-react';
import type { WidgetSize } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';

interface WidgetSizeButtonProps {
 size: WidgetSize;
 onCycle: () => void;
 light?: boolean;
}

export const WidgetSizeButton: React.FC<WidgetSizeButtonProps> = ({
 size,
 onCycle,
 light = false,
}) => {
 useLang();
 const isFull = size === 'full';
 if (!isFull) return null;
 const label = t('Вернуть виджет в сетку');

 return (
 <button
 type="button"
 onClick={onCycle}
 title={label}
 aria-label={label}
 className={`vision-widget-expand w-8 h-8 md:w-9 md:h-9 rounded-xl inline-flex items-center justify-center car-transition active:scale-90 cursor-pointer shrink-0 ${
 light
 ? 'text-white/90 hover:text-white hover:bg-white/15 drop-shadow-xs'
 : 'text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.08]'
 }`}
 >
   <Minimize2 className="w-3.5 h-3.5 md:w-4 md:h-4" />
 </button>
 );
};
