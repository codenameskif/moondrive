import { isNativeMusic } from '../../utils/nativeMusic';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CirclePlus,
  Disc3,
  FolderOpen,
  Heart,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type {
  AudioSettings,
  HomeWidgetStyle,
  MediaSource,
  MediaTrack,
  WidgetSize,
} from '../../types/launcher';
import type {
  ActiveMediaAppInfo,
  ExternalMediaHistoryItem,
  ExternalMediaSessionState,
  NativeModuleStates,
} from '../../types/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { getNativeBridge, parseBridgePayload } from '../../utils/nativeBridge';
import type { SpeedVolumeStatus } from '../../utils/speedVolume';
import {
  loadVisualizerMode,
  saveVisualizerMode,
  type VisualizerMode,
} from '../../utils/visualizerMode';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { MediaSpectrumCanvas } from './MediaSpectrumCanvas';
import { WidgetSizeButton } from './WidgetSizeButton';
import { MediaCoverBackdrop } from './media/MediaCoverBackdrop';
import { CompactMediaProgress, MediaTrackProgress } from './media/MediaProgressBars';
import { MediaRightPanel, type MediaRightView } from './media/MediaRightPanel';
import { MediaVisualizerOverlay } from './media/MediaVisualizerOverlay';
import {
  SOURCE_ICONS,
  getSourceAppInfo,
  getSourceLabel,
  readNativeMediaApp,
  useCoverBackdropColor,
} from './media/mediaHelpers';

interface MediaWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  tracks: MediaTrack[];
  track: MediaTrack | null;
  isPlaying: boolean;
  elapsedSec?: number;
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  externalMedia?: ExternalMediaSessionState | null;
  externalMediaHistory?: ExternalMediaHistoryItem[];
  onSkipToExternalQueueItem?: (queueId: number) => void;
  onClearExternalMediaHistory?: () => void;
  usingExternalMedia?: boolean;
  activeSource: MediaSource;
  fmFrequency: string;
  fmPresets: FmPreset[];
  audioSettings: AudioSettings;
  speedVolumeStatus?: SpeedVolumeStatus;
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

const MEDIA_SOURCES: readonly MediaSource[] = ['local', 'bluetooth', 'fm', 'usb'];

export const MediaWidget = React.memo<MediaWidgetProps>(({
  size,
  widgetStyle = 'compact',
  tracks,
  track,
  isPlaying,
  elapsedSec = 0,
  getElapsedSec,
  subscribeElapsed,
  externalMedia = null,
  externalMediaHistory = [],
  onSkipToExternalQueueItem,
  onClearExternalMediaHistory,
  usingExternalMedia = false,
  activeSource,
  fmFrequency,
  fmPresets,
  audioSettings,
  speedVolumeStatus,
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
  const [manualRightView, setManualRightView] = useState<MediaRightView | null>(null);
  const [isVisualizerFullscreen, setIsVisualizerFullscreen] = useState(false);
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>(() => loadVisualizerMode());
  const [artworkError, setArtworkError] = useState(false);
  const prevTracksLenRef = useRef(tracks.length);

  const handleVisualizerModeChange = useCallback((nextMode: VisualizerMode) => {
    setVisualizerMode(nextMode);
    saveVisualizerMode(nextMode);
  }, []);

  const handleOpenVisualizerFullscreen = useCallback(() => {
    if(isNativeMusic(track)&&!usingExternalMedia&&(activeSource==='local'||activeSource==='usb')){
      try{getNativeBridge()?.requestNativeMusicVisualizer?.();}catch{/* optional permission */}
    }
    setIsVisualizerFullscreen(true);
  }, [track,usingExternalMedia,activeSource]);

  const handleCloseVisualizerFullscreen = useCallback(() => {
    setIsVisualizerFullscreen(false);
  }, []);

  const handlePickFiles = useCallback(() => {
    const source = activeSource === 'usb' ? 'usb' : 'local';
    try { if (getNativeBridge()?.pickNativeMusic?.(source)) return; } catch { /* browser/old bridge fallback */ }
    fileInputRef.current?.click();
  }, [activeSource]);

  const handleArtworkError = useCallback(() => {
    setArtworkError(true);
  }, []);

  useEffect(() => {
    if (!isVisualizerFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsVisualizerFullscreen(false);
      }
    };
    const onHome = () => {
      setIsVisualizerFullscreen(false);
    };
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

  const isFm = activeSource === 'fm';
  const durationSec = track?.durationSec ?? 0;
  const hasListContent = isFm ? fmPresets.length > 0 : tracks.length > 0;
  const rightView: MediaRightView = manualRightView ?? (hasListContent ? 'list' : 'visual');

  const canControlNative = useMemo(
    () =>
      typeof getNativeBridge()?.mediaControl === 'function' &&
      !isFm &&
      (tracks.length === 0 || activeSource === 'bluetooth'),
    [activeSource, isFm, tracks.length],
  );
  const canSkipTracks = tracks.length > 0 || usingExternalMedia || canControlNative;
  const canTogglePlayback = Boolean(track) || isFm || usingExternalMedia || canControlNative;
  const externalArtwork =
    track?.coverArtUrl || (usingExternalMedia ? externalMedia?.artworkDataUrl : undefined);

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
    if (!isFm || size === 'compact') return null;
    const bridge = getNativeBridge();
    const fmState = parseBridgePayload<NativeModuleStates>(bridge?.getModuleStates?.())?.fm;
    return fmState?.connected
      ? t('Тюнер ГУ подключен')
      : bridge?.setFmFrequency || fmState?.available
        ? t('FM-модуль доступен (ожидание тюнера)')
        : t('Ожидание FM-тюнера ГУ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFm, size, lang]);

  const fallbackApp = getSourceAppInfo(activeSource);
  const SourceAppIcon = fallbackApp.Icon;
  const sourceDisplayName = nativeMediaApp?.name || getSourceLabel(activeSource);
  const audioAppTitle = t('Источник звука: {}', nativeMediaApp?.name || fallbackApp.name);

  const handleOpenSourceApp = useCallback(() => {
    const bridge = getNativeBridge();
    if (nativeMediaApp?.packageName && bridge?.openMediaApp) {
      bridge.openMediaApp(nativeMediaApp.packageName);
    } else {
      onOpenFullMedia();
    }
  }, [nativeMediaApp?.packageName, onOpenFullMedia]);

  const stepFm = useCallback(
    (delta: number) => {
      if (!onFmChange) return;
      const parsed = parseFloat(fmFrequency || '101.5');
      const next = Math.min(108.0, Math.max(87.5, Math.round((parsed + delta) * 10) / 10));
      onFmChange(next.toFixed(1));
    },
    [fmFrequency, onFmChange],
  );

  const isExpandedStyle = widgetStyle === 'expanded';
  const coverTint = useCoverBackdropColor(
    showArtwork ? externalArtwork : undefined,
    track?.coverTint,
    isFm,
  );

  const renderSourceBadge = (showLabel: boolean) => (
    <button
      type="button"
      onClick={handleOpenSourceApp}
      title={audioAppTitle}
      aria-label={audioAppTitle}
      className="flex items-center gap-2 min-w-0 max-w-[65%] h-9 pr-2.5 pl-1.5 rounded-full bg-white/12 hover:bg-white/20 text-white/95 hover:text-white car-transition cursor-pointer shrink"
    >
      {nativeMediaApp?.iconDataUrl ? (
        <img
          src={nativeMediaApp.iconDataUrl}
          alt={nativeMediaApp.name || t('Аудиоприложение')}
          className="w-5.5 h-5.5 rounded-full object-contain shrink-0 bg-white/90 p-0.5"
        />
      ) : (
        <span className="w-6 h-6 rounded-full bg-white/90 text-zinc-900 flex items-center justify-center shrink-0">
          <SourceAppIcon className="w-3.5 h-3.5" />
        </span>
      )}
      {showLabel && (
        <span className="text-xs font-medium truncate">{sourceDisplayName}</span>
      )}
    </button>
  );

  const renderFavoriteButton = (compact = false) => (
    <button
      type="button"
      disabled={!track || isFm}
      onClick={onToggleLike}
      aria-label={t('В избранное')}
      title={t('В избранное')}
      className={`${
        compact ? 'w-8 h-8 rounded-xl' : 'w-9 h-9 rounded-full'
      } flex items-center justify-center car-transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${
        isLiked && track && !isFm
          ? 'text-white bg-white/22 hover:bg-white/28'
          : 'text-white/80 hover:text-white bg-white/10 hover:bg-white/20'
      }`}
    >
      <Heart className={`w-4 h-4 ${isLiked && track && !isFm ? 'fill-current' : ''}`} />
    </button>
  );

  const renderTransportControls = () => (
    <div className="flex items-center justify-center gap-3 shrink-0">
      {size === 'full' && !isFm && onToggleShuffle && (
        <button
          type="button"
          onClick={onToggleShuffle}
          aria-label={t('Перемешать')}
          aria-pressed={shuffle}
          title={t('Перемешать')}
          className={`w-10 h-10 rounded-full flex items-center justify-center car-transition cursor-pointer shrink-0 ${
            shuffle
              ? 'text-white bg-white/18'
              : 'text-white/50 hover:text-white hover:bg-white/12'
          }`}
        >
          <Shuffle className="w-4.5 h-4.5" />
        </button>
      )}

      <button
        type="button"
        disabled={!canSkipTracks || isFm}
        onClick={onPrev}
        aria-label={t('Предыдущий трек')}
        className="w-11 h-11 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/15 disabled:opacity-35 car-transition cursor-pointer shrink-0"
      >
        <SkipBack className="w-5.5 h-5.5 fill-current" />
      </button>

      <button
        type="button"
        disabled={!canTogglePlayback}
        onClick={onTogglePlay}
        aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
        className="vision-play w-15 h-15 rounded-full bg-white text-zinc-900 hover:bg-white/90 flex items-center justify-center disabled:opacity-40 car-transition cursor-pointer shrink-0 shadow-sm active:scale-95"
      >
        {isPlaying ? (
          <Pause className="w-6.5 h-6.5 fill-current" />
        ) : (
          <Play className="w-6.5 h-6.5 fill-current ml-0.5" />
        )}
      </button>

      <button
        type="button"
        disabled={!canSkipTracks || isFm}
        onClick={onNext}
        aria-label={t('Следующий трек')}
        className="w-11 h-11 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/15 disabled:opacity-35 car-transition cursor-pointer shrink-0"
      >
        <SkipForward className="w-5.5 h-5.5 fill-current" />
      </button>

      {size === 'full' && !isFm && onToggleRepeat && (
        <button
          type="button"
          onClick={onToggleRepeat}
          aria-label={t('Повтор')}
          aria-pressed={repeat}
          title={t('Повтор')}
          className={`w-10 h-10 rounded-full flex items-center justify-center car-transition cursor-pointer shrink-0 ${
            repeat
              ? 'text-white bg-white/18'
              : 'text-white/50 hover:text-white hover:bg-white/12'
          }`}
        >
          <Repeat className="w-4.5 h-4.5" />
        </button>
      )}
    </div>
  );

  const renderSourceSwitcher = () => (
    <div
      role="radiogroup"
      aria-label={t('Источник аудио')}
      className="grid grid-cols-4 gap-1 p-1 rounded-full bg-black/25 shrink-0 w-full"
    >
      {MEDIA_SOURCES.map((src) => {
        const Icon = SOURCE_ICONS[src];
        const srcLabel = getSourceLabel(src);
        const active = activeSource === src;
        return (
          <button
            key={src}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={srcLabel}
            title={srcLabel}
            onClick={() => onSourceChange(src)}
            className={`min-h-[36px] rounded-full flex items-center justify-center car-transition cursor-pointer ${
              active
                ? 'bg-white text-zinc-900'
                : 'text-white/75 hover:text-white hover:bg-white/12'
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}
    </div>
  );

  const renderStage = (isFullLeft: boolean) => {
    if (isFm) {
      return (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3.5 text-center px-1">
          <div className="space-y-1">
            <div className="w-11 h-11 mx-auto rounded-full bg-white/14 text-white flex items-center justify-center">
              <Radio className="w-5 h-5" />
            </div>
            <div className="font-mono-tabular text-3xl sm:text-4xl font-bold text-white leading-tight tracking-tight">
              {t('FM {} МГц', fmFrequency)}
            </div>
            {fmStatusText && (
              <div className="text-xs text-white/70">{fmStatusText}</div>
            )}
          </div>

          {onFmChange && (
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => stepFm(-0.1)}
                aria-label={t('Частота ниже')}
                className="min-h-[40px] px-3.5 rounded-full bg-white/14 hover:bg-white/24 text-white text-xs font-mono-tabular font-semibold inline-flex items-center gap-1 cursor-pointer car-transition"
              >
                <Minus className="w-3.5 h-3.5" />
                0.1
              </button>
              {isFullLeft && onSaveFmPreset && (
                <button
                  type="button"
                  onClick={() => onSaveFmPreset(`FM ${fmFrequency}`)}
                  aria-label={t('Сохранить станцию')}
                  title={t('Сохранить станцию')}
                  className="w-10 h-10 rounded-full bg-white/14 hover:bg-white/24 text-white inline-flex items-center justify-center cursor-pointer car-transition"
                >
                  <BookmarkPlus className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => stepFm(0.1)}
                aria-label={t('Частота выше')}
                className="min-h-[40px] px-3.5 rounded-full bg-white/14 hover:bg-white/24 text-white text-xs font-mono-tabular font-semibold inline-flex items-center gap-1 cursor-pointer car-transition"
              >
                <Plus className="w-3.5 h-3.5" />
                0.1
              </button>
            </div>
          )}

          <MediaSpectrumCanvas
            variant="strip"
            isPlaying={bgSpectrumPlaying}
            reduceMotion={reduceMotion}
            readSpectrum={readSpectrum}
            activeSource={activeSource}
            usingExternalMedia={usingExternalMedia}
            hasTrack={Boolean(track)}
            fmFrequency={fmFrequency}
            onCanvasClick={handleOpenVisualizerFullscreen}
            className={isFullLeft ? 'h-11 w-full max-w-xs' : 'h-8 w-full max-w-[220px]'}
          />
        </div>
      );
    }

    if (!track) {
      return (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 text-center px-3">
          <div
            className={`${
              isFullLeft ? 'w-16 h-16' : 'w-14 h-14'
            } rounded-full bg-white/12 flex items-center justify-center text-white/85`}
          >
            <Disc3 className={isFullLeft ? 'w-8 h-8' : 'w-7 h-7'} />
          </div>
          <div className="space-y-1 max-w-[240px]">
            <div className="text-base font-bold text-white leading-snug">
              {activeSource === 'bluetooth' ? t('Нет BT Audio потока') : t('Треки не выбраны')}
            </div>
            <div className="text-xs text-white/70 leading-relaxed">
              {activeSource === 'bluetooth'
                ? t('Подключите устройство в разделе Связь')
                : t('Выберите аудиофайлы с памяти ГУ или USB')}
            </div>
          </div>
          {activeSource !== 'bluetooth' && (
            <button
              type="button"
              onClick={handlePickFiles}
              className="min-h-[38px] px-4 rounded-full bg-white text-zinc-900 hover:bg-white/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer car-transition"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {t('Выбрать файлы')}
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 px-1 overflow-hidden text-center">
        <button
          type="button"
          onClick={handleOpenVisualizerFullscreen}
          aria-label={t('Открыть визуализатор спектра на весь экран')}
          title={t('Нажмите для полноэкранного визуализатора')}
          className={`vision-stage-cover relative ${
            isFullLeft ? 'w-32 h-32 lg:w-40 lg:h-40 xl:w-44 xl:h-44' : 'w-28 h-28 xl:w-32 xl:h-32'
          } shrink-0 flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-white/70`}
        >
          <MediaSpectrumCanvas
            variant="radial"
            isPlaying={bgSpectrumPlaying}
            reduceMotion={reduceMotion}
            readSpectrum={readSpectrum}
            activeSource={activeSource}
            usingExternalMedia={usingExternalMedia}
            hasTrack={Boolean(track)}
            fmFrequency={fmFrequency}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />
          <div className="vision-stage-art relative w-[76%] h-[76%] rounded-full overflow-hidden bg-zinc-900/90 flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.38)]">
            {showArtwork ? (
              <img
                src={externalArtwork}
                alt={track.title}
                onError={handleArtworkError}
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3
                className={`w-10 h-10 text-white/80 ${
                  isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
                }`}
              />
            )}
          </div>
        </button>

        <div className="w-full max-w-sm space-y-0.5 min-w-0 px-1">
          <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">
            {track.title}
          </h3>
          <p className="text-xs sm:text-[13px] text-white/75 truncate">
            {track.artist}
          </p>
        </div>

        <MediaTrackProgress
          variant="stage"
          getElapsedSec={getElapsedSec}
          subscribeElapsed={subscribeElapsed}
          fallbackSec={elapsedSec}
          isFm={false}
          hasTrack
          durationSec={durationSec}
          light
          onSeek={onSeek}
        />
      </div>
    );
  };

  const renderCompactPlayer = () => (
    <div className="vision-compact-player">
      <div className="flex items-center justify-between gap-2 min-w-0 shrink-0 min-h-[24px]">
        <button
          type="button"
          onClick={handleOpenSourceApp}
          title={audioAppTitle}
          aria-label={audioAppTitle}
          className="flex items-center gap-2 min-w-0 text-left text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer car-transition"
        >
          {nativeMediaApp?.iconDataUrl ? (
            <img
              src={nativeMediaApp.iconDataUrl}
              alt={nativeMediaApp.name || t('Аудиоприложение')}
              className="w-5 h-5 rounded-full object-contain shrink-0 bg-white/90 p-0.5"
            />
          ) : (
            <span className="w-5 h-5 rounded-full bg-zinc-200/80 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0">
              <SourceAppIcon className="w-3 h-3" />
            </span>
          )}
          <span className="text-xs font-semibold truncate">
            {t('Мультимедиа')}
          </span>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {isExpandedStyle && renderFavoriteButton(true)}
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>
      </div>

      <div className="vision-song-row">
        <button type="button" className="vision-song-art" aria-label={t('Мультимедиа')} onClick={onOpenFullMedia}>
          {showArtwork ? <img src={externalArtwork} alt="" onError={handleArtworkError}/> : <SourceAppIcon className="w-[26px] h-[26px]"/>}
        </button>
        <div className="min-w-0 flex-1 flex flex-col justify-center gap-1">
        {isFm ? (
          <>
            <h3 className="vision-track-title font-display text-[17px] sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
              {t('FM {} МГц', fmFrequency)}
            </h3>
            <p className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 truncate">
              {t('FM Радио ГУ')}
            </p>
          </>
        ) : track ? (
          <>
            <h3
              onClick={onOpenFullMedia}
              className="vision-track-title font-display text-[17px] sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 leading-tight truncate cursor-pointer hover:underline"
            >
              {track.title}
            </h3>
            <p className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 truncate">
              {track.artist}<span className="vision-source-suffix"> · {sourceDisplayName}</span>
            </p>
          </>
        ) : (
          <>
            <h3 className="vision-track-title font-display text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
              {activeSource === 'bluetooth' ? t('Нет BT Audio потока') : t('Треки не выбраны')}
            </h3>
            {activeSource === 'bluetooth' && (
              <p className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 truncate">
                {t('Подключите устройство')}
              </p>
            )}
          </>
        )}
        {!track && !isFm && activeSource !== "bluetooth" && <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">{sourceDisplayName}</p>}
        </div>
      </div>

      <div className="flex flex-col gap-1 shrink-0">
        <div className="vision-transport-row">
          <div className="vision-transport-main">
            <button
              type="button"
              disabled={!canSkipTracks || isFm}
              onClick={onPrev}
              aria-label={t('Предыдущий трек')}
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-900/[0.08] dark:hover:bg-white/15 disabled:opacity-40 car-transition cursor-pointer"
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              disabled={!canTogglePlayback}
              onClick={onTogglePlay}
              aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
              className="vision-play w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-40 car-transition cursor-pointer shrink-0"
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              disabled={!canSkipTracks || isFm}
              onClick={onNext}
              aria-label={t('Следующий трек')}
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-900/[0.08] dark:hover:bg-white/15 disabled:opacity-40 car-transition cursor-pointer"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>
          </div>

          {!isFm && activeSource !== 'bluetooth' && (
            <button
              type="button"
              onClick={handlePickFiles}
              title={t('Выбрать аудиофайлы')}
              aria-label={t('Выбрать аудиофайлы')}
              className="absolute right-0 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-900/[0.08] dark:hover:bg-white/15 active:scale-[0.95] car-transition cursor-pointer shrink-0"
            >
              <CirclePlus className="w-5 h-5" />
            </button>
          )}
        </div>

        <CompactMediaProgress
          getElapsedSec={getElapsedSec}
          subscribeElapsed={subscribeElapsed}
          fallbackSec={elapsedSec}
          isFm={isFm}
          hasTrack={Boolean(track)}
          durationSec={durationSec}
          fmPresetCount={fmPresets.length}
          showTimes={true}
          onSeek={onSeek}
        />
      </div>
    </div>
  );

  return (
    <section
      data-vision-media={size}
      className={`md-card relative flex flex-col justify-between h-full min-h-0 overflow-hidden ${
        size !== 'full' ? 'border-transparent!' : ''
      } ${isExpandedStyle ? 'gap-2' : 'gap-1.5'} ${
        size === 'full'
          ? 'p-3 sm:p-4'
          : size === 'compact'
            ? isExpandedStyle
              ? 'p-3.5 lg:p-4'
              : 'p-3 lg:p-3.5'
            : isExpandedStyle
              ? 'p-4'
              : 'p-3.5 sm:p-4'
      }`}
    >
      {size === 'column' && (
        <MediaCoverBackdrop
          orientation="vertical"
          tint={coverTint}
          artworkUrl={externalArtwork}
          showArtwork={showArtwork}
          activeSource={activeSource}
          onArtworkError={handleArtworkError}
        />
      )}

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

      {size === 'full' ? (
        <div className="vision-media-grid flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(280px,42%)_minmax(0,1fr)] gap-3.5 md:gap-4">
          <div className="vision-media-stage relative overflow-hidden rounded-2xl p-4 lg:p-5 flex flex-col justify-between gap-3 min-h-0 h-full">
            <div className="relative z-10 flex items-center justify-between gap-2 shrink-0">
              {renderSourceBadge(true)}
              {renderFavoriteButton()}
            </div>

            <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center">
              {renderStage(true)}
            </div>

            <div className="relative z-10 flex flex-col gap-3 shrink-0">
              {renderTransportControls()}
              {renderSourceSwitcher()}
            </div>
          </div>

          <MediaRightPanel
            size={size}
            rightView={rightView}
            onRightViewChange={setManualRightView}
            isStandaloneFullScreen={isStandaloneFullScreen}
            onCycleSize={onCycleSize}
            tracks={tracks}
            track={track}
            activeSource={activeSource}
            fmFrequency={fmFrequency}
            fmPresets={fmPresets}
            externalMedia={externalMedia}
            externalMediaHistory={externalMediaHistory}
            usingExternalMedia={usingExternalMedia}
            audioSettings={audioSettings}
            speedVolumeStatus={speedVolumeStatus}
            bgSpectrumPlaying={bgSpectrumPlaying}
            reduceMotion={reduceMotion}
            visualizerMode={visualizerMode}
            onVisualizerModeChange={handleVisualizerModeChange}
            onOpenVisualizerFullscreen={handleOpenVisualizerFullscreen}
            readSpectrum={readSpectrum}
            readWaveform={readWaveform}
            onSelectTrack={onSelectTrack}
            onSkipToExternalQueueItem={onSkipToExternalQueueItem}
            onClearExternalMediaHistory={onClearExternalMediaHistory}
            onPickFiles={handlePickFiles}
            onFmChange={onFmChange}
            onSaveFmPreset={onSaveFmPreset}
            onRemoveFmPreset={onRemoveFmPreset}
            onOpenFullMedia={onOpenFullMedia}
            onAudioChange={onAudioChange}
          />
        </div>
      ) : size === 'compact' ? (
        renderCompactPlayer()
      ) : (
        <>
          <div className="relative z-10 flex items-center justify-between gap-2 shrink-0">
            {renderSourceBadge(true)}
            <div className="flex items-center gap-1 shrink-0">
              {renderFavoriteButton()}
              <WidgetSizeButton size={size} onCycle={onCycleSize} light />
            </div>
          </div>

          <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center">
            {renderStage(false)}
          </div>

          <div className="relative z-10 flex flex-col gap-3 shrink-0">
            {renderTransportControls()}
            {renderSourceSwitcher()}
          </div>
        </>
      )}

      {isVisualizerFullscreen && (
        <MediaVisualizerOverlay
          modalHostEl={modalHostEl}
          isPlaying={isPlaying}
          reduceMotion={reduceMotion}
          readSpectrum={readSpectrum}
          readWaveform={readWaveform}
          activeSource={activeSource}
          usingExternalMedia={usingExternalMedia}
          externalMedia={externalMedia}
          nativeMediaApp={nativeMediaApp}
          track={track}
          fmFrequency={fmFrequency}
          fmPresetCount={fmPresets.length}
          durationSec={durationSec}
          getElapsedSec={getElapsedSec}
          subscribeElapsed={subscribeElapsed}
          fallbackSec={elapsedSec}
          showArtwork={showArtwork}
          externalArtwork={externalArtwork}
          onArtworkError={handleArtworkError}
          visualizerMode={visualizerMode}
          onVisualizerModeChange={handleVisualizerModeChange}
          canSkipTracks={canSkipTracks}
          canTogglePlayback={canTogglePlayback}
          onPrev={onPrev}
          onTogglePlay={onTogglePlay}
          onNext={onNext}
          onSeek={onSeek}
          onClose={handleCloseVisualizerFullscreen}
        />
      )}
    </section>
  );
});
