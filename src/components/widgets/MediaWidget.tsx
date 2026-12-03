import React from 'react';
import {
  Disc3,
  Heart,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import type { MediaSource, MediaTrack } from '../../types/launcher';

interface MediaWidgetProps {
  track: MediaTrack;
  isPlaying: boolean;
  elapsedSec: number;
  activeSource: MediaSource;
  fmFrequency: string;
  isLiked: boolean;
  reduceMotion: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleLike: () => void;
  onSourceChange: (src: MediaSource) => void;
  onOpenFullMedia: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const SOURCE_LABELS: Record<MediaSource, string> = {
  local: 'Локально',
  bluetooth: 'BT Audio',
  fm: 'FM Радио',
  usb: 'USB',
};

export const MediaWidget: React.FC<MediaWidgetProps> = ({
  track,
  isPlaying,
  elapsedSec,
  activeSource,
  fmFrequency,
  isLiked,
  reduceMotion,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleLike,
  onSourceChange,
  onOpenFullMedia,
}) => {
  const progressPct = track.durationSec > 0 ? Math.min(100, (elapsedSec / track.durationSec) * 100) : 0;

  return (
    <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3 flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden">
      {/* Header row: Source switcher + DSP button */}
      <div className="flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-0.5 p-0.5 bg-zinc-100 dark:bg-zinc-900 rounded-xl min-w-0 overflow-x-auto car-scroll">
          {(['local', 'bluetooth', 'fm', 'usb'] as MediaSource[]).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => onSourceChange(src)}
              className={`min-h-[30px] px-2 rounded-lg text-[11px] font-medium car-transition cursor-pointer whitespace-nowrap ${
                activeSource === src
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {SOURCE_LABELS[src]}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenFullMedia}
          title="Открыть плеер и эквалайзер DSP"
          className="min-w-[34px] min-h-[34px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Main Media Info */}
      <div className="flex items-center gap-3 min-h-0">
        <button
          type="button"
          onClick={onOpenFullMedia}
          aria-label="Открыть полноэкранный плеер"
          className="relative w-16 h-16 lg:w-[72px] lg:h-[72px] rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-700 overflow-hidden cursor-pointer"
          style={{ backgroundColor: track.coverTint }}
        >
          <div className="absolute inset-0 dot-matrix-bg text-white/20" />
          <div
            className={`relative w-9 h-9 rounded-full bg-zinc-950/85 border border-white/20 flex items-center justify-center text-white ${
              isPlaying && !reduceMotion && activeSource !== 'fm' ? 'vinyl-spinning' : ''
            }`}
          >
            {activeSource === 'fm' ? <Radio className="w-4 h-4" /> : <Disc3 className="w-4 h-4" />}
          </div>
        </button>

        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 className="font-display text-base lg:text-lg font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {activeSource === 'fm' ? `FM ${fmFrequency} МГц` : track.title}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
            {activeSource === 'fm'
              ? 'Стерео прием · RDS активен'
              : `${track.artist} · ${track.album}`}
          </p>

          {activeSource !== 'fm' && (
            <div className="pt-2 space-y-1">
              <input
                type="range"
                min={0}
                max={track.durationSec}
                value={elapsedSec}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Позиция трека"
                className="w-full h-2 accent-[var(--accent-color)] cursor-pointer"
              />
              <div className="flex items-center justify-between font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                <span>{formatTime(elapsedSec)}</span>
                <span>{formatTime(track.durationSec)}</span>
              </div>
            </div>
          )}

          {activeSource === 'fm' && (
            <div className="pt-2 flex items-center gap-2 text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
              <span className="h-1.5 flex-1 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${Math.min(100, Math.max(20, progressPct))}%`, backgroundColor: 'var(--accent-color)' }}
                />
              </span>
              <span>87.5 — 108.0</span>
            </div>
          )}
        </div>
      </div>

      {/* Transport Controls */}
      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
        <button
          type="button"
          onClick={onToggleLike}
          aria-label="Добавить в избранное"
          className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center car-transition cursor-pointer ${
            isLiked
              ? 'text-[var(--accent-color)]'
              : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Предыдущий трек"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
            className="min-w-[48px] min-h-[40px] rounded-xl flex items-center justify-center car-transition cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Следующий трек"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenFullMedia}
          className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer whitespace-nowrap"
        >
          Плеер
        </button>
      </div>
    </section>
  );
};
