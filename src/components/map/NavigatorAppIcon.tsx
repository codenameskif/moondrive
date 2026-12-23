import React, { useMemo, useState } from 'react';
import type { QuickMapAppTarget } from '../../types/launcher';
import { resolveNavigatorAppIconUrl } from '../../utils/navigation';

export interface NavigatorAppIconProps {
  target: QuickMapAppTarget;
  size?: 'sm' | 'md';
  className?: string;
}

const SIZE_CLS: Record<'sm' | 'md', string> = {
  sm: 'w-4 h-4 rounded-[5px]',
  md: 'w-7 h-7 rounded-lg',
};

function BrandBadgeFallback({ target, size }: { target: QuickMapAppTarget; size: 'sm' | 'md' }) {
  const cls = SIZE_CLS[size];
  const textCls = size === 'sm' ? 'text-[9px]' : 'text-[13px]';

  switch (target) {
    case 'yandex':
      return (
        <span
          aria-hidden="true"
          className={`${cls} bg-[#ffcc00] text-[#fc3f1d] font-black ${textCls} leading-none flex items-center justify-center shrink-0 shadow-sm`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size === 'sm' ? 'w-3 h-3' : 'w-4.5 h-4.5'}
            fill="currentColor"
          >
            <path d="M12 2L4.5 20.3l1.4 1.1L12 18.2l6.1 3.2 1.4-1.1L12 2z" />
          </svg>
        </span>
      );
    case '2gis':
      return (
        <span
          aria-hidden="true"
          className={`${cls} bg-[#41b619] text-white font-black ${textCls} leading-none flex items-center justify-center shrink-0 shadow-sm`}
        >
          2
        </span>
      );
    case 'waze':
      return (
        <span
          aria-hidden="true"
          className={`${cls} bg-[#33ccff] text-zinc-950 font-black ${textCls} leading-none flex items-center justify-center shrink-0 shadow-sm`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size === 'sm' ? 'w-3 h-3' : 'w-4.5 h-4.5'}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 14a7 7 0 1 1 14 0c0 2.5-1.7 4-4.5 4H7.5C5.8 18 5 16.5 5 14Z" />
            <circle cx="10" cy="13" r="1" fill="currentColor" />
            <circle cx="15" cy="13" r="1" fill="currentColor" />
          </svg>
        </span>
      );
    case 'google':
    default:
      return (
        <span
          aria-hidden="true"
          className={`${cls} bg-white flex items-center justify-center shrink-0 shadow-sm ring-1 ring-black/10`}
        >
          <svg viewBox="0 0 24 24" className={size === 'sm' ? 'w-3 h-3' : 'w-4.5 h-4.5'}>
            <path fill="#1a73e8" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Z" />
            <circle cx="12" cy="9" r="2.6" fill="#ffffff" />
          </svg>
        </span>
      );
  }
}

export const NavigatorAppIcon: React.FC<NavigatorAppIconProps> = ({
  target,
  size = 'md',
  className = '',
}) => {
  const nativeIconUrl = useMemo(() => resolveNavigatorAppIconUrl(target), [target]);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (nativeIconUrl && failedUrl !== nativeIconUrl) {
    return (
      <img
        src={nativeIconUrl}
        alt=""
        aria-hidden="true"
        draggable={false}
        onError={() => setFailedUrl(nativeIconUrl)}
        className={`${SIZE_CLS[size]} object-cover shrink-0 shadow-sm ${className}`}
      />
    );
  }

  return (
    <span className={`inline-flex shrink-0 ${className}`}>
      <BrandBadgeFallback target={target} size={size} />
    </span>
  );
};
