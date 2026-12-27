import React from 'react';
import { createPortal } from 'react-dom';
import { Music, Pause, Play, Radio, SkipBack, SkipForward } from 'lucide-react';
import type { MediaSource, MediaTrack } from '../../../types/launcher';
import type {
  ActiveMediaAppInfo,
  ExternalMediaSessionState,
} from '../../../types/nativeBridge';
import { t, useLang } from '../../../utils/i18n';
import type { VisualizerMode } from '../../../utils/visualizerMode';
import { MediaSpectrumCanvas } from '../MediaSpectrumCanvas';
import { getSourceLabel } from './mediaHelpers';
import { MediaTrackProgress } from './MediaProgressBars';

interface MediaVisualizerOverlayProps {
  modalHostEl: HTMLElement | null;
  isPlaying: boolean;
  reduceMotion: boolean;
  readSpectrum?: (target: Uint8Array<ArrayBuffer>) => boolean;
  readWaveform?: (target: Uint8Array<ArrayBuffer>) => boolean;
  activeSource: MediaSource;
  usingExternalMedia: boolean;
  externalMedia: ExternalMediaSessionState | null;
  nativeMediaApp: ActiveMediaAppInfo | null;
  track: MediaTrack | null;
  fmFrequency: string;
  fmPresetCount: number;
  durationSec: number;
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  fallbackSec: number;
  showArtwork: boolean;
  externalArtwork?: string;
  onArtworkError: () => void;
  visualizerMode: VisualizerMode;
  onVisualizerModeChange: (mode: VisualizerMode) => void;
  canSkipTracks: boolean;
  canTogglePlayback: boolean;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onClose: () => void;
}

export const MediaVisualizerOverlay = React.memo<MediaVisualizerOverlayProps>(({
  modalHostEl,
  isPlaying,
  reduceMotion,
  readSpectrum,
  readWaveform,
  activeSource,
  usingExternalMedia,
  externalMedia,
  nativeMediaApp,
  track,
  fmFrequency,
  fmPresetCount,
  durationSec,
  getElapsedSec,
  subscribeElapsed,
  fallbackSec,
  showArtwork,
  externalArtwork,
  onArtworkError,
  visualizerMode,
  onVisualizerModeChange,
  canSkipTracks,
  canTogglePlayback,
  onPrev,
  onTogglePlay,
  onNext,
  onSeek,
  onClose,
}) => {
  useLang();
  if (typeof document === 'undefined') return null;

  const subtitle =
    activeSource === 'fm'
      ? t('FM Радио ГУ')
      : track
        ? [
            track.artist,
            usingExternalMedia && externalMedia?.appName
              ? externalMedia.appName
              : track.album && !/^audio\//i.test(track.album)
                ? track.album
                : nativeMediaApp?.name || getSourceLabel(activeSource),
          ]
            .filter(Boolean)
            .join(' · ')
        : t('Визуализация спектра звука');

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Полноэкранный визуализатор спектра звука')}
      className={`${
        modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
      } inset-0 z-[45] flex flex-col justify-between gap-3 bg-[#F6F6F6] dark:bg-[#121212] text-[#1A1A1A] dark:text-[#FFFFFF] p-3 sm:p-5 select-none`}
    >
      <div className="flex-1 min-h-0 flex flex-col">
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
          onModeChange={onVisualizerModeChange}
          onCanvasClick={onClose}
        />
      </div>

      <div className="flex items-center gap-3 sm:gap-4 shrink-0 md-card rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3">
        <div
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden shrink-0 flex items-center justify-center shadow-sm"
          style={
            showArtwork
              ? undefined
              : {
                  background:
                    'linear-gradient(135deg, var(--accent-color) 0%, color-mix(in srgb, var(--accent-color) 65%, #111827) 100%)',
                  color: 'var(--accent-contrast)',
                }
          }
        >
          {showArtwork ? (
            <img
              src={externalArtwork}
              alt={track?.title ?? ''}
              onError={onArtworkError}
              className="w-full h-full object-cover"
            />
          ) : activeSource === 'fm' ? (
            <Radio className="w-6 h-6 sm:w-7 sm:h-7" strokeWidth={2} />
          ) : (
            <Music className="w-6 h-6 sm:w-7 sm:h-7" strokeWidth={2} />
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <h2 className="font-display text-sm sm:text-lg font-bold tracking-tight text-zinc-900 dark:text-white truncate leading-tight">
            {activeSource === 'fm'
              ? t('FM {} МГц', fmFrequency)
              : track
                ? track.title
                : getSourceLabel(activeSource)}
          </h2>
          <MediaTrackProgress
            variant="fullscreen"
            getElapsedSec={getElapsedSec}
            subscribeElapsed={subscribeElapsed}
            fallbackSec={fallbackSec}
            isFm={activeSource === 'fm'}
            hasTrack={Boolean(track)}
            durationSec={durationSec}
            fmPresetCount={fmPresetCount}
            subtitle={subtitle}
            onSeek={onSeek}
          />
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!canSkipTracks || activeSource === 'fm'}
            onClick={onPrev}
            aria-label={t('Предыдущий трек')}
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center bg-zinc-100 dark:bg-white/[0.08] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200/80 dark:hover:bg-white/[0.14] disabled:opacity-35 m3e-spring active:scale-90 cursor-pointer shrink-0"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>
          <button
            type="button"
            disabled={!canTogglePlayback}
            onClick={onTogglePlay}
            aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center disabled:opacity-35 m3e-spring active:scale-90 cursor-pointer shrink-0 shadow-sm"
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
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center bg-zinc-100 dark:bg-white/[0.08] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200/80 dark:hover:bg-white/[0.14] disabled:opacity-35 m3e-spring active:scale-90 cursor-pointer shrink-0"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>
        </div>
      </div>
    </div>,
    modalHostEl ?? document.body,
  );
});
