import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Disc3,
  FolderOpen,
  Heart,
  ListMusic,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { EQ_FREQ_LABELS, EQ_PRESET_BANDS } from '../../data/defaults';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type { AudioSettings, EqPreset, MediaSource, MediaTrack } from '../../types/launcher';
import type { ExternalMediaSessionState, NativeModuleStates } from '../../types/nativeBridge';
import { getNativeBridge, parseBridgePayload } from '../../utils/nativeBridge';
import { useTimedConfirm } from '../../hooks/useTimedConfirm';
import { SegmentedSwitch } from '../SegmentedSwitch';
import { ThinProgressBar } from '../ThinProgressBar';

interface MediaViewProps {
  tracks: MediaTrack[];
  currentTrack: MediaTrack | null;
  trackIndex: number;
  isPlaying: boolean;
  elapsedSec: number;
  externalMedia?: ExternalMediaSessionState | null;
  usingExternalMedia?: boolean;
  shuffle: boolean;
  repeat: boolean;
  likedIds: string[];
  activeSource: MediaSource;
  fmFrequency: string;
  fmPresets: FmPreset[];
  audioSettings: AudioSettings;
  effectiveVolume: number;
  reduceMotion: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: (id: string) => void;
  onSelectTrack: (idx: number) => void;
  onAddAudioFiles: (files: FileList, source: MediaSource) => void;
  onSourceChange: (src: MediaSource) => void;
  onFmChange: (freq: string) => void;
  onSaveFmPreset: (freq: string, name?: string) => void;
  onRemoveFmPreset: (freq: string) => void;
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
  externalMedia = null,
  usingExternalMedia = false,
  shuffle,
  repeat,
  likedIds,
  activeSource,
  fmFrequency,
  fmPresets,
  audioSettings,
  effectiveVolume,
  reduceMotion,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onSelectTrack,
  onAddAudioFiles,
  onSourceChange,
  onFmChange,
  onSaveFmPreset,
  onRemoveFmPreset,
  onAudioChange,
}) => {
  const [rightTab, setRightTab] = useState<'queue' | 'dsp'>('queue');
  const [confirmRemoveFmFreq, setConfirmRemoveFmFreq] = useTimedConfirm<string>();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isLiked = currentTrack ? likedIds.includes(currentTrack.id) : false;
  const canControlNative =
    typeof getNativeBridge()?.mediaControl === 'function' &&
    activeSource !== 'fm' &&
    (tracks.length === 0 || activeSource === 'bluetooth');
  const canSkipTracks = tracks.length > 0 || usingExternalMedia || canControlNative;
  const canTogglePlayback =
    Boolean(currentTrack) || activeSource === 'fm' || usingExternalMedia || canControlNative;
  const externalArtwork = usingExternalMedia ? externalMedia?.artworkDataUrl : undefined;

  const stepFm = (delta: number) => {
    const cur = Number.parseFloat(fmFrequency) || 87.5;
    const next = Math.min(108.0, Math.max(87.5, Math.round((cur + delta) * 10) / 10));
    onFmChange(next.toFixed(1));
  };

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
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddAudioFiles(e.target.files, activeSource === 'usb' ? 'usb' : 'local');
            e.target.value = '';
          }
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4 h-full">
        {/* Left: Player */}
        <section className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-5 sm:p-7 flex flex-col justify-between gap-5">
          {/* Source Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedSwitch<MediaSource>
              value={activeSource}
              options={[
                { value: 'local', label: 'Локально' },
                { value: 'bluetooth', label: 'Bluetooth' },
                { value: 'fm', label: 'FM Радио' },
                { value: 'usb', label: 'USB' },
              ]}
              onChange={onSourceChange}
              size="sm"
              ariaLabel="Источник аудио"
            />

            {activeSource !== 'fm' && activeSource !== 'bluetooth' && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 cursor-pointer whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Выбрать аудиофайлы
              </button>
            )}
          </div>

          {/* Center Artwork & Track */}
          {activeSource === 'fm' ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-5 py-4">
              <div className="text-center space-y-2">
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => stepFm(-0.1)}
                    aria-label="Частота ниже"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <div className="font-mono-tabular text-5xl sm:text-6xl font-bold text-zinc-900 dark:text-zinc-100">
                    {fmFrequency}
                    <span className="text-xl text-zinc-500 dark:text-zinc-400 ml-2">МГц</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => stepFm(0.1)}
                    aria-label="Частота выше"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {(() => {
                    const bridge = getNativeBridge();
                    const fmState = parseBridgePayload<NativeModuleStates>(bridge?.getModuleStates?.())?.fm;
                    if (fmState?.connected) return 'Управление аппаратным FM-тюнером ГУ активно';
                    if (bridge?.setFmFrequency || fmState?.available) {
                      return 'FM-интерфейс доступен (ожидание подключения тюнера ГУ)';
                    }
                    return 'FM-тюнер управляется через Android Bridge ГУ при подключении';
                  })()}
                </p>
                <button
                  type="button"
                  onClick={() => onSaveFmPreset(fmFrequency)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Сохранить частоту
                </button>
              </div>

              {fmPresets.length > 0 ? (
                <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
                  {fmPresets.map((preset) => (
                    <div
                      key={preset.freq}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-1 ${
                        fmFrequency === preset.freq
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onFmChange(preset.freq)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="font-mono-tabular text-sm font-semibold">{preset.freq}</div>
                        <div className="text-[11px] opacity-75 truncate">{preset.name}</div>
                      </button>
                      {confirmRemoveFmFreq === preset.freq ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmRemoveFmFreq(null);
                              onRemoveFmPreset(preset.freq);
                            }}
                            className="min-h-[28px] px-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Удалить
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveFmFreq(null)}
                            className="min-h-[28px] px-2 rounded-md bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-[11px] font-medium cursor-pointer"
                          >
                            Нет
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveFmFreq(preset.freq)}
                          aria-label="Удалить станцию"
                          className="p-1.5 opacity-60 hover:opacity-100 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  Сохранённых станций нет
                </div>
              )}
            </div>
          ) : !currentTrack ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 py-6 text-center">
              <div className="w-24 h-24 rounded-full bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-400">
                <Disc3 className="w-10 h-10" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-zinc-900 dark:text-zinc-100">
                  {activeSource === 'bluetooth'
                    ? 'Нет активного BT A2DP потока'
                    : 'Локальные аудиофайлы не выбраны'}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-sm">
                  {activeSource === 'bluetooth'
                    ? 'Подключите телефон по Bluetooth или выберите локальные / USB аудиофайлы.'
                    : 'Выберите файлы MP3 / FLAC / WAV / M4A из памяти головного устройства или USB-накопителя.'}
                </p>
              </div>
              {activeSource !== 'bluetooth' && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
                >
                  <FolderOpen className="w-4 h-4" />
                  Загрузить треки с устройства
                </button>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 py-2">
              <div
                className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-600 overflow-hidden"
                style={{ backgroundColor: currentTrack.coverTint }}
              >
                {externalArtwork ? (
                  <img
                    src={externalArtwork}
                    alt={currentTrack.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    <div className="absolute inset-0 dot-matrix-bg text-white/25" />
                    <div
                      className={`relative w-24 h-24 rounded-full bg-zinc-950/90 border border-white/20 flex items-center justify-center text-white ${
                        isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
                      }`}
                    >
                      <Disc3 className="w-10 h-10" />
                    </div>
                  </>
                )}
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

                <div className="space-y-1">
                  <ThinProgressBar
                    value={elapsedSec}
                    max={currentTrack.durationSec}
                    onChange={onSeek}
                    disabled={currentTrack.durationSec <= 0}
                    showThumb
                    ariaLabel="Перемотка трека"
                  />
                  <div className="flex items-center justify-between font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{formatTime(elapsedSec)}</span>
                    <span>Громкость {effectiveVolume}%</span>
                    <span>
                      {currentTrack.durationSec > 0 ? formatTime(currentTrack.durationSec) : '—:—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Transport Bar */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-700">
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
              disabled={!currentTrack}
              onClick={() => currentTrack && onToggleLike(currentTrack.id)}
              aria-label="Избранное"
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-35 ${
                isLiked ? 'text-[var(--accent-color)]' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              disabled={!canSkipTracks || activeSource === 'fm'}
              onClick={onPrev}
              aria-label="Назад"
              className="min-w-[52px] min-h-[52px] rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 cursor-pointer"
            >
              <SkipBack className="w-6 h-6" />
            </button>

            <button
              type="button"
              disabled={!canTogglePlayback}
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Пауза' : 'Пуск'}
              className="w-14 h-14 rounded-full flex items-center justify-center disabled:opacity-35 cursor-pointer shrink-0"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
            </button>

            <button
              type="button"
              disabled={!canSkipTracks || activeSource === 'fm'}
              onClick={onNext}
              aria-label="Далее"
              className="min-w-[52px] min-h-[52px] rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 cursor-pointer"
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
        <section className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <SegmentedSwitch<'queue' | 'dsp'>
            value={rightTab}
            options={[
              {
                value: 'queue',
                label: `Треки (${tracks.length})`,
                icon: <ListMusic className="w-4 h-4" />,
              },
              {
                value: 'dsp',
                label: 'DSP Эквалайзер',
                icon: <SlidersHorizontal className="w-4 h-4" />,
              },
            ]}
            onChange={setRightTab}
            size="sm"
            className="self-start"
            ariaLabel="Раздел мультимедиа"
          />

          {rightTab === 'queue' ? (
            tracks.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 py-8">
                <ListMusic className="w-8 h-8 opacity-40" />
                <span>Список воспроизведения пуст</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[38px] px-4 rounded-xl bg-zinc-100 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 font-medium cursor-pointer"
                >
                  Добавить файлы
                </button>
              </div>
            ) : (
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
                          : 'bg-zinc-50 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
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
                            {item.artist}
                          </div>
                        </div>
                      </div>

                      <span className="font-mono-tabular text-xs shrink-0 opacity-80">
                        {item.durationSec > 0 ? formatTime(item.durationSec) : '—:—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              {/* Presets */}
              <SegmentedSwitch<EqPreset>
                value={audioSettings.eqPreset}
                options={[
                  { value: 'flat', label: 'Ровный' },
                  { value: 'bass', label: 'Бас' },
                  { value: 'vocal', label: 'Вокал' },
                  { value: 'stage', label: 'Сцена' },
                ]}
                onChange={(preset) => {
                  if (preset !== 'custom') applyPreset(preset);
                }}
                size="sm"
                fullWidth
                ariaLabel="Пресеты эквалайзера"
              />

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
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-700 space-y-3">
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
                        : 'bg-zinc-100 dark:bg-[#333742] text-zinc-600 dark:text-zinc-400'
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
