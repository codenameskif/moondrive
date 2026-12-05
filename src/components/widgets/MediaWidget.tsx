import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Bluetooth,
  Disc3,
  FolderOpen,
  HardDrive,
  ListMusic,
  Music2,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Usb,
} from 'lucide-react';
import { EQ_FREQ_LABELS, EQ_PRESET_BANDS } from '../../data/defaults';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type {
  ActiveMediaAppInfo,
  ExternalMediaSessionState,
  NativeModuleStates,
} from '../../types/nativeBridge';
import type { AudioSettings, EqPreset, MediaSource, MediaTrack, WidgetSize } from '../../types/launcher';
import { getNativeBridge, parseBridgePayload } from '../../utils/nativeBridge';
import { SegmentedSwitch } from '../SegmentedSwitch';
import { ThinProgressBar } from '../ThinProgressBar';
import { WidgetSizeButton } from './WidgetSizeButton';

interface MediaWidgetProps {
  size: WidgetSize;
  tracks: MediaTrack[];
  track: MediaTrack | null;
  isPlaying: boolean;
  elapsedSec: number;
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

const SOURCE_LABELS: Record<MediaSource, string> = {
  local: 'Локально',
  bluetooth: 'BT Audio',
  fm: 'FM Радио',
  usb: 'USB',
};

const SOURCE_ICONS: Record<MediaSource, React.ComponentType<{ className?: string }>> = {
  local: HardDrive,
  bluetooth: Bluetooth,
  fm: Radio,
  usb: Usb,
};

const SOURCE_APP_INFO: Record<
  MediaSource,
  { name: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  local: { name: 'MoonDrive Аудиоплеер', Icon: Music2 },
  bluetooth: { name: 'Bluetooth Audio', Icon: Bluetooth },
  fm: { name: 'FM Радио ГУ', Icon: Radio },
  usb: { name: 'USB Медиаплеер', Icon: Usb },
};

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

interface AudioVisualizerProps {
  isPlaying: boolean;
  reduceMotion: boolean;
  readSpectrum?: (target: Uint8Array<ArrayBuffer>) => boolean;
  activeSource: MediaSource;
  hasTrack: boolean;
  fmFrequency: string;
}

const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  isPlaying,
  reduceMotion,
  readSpectrum,
  activeSource,
  hasTrack,
  fmFrequency,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<Float32Array>(new Float32Array(24));

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bins = new Uint8Array(new ArrayBuffer(32));
    let rafId = 0;
    let width = container.clientWidth;
    let height = container.clientHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = container.clientWidth;
      height = container.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const drawFrame = () => {
      const styles = getComputedStyle(document.documentElement);
      const accent = styles.getPropertyValue('--accent-color').trim() || '#E11D48';
      const isDark = document.documentElement.classList.contains('dark');

      ctx.clearRect(0, 0, width, height);

      const barCount = 24;
      const padX = 12;
      const padBottom = 14;
      const padTop = 16;
      const usableW = Math.max(40, width - padX * 2);
      const usableH = Math.max(30, height - padTop - padBottom);
      const slotW = usableW / barCount;
      const barW = Math.max(3, Math.floor(slotW * 0.62));
      const radius = Math.min(4, barW / 2);

      let hasLiveSignal = false;
      if (isPlaying && !reduceMotion && readSpectrum) {
        hasLiveSignal = readSpectrum(bins);
      }

      // Subtle baseline
      ctx.fillStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,27,0.08)';
      ctx.fillRect(padX, height - padBottom, usableW, 1);

      for (let i = 0; i < barCount; i++) {
        const raw = hasLiveSignal ? bins[i] ?? 0 : 0;
        const norm = raw / 255;
        const barH = Math.max(4, norm * usableH);
        const x = padX + i * slotW + (slotW - barW) / 2;
        const y = height - padBottom - barH;

        // Peak hold decay
        const prevPeak = peaksRef.current[i] ?? 0;
        const nextPeak = norm > prevPeak ? norm : Math.max(0, prevPeak - 0.015);
        peaksRef.current[i] = nextPeak;

        if (norm > 0.02) {
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.35 + norm * 0.65;
        } else {
          ctx.fillStyle = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(24,24,27,0.14)';
          ctx.globalAlpha = 1;
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, [radius, radius, 1, 1]);
        ctx.fill();

        if (nextPeak > 0.05) {
          const peakY = height - padBottom - nextPeak * usableH - 4;
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = accent;
          ctx.fillRect(x, Math.max(padTop - 4, peakY), barW, 2);
        }
      }
      ctx.globalAlpha = 1;

      if (isPlaying && !reduceMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, reduceMotion, readSpectrum]);

  const statusText =
    activeSource === 'fm'
      ? `FM ${fmFrequency} МГц · Визуализация для аудиофайлов`
      : activeSource === 'bluetooth'
        ? 'Ожидание BT A2DP потока'
        : !hasTrack
          ? 'Выберите треки для живого спектра'
          : isPlaying
            ? 'Спектр Web Audio в реальном времени'
            : 'Пауза — нажмите Play';

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
      <div
        ref={containerRef}
        className="flex-1 min-h-[120px] w-full overflow-hidden relative"
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 text-center truncate shrink-0">
        {statusText}
      </div>
    </div>
  );
};

export const MediaWidget: React.FC<MediaWidgetProps> = ({
  size,
  tracks,
  track,
  isPlaying,
  elapsedSec,
  externalMedia = null,
  usingExternalMedia = false,
  activeSource,
  fmFrequency,
  fmPresets,
  audioSettings,
  reduceMotion,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onSourceChange,
  onSelectTrack,
  onAddAudioFiles,
  onAudioChange,
  readSpectrum,
  onOpenFullMedia,
  onCycleSize,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [manualRightView, setManualRightView] = useState<'list' | 'visual' | 'dsp' | null>(null);
  const prevTracksLenRef = useRef<number>(tracks.length);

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

  const canSkipTracks = tracks.length > 0 || usingExternalMedia;
  const externalArtwork = usingExternalMedia ? externalMedia?.artworkDataUrl : undefined;

  const nativeMediaApp: ActiveMediaAppInfo | null =
    usingExternalMedia && externalMedia
      ? {
          name: externalMedia.appName || externalMedia.packageName,
          packageName: externalMedia.packageName,
          iconDataUrl: externalMedia.iconDataUrl,
        }
      : readNativeMediaApp();
  const fallbackApp = SOURCE_APP_INFO[activeSource];
  const SourceAppIcon = fallbackApp.Icon;
  const audioAppTitle = nativeMediaApp?.name
    ? `Источник звука: ${nativeMediaApp.name}`
    : `Источник звука: ${fallbackApp.name}`;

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
    const remainingSec = durationSec > 0 ? Math.max(0, durationSec - elapsedSec) : 0;

    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
        {/* Top Row: Square Rounded Artwork + Track Title / Artist + Resize */}
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpenFullMedia}
              aria-label="Открыть полноэкранный плеер"
              className="relative w-12 h-12 rounded-xl shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-700 overflow-hidden cursor-pointer bg-zinc-900"
            >
              {externalArtwork ? (
                <img
                  src={externalArtwork}
                  alt={track?.title || 'Обложка'}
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
                  <h3 className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    FM {fmFrequency} МГц
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    FM Радио ГУ
                  </p>
                </>
              ) : track ? (
                <>
                  <h3
                    onClick={onOpenFullMedia}
                    className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate cursor-pointer hover:underline"
                  >
                    {track.title}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {track.artist}
                  </p>
                </>
              ) : (
                <>
                  <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {activeSource === 'bluetooth' ? 'Нет BT Audio потока' : 'Треки не выбраны'}
                  </h3>
                  {activeSource !== 'bluetooth' ? (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-medium text-[var(--accent-color)] hover:underline cursor-pointer truncate block max-w-full"
                    >
                      Выбрать аудиофайлы
                    </button>
                  ) : (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      Подключите устройство
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>

        {/* Middle Row: Elapsed / Remaining Time + Slim Thumb Progress Bar */}
        <div className="space-y-0.5 shrink-0">
          <div className="flex items-center justify-between font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>{isFm ? 'FM RDS' : track ? formatCompactTime(elapsedSec) : '0:00'}</span>
            <span>
              {isFm
                ? `${fmPresets.length} станций`
                : track && durationSec > 0
                  ? `-${formatCompactTime(remainingSec)}`
                  : '—:—'}
            </span>
          </div>
          <ThinProgressBar
            value={elapsedSec}
            max={durationSec}
            onChange={onSeek}
            disabled={isFm || !track || durationSec <= 0}
            showThumb
            tone="mono"
            ariaLabel="Позиция трека"
          />
        </div>

        {/* Bottom Row: [empty left] | Prev · Play/Pause · Next | [Source App Icon] */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="w-9 h-9 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-4 sm:gap-5">
            <button
              type="button"
              disabled={!canSkipTracks || isFm}
              onClick={onPrev}
              aria-label="Предыдущий трек"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 car-transition cursor-pointer"
            >
              <SkipBack className="w-4.5 h-4.5 fill-current" />
            </button>

            <button
              type="button"
              disabled={!track && !isFm}
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 car-transition cursor-pointer"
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
              aria-label="Следующий трек"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 car-transition cursor-pointer"
            >
              <SkipForward className="w-4.5 h-4.5 fill-current" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenSourceApp}
            title={audioAppTitle}
            aria-label={audioAppTitle}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer shrink-0 overflow-hidden"
          >
            {nativeMediaApp?.iconDataUrl ? (
              <img
                src={nativeMediaApp.iconDataUrl}
                alt={nativeMediaApp.name || 'Аудиоприложение'}
                className="w-5 h-5 rounded-md object-contain"
              />
            ) : (
              <SourceAppIcon className="w-4.5 h-4.5" />
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderTransportControls = (compactWidth = false) => (
    <div
      className={`flex items-center gap-1.5 shrink-0 ${
        compactWidth
          ? 'justify-between w-full max-w-sm mx-auto pt-1'
          : 'justify-between w-full pt-1'
      }`}
    >
      {size !== 'compact' && (
        <button
          type="button"
          onClick={() => {
            const bridge = getNativeBridge();
            if (nativeMediaApp?.packageName && bridge?.openMediaApp) {
              bridge.openMediaApp(nativeMediaApp.packageName);
            } else {
              onOpenFullMedia();
            }
          }}
          title={audioAppTitle}
          aria-label={audioAppTitle}
          className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 car-transition cursor-pointer shrink-0 overflow-hidden"
        >
          {nativeMediaApp?.iconDataUrl ? (
            <img
              src={nativeMediaApp.iconDataUrl}
              alt={nativeMediaApp.name || 'Аудиоприложение'}
              className="w-5 h-5 rounded-md object-contain"
            />
          ) : (
            <SourceAppIcon className="w-4 h-4" />
          )}
        </button>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!canSkipTracks}
          onClick={onPrev}
          aria-label="Предыдущий трек"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 car-transition cursor-pointer"
        >
          <SkipBack className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={!track}
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
          className="w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-35 car-transition cursor-pointer shrink-0"
          style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <button
          type="button"
          disabled={!canSkipTracks}
          onClick={onNext}
          aria-label="Следующий трек"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 car-transition cursor-pointer"
        >
          <SkipForward className="w-4 h-4" />
        </button>
      </div>

      {size !== 'compact' && (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Выбрать аудиофайлы"
          aria-label="Выбрать аудиофайлы"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer shrink-0"
        >
          <FolderOpen className="w-4 h-4" />
        </button>
      )}
    </div>
  );

  const renderSourceSwitcher = (maxWidthClass = 'w-full') => (
    <SegmentedSwitch<MediaSource>
      value={activeSource}
      options={(['local', 'bluetooth', 'fm', 'usb'] as MediaSource[]).map((src) => {
        const Icon = SOURCE_ICONS[src];
        return {
          value: src,
          label: '',
          icon: <Icon className="w-4 h-4" />,
          title: SOURCE_LABELS[src],
          ariaLabel: SOURCE_LABELS[src],
        };
      })}
      onChange={onSourceChange}
      size="sm"
      fullWidth
      className={`shrink-0 ${maxWidthClass}`}
      ariaLabel="Источник аудио"
    />
  );

  const renderPlayerStage = (isFullLeft: boolean) => {
    if (activeSource === 'fm') {
      return (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 text-center">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-zinc-900 dark:bg-zinc-800 text-white flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="text-left">
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                FM {fmFrequency} МГц
              </div>
              {size !== 'compact' && (() => {
                const bridge = getNativeBridge();
                const fmState = parseBridgePayload<NativeModuleStates>(bridge?.getModuleStates?.())?.fm;
                const statusText = fmState?.connected
                  ? 'Тюнер ГУ подключен'
                  : bridge?.setFmFrequency || fmState?.available
                    ? 'FM-модуль доступен (ожидание тюнера)'
                    : 'Ожидание FM-тюнера ГУ';
                return (
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {statusText}
                  </div>
                );
              })()}
            </div>
          </div>

          {!isFullLeft && size !== 'compact' && fmPresets.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 w-full max-w-md">
              {fmPresets.map((p) => (
                <div
                  key={p.freq}
                  className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center"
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
              } rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-400`}
            >
              <Disc3 className={isFullLeft ? 'w-8 h-8' : 'w-6 h-6'} />
            </div>
          )}
          <div className="space-y-0.5">
            <div className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {activeSource === 'bluetooth' ? 'Нет BT Audio потока' : 'Треки не выбраны'}
            </div>
            {size !== 'compact' && (
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {activeSource === 'bluetooth'
                  ? 'Подключите устройство в разделе Связь'
                  : 'Выберите аудиофайлы с памяти ГУ или USB'}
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
              Выбрать файлы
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
            aria-label="Открыть полноэкранный плеер"
            className="relative w-12 h-12 rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-700 overflow-hidden cursor-pointer bg-zinc-900"
          >
            <div className="absolute inset-0 dot-matrix-bg text-white/20" />
            <div
              className={`relative w-7 h-7 rounded-full bg-zinc-950/85 border border-white/20 flex items-center justify-center text-white ${
                isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
            </div>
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
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 px-1 py-1 text-center">
        <div
          className={`relative ${
            isFullLeft ? 'w-32 h-32 sm:w-36 sm:h-36' : 'w-24 h-24'
          } rounded-full shrink-0 flex items-center justify-center border border-zinc-200 dark:border-zinc-700 overflow-hidden bg-zinc-900`}
        >
          {externalArtwork ? (
            <img
              src={externalArtwork}
              alt={track.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <>
              <div className="absolute inset-0 dot-matrix-bg text-white/20" />
              <div
                className={`relative ${
                  isFullLeft ? 'w-16 h-16 sm:w-18 sm:h-18' : 'w-12 h-12'
                } rounded-full bg-zinc-950/85 border border-white/20 flex items-center justify-center text-white ${
                  isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
                }`}
              >
                <Disc3 className={isFullLeft ? 'w-7 h-7' : 'w-5 h-5'} />
              </div>
            </>
          )}
        </div>

        <div className="w-full max-w-md space-y-0.5 min-w-0">
          <h3
            className={`font-display ${
              isFullLeft ? 'text-xl sm:text-2xl font-bold' : 'text-base sm:text-lg font-semibold'
            } text-zinc-900 dark:text-zinc-100 truncate`}
          >
            {track.title}
          </h3>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 truncate">
            {track.artist} · {track.album}
          </p>
        </div>

        <div className="w-full max-w-md space-y-0.5">
          <ThinProgressBar
            value={elapsedSec}
            max={durationSec}
            onChange={onSeek}
            ariaLabel="Позиция трека"
          />
          <div className="flex items-center justify-between font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
            <span>{formatTime(elapsedSec)}</span>
            <span>{durationSec > 0 ? formatTime(durationSec) : '—:—'}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      className={`bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden ${
        size === 'full' ? 'p-4 sm:p-6' : 'p-3'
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

      {/* Header row (column only; compact integrates WidgetSizeButton into top row, full renders inside split columns) */}
      {size === 'column' ? (
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenFullMedia}
            className="min-w-0 text-left cursor-pointer group"
          >
            <h2 className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate group-hover:underline">
              Мультимедиа
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {SOURCE_LABELS[activeSource]}
            </p>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <WidgetSizeButton size={size} onCycle={onCycleSize} />
          </div>
        </div>
      ) : null}

      {size === 'full' ? (
        /* FULL (6/6): Left column = Player + Transport + Source Bar | Divider | Right column = Playlist / Visualizer / DSP */
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-0">
          {/* Left: Title + Player + Controls + Source Switcher */}
          <div className="flex flex-col justify-between gap-3 min-h-0 h-full md:pr-6">
            <button
              type="button"
              onClick={onOpenFullMedia}
              className="min-w-0 text-left cursor-pointer group shrink-0 self-start"
            >
              <h2 className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate group-hover:underline">
                Мультимедиа
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {SOURCE_LABELS[activeSource]}
              </p>
            </button>

            {renderPlayerStage(true)}

            <div className="flex flex-col gap-2 shrink-0">
              {renderTransportControls(true)}
              {renderSourceSwitcher('w-full max-w-sm mx-auto')}
            </div>
          </div>

          {/* Right: Size control + Список / Визуал / DSP */}
          <div className="min-h-0 h-full flex flex-col gap-3 border-t md:border-t-0 md:border-l border-zinc-200 dark:border-zinc-800 pt-3 md:pt-0 md:pl-6">
            <div className="flex items-center justify-end gap-1 shrink-0">
              <WidgetSizeButton size={size} onCycle={onCycleSize} />
            </div>

            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
                  {rightView === 'visual'
                    ? 'Визуализация'
                    : rightView === 'dsp'
                      ? 'DSP / Эквалайзер'
                      : activeSource === 'fm'
                        ? `Станции (${fmPresets.length})`
                        : `Треки (${tracks.length})`}
                </span>
                {rightView === 'list' && activeSource !== 'bluetooth' && activeSource !== 'fm' && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-medium text-[var(--accent-color)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Добавить
                  </button>
                )}
              </div>

              {/* Switcher: Список | Визуал | DSP */}
              <SegmentedSwitch<'list' | 'visual' | 'dsp'>
                value={rightView}
                options={[
                  { value: 'list', label: 'Список', icon: <ListMusic className="w-3.5 h-3.5" /> },
                  { value: 'visual', label: 'Визуал', icon: <AudioLines className="w-3.5 h-3.5" /> },
                  { value: 'dsp', label: 'DSP', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
                ]}
                onChange={setManualRightView}
                size="xs"
                className="shrink-0"
                ariaLabel="Режим правой панели плеера"
              />
            </div>

            {rightView === 'visual' ? (
              <AudioVisualizer
                isPlaying={isPlaying}
                reduceMotion={reduceMotion}
                readSpectrum={readSpectrum}
                activeSource={activeSource}
                hasTrack={Boolean(track)}
                fmFrequency={fmFrequency}
              />
            ) : rightView === 'dsp' ? (
              <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-y-auto car-scroll pr-1">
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

                <div className="space-y-2">
                  {EQ_FREQ_LABELS.map((freq, idx) => (
                    <div key={freq} className="flex items-center gap-2.5">
                      <span className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400 w-14 shrink-0">
                        {freq}
                      </span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        value={audioSettings.eqBands[idx]}
                        onChange={(e) => updateBand(idx, Number(e.target.value))}
                        aria-label={`Эквалайзер ${freq}`}
                        className="flex-1 h-6 accent-[var(--accent-color)] cursor-pointer"
                      />
                      <span className="font-mono-tabular text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 w-8 text-right">
                        {audioSettings.eqBands[idx] > 0
                          ? `+${audioSettings.eqBands[idx]}`
                          : audioSettings.eqBands[idx]}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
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
                      className="flex-1 max-w-[160px] accent-[var(--accent-color)] cursor-pointer"
                    />
                    <span className="font-mono-tabular text-xs w-7 text-right">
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
                      className={`min-h-[34px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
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
            ) : activeSource === 'fm' ? (
              fmPresets.length > 0 ? (
                <div className="flex-1 min-h-0 overflow-y-auto car-scroll space-y-2 pr-1">
                  {fmPresets.map((p) => (
                    <div
                      key={p.freq}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                        fmFrequency === p.freq
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <span className="text-sm font-semibold truncate">{p.name}</span>
                      <span className="font-mono-tabular text-xs shrink-0">{p.freq} МГц</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <Radio className="w-7 h-7 opacity-40" />
                  <span>Сохранённых FM станций нет</span>
                  <button
                    type="button"
                    onClick={onOpenFullMedia}
                    className="min-h-[32px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium cursor-pointer"
                  >
                    Открыть FM-тюнер
                  </button>
                </div>
              )
            ) : tracks.length === 0 ? (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <ListMusic className="w-7 h-7 opacity-40" />
                <span>
                  {activeSource === 'bluetooth'
                    ? 'Список треков недоступен для BT Audio'
                    : 'Список воспроизведения пуст'}
                </span>
                {activeSource !== 'bluetooth' && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[32px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Выбрать файлы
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
                        : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800'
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
    </section>
  );
};
