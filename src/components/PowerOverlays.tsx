import React from 'react';
import { CarBrandLogo } from './CarBrandLogo';
import type { CarBrandLogoId } from '../types/launcher';
import { getAppLocale, t, useLang } from '../utils/i18n';

interface PowerOverlaysProps {
  now: Date;
  displayOff: boolean;
  rebooting: boolean;
  powerOff: boolean;
  carBrandLogo?: CarBrandLogoId;
  onWakeDisplay: () => void;
  onPowerOn: () => void;
}

export const PowerOverlays = React.memo<PowerOverlaysProps>(({
  now,
  displayOff,
  rebooting,
  powerOff,
  carBrandLogo = 'none',
  onWakeDisplay,
  onPowerOn,
}) => {
  useLang();
  if (!displayOff && !rebooting && !powerOff) {
    return null;
  }

  return (
    <>
      {displayOff && (
        <button
          type="button"
          onClick={onWakeDisplay}
          className="absolute inset-0 z-[100] bg-black text-zinc-200 flex flex-col items-center justify-center gap-2 cursor-pointer"
        >
          <span className="font-mono-tabular text-6xl font-bold tracking-tight">
            {now.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' })}
          </span>
          <span className="text-xs text-zinc-500">
            {t('Режим ожидания · Коснитесь экрана для включения')}
          </span>
        </button>
      )}

      {rebooting && (
        <div className="absolute inset-0 z-[100] bg-black text-white flex flex-col items-center justify-center gap-4">
          {carBrandLogo !== 'none' && (
            <CarBrandLogo brand={carBrandLogo} className="w-20 h-20 text-zinc-100" />
          )}
          <div className="w-9 h-9 rounded-full border-2 border-zinc-700 border-t-[var(--accent-color)] animate-spin" />
          <span className="font-display text-sm tracking-wide text-zinc-300">
            {t('Перезагрузка системы...')}
          </span>
        </div>
      )}

      {powerOff && (
        <button
          type="button"
          onClick={onPowerOn}
          className="absolute inset-0 z-[100] bg-black text-zinc-500 flex flex-col items-center justify-center gap-2 cursor-pointer"
        >
          <span className="text-sm font-medium text-zinc-400">{t('Устройство выключено')}</span>
          <span className="text-xs text-zinc-600">{t('Коснитесь экрана для включения')}</span>
        </button>
      )}
    </>
  );
});
