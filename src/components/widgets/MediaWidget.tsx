import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  AudioLines,
  BarChart3,
  Bluetooth,
  BookmarkPlus,
  Disc3,
  FolderOpen,
  Grip,
  HardDrive,
  Heart,
  ListMusic,
  Minimize2,
  Minus,
  Music2,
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
  Usb,
} from 'lucide-react';
import { EQ_FREQ_LABELS, EQ_PRESET_BANDS } from '../../data/defaults';
import { useAudioProgress, type FmPreset } from '../../hooks/useAudioEngine';
import type {
  ActiveMediaAppInfo,
  ExternalMediaSessionState,
  NativeModuleStates,
} from '../../types/nativeBridge';
import type { AudioSettings, EqPreset, MediaSource, MediaTrack, WidgetSize } from '../../types/launcher';
import { t, tp, useLang } from '../../utils/i18n';
import { getNativeBridge, parseBridgePayload } from '../../utils/nativeBridge';
import { useTimedConfirm } from '../../hooks/useTimedConfirm';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { SegmentedSwitch } from '../SegmentedSwitch';
import { ThinProgressBar } from '../ThinProgressBar';
import { ToggleSlider } from '../ToggleSlider';
import { ToggleSwitch } from '../ToggleSwitch';
import {
  loadVisualizerMode,
  saveVisualizerMode,
  type VisualizerMode,
} from '../../utils/visualizerMode';
import { WidgetSizeButton } from './WidgetSizeButton';

const MediaSpectrumCanvas = lazy(() =>
  import('./MediaSpectrumCanvas').then((m) => ({ default: m.MediaSpectrumCanvas })),
);

interface MediaWidgetProps {
  size: WidgetSize;
  tracks: MediaTrack[];
  track: MediaTrack | null;
  isPlaying: boolean;
  elapsedSec?: number;
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  externalMedia?: ExternalMediaSessionState | null;
  usingExternalMedia?: boolean;
  activeSource: MediaSource;
  fmFrequency: string;
  fmPresets: FmPreset[];
  audioSettings: AudioSettings;
  isLiked: boolean;
  reduceMotion: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleLike: () => void;
  onSourceChange: (src: MediaSource) => void;
  onSelectTrack: (idx: number) => void;
  onAddAudioFiles: (files: FileList, source: MediaSource) => void;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
  readSpectrum?: (target: Uint8Array<ArrayBuffer>) => boolean;
  readWaveform?: (target: Uint8Array<ArrayBuffer>) => boolean;
  isStandaloneFullScreen?: boolean;
  shuffle?: boolean;
  repeat?: boolean;
  onToggleShuffle?: () => void;
  onToggleRepeat?: () => void;
  onFmChange?: (freq: string) => void;
  onSaveFmPreset?: (name: string) => void;
  onRemoveFmPreset?: (freq: string) => void;
  onOpenFullMedia: () => void;
  onCycleSize: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatCompactTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getSourceLabel(src: MediaSource): string {
  switch (src) {
    case 'local':
      return t('Локально');
    case 'bluetooth':
      return 'BT Audio';
    case 'fm':
      return t('FM Радио');
    case 'usb':
      return 'USB';
  }
}

const SOURCE_ICONS: Record<MediaSource, React.ComponentType<{ className?: string }>> = {
  local: HardDrive,
  bluetooth: Bluetooth,
  fm: Radio,
  usb: Usb,
};

function getSourceAppInfo(
  src: MediaSource,
): { name: string; Icon: React.ComponentType<{ className?: string }> } {
  switch (src) {
    case 'local':
      return { name: t('MoonDrive Аудиоплеер'), Icon: Music2 };
    case 'bluetooth':
      return { name: 'Bluetooth Audio', Icon: Bluetooth };
    case 'fm':
      return { name: t('FM Радио ГУ'), Icon: Radio };
    case 'usb':
      return { name: t('USB Медиаплеер'), Icon: Usb };
  }
}

function readNativeMediaApp(): ActiveMediaAppInfo | null {
  try {
    const bridge = getNativeBridge();
    const raw = bridge?.getActiveMediaApp?.();
    if (!raw) return null;
    if (typeof raw === 'string') {
      const parsed = parseBridgePayload<ActiveMediaAppInfo>(raw);
      if (parsed) {
        return parsed.name || parsed.packageName || parsed.iconDataUrl ? parsed : null;
      }
      return raw.trim() ? { name: raw.trim() } : null;
    }
    return raw.name || raw.packageName || raw.iconDataUrl ? raw : null;
  } catch {
    return null;
  }
}

const CompactMediaProgress: React.FC<{
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  fallbackSec?: number;
  isFm: boolean;
  hasTrack: boolean;
  durationSec: number;
  fmPresetCount: number;
  onSeek: (sec: number) => void;
}> = React.memo(({
  getElapsedSec,
  subscribeElapsed,
  fallbackSec = 0,
  isFm,
  hasTrack,
  durationSec,
  fmPresetCount,
  onSeek,
}) => {
  useLang();
  const elapsedSec = useAudioProgress(getElapsedSec, subscribeElapsed, fallbackSec);
  const remainingSec = durationSec > 0 ? Math.max(0, durationSec - elapsedSec) : 0;

  return (
    <div className="shrink-0">
      <div className="flex items-center justify-between font-mono-tabular text-[11px] leading-none text-zinc-600 dark:text-zinc-400">
        <span>{isFm ? 'FM RDS' : hasTrack ? formatCompactTime(elapsedSec) : '0:00'}</span>
        <span>
          {isFm
            ? tp(fmPresetCount, ['{} станция', '{} станции', '{} станций'])
            : hasTrack && durationSec > 0
              ? `-${formatCompactTime(remainingSec)}`
              : '—:—'}
        </span>
      </div>
      <ThinProgressBar
        value={elapsedSec}
        max={durationSec}
        onChange={onSeek}
        disabled={isFm || !hasTrack || durationSec <= 0}
        showThumb
        tone="mono"
        ariaLabel={t('Позиция трека')}
      />
    </div>
  );
});

const MediaTrackProgress: React.FC<{
  variant: 'stage' | 'fullscreen';
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  fallbackSec?: number;
  isFm?: boolean;
  hasTrack: boolean;
  durationSec: number;
  fmPresetCount?: number;
  onSeek: (sec: number) => void;
}> = React.memo(({
  variant,
  getElapsedSec,
  subscribeElapsed,
  fallbackSec = 0,
  isFm = false,
  hasTrack,
  durationSec,
  fmPresetCount = 0,
  onSeek,
}) => {
  useLang();
  const elapsedSec = useAudioProgress(getElapsedSec, subscribeElapsed, fallbackSec);

  if (variant === 'fullscreen') {
    return (
      <div className="flex-1 min-w-0 flex items-center gap-3">
        <span className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
          {isFm ? 'FM RDS' : hasTrack ? formatTime(elapsedSec) : '00:00'}
        </span>
        <ThinProgressBar
          value={elapsedSec}
          max={durationSec}
          onChange={onSeek}
          disabled={isFm || !hasTrack || durationSec <= 0}
          showThumb
          ariaLabel={t('Позиция трека')}
        />
        <span className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
          {isFm
            ? t('{} ст.', fmPresetCount)
            : durationSec > 0
              ? formatTime(durationSec)
              : '—:—'}
        </span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md space-y-0.5 shrink-0">
      <ThinProgressBar
        value={elapsedSec}
        max={durationSec}
        onChange={onSeek}
        disabled={durationSec <= 0}
        showThumb
        ariaLabel={t('Позиция трека')}
      />
      <div className="flex items-center justify-between font-mono-tabular text-xs text-zinc-600 dark:text-zinc-400">
        <span>{formatTime(elapsedSec)}</span>
        <span>{durationSec > 0 ? formatTime(durationSec) : '—:—'}</span>
      </div>
    </div>
  );
});

export const MediaWidget = React.memo<MediaWidgetProps>(({
  size,
  tracks,
  track,
  isPlaying,
  elapsedSec = 0,
  getElapsedSec,
  subscribeElapsed,
  externalMedia = null,
  usingExternalMedia = false,
  activeSource,
  fmFrequency,
  fmPresets,
  audioSettings,
  isLiked,
  reduceMotion,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleLike,
  onSourceChange,
  onSelectTrack,
  onAddAudioFiles,
  onAudioChange,
  readSpectrum,
  readWaveform,
  isStandaloneFullScreen = false,
  shuffle = false,
  repeat = false,
  onToggleShuffle,
  onToggleRepeat,
  onFmChange,
  onSaveFmPreset,
  onRemoveFmPreset,
  onOpenFullMedia,
  onCycleSize,
}) => {
  const lang = useLang();
  const { modalHostEl } = useLauncherOverlay();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [manualRightView, setManualRightView] = useState<'list' | 'visual' | 'dsp' | null>(null);
  const [isVisualizerFullscreen, setIsVisualizerFullscreen] = useState<boolean>(false);
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>(() => loadVisualizerMode());
  const [confirmRemoveFmFreq, setConfirmRemoveFmFreq] = useTimedConfirm<string>();
  const [artworkError, setArtworkError] = useState<boolean>(false);
  const prevTracksLenRef = useRef<number>(tracks.length);

  const handleVisualizerModeChange = (nextMode: VisualizerMode) => {
    setVisualizerMode(nextMode);
    saveVisualizerMode(nextMode);
  };

  useEffect(() => {
    if (!isVisualizerFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsVisualizerFullscreen(false);
      }
    };
    const onHome = () => setIsVisualizerFullscreen(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('moondrive:launcher', onHome);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('moondrive:launcher', onHome);
    };
  }, [isVisualizerFullscreen]);

  useEffect(() => {
    if (prevTracksLenRef.current === 0 && tracks.length > 0) {
      setManualRightView(null);
    }
    prevTracksLenRef.current = tracks.length;
  }, [tracks.length]);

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

  const durationSec = track?.durationSec ?? 0;
  const ActiveSourceIcon = SOURCE_ICONS[activeSource];

  const hasListContent =
    activeSource === 'fm' ? fmPresets.length > 0 : tracks.length > 0;
  const rightView: 'list' | 'visual' | 'dsp' =
    manualRightView ?? (hasListContent ? 'list' : 'visual');

  const canControlNative = useMemo(
    () =>
      typeof getNativeBridge()?.mediaControl === 'function' &&
      activeSource !== 'fm' &&
      (tracks.length === 0 || activeSource === 'bluetooth'),
    [activeSource, tracks.length],
  );
  const canSkipTracks = tracks.length > 0 || usingExternalMedia || canControlNative;
  const canTogglePlayback = Boolean(track) || activeSource === 'fm' || usingExternalMedia || canControlNative;
  const externalArtwork = track?.coverArtUrl || (usingExternalMedia ? externalMedia?.artworkDataUrl : undefined);
  useEffect(() => {
    setArtworkError(false);
  }, [externalArtwork]);
  const showArtwork = Boolean(externalArtwork && !artworkError);
  const bgSpectrumPlaying = isPlaying && !isVisualizerFullscreen;

  const nativeMediaApp = useMemo<ActiveMediaAppInfo | null>(() => {
    if (usingExternalMedia && externalMedia) {
      return {
        name: externalMedia.appName || externalMedia.packageName,
        packageName: externalMedia.packageName,
        iconDataUrl: externalMedia.iconDataUrl,
      };
    }
    return readNativeMediaApp();
  }, [
    usingExternalMedia,
    externalMedia?.appName,
    externalMedia?.packageName,
    externalMedia?.iconDataUrl,
    activeSource,
  ]);

  const fmStatusText = useMemo(() => {
    if (activeSource !== 'fm' || size === 'compact') return null;
    const bridge = getNativeBridge();
    const fmState = parseBridgePayload<NativeModuleStates>(bridge?.getModuleStates?.())?.fm;
    return fmState?.connected
      ? t('Тюнер ГУ подключен')
      : bridge?.setFmFrequency || fmState?.available
        ? t('FM-модуль доступен (ожидание тюнера)')
        : t('Ожидание FM-тюнера ГУ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSource, size, lang]);

  const fallbackApp = getSourceAppInfo(activeSource);
  const SourceAppIcon = fallbackApp.Icon;
  const audioAppTitle = t('Источник звука: {}', nativeMediaApp?.name || fallbackApp.name);

  const handleOpenSourceApp = () => {
    const bridge = getNativeBridge();
    if (nativeMediaApp?.packageName && bridge?.openMediaApp) {
      bridge.openMediaApp(nativeMediaApp.packageName);
    } else {
      onOpenFullMedia();
    }
  };

  const renderCompactPlayer = () => {
    const isFm = activeSource === 'fm';

    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-1">
        {/* Top Row: Circular Artwork + Track Title / Artist + Resize */}
        <div className="flex items-start justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpenFullMedia}
              aria-label={t('Открыть полноэкранный плеер')}
              className="relative w-10 h-10 rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-600 overflow-hidden cursor-pointer bg-zinc-900"
            >
              {showArtwork ? (
                <img
                  src={externalArtwork}
                  alt={track?.title || t('Обложка')}
                  onError={() => setArtworkError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  <div className="absolute inset-0 dot-matrix-bg text-white/20" />
                  {isFm ? (
                    <Radio className="relative w-5 h-5 text-white" />
                  ) : (
                    <div
                      className={`relative w-7 h-7 rounded-full bg-zinc-950/85 border border-white/20 flex items-center justify-center text-white ${
                        isPlaying && track && !reduceMotion ? 'vinyl-spinning' : ''
                      }`}
                    >
                      <Disc3 className="w-3.5 h-3.5" />
                    </div>
                  )}
                </>
              )}
            </button>

            <div className="min-w-0 flex-1">
              {isFm ? (
                <>
                  <h3 className="font-display text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {t('FM {} МГц', fmFrequency)}
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                    {t('FM Радио ГУ')}
                  </p>
                </>
              ) : track ? (
                <>
                  <h3
                    onClick={onOpenFullMedia}
                    className="font-display text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 truncate cursor-pointer hover:underline"
                  >
                    {track.title}
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                    {track.artist}
                  </p>
                </>
              ) : (
                <>
                  <h3 className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {activeSource === 'bluetooth' ? t('Нет BT Audio потока') : t('Треки не выбраны')}
                  </h3>
                  {activeSource !== 'bluetooth' ? (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-bold text-[var(--accent-color)] hover:underline cursor-pointer truncate block max-w-full"
                    >
                      {t('Выбрать аудиофайлы')}
                    </button>
                  ) : (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                      {t('Подключите устройство')}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>

        {/* Middle Row: Elapsed / Remaining Time + Slim Thumb Progress Bar */}
        <CompactMediaProgress
          getElapsedSec={getElapsedSec}
          subscribeElapsed={subscribeElapsed}
          fallbackSec={elapsedSec}
          isFm={isFm}
          hasTrack={Boolean(track)}
          durationSec={durationSec}
          fmPresetCount={fmPresets.length}
          onSeek={onSeek}
        />

        {/* Bottom Row: [empty left] | Prev · Play/Pause · Next | [Source App Icon] */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="w-9 h-9 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              disabled={!canSkipTracks || isFm}
              onClick={onPrev}
              aria-label={t('Предыдущий трек')}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 car-transition cursor-pointer"
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              disabled={!canTogglePlayback}
              onClick={onTogglePlay}
              aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
              className="w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-35 car-transition cursor-pointer shrink-0"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              disabled={!canSkipTracks || isFm}
              onClick={onNext}
              aria-label={t('Следующий трек')}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 car-transition cursor-pointer"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenSourceApp}
            title={audioAppTitle}
            aria-label={audioAppTitle}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer shrink-0 overflow-hidden"
          >
            {nativeMediaApp?.iconDataUrl ? (
              <img
                src={nativeMediaApp.iconDataUrl}
                alt={nativeMediaApp.name || t('Аудиоприложение')}
                className="w-5.5 h-5.5 rounded-md object-contain"
              />
            ) : (
              <SourceAppIcon className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderTopLeftCornerActions = () => (
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={handleOpenSourceApp}
        title={audioAppTitle}
        aria-label={audioAppTitle}
        className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 car-transition cursor-pointer shrink-0 overflow-hidden"
      >
        {nativeMediaApp?.iconDataUrl ? (
          <img
            src={nativeMediaApp.iconDataUrl}
            alt={nativeMediaApp.name || t('Аудиоприложение')}
            className="w-6 h-6 rounded-md object-contain"
          />
        ) : (
          <SourceAppIcon className="w-5.5 h-5.5" />
        )}
      </button>

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        title={t('Выбрать аудиофайлы')}
        aria-label={t('Выбрать аудиофайлы')}
        className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 car-transition cursor-pointer shrink-0"
      >
        <FolderOpen className="w-5.5 h-5.5" />
      </button>
    </div>
  );

  const renderFavoriteButton = () => (
    <button
      type="button"
      disabled={!track || activeSource === 'fm'}
      onClick={onToggleLike}
      aria-label={t('В избранное')}
      title={t('В избранное')}
      className={`w-11 h-11 rounded-xl border flex items-center justify-center car-transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0 ${
        isLiked && track && activeSource !== 'fm'
          ? 'text-[var(--accent-color)] bg-zinc-100 dark:bg-[#333742] border-zinc-200/80 dark:border-zinc-700'
          : 'text-zinc-600 dark:text-zinc-300 bg-zinc-100/80 dark:bg-[#333742]/80 border-zinc-200/70 dark:border-zinc-700/80 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
      }`}
    >
      <Heart className={`w-6 h-6 ${isLiked && track && activeSource !== 'fm' ? 'fill-current' : ''}`} />
    </button>
  );

  const renderTransportControls = (compactWidth = false) => (
    <div
      className={`flex items-center justify-center gap-2 sm:gap-3 shrink-0 pt-1 ${
        compactWidth ? 'w-full max-w-sm mx-auto' : 'w-full'
      }`}
    >
      {size === 'full' && onToggleShuffle && (
        <button
          type="button"
          onClick={onToggleShuffle}
          aria-label={t('Перемешать')}
          title={t('Перемешать')}
          className={`w-11 h-11 rounded-xl flex items-center justify-center car-transition cursor-pointer shrink-0 ${
            shuffle
              ? 'text-[var(--accent-color)] bg-zinc-100 dark:bg-[#333742]'
              : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-700'
          }`}
        >
          <Shuffle className="w-5 h-5" />
        </button>
      )}

      <button
        type="button"
        disabled={!canSkipTracks || activeSource === 'fm'}
        onClick={onPrev}
        aria-label={t('Предыдущий трек')}
        className="w-12 h-12 rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 car-transition cursor-pointer shrink-0"
      >
        <SkipBack className="w-6 h-6 fill-current" />
      </button>

      <button
        type="button"
        disabled={!canTogglePlayback}
        onClick={onTogglePlay}
        aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
        className="w-14 h-14 rounded-full flex items-center justify-center disabled:opacity-35 car-transition cursor-pointer shrink-0"
        style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
      >
        {isPlaying ? (
          <Pause className="w-6 h-6 fill-current" />
        ) : (
          <Play className="w-6 h-6 fill-current ml-0.5" />
        )}
      </button>

      <button
        type="button"
        disabled={!canSkipTracks || activeSource === 'fm'}
        onClick={onNext}
        aria-label={t('Следующий трек')}
        className="w-12 h-12 rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 car-transition cursor-pointer shrink-0"
      >
        <SkipForward className="w-6 h-6 fill-current" />
      </button>

      {size === 'full' && onToggleRepeat && (
        <button
          type="button"
          onClick={onToggleRepeat}
          aria-label={t('Повтор')}
          title={t('Повтор')}
          className={`w-11 h-11 rounded-xl flex items-center justify-center car-transition cursor-pointer shrink-0 ${
            repeat
              ? 'text-[var(--accent-color)] bg-zinc-100 dark:bg-[#333742]'
              : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-700'
          }`}
        >
          <Repeat className="w-5 h-5" />
        </button>
      )}
    </div>
  );

  const renderSourceSwitcher = (maxWidthClass = 'w-full') => (
    <SegmentedSwitch<MediaSource>
      value={activeSource}
      options={(['local', 'bluetooth', 'fm', 'usb'] as MediaSource[]).map((src) => {
        const Icon = SOURCE_ICONS[src];
        const srcLabel = getSourceLabel(src);
        return {
          value: src,
          label: '',
          icon: <Icon className="w-4 h-4" />,
          title: srcLabel,
          ariaLabel: srcLabel,
        };
      })}
      onChange={onSourceChange}
      size="sm"
      fullWidth
      className={`shrink-0 ${maxWidthClass}`}
      ariaLabel={t('Источник аудио')}
    />
  );

  const renderPlayerStage = (isFullLeft: boolean) => {
    if (activeSource === 'fm') {
      return (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 text-center">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-zinc-900 dark:bg-zinc-700 text-white flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="text-left">
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {t('FM {} МГц', fmFrequency)}
              </div>
              {fmStatusText && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {fmStatusText}
                </div>
              )}
            </div>
          </div>

          {isFullLeft && onFmChange && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const n = Math.max(87.5, Math.round((parseFloat(fmFrequency || '101.5') - 0.1) * 10) / 10);
                  onFmChange(n.toFixed(1));
                }}
                aria-label={t('Частота ниже')}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
                0.1
              </button>
              {onSaveFmPreset && (
                <button
                  type="button"
                  onClick={() => onSaveFmPreset(`FM ${fmFrequency}`)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {t('Сохранить станцию')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const n = Math.min(108.0, Math.round((parseFloat(fmFrequency || '101.5') + 0.1) * 10) / 10);
                  onFmChange(n.toFixed(1));
                }}
                aria-label={t('Частота выше')}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                0.1
              </button>
            </div>
          )}

          <Suspense fallback={null}>
            <MediaSpectrumCanvas
              variant="strip"
              isPlaying={bgSpectrumPlaying}
              reduceMotion={reduceMotion}
              readSpectrum={readSpectrum}
              activeSource={activeSource}
              usingExternalMedia={usingExternalMedia}
              hasTrack={Boolean(track)}
              fmFrequency={fmFrequency}
              onCanvasClick={() => setIsVisualizerFullscreen(true)}
              className={isFullLeft ? 'h-12 w-full max-w-sm' : 'h-9 w-full max-w-[240px]'}
            />
          </Suspense>

          {!isFullLeft && size !== 'compact' && fmPresets.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 w-full max-w-md">
              {fmPresets.map((p) => (
                <div
                  key={p.freq}
                  className="p-2 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-center"
                >
                  <div className="font-mono-tabular text-xs font-semibold">{p.freq}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{p.name}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (!track) {
      return (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2.5 text-center px-2">
          {size !== 'compact' && (
              <div
                className={`${
                  isFullLeft ? 'w-16 h-16' : 'w-12 h-12'
                } rounded-full bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-500 dark:text-zinc-400`}
              >
                <Disc3 className={isFullLeft ? 'w-8 h-8' : 'w-6 h-6'} />
              </div>
            )}
          <div className="space-y-0.5">
            <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {activeSource === 'bluetooth' ? t('Нет BT Audio потока') : t('Треки не выбраны')}
            </div>
            {size !== 'compact' && (
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {activeSource === 'bluetooth'
                  ? t('Подключите устройство в разделе Связь')
                  : t('Выберите аудиофайлы с памяти ГУ или USB')}
              </div>
            )}
          </div>
          {activeSource !== 'bluetooth' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[36px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {t('Выбрать файлы')}
            </button>
          )}
        </div>
      );
    }

    if (size === 'compact') {
      return (
        <div className="flex items-center gap-3 min-h-0 flex-1">
          <button
            type="button"
            onClick={onOpenFullMedia}
            aria-label={t('Открыть полноэкранный плеер')}
            className="relative w-12 h-12 rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-600 overflow-hidden cursor-pointer bg-zinc-900"
          >
            {showArtwork ? (
              <img
                src={externalArtwork}
                alt={track.title}
                onError={() => setArtworkError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <>
                <div className="absolute inset-0 dot-matrix-bg text-white/20" />
                <div
                  className={`relative w-7 h-7 rounded-full bg-zinc-950/85 border border-white/20 flex items-center justify-center text-white ${
                    isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
                  }`}
                >
                  <Disc3 className="w-3.5 h-3.5" />
                </div>
              </>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <h3 className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {track.title}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">{track.artist}</p>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 px-1 overflow-hidden text-center">
        <button
          type="button"
          onClick={() => setIsVisualizerFullscreen(true)}
          aria-label={t('Открыть визуализатор спектра на весь экран')}
          title={t('Нажмите для полноэкранного визуализатора')}
          className={`relative ${
            isFullLeft ? 'w-28 h-28 lg:w-36 lg:h-36 xl:w-40 xl:h-40' : 'w-28 h-28 xl:w-32 xl:h-32'
          } shrink-0 flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent-color)]`}
        >
          <Suspense fallback={null}>
            <MediaSpectrumCanvas
              variant="radial"
              isPlaying={bgSpectrumPlaying}
              reduceMotion={reduceMotion}
              readSpectrum={readSpectrum}
              activeSource={activeSource}
              usingExternalMedia={usingExternalMedia}
              hasTrack={Boolean(track)}
              fmFrequency={fmFrequency}
              className="absolute inset-0"
            />
          </Suspense>
          <div
            className={`relative ${
              isFullLeft ? 'w-18 h-18 lg:w-22 lg:h-22 xl:w-24 xl:h-24' : 'w-18 h-18 xl:w-20 xl:h-20'
            } rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-600 overflow-hidden bg-zinc-900`}
          >
            {showArtwork ? (
              <img
                src={externalArtwork}
                alt={track.title}
                onError={() => setArtworkError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <>
                <div className="absolute inset-0 dot-matrix-bg text-white/20" />
                <div
                  className={`relative ${
                    isFullLeft ? 'w-9 h-9 lg:w-11 lg:h-11 xl:w-12 xl:h-12' : 'w-9 h-9 xl:w-10 xl:h-10'
                  } rounded-full bg-zinc-950/85 border border-white/20 flex items-center justify-center text-white ${
                    isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
                  }`}
                >
                  <Disc3 className={isFullLeft ? 'w-5 h-5 xl:w-6 xl:h-6' : 'w-4.5 h-4.5'} />
                </div>
              </>
            )}
          </div>
        </button>

        <div className="w-full max-w-md space-y-0.5 min-w-0 shrink-0">
          <h3
            onClick={!isFullLeft ? onOpenFullMedia : undefined}
            className={`font-display font-bold ${
              isFullLeft
                ? 'text-lg sm:text-xl'
                : 'text-base sm:text-lg cursor-pointer hover:underline'
            } text-zinc-900 dark:text-zinc-100 truncate`}
          >
            {track.title}
          </h3>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 truncate">
            {track.artist} · {track.album}
          </p>
        </div>

        <MediaTrackProgress
          variant="stage"
          getElapsedSec={getElapsedSec}
          subscribeElapsed={subscribeElapsed}
          fallbackSec={elapsedSec}
          hasTrack={Boolean(track)}
          durationSec={durationSec}
          onSeek={onSeek}
        />
      </div>
    );
  };

  return (
    <section
      className={`bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl flex flex-col justify-between gap-1 h-full min-h-0 overflow-hidden ${
        size === 'full' ? 'p-3 sm:p-4' : size === 'compact' ? 'p-2.5' : 'p-3'
      }`}
    >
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

      {/* Header row (column: top-left source/files, top-right favorite + resize; full renders inside left player column) */}
      {size === 'column' ? (
        <div className="flex items-center justify-between gap-2 shrink-0">
          {renderTopLeftCornerActions()}

          <div className="flex items-center gap-1.5 shrink-0">
            {renderFavoriteButton()}
            <WidgetSizeButton size={size} onCycle={onCycleSize} />
          </div>
        </div>
      ) : null}

      {size === 'full' ? (
        /* FULL (6/6): Left column = Top Corner Actions + Player + Transport + Source Bar | Divider | Right column = Playlist / Visualizer / DSP */
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-0">
          {/* Left: Top Corners + Player + Controls + Source Switcher */}
          <div className="flex flex-col justify-between gap-2 min-h-0 h-full md:pr-6">
            <div className="flex items-center justify-between gap-2 shrink-0">
              {renderTopLeftCornerActions()}
              {renderFavoriteButton()}
            </div>

            {renderPlayerStage(true)}

            <div className="flex flex-col gap-1.5 shrink-0">
              {renderTransportControls(true)}
              {renderSourceSwitcher('w-full max-w-sm mx-auto')}
            </div>
          </div>

          {/* Right: Size control + Список / Визуал / DSP */}
          <div className="min-h-0 h-full flex flex-col gap-3 border-t md:border-t-0 md:border-l border-zinc-200 dark:border-zinc-700 pt-3 md:pt-0 md:pl-6">
            <div className="flex items-center justify-end gap-1 shrink-0">
              {isStandaloneFullScreen ? (
                <button
                  type="button"
                  onClick={onCycleSize}
                  className="h-8 px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t('На главную')}
                </button>
              ) : (
                <WidgetSizeButton size={size} onCycle={onCycleSize} />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400 truncate">
                  {rightView === 'visual'
                    ? t('Визуализация')
                    : rightView === 'dsp'
                      ? t('DSP / Эквалайзер')
                      : activeSource === 'fm'
                        ? t('Станции ({})', fmPresets.length)
                        : t('Треки ({})', tracks.length)}
                </span>
                {rightView === 'list' && activeSource !== 'bluetooth' && activeSource !== 'fm' && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-medium text-[var(--accent-color)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {t('Добавить')}
                  </button>
                )}
              </div>

              {/* Switcher: Список | Визуал | DSP */}
              <SegmentedSwitch<'list' | 'visual' | 'dsp'>
                value={rightView}
                options={[
                  { value: 'list', label: t('Список'), icon: <ListMusic className="w-3.5 h-3.5" /> },
                  { value: 'visual', label: t('Визуал'), icon: <AudioLines className="w-3.5 h-3.5" /> },
                  { value: 'dsp', label: 'DSP', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
                ]}
                onChange={setManualRightView}
                size="xs"
                className="shrink-0"
                ariaLabel={t('Режим правой панели плеера')}
              />
            </div>

            {rightView === 'visual' ? (
              <Suspense fallback={<div className="flex-1 min-h-0" />}>
                <MediaSpectrumCanvas
                  variant="panel"
                  isPlaying={bgSpectrumPlaying}
                  reduceMotion={reduceMotion}
                  readSpectrum={readSpectrum}
                  readWaveform={readWaveform}
                  activeSource={activeSource}
                  usingExternalMedia={usingExternalMedia}
                  hasTrack={Boolean(track)}
                  fmFrequency={fmFrequency}
                  mode={visualizerMode}
                  onModeChange={handleVisualizerModeChange}
                  onCanvasClick={() => setIsVisualizerFullscreen(true)}
                />
              </Suspense>
            ) : rightView === 'dsp' ? (
              <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-y-auto car-scroll pr-1">
                <SegmentedSwitch<EqPreset>
                  value={audioSettings.eqPreset}
                  options={[
                    { value: 'flat', label: t('Ровный') },
                    { value: 'bass', label: t('Бас') },
                    { value: 'vocal', label: t('Вокал') },
                    { value: 'stage', label: t('Сцена') },
                  ]}
                  onChange={(preset) => {
                    if (preset !== 'custom') applyPreset(preset);
                  }}
                  size="sm"
                  fullWidth
                  ariaLabel={t('Пресеты эквалайзера')}
                />

                <div className="space-y-2">
                  {EQ_FREQ_LABELS.map((freq, idx) => (
                    <div key={freq} className="flex items-center gap-2.5">
                      <span className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400 w-14 shrink-0">
                        {t(freq)}
                      </span>
                      <ToggleSlider
                        min={-12}
                        max={12}
                        value={audioSettings.eqBands[idx]}
                        onChange={(next) => updateBand(idx, next)}
                        ariaLabel={t('Эквалайзер {}', t(freq))}
                        size="sm"
                        className="flex-1"
                      />
                      <span className="font-mono-tabular text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 w-8 text-right">
                        {audioSettings.eqBands[idx] > 0
                          ? `+${audioSettings.eqBands[idx]}`
                          : audioSettings.eqBands[idx]}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">
                      {t('Баланс (Л / П)')}
                    </span>
                    <ToggleSlider
                      min={-10}
                      max={10}
                      value={audioSettings.balanceX}
                      onChange={(next) => onAudioChange({ balanceX: next })}
                      ariaLabel={t('Баланс левый правый')}
                      size="sm"
                      className="flex-1 max-w-[160px]"
                    />
                    <span className="font-mono-tabular text-xs w-7 text-right">
                      {audioSettings.balanceX}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-zinc-700 dark:text-zinc-300">
                      {t('Компенсация громкости от скорости')}
                    </span>
                    <ToggleSwitch
                      checked={audioSettings.speedVolumeComp}
                      onChange={(next) => onAudioChange({ speedVolumeComp: next })}
                      ariaLabel={t('Компенсация громкости от скорости')}
                      size="sm"
                    />
                  </div>
                </div>
              </div>
            ) : activeSource === 'fm' ? (
              fmPresets.length > 0 ? (
                <div className="flex-1 min-h-0 overflow-y-auto car-scroll space-y-2 pr-1">
                  {fmPresets.map((p) => (
                    <div
                      key={p.freq}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                        fmFrequency === p.freq
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-zinc-50 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onFmChange?.(p.freq)}
                        className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <span className="text-sm font-semibold truncate">{p.name}</span>
                        <span className="font-mono-tabular text-xs shrink-0">{t('{} МГц', p.freq)}</span>
                      </button>
                      {onRemoveFmPreset &&
                        (confirmRemoveFmFreq === p.freq ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmRemoveFmFreq(null);
                                onRemoveFmPreset(p.freq);
                              }}
                              className="min-h-[30px] px-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {t('Удалить')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveFmFreq(null)}
                              className="min-h-[30px] px-2 rounded-lg bg-zinc-200/70 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-[11px] font-medium cursor-pointer"
                            >
                              {t('Нет')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveFmFreq(p.freq)}
                            aria-label={t('Удалить {}', p.name)}
                            className="w-8 h-8 rounded-lg flex items-center justify-center opacity-70 hover:opacity-100 hover:text-red-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <Radio className="w-7 h-7 opacity-40" />
                  <span>{t('Сохранённых FM станций нет')}</span>
                  {onSaveFmPreset ? (
                    <button
                      type="button"
                      onClick={() => onSaveFmPreset(`FM ${fmFrequency}`)}
                      className="min-h-[34px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      {t('Сохранить {} МГц', fmFrequency)}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenFullMedia}
                      className="min-h-[32px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium cursor-pointer"
                    >
                      {t('Открыть FM-тюнер')}
                    </button>
                  )}
                </div>
              )
            ) : tracks.length === 0 ? (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <ListMusic className="w-7 h-7 opacity-40" />
                <span>
                  {activeSource === 'bluetooth'
                    ? t('Список треков недоступен для BT Audio')
                    : t('Список воспроизведения пуст')}
                </span>
                {activeSource !== 'bluetooth' && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[32px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {t('Выбрать файлы')}
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto car-scroll pr-1">
                {tracks.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTrack(idx)}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer ${
                      track && item.id === track.id
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{item.title}</div>
                      <div className="text-xs opacity-70 truncate">{item.artist}</div>
                    </div>
                    <span className="font-mono-tabular text-xs shrink-0">
                      {item.durationSec > 0 ? formatTime(item.durationSec) : '—:—'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : size === 'compact' ? (
        /* COMPACT (1/6) */
        renderCompactPlayer()
      ) : (
        /* COLUMN (1/3) */
        <>
          {renderPlayerStage(false)}
          {renderTransportControls(false)}
          {renderSourceSwitcher('w-full')}
        </>
      )}

      {isVisualizerFullscreen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Полноэкранный визуализатор спектра звука')}
            className={`${
              modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
            } inset-0 z-[45] flex flex-col justify-between gap-3 sm:gap-4 bg-[#F4F5F7] dark:bg-[#21232A] text-[#1E2024] dark:text-[#F1F2F4] p-4 sm:p-6 select-none`}
          >
            {/* Top Bar: Track Identity + Mode Switcher + Exit Fullscreen */}
            <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-11 h-11 rounded-xl shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-700 overflow-hidden bg-zinc-900 text-white">
                  {externalArtwork ? (
                    <img
                      src={externalArtwork}
                      alt={track?.title || t('Обложка')}
                      className="w-full h-full object-cover"
                    />
                  ) : activeSource === 'fm' ? (
                    <Radio className="w-5 h-5" />
                  ) : (
                    <>
                      <div className="absolute inset-0 dot-matrix-bg text-white/20" />
                      <Disc3
                        className={`relative w-5 h-5 ${
                          isPlaying && track && !reduceMotion ? 'vinyl-spinning' : ''
                        }`}
                      />
                    </>
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold truncate">
                    {activeSource === 'fm'
                      ? t('FM {} МГц', fmFrequency)
                      : track
                        ? track.title
                        : getSourceLabel(activeSource)}
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                    {activeSource === 'fm'
                      ? t('FM Радио ГУ')
                      : track
                        ? `${track.artist}${track.album ? ` · ${track.album}` : ''}`
                        : t('Визуализация спектра звука')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <SegmentedSwitch<VisualizerMode>
                  value={visualizerMode}
                  options={[
                    { value: 'bars', label: t('Столбцы'), icon: <BarChart3 className="w-3.5 h-3.5" /> },
                    { value: 'matrix', label: t('Матрица'), icon: <Grip className="w-3.5 h-3.5" /> },
                    { value: 'wave', label: t('Волна'), icon: <AudioLines className="w-3.5 h-3.5" /> },
                  ]}
                  onChange={handleVisualizerModeChange}
                  size="sm"
                  ariaLabel={t('Режим визуализации спектра')}
                />
                <button
                  type="button"
                  onClick={() => setIsVisualizerFullscreen(false)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 car-transition cursor-pointer shrink-0"
                >
                  <Minimize2 className="w-4 h-4" />
                  <span>{t('Свернуть')}</span>
                </button>
              </div>
            </div>

            {/* Full-Viewport Interactive Canvas Visualizer (click Canvas to collapse) */}
            <div className="flex-1 min-h-0 flex flex-col">
              <Suspense fallback={<div className="flex-1 min-h-0" />}>
                <MediaSpectrumCanvas
                  variant="panel"
                  isFullscreen
                  hideToolbar
                  isPlaying={isPlaying}
                  reduceMotion={reduceMotion}
                  readSpectrum={readSpectrum}
                  readWaveform={readWaveform}
                  activeSource={activeSource}
                  usingExternalMedia={usingExternalMedia}
                  hasTrack={Boolean(track)}
                  fmFrequency={fmFrequency}
                  mode={visualizerMode}
                  onModeChange={handleVisualizerModeChange}
                  onCanvasClick={() => setIsVisualizerFullscreen(false)}
                />
              </Suspense>
            </div>

            {/* Bottom Strip: Progress + Transport Controls */}
            <div className="flex items-center justify-between gap-4 shrink-0 bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl px-4 py-2.5">
              <MediaTrackProgress
                variant="fullscreen"
                getElapsedSec={getElapsedSec}
                subscribeElapsed={subscribeElapsed}
                fallbackSec={elapsedSec}
                isFm={activeSource === 'fm'}
                hasTrack={Boolean(track)}
                durationSec={durationSec}
                fmPresetCount={fmPresets.length}
                onSeek={onSeek}
              />

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!canSkipTracks || activeSource === 'fm'}
                  onClick={onPrev}
                  aria-label={t('Предыдущий трек')}
                  className="w-12 h-12 rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 car-transition cursor-pointer"
                >
                  <SkipBack className="w-6 h-6 fill-current" />
                </button>
                <button
                  type="button"
                  disabled={!canTogglePlayback}
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
                  className="w-14 h-14 rounded-full flex items-center justify-center disabled:opacity-35 car-transition cursor-pointer shrink-0"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={!canSkipTracks || activeSource === 'fm'}
                  onClick={onNext}
                  aria-label={t('Следующий трек')}
                  className="w-12 h-12 rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-35 car-transition cursor-pointer"
                >
                  <SkipForward className="w-6 h-6 fill-current" />
                </button>
              </div>
            </div>
          </div>,
          modalHostEl ?? document.body,
        )}
    </section>
  );
});

