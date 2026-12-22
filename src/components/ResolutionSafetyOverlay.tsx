import React, { useEffect, useState } from 'react';
import { Monitor, RotateCcw } from 'lucide-react';
import type { ResolutionPreset } from '../types/launcher';
import { t, useLang } from '../utils/i18n';
import { getResolutionPresetMeta } from '../utils/screenLayout';

export const RESOLUTION_CONFIRM_SECONDS = 15;

export interface ResolutionSafetyOverlayProps {
  currentPreset: ResolutionPreset;
  pendingRevertFrom: ResolutionPreset | null;
  onConfirmKeep: () => void;
  onRevert: () => void;
}

export const ResolutionSafetyOverlay: React.FC<ResolutionSafetyOverlayProps> = ({
  currentPreset,
  pendingRevertFrom,
  onConfirmKeep,
  onRevert,
}) => {
  useLang();
  const [secondsLeft, setSecondsLeft] = useState(RESOLUTION_CONFIRM_SECONDS);
  const meta = getResolutionPresetMeta(currentPreset);
  const label = meta ? meta.label : currentPreset;

  useEffect(() => {
    if (pendingRevertFrom === null) return;
    setSecondsLeft(RESOLUTION_CONFIRM_SECONDS);
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [pendingRevertFrom, currentPreset]);

  useEffect(() => {
    if (pendingRevertFrom !== null && secondsLeft === 0) {
      onRevert();
    }
  }, [pendingRevertFrom, secondsLeft, onRevert]);

  useEffect(() => {
    if (pendingRevertFrom === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onRevert();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingRevertFrom, onRevert]);

  if (pendingRevertFrom === null) return null;

  const progressPct = Math.max(0, Math.min(100, (secondsLeft / RESOLUTION_CONFIRM_SECONDS) * 100));
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Сохранить это разрешение?')}
      className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1B1E24] p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl bg-amber-500/[0.15] text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold leading-tight">
              {t('Сохранить это разрешение?')}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1 font-mono-tabular">
              {label} · {t('Автовозврат через {} сек', secondsLeft)}
            </p>
          </div>
        </div>

        <div
          className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-white/[0.1] overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full bg-amber-500 transition-[width] duration-1000 linear"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onRevert}
            className="min-h-[46px] px-4 rounded-2xl bg-zinc-100 dark:bg-white/[0.08] hover:bg-zinc-200 dark:hover:bg-white/[0.14] text-sm font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer car-transition"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>{t('Вернуть')}</span>
          </button>
          <button
            type="button"
            onClick={onConfirmKeep}
            className="min-h-[46px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white cursor-pointer car-transition"
          >
            {t('Оставить')}
          </button>
        </div>
      </div>
    </div>
  );
};
