import React, { useState } from 'react';
import {
  Disc3,
  Heart,
  ListMusic,
  Pause,
  Play,
  Radio,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import { EQ_FREQ_LABELS, EQ_PRESET_BANDS, FM_PRESETS } from '../../data/defaults';
import type { AudioSettings, EqPreset, MediaSource, MediaTrack } from '../../types/launcher';

interface MediaViewProps {
  tracks: MediaTrack[];
  currentTrack: MediaTrack;
  trackIndex: number;
  isPlaying: boolean;
  elapsedSec: number;
  shuffle: boolean;
  repeat: boolean;
  likedIds: string[];
  activeSource: MediaSource;
  fmFrequency: string;
  audioSettings: AudioSettings;
  effectiveVolume: number;
  soundPreviewActive: boolean;
  reduceMotion: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: (id: string) => void;
  onSelectTrack: (idx: number) => void;
  onSourceChange: (src: MediaSource) => void;
  onFmChange: (freq: string) => void;
  onToggleSoundPreview: () => void;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const MediaView: React.FC<MediaViewProps> = ({
  tracks,
  currentTrack,
  trackIndex,
  isPlaying,
  elapsedSec,
  shuffle,
  repeat,
  likedIds,
  activeSource,
  fmFrequency,
  audioSettings,
  effectiveVolume,
  soundPreviewActive,
  reduceMotion,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onSelectTrack,
  onSourceChange,
  onFmChange,
  onToggleSoundPreview,
  onAudioChange,
}) => {
  const [rightTab, setRightTab] = useState<'queue' | 'dsp'>('queue');
  const isLiked = likedIds.includes(currentTrack.id);

  const applyPreset = (preset: Exclude<EqPreset, 'custom'>) => {
    onAudioChange({
      eqPreset: preset,
      eqBands: [...EQ_PRESET_BANDS[preset]],
    });
  };

  const updateBand = (index: number, val: number) => {
    const next = [...audioSettings.eqBands] as [number, number, number, number, number];
    next[index] = val;
    onAudioChange({ eqPreset: 'custom', eqBands: next });
  };

  return (
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll">
      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4 h-full">
        {/* Left: DUDU Minimalist Vinyl Player */}
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-7 flex flex-col justify-between gap-5">
          {/* Source Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl">
              {(
                [
                  { id: 'local', label: 'Локально' },
                  { id: 'bluetooth', label: 'Bluetooth' },
                  { id: 'fm', label: 'FM Радио' },
                  { id: 'usb', label: 'USB' },
                ] as { id: MediaSource; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSourceChange(s.id)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-medium car-transition cursor-pointer whitespace-nowrap ${
                    activeSource === s.id
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleSoundPreview}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border car-transition cursor-pointer whitespace-nowrap ${
                soundPreviewActive
                  ? 'border-transparent text-white'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
              }`}
              style={
                soundPreviewActive
                  ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                  : undefined
              }
            >
              <Volume2 className="w-3.5 h-3.5" />
              {soundPreviewActive ? 'Аудиосинтез вкл' : 'Тест звука'}
            </button>
          </div>

          {/* Center Artwork & Track */}
          {activeSource === 'fm' ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-5 py-4">
              <div className="text-center space-y-1">
                <div className="font-mono-tabular text-5xl sm:text-6xl font-bold text-zinc-900 dark:text-zinc-100">
                  {fmFrequency}
                  <span className="text-xl text-zinc-500 dark:text-zinc-400 ml-2">МГц</span>
                </div>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {FM_PRESETS.find((p) => p.freq === fmFrequency)?.name || 'Ручная настройка'} · Стерео RDS
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
                {FM_PRESETS.map((preset) => (
                  <button
                    key={preset.freq}
                    type="button"
                    onClick={() => onFmChange(preset.freq)}
                    className={`min-h-[54px] p-2.5 rounded-xl border text-left car-transition cursor-pointer ${
                      fmFrequency === preset.freq
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="font-mono-tabular text-sm font-semibold">{preset.freq}</div>
                    <div className="text-[11px] opacity-75 truncate">{preset.name}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 py-2">
              <div
                className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-700 overflow-hidden"
                style={{ backgroundColor: currentTrack.coverTint }}
              >
                <div className="absolute inset-0 dot-matrix-bg text-white/25" />
                <div
                  className={`relative w-24 h-24 rounded-full bg-zinc-950/90 border border-white/20 flex items-center justify-center text-white ${
                    isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
                  }`}
                >
                  <Disc3 className="w-10 h-10" />
                </div>
              </div>

              <div className="flex-1 min-w-0 w-full space-y-4 text-center sm:text-left">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {currentTrack.title}
                  </h2>
                  <p className="text-sm sm:text-base text-zinc-500 dark:text-zinc-400 truncate mt-1">
                    {currentTrack.artist} · {currentTrack.album}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={0}
                    max={currentTrack.durationSec}
                    value={elapsedSec}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    aria-label="Перемотка трека"
                    className="w-full h-3 accent-[var(--accent-color)] cursor-pointer"
                  />
                  <div className="flex items-center justify-between font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{formatTime(elapsedSec)}</span>
                    <span>Громкость {effectiveVolume}%</span>
                    <span>{formatTime(currentTrack.durationSec)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Transport Bar */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Перемешать"
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer ${
                shuffle ? 'text-[var(--accent-color)]' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Shuffle className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => onToggleLike(currentTrack.id)}
              aria-label="Избранное"
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer ${
                isLiked ? 'text-[var(--accent-color)]' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Назад"
              className="min-w-[52px] min-h-[52px] rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <SkipBack className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Пауза' : 'Пуск'}
              className="min-w-[64px] min-h-[56px] rounded-2xl flex items-center justify-center cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Далее"
              className="min-w-[52px] min-h-[52px] rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <SkipForward className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={onToggleRepeat}
              aria-label="Повтор"
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer ${
                repeat ? 'text-[var(--accent-color)]' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Repeat className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setRightTab(rightTab === 'dsp' ? 'queue' : 'dsp')}
              aria-label="Эквалайзер DSP"
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer ${
                rightTab === 'dsp' ? 'text-[var(--accent-color)]' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <SlidersHorizontal className="w-5 h-5" />
            </button>
          </div>
        </section>

        {/* Right: Playlist Queue or 5-Band DSP Equalizer */}
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setRightTab('queue')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                rightTab === 'queue'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <ListMusic className="w-4 h-4" />
              Очередь треков
            </button>
            <button
              type="button"
              onClick={() => setRightTab('dsp')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                rightTab === 'dsp'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              DSP Эквалайзер
            </button>
          </div>

          {rightTab === 'queue' ? (
            <div className="flex-1 space-y-2 overflow-y-auto car-scroll">
              {tracks.map((item, idx) => {
                const active = idx === trackIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTrack(idx)}
                    className={`w-full min-h-[60px] p-3 rounded-xl border flex items-center justify-between gap-3 text-left car-transition cursor-pointer ${
                      active
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-white"
                        style={{ backgroundColor: item.coverTint }}
                      >
                        {item.source === 'fm' ? <Radio className="w-4 h-4" /> : <Disc3 className="w-4 h-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{item.title}</div>
                        <div
                          className={`text-xs truncate ${
                            active ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {item.artist} · {item.album}
                        </div>
                      </div>
                    </div>

                    <span className="font-mono-tabular text-xs shrink-0 opacity-80">
                      {formatTime(item.durationSec)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              {/* Presets */}
              <div className="flex flex-wrap gap-1.5">
                {(['flat', 'bass', 'vocal', 'stage'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-medium capitalize cursor-pointer border ${
                      audioSettings.eqPreset === preset
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {preset === 'flat'
                      ? 'Ровный'
                      : preset === 'bass'
                        ? 'Бас'
                        : preset === 'vocal'
                          ? 'Вокал'
                          : 'Сцена'}
                  </button>
                ))}
              </div>

              {/* 5-Band Sliders */}
              <div className="space-y-2.5">
                {EQ_FREQ_LABELS.map((freq, idx) => (
                  <div key={freq} className="flex items-center gap-3">
                    <span className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400 w-16 shrink-0">
                      {freq}
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      value={audioSettings.eqBands[idx]}
                      onChange={(e) => updateBand(idx, Number(e.target.value))}
                      aria-label={`Эквалайзер ${freq}`}
                      className="flex-1 h-7 accent-[var(--accent-color)] cursor-pointer"
                    />
                    <span className="font-mono-tabular text-xs font-semibold text-zinc-800 dark:text-zinc-200 w-10 text-right">
                      {audioSettings.eqBands[idx] > 0 ? `+${audioSettings.eqBands[idx]}` : audioSettings.eqBands[idx]}
                    </span>
                  </div>
                ))}
              </div>

              {/* Balance + Speed Compensation */}
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    Баланс (Л / П)
                  </span>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    value={audioSettings.balanceX}
                    onChange={(e) => onAudioChange({ balanceX: Number(e.target.value) })}
                    aria-label="Баланс левый правый"
                    className="w-40 accent-[var(--accent-color)] cursor-pointer"
                  />
                  <span className="font-mono-tabular text-xs w-8 text-right">
                    {audioSettings.balanceX}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-zinc-700 dark:text-zinc-300">
                    Компенсация громкости от скорости
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onAudioChange({ speedVolumeComp: !audioSettings.speedVolumeComp })
                    }
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                      audioSettings.speedVolumeComp
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                    }`}
                    style={
                      audioSettings.speedVolumeComp
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {audioSettings.speedVolumeComp ? 'Вкл' : 'Выкл'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
