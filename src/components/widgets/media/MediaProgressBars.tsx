import React from 'react';
import { useAudioProgress } from '../../../hooks/useAudioEngine';
import { t, tp, useLang } from '../../../utils/i18n';
import { ThinProgressBar } from '../../ThinProgressBar';
import { formatCompactTime, formatTime } from './mediaHelpers';

export const CompactMediaProgress = React.memo<{
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  fallbackSec?: number;
  isFm: boolean;
  hasTrack: boolean;
  durationSec: number;
  fmPresetCount: number;
  showTimes?: boolean;
  light?: boolean;
  onSeek: (sec: number) => void;
}>(({
  getElapsedSec,
  subscribeElapsed,
  fallbackSec = 0,
  isFm,
  hasTrack,
  durationSec,
  fmPresetCount,
  showTimes = false,
  light = false,
  onSeek,
}) => {
  useLang();
  const elapsedSec = useAudioProgress(getElapsedSec, subscribeElapsed, fallbackSec);
  const remainingSec = durationSec > 0 ? Math.max(0, durationSec - elapsedSec) : 0;

  return (
    <div className="shrink-0">
      {showTimes && (
        <div
          className={`flex items-center justify-between font-mono-tabular text-[11px] leading-none mb-0.5 ${
            light ? 'text-white/75' : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          <span>{isFm ? 'FM RDS' : hasTrack ? formatCompactTime(elapsedSec) : '0:00'}</span>
          <span>
            {isFm
              ? tp(fmPresetCount, ['{} станция', '{} станции', '{} станций'])
              : hasTrack && durationSec > 0
                ? `-${formatCompactTime(remainingSec)}`
                : '—:—'}
          </span>
        </div>
      )}
      <ThinProgressBar
        value={elapsedSec}
        max={durationSec}
        onChange={onSeek}
        disabled={isFm || !hasTrack || durationSec <= 0}
        showThumb={showTimes && !light}
        tone={light ? 'light' : 'mono'}
        className={light ? 'py-1.5' : 'py-2.5'}
        ariaLabel={t('Позиция трека')}
      />
    </div>
  );
});

export const MediaTrackProgress = React.memo<{
  variant: 'stage' | 'fullscreen';
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  fallbackSec?: number;
  isFm?: boolean;
  hasTrack: boolean;
  durationSec: number;
  fmPresetCount?: number;
  subtitle?: string;
  light?: boolean;
  onSeek: (sec: number) => void;
}>(({
  variant,
  getElapsedSec,
  subscribeElapsed,
  fallbackSec = 0,
  isFm = false,
  hasTrack,
  durationSec,
  fmPresetCount = 0,
  subtitle,
  light = false,
  onSeek,
}) => {
  useLang();
  const elapsedSec = useAudioProgress(getElapsedSec, subscribeElapsed, fallbackSec);

  if (variant === 'fullscreen') {
    const timeLabel = isFm
      ? 'FM RDS · ' + t('{} ст.', fmPresetCount)
      : durationSec > 0
        ? `${formatTime(elapsedSec)} / ${formatTime(durationSec)}`
        : hasTrack
          ? formatTime(elapsedSec)
          : '00:00';

    return (
      <div className="min-w-0 flex flex-col">
        <div className="flex items-center justify-between gap-3 min-w-0">
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 truncate min-w-0 leading-snug">
            {subtitle}
          </p>
          <span className="font-mono-tabular text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 shrink-0 whitespace-nowrap leading-snug">
            {timeLabel}
          </span>
        </div>
        <ThinProgressBar
          value={elapsedSec}
          max={durationSec}
          onChange={onSeek}
          disabled={isFm || !hasTrack || durationSec <= 0}
          showThumb={false}
          ariaLabel={t('Позиция трека')}
          className="pt-1.5 pb-0.5"
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-md space-y-1 shrink-0">
      <ThinProgressBar
        value={elapsedSec}
        max={durationSec}
        onChange={onSeek}
        disabled={durationSec <= 0}
        showThumb={!light}
        tone={light ? 'light' : 'accent'}
        ariaLabel={t('Позиция трека')}
      />
      <div
        className={`flex items-center justify-between font-mono-tabular text-[11px] ${
          light ? 'text-white/75' : 'text-zinc-600 dark:text-zinc-400'
        }`}
      >
        <span>{formatTime(elapsedSec)}</span>
        <span>{durationSec > 0 ? formatTime(durationSec) : '—:—'}</span>
      </div>
    </div>
  );
});
