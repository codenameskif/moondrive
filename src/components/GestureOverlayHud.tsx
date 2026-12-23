import React from 'react';
import { Disc3, SkipBack, SkipForward, Sun, Volume1, Volume2, VolumeX } from 'lucide-react';
import type { GestureHudState } from '../hooks/useSwipeGestures';
import type { MediaSource, MediaTrack } from '../types/launcher';
import type { ExternalMediaSessionState } from '../types/nativeBridge';
import { t, useLang } from '../utils/i18n';

interface GestureOverlayHudProps {
  hudState: GestureHudState;
  volume: number;
  brightness?: number;
  activeSource: MediaSource;
  currentTrack: MediaTrack | null;
  fmFrequency: string;
  externalMedia: ExternalMediaSessionState | null;
  usingExternalMedia?: boolean;
}

const FM_MIN = 87.5;
const FM_MAX = 108.0;
const FM_TICKS = Array.from({ length: 17 }, (_, idx) => idx);

export const GestureOverlayHud: React.FC<GestureOverlayHudProps> = ({
  hudState,
  volume,
  brightness = 70,
  activeSource,
  currentTrack,
  fmFrequency,
  externalMedia,
  usingExternalMedia = false,
}) => {
  useLang();

  if (!hudState) return null;

  if (hudState.kind === 'volume') {
    const clampedVol = Math.max(0, Math.min(100, Math.round(volume)));
    const VolumeIcon = clampedVol === 0 ? VolumeX : clampedVol < 45 ? Volume1 : Volume2;

    return (
      <div
        aria-live="polite"
        className="pointer-events-none fixed sm:absolute inset-x-0 top-14 sm:top-16 z-[85] flex justify-center px-4"
      >
        <div className="hud-card-in min-w-[215px] max-w-[280px] rounded-2xl bg-white/95 dark:bg-[#22252D]/95 backdrop-blur-md shadow-2xl px-4 py-3 flex flex-col gap-2 text-zinc-900 dark:text-zinc-100">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <VolumeIcon className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
              <span className="text-xs font-semibold truncate">{t('Громкость')}</span>
            </div>
            <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-white shrink-0">
              {clampedVol}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${clampedVol}%`,
                backgroundColor: 'var(--accent-color)',
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (hudState.kind === 'brightness') {
    const clampedBri = Math.max(5, Math.min(100, Math.round(brightness)));

    return (
      <div
        aria-live="polite"
        className="pointer-events-none fixed sm:absolute inset-x-0 top-14 sm:top-16 z-[85] flex justify-center px-4"
      >
        <div className="hud-card-in min-w-[215px] max-w-[280px] rounded-2xl bg-white/95 dark:bg-[#22252D]/95 backdrop-blur-md shadow-2xl px-4 py-3 flex flex-col gap-2 text-zinc-900 dark:text-zinc-100">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Sun className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-xs font-semibold truncate">{t('Яркость')}</span>
            </div>
            <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-white shrink-0">
              {clampedBri}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-75 bg-amber-500"
              style={{
                width: `${clampedBri}%`,
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  const isFm = activeSource === 'fm';
  const isNext = hudState.direction === 'next';
  const isPreview = hudState.kind === 'track-preview';
  const DirIcon = isNext ? SkipForward : SkipBack;
  const actionLabel = isFm
    ? isNext
      ? t('Следующая станция')
      : t('Предыдущая станция')
    : isNext
      ? t('Следующий трек')
      : t('Предыдущий трек');

  const artworkUrl =
    currentTrack?.coverArtUrl || (usingExternalMedia ? externalMedia?.artworkDataUrl : undefined);

  const mediaTitle = isFm
    ? t('FM {} МГц', fmFrequency)
    : currentTrack?.title ||
      (activeSource === 'bluetooth' ? 'Bluetooth Audio' : externalMedia?.appName || '—');
  const mediaSubtitle = isFm
    ? t('FM Радио ГУ')
    : currentTrack?.artist || externalMedia?.appName || '';

  // Live sway transform while dragging; spring pendulum sway upon release/commit
  const swayStyle: React.CSSProperties | undefined = isPreview
    ? {
        transform: `translate3d(${(hudState.dragRatio * 10).toFixed(2)}px, ${(-Math.abs(hudState.dragRatio) * 1.5).toFixed(2)}px, 0) rotate(${(hudState.dragRatio * 10).toFixed(2)}deg) scale(${(1 + Math.abs(hudState.dragRatio) * 0.04).toFixed(3)})`,
      }
    : undefined;

  const commitSwayClass =
    hudState.kind === 'track-committed'
      ? isNext
        ? 'hud-sway-right'
        : 'hud-sway-left'
      : 'transition-transform duration-75 ease-out';

  const commitKey = hudState.kind === 'track-committed' ? `commit-${hudState.timestamp}` : 'preview';

  if (isFm) {
    const parsedFreq = parseFloat(fmFrequency);
    const safeFreq = Number.isFinite(parsedFreq) ? parsedFreq : 101.2;
    const basePct = Math.max(4, Math.min(96, ((safeFreq - FM_MIN) / (FM_MAX - FM_MIN)) * 100));
    const previewShiftPct = isPreview ? hudState.dragRatio * 8 : 0;
    const needlePct = Math.max(3, Math.min(97, basePct + previewShiftPct));

    return (
      <div
        aria-live="polite"
        className="pointer-events-none fixed sm:absolute inset-x-0 top-14 sm:top-16 z-[85] flex justify-center px-4"
      >
        <div className="hud-card-in min-w-[255px] max-w-[345px] w-full rounded-2xl bg-white/95 dark:bg-[#22252D]/95 backdrop-blur-md shadow-2xl px-4 py-3 flex flex-col gap-2 text-zinc-900 dark:text-zinc-100">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <DirIcon className="w-4 h-4 fill-current text-[var(--accent-color)] shrink-0" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-color)] truncate">
                {actionLabel}
              </span>
            </div>
            <span className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-white shrink-0">
              {t('FM {} МГц', fmFrequency)}
            </span>
          </div>

          {/* Animated FM Frequency Scale with gentle sway */}
          <div
            key={commitKey}
            className={`relative h-7 rounded-xl bg-zinc-100/90 dark:bg-[#191B22]/90 px-2.5 flex items-center overflow-hidden ${commitSwayClass}`}
            style={swayStyle}
          >
            <div className="w-full flex items-center justify-between">
              {FM_TICKS.map((tick) => {
                const isMajor = tick % 4 === 0;
                return (
                  <span
                    key={tick}
                    className={`w-[1.5px] rounded-full ${
                      isMajor
                        ? 'h-3.5 bg-zinc-400 dark:bg-zinc-500'
                        : 'h-2 bg-zinc-300 dark:bg-zinc-600/80'
                    }`}
                  />
                );
              })}
            </div>

            {/* Active FM Needle */}
            <span
              className="absolute top-1 bottom-1 w-1 -translate-x-1/2 rounded-full shadow-sm transition-[left] duration-200 ease-out"
              style={{
                left: `${needlePct}%`,
                backgroundColor: 'var(--accent-color)',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
            <span>87.5</span>
            <span className="font-sans text-[11px] font-medium text-zinc-600 dark:text-zinc-300 truncate px-2">
              {isPreview
                ? hudState.ready
                  ? t('Отпустите для переключения')
                  : t('Свайп дальше')
                : t('FM Радио ГУ')}
            </span>
            <span>108.0</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed sm:absolute inset-x-0 top-14 sm:top-16 z-[85] flex justify-center px-4"
    >
      <div className="hud-card-in min-w-[245px] max-w-[345px] rounded-2xl bg-white/95 dark:bg-[#22252D]/95 backdrop-blur-md shadow-2xl px-3.5 py-2.5 flex items-center gap-3 text-zinc-900 dark:text-zinc-100">
        {/* Swaying Track Cover Art / Disc Emblem */}
        <div
          key={commitKey}
          className={`shrink-0 ${commitSwayClass}`}
          style={swayStyle}
        >
          {artworkUrl ? (
            <img
              src={artworkUrl}
              alt=""
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover shadow-md"
            />
          ) : (
            <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-[var(--accent-color)]">
              <Disc3 className="w-9 h-9 sm:w-10 sm:h-10 drop-shadow-sm" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <DirIcon className="w-3.5 h-3.5 fill-current text-[var(--accent-color)] shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-color)] truncate">
              {actionLabel}
            </span>
          </div>

          {isPreview ? (
            <div className="mt-1 space-y-1">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-300 truncate">
                {hudState.ready ? t('Отпустите для переключения') : t('Свайп дальше')}
              </div>
              <div className="h-1 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${Math.round(hudState.progress * 100)}%`,
                    backgroundColor: 'var(--accent-color)',
                  }}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-white truncate mt-0.5">
                {mediaTitle}
              </div>
              {mediaSubtitle && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {mediaSubtitle}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
