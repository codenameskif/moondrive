import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  AudioLines,
  Bluetooth,
  BookmarkPlus,
  CirclePlus,
  Disc3,
  FolderOpen,
  HardDrive,
  Heart,
  ListMusic,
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
import type { SpeedVolumeStatus } from '../../utils/speedVolume';
import type {
  ActiveMediaAppInfo,
  ExternalMediaHistoryItem,
  ExternalMediaSessionState,
  NativeModuleStates,
} from '../../types/nativeBridge';
import type {
  AudioSettings,
  EqPreset,
  HomeWidgetStyle,
  MediaSource,
  MediaTrack,
  WidgetSize,
} from '../../types/launcher';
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

import { MediaSpectrumCanvas } from './MediaSpectrumCanvas';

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

type RgbTuple = [number, number, number];

const DEFAULT_MEDIA_TINT: RgbTuple = [40, 44, 54];
const DEFAULT_FM_TINT: RgbTuple = [46, 55, 70];
const coverColorCache = new Map<string, RgbTuple>();

function clampChannel(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function muteForCardBackdrop(r: number, g: number, b: number): RgbTuple {
  // Blend slightly with warm dark charcoal so white text always keeps strong contrast
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const maxLuma = 108;
  const scale = luma > maxLuma ? maxLuma / luma : luma < 42 && luma > 1 ? 48 / luma : 1;
  const sr = r * scale;
  const sg = g * scale;
  const sb = b * scale;
  const avg = (sr + sg + sb) / 3;
  // Slightly mute over-saturated neon covers
  const sat = 0.72;
  return [
    clampChannel((avg + (sr - avg) * sat) * 0.88 + 18),
    clampChannel((avg + (sg - avg) * sat) * 0.88 + 18),
    clampChannel((avg + (sb - avg) * sat) * 0.88 + 20),
  ];
}

function parseHexColor(hex?: string | null): RgbTuple | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return muteForCardBackdrop(r, g, b);
}

function useCoverBackdropColor(
  artworkUrl: string | undefined,
  fallbackHex: string | undefined,
  isFm: boolean,
): RgbTuple {
  const fallback = useMemo<RgbTuple>(
    () => parseHexColor(fallbackHex) ?? (isFm ? DEFAULT_FM_TINT : DEFAULT_MEDIA_TINT),
    [fallbackHex, isFm],
  );
  const [rgb, setRgb] = useState<RgbTuple>(fallback);

  useEffect(() => {
    setRgb(fallback);
    if (!artworkUrl || typeof document === 'undefined' || typeof Image === 'undefined') return;
    const cached = coverColorCache.get(artworkUrl);
    if (cached) {
      setRgb(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 16;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const pr = data[i];
          const pg = data[i + 1];
          const pb = data[i + 2];
          const max = Math.max(pr, pg, pb);
          const min = Math.min(pr, pg, pb);
          const weight = 0.35 + (max - min) / 255;
          rSum += pr * weight;
          gSum += pg * weight;
          bSum += pb * weight;
          wSum += weight;
        }
        if (wSum > 0) {
          const muted = muteForCardBackdrop(rSum / wSum, gSum / wSum, bSum / wSum);
          coverColorCache.set(artworkUrl, muted);
          setRgb(muted);
        }
      } catch {
        // Ignore CORS-tainted canvas reads and keep fallback tint
      }
    };
    img.src = artworkUrl;
    return () => {
      cancelled = true;
    };
  }, [artworkUrl, fallback]);

  return rgb;
}

const CompactMediaProgress: React.FC<{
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
}> = React.memo(({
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

const MediaTrackProgress: React.FC<{
  variant: 'stage' | 'fullscreen';
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  fallbackSec?: number;
  isFm?: boolean;
  hasTrack: boolean;
  durationSec: number;
  fmPresetCount?: number;
  light?: boolean;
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
  light = false,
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
        showThumb={!light}
        tone={light ? 'light' : 'accent'}
        ariaLabel={t('Позиция трека')}
      />
      <div
        className={`flex items-center justify-between font-mono-tabular text-xs ${
          light ? 'text-white/80' : 'text-zinc-600 dark:text-zinc-400'
        }`}
      >
        <span>{formatTime(elapsedSec)}</span>
        <span>{durationSec > 0 ? formatTime(durationSec) : '—:—'}</span>
      </div>
    </div>
  );
});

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

  const isExpandedStyle = widgetStyle === 'expanded';
  const [tintR, tintG, tintB] = useCoverBackdropColor(
    showArtwork ? externalArtwork : undefined,
    track?.coverTint,
    activeSource === 'fm',
  );
  const solidTint = `rgb(${tintR}, ${tintG}, ${tintB})`;
  const compactFadeGradient = `linear-gradient(90deg, rgb(${tintR}, ${tintG}, ${tintB}) 0%, rgb(${tintR}, ${tintG}, ${tintB}) 32%, rgba(${tintR}, ${tintG}, ${tintB}, 0.88) 48%, rgba(${tintR}, ${tintG}, ${tintB}, 0.42) 70%, rgba(${tintR}, ${tintG}, ${tintB}, 0.14) 100%)`;
  const columnFadeGradient = `linear-gradient(180deg, rgba(${tintR}, ${tintG}, ${tintB}, 0.72) 0%, rgba(${tintR}, ${tintG}, ${tintB}, 0.36) 36%, rgba(${tintR}, ${tintG}, ${tintB}, 0.68) 68%, rgb(${tintR}, ${tintG}, ${tintB}) 100%)`;
  const fullLeftFadeGradient = `linear-gradient(180deg, rgba(${tintR}, ${tintG}, ${tintB}, 0.7) 0%, rgba(${tintR}, ${tintG}, ${tintB}, 0.38) 38%, rgba(${tintR}, ${tintG}, ${tintB}, 0.72) 72%, rgb(${tintR}, ${tintG}, ${tintB}) 100%)`;

  const renderCoverBackdrop = (orientation: 'horizontal' | 'vertical' | 'full-left') => (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0" style={{ backgroundColor: solidTint }} />
      {showArtwork ? (
        <img
          src={externalArtwork}
          alt=""
          onError={() => setArtworkError(true)}
          className={
            orientation === 'horizontal'
              ? 'absolute inset-y-0 right-0 h-full w-[72%] object-cover object-center'
              : 'absolute inset-0 w-full h-full object-cover object-center'
          }
        />
      ) : (
        <div className="absolute inset-0">
          <div
            className="absolute inset-0 opacity-45"
            style={{
              background:
                orientation === 'horizontal'
                  ? `radial-gradient(circle at 82% 50%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 32%, transparent 64%)`
                  : `radial-gradient(circle at 50% 34%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.05) 40%, transparent 72%)`,
            }}
          />
          <div
            className={
              orientation === 'horizontal'
                ? 'absolute right-5 top-1/2 -translate-y-1/2 opacity-[0.12] text-white'
                : 'absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 opacity-[0.10] text-white'
            }
          >
            {activeSource === 'fm' ? (
              <Radio className={orientation === 'horizontal' ? 'w-24 h-24' : 'w-32 h-32'} />
            ) : (
              <Disc3 className={orientation === 'horizontal' ? 'w-24 h-24' : 'w-32 h-32'} />
            )}
          </div>
        </div>
      )}
      <div
        className="absolute inset-0"
        style={{
          background:
            orientation === 'horizontal'
              ? compactFadeGradient
              : orientation === 'full-left'
                ? fullLeftFadeGradient
                : columnFadeGradient,
        }}
      />
    </div>
  );

  const renderCompactPlayer = () => {
    const isFm = activeSource === 'fm';
    const sourceDisplayName = nativeMediaApp?.name || getSourceLabel(activeSource);

    return (
      <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-between gap-2">
        {/* Top Row: Source app icon + label | optional Favorite (expanded style) + Size toggle */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={handleOpenSourceApp}
            title={audioAppTitle}
            aria-label={audioAppTitle}
            className="flex items-center gap-2 min-w-0 text-left text-white/95 hover:text-white cursor-pointer car-transition"
          >
            {nativeMediaApp?.iconDataUrl ? (
              <img
                src={nativeMediaApp.iconDataUrl}
                alt={nativeMediaApp.name || t('Аудиоприложение')}
                className="w-5 h-5 rounded-full object-contain shrink-0 bg-white/90 p-0.5"
              />
            ) : (
              <span className="w-5.5 h-5.5 rounded-full bg-white text-zinc-900 flex items-center justify-center shrink-0">
                <SourceAppIcon className="w-3.5 h-3.5" />
              </span>
            )}
            <span className="text-xs sm:text-[13px] font-medium truncate drop-shadow-xs">
              {sourceDisplayName}
            </span>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            {isExpandedStyle && (
              <button
                type="button"
                disabled={!track || isFm}
                onClick={onToggleLike}
                aria-label={t('В избранное')}
                title={t('В избранное')}
                className={`w-8 h-8 rounded-xl flex items-center justify-center car-transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${
                  isLiked && track && !isFm
                    ? 'text-white hover:bg-white/15'
                    : 'text-white/80 hover:text-white hover:bg-white/15'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked && track && !isFm ? 'fill-current' : ''}`} />
              </button>
            )}
            <WidgetSizeButton size={size} onCycle={onCycleSize} light />
          </div>
        </div>

        {/* Middle-Left: Title + Artist */}
        <div className="min-w-0 max-w-[68%] flex flex-col justify-center gap-0.5">
          {isFm ? (
            <>
              <h3 className="font-display text-base sm:text-lg font-bold text-white leading-tight truncate drop-shadow-xs">
                {t('FM {} МГц', fmFrequency)}
              </h3>
              <p className="text-xs sm:text-sm text-white/85 truncate drop-shadow-xs">
                {t('FM Радио ГУ')}
              </p>
            </>
          ) : track ? (
            <>
              <h3
                onClick={onOpenFullMedia}
                className="font-display text-base sm:text-lg font-bold text-white leading-tight truncate cursor-pointer hover:underline drop-shadow-xs"
              >
                {track.title}
              </h3>
              <p className="text-xs sm:text-sm text-white/85 truncate drop-shadow-xs">
                {track.artist}
              </p>
            </>
          ) : (
            <>
              <h3 className="font-display text-base font-bold text-white leading-tight truncate drop-shadow-xs">
                {activeSource === 'bluetooth' ? t('Нет BT Audio потока') : t('Треки не выбраны')}
              </h3>
              {activeSource === 'bluetooth' && (
                <p className="text-xs sm:text-sm text-white/80 truncate">
                  {t('Подключите устройство')}
                </p>
              )}
            </>
          )}
        </div>

        {/* Lower-Left Controls + Bottom Full-Width White Progress Bar */}
        <div className="flex flex-col gap-1 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 -ml-1.5">
              <button
                type="button"
                disabled={!canSkipTracks || isFm}
                onClick={onPrev}
                aria-label={t('Предыдущий трек')}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-40 car-transition cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current drop-shadow-xs" />
              </button>

              <button
                type="button"
                disabled={!canTogglePlayback}
                onClick={onTogglePlay}
                aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-40 car-transition cursor-pointer shrink-0"
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7 fill-current drop-shadow-xs" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-0.5 drop-shadow-xs" />
                )}
              </button>

              <button
                type="button"
                disabled={!canSkipTracks || isFm}
                onClick={onNext}
                aria-label={t('Следующий трек')}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-40 car-transition cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current drop-shadow-xs" />
              </button>
            </div>

            {!isFm && activeSource !== 'bluetooth' && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={t('Выбрать аудиофайлы')}
                aria-label={t('Выбрать аудиофайлы')}
                className="w-9 h-9 -mr-1 rounded-xl flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 active:scale-[0.95] car-transition cursor-pointer shrink-0"
              >
                <CirclePlus className="w-5.5 h-5.5 drop-shadow-xs" />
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
            showTimes={isExpandedStyle}
            light
            onSeek={onSeek}
          />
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
        className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-xs border border-white/20 flex items-center justify-center text-white car-transition cursor-pointer shrink-0 overflow-hidden"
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

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        title={t('Выбрать аудиофайлы')}
        aria-label={t('Выбрать аудиофайлы')}
        className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-xs border border-white/20 flex items-center justify-center text-white car-transition cursor-pointer shrink-0"
      >
        <FolderOpen className="w-5 h-5" />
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
      className={`w-10 h-10 rounded-xl border flex items-center justify-center car-transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 backdrop-blur-xs ${
        isLiked && track && activeSource !== 'fm'
          ? 'text-white bg-white/25 border-white/35'
          : 'text-white/85 hover:text-white bg-white/15 hover:bg-white/25 border-white/20'
      }`}
    >
      <Heart className={`w-5 h-5 ${isLiked && track && activeSource !== 'fm' ? 'fill-current' : ''}`} />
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
              ? 'text-white bg-white/20'
              : 'text-white/65 hover:text-white hover:bg-white/15'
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
        className="w-12 h-12 rounded-xl flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-40 car-transition cursor-pointer shrink-0"
      >
        <SkipBack className="w-6 h-6 fill-current drop-shadow-xs" />
      </button>

      <button
        type="button"
        disabled={!canTogglePlayback}
        onClick={onTogglePlay}
        aria-label={isPlaying ? t('Пауза') : t('Воспроизвести')}
        className="w-14 h-14 rounded-full bg-white text-zinc-900 hover:bg-white/90 flex items-center justify-center disabled:opacity-40 car-transition cursor-pointer shrink-0 shadow-sm"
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
        className="w-12 h-12 rounded-xl flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-40 car-transition cursor-pointer shrink-0"
      >
        <SkipForward className="w-6 h-6 fill-current drop-shadow-xs" />
      </button>

      {size === 'full' && onToggleRepeat && (
        <button
          type="button"
          onClick={onToggleRepeat}
          aria-label={t('Повтор')}
          title={t('Повтор')}
          className={`w-11 h-11 rounded-xl flex items-center justify-center car-transition cursor-pointer shrink-0 ${
            repeat
              ? 'text-white bg-white/20'
              : 'text-white/65 hover:text-white hover:bg-white/15'
          }`}
        >
          <Repeat className="w-5 h-5" />
        </button>
      )}
    </div>
  );

  const renderSourceSwitcher = (maxWidthClass = 'w-full') => (
    <div
      role="radiogroup"
      aria-label={t('Источник аудио')}
      className={`grid grid-cols-4 gap-1 p-1 rounded-full bg-black/25 backdrop-blur-xs border border-white/15 shrink-0 ${maxWidthClass}`}
    >
      {(['local', 'bluetooth', 'fm', 'usb'] as MediaSource[]).map((src) => {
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
            className={`min-h-[34px] rounded-full flex items-center justify-center car-transition cursor-pointer ${
              active
                ? 'bg-white text-zinc-900 shadow-xs'
                : 'text-white/75 hover:text-white hover:bg-white/10'
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}
    </div>
  );

  const renderPlayerStage = (isFullLeft: boolean) => {
    if (activeSource === 'fm') {
      return (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 text-center">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-xs border border-white/25 text-white flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="text-left">
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-white drop-shadow-xs">
                {t('FM {} МГц', fmFrequency)}
              </div>
              {fmStatusText && (
                <div className="text-[11px] text-white/75">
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
                className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-mono-tabular font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
                0.1
              </button>
              {onSaveFmPreset && (
                <button
                  type="button"
                  onClick={() => onSaveFmPreset(`FM ${fmFrequency}`)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-white text-zinc-900 hover:bg-white/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-mono-tabular font-semibold inline-flex items-center gap-1 cursor-pointer"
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
            onCanvasClick={() => setIsVisualizerFullscreen(true)}
            className={isFullLeft ? 'h-12 w-full max-w-sm' : 'h-9 w-full max-w-[240px]'}
          />

          {!isFullLeft && size !== 'compact' && fmPresets.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 w-full max-w-md">
              {fmPresets.map((p) => (
                <div
                  key={p.freq}
                  className="p-2 rounded-xl bg-white/12 backdrop-blur-xs border border-white/15 text-white text-center"
                >
                  <div className="font-mono-tabular text-xs font-semibold">{p.freq}</div>
                  <div className="text-[10px] text-white/75 truncate">{p.name}</div>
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
              } rounded-full bg-white/15 backdrop-blur-xs border border-white/20 flex items-center justify-center text-white`}
            >
              <Disc3 className={isFullLeft ? 'w-8 h-8' : 'w-6 h-6'} />
            </div>
          )}
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-white drop-shadow-xs">
              {activeSource === 'bluetooth' ? t('Нет BT Audio потока') : t('Треки не выбраны')}
            </div>
            {size !== 'compact' && (
              <div className="text-[11px] text-white/80 leading-relaxed">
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
              className="min-h-[36px] px-3.5 rounded-xl bg-white text-zinc-900 hover:bg-white/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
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
            } text-white drop-shadow-xs truncate`}
          >
            {track.title}
          </h3>
          <p className="text-xs sm:text-sm text-white/85 truncate drop-shadow-xs">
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
          light
          onSeek={onSeek}
        />
      </div>
    );
  };

  return (
    <section
      className={`md-card relative flex flex-col justify-between h-full min-h-0 overflow-hidden ${
        size !== 'full' ? 'border-transparent!' : ''
      } ${
        isExpandedStyle ? 'gap-2' : 'gap-1'
      } ${
        size === 'full'
          ? 'p-3 sm:p-4'
          : size === 'compact'
            ? isExpandedStyle
              ? 'p-3.5'
              : 'p-3'
            : isExpandedStyle
              ? 'p-4'
              : 'p-3.5'
      }`}
    >
      {size !== 'full' && renderCoverBackdrop(size === 'compact' ? 'horizontal' : 'vertical')}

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
        <div className="relative z-10 flex items-center justify-between gap-2 shrink-0">
          {renderTopLeftCornerActions()}

          <div className="flex items-center gap-1.5 shrink-0">
            {renderFavoriteButton()}
            <WidgetSizeButton size={size} onCycle={onCycleSize} light />
          </div>
        </div>
      ) : null}

      {size === 'full' ? (
        /* FULL (6/6): Left column = Cover-art backdrop Player + Transport + Source Bar | Right column = Playlist / Visualizer / DSP */
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
          {/* Left: Top Corners + Player + Controls + Source Switcher over cover art backdrop */}
          <div className="relative overflow-hidden rounded-2xl p-4 flex flex-col justify-between gap-2 min-h-0 h-full">
            {renderCoverBackdrop('full-left')}

            <div className="relative z-10 flex items-center justify-between gap-2 shrink-0">
              {renderTopLeftCornerActions()}
              {renderFavoriteButton()}
            </div>

            <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center">
              {renderPlayerStage(true)}
            </div>

            <div className="relative z-10 flex flex-col gap-1.5 shrink-0">
              {renderTransportControls(true)}
              {renderSourceSwitcher('w-full max-w-sm mx-auto')}
            </div>
          </div>

          {/* Right: Size control + Список / Визуал / DSP */}
          <div className="min-h-0 h-full flex flex-col gap-3 pt-1 md:pt-0">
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
                        : usingExternalMedia && externalMedia?.active
                          ? (externalMedia.queue?.length ?? 0) > 0
                            ? externalMedia.queueTitle
                              ? `${externalMedia.queueTitle} (${externalMedia.queue!.length})`
                              : t('Очередь ({})', externalMedia.queue!.length)
                            : externalMediaHistory.length > 0
                              ? t('История ({})', externalMediaHistory.length)
                              : t('Очередь (0)')
                          : t('Треки ({})', tracks.length)}
                </span>
                {rightView === 'list' && usingExternalMedia && externalMedia?.active && (externalMedia.queue?.length ?? 0) === 0 && externalMediaHistory.length > 0 && onClearExternalMediaHistory && (
                  <button
                    type="button"
                    onClick={onClearExternalMediaHistory}
                    className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                  >
                    {t('Очистить')}
                  </button>
                )}
                {rightView === 'list' && !(usingExternalMedia && externalMedia?.active) && activeSource !== 'bluetooth' && activeSource !== 'fm' && (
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
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate">
                        {t('Компенсация громкости от скорости')}
                      </span>
                      {audioSettings.speedVolumeComp &&
                        speedVolumeStatus &&
                        speedVolumeStatus.boost > 0 && (
                          <span className="font-mono-tabular text-[11px] font-semibold text-[var(--accent-color)] shrink-0">
                            +{speedVolumeStatus.boost}%
                          </span>
                        )}
                    </div>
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
            ) : usingExternalMedia && externalMedia?.active ? (
              (externalMedia.queue?.length ?? 0) > 0 ? (
                <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto car-scroll pr-1">
                  {externalMedia.queue!.map((item, idx) => {
                    const isActiveItem =
                      externalMedia.activeQueueItemId != null
                        ? item.queueId === externalMedia.activeQueueItemId
                        : item.title === externalMedia.title &&
                          (!item.artist || item.artist === externalMedia.artist);
                    const canJump =
                      Number.isSafeInteger(item.queueId) &&
                      item.queueId >= 0 &&
                      typeof onSkipToExternalQueueItem === 'function';
                    return (
                      <button
                        key={`${item.queueId}-${idx}`}
                        type="button"
                        disabled={!canJump}
                        onClick={() => {
                          if (canJump) onSkipToExternalQueueItem(item.queueId);
                        }}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-left ${
                          canJump ? 'cursor-pointer' : 'cursor-default'
                        } ${
                          isActiveItem
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                            : 'bg-zinc-50 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{item.title}</div>
                          <div className="text-xs opacity-70 truncate">
                            {item.artist || externalMedia.appName || externalMedia.packageName || 'MediaSession'}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-xs shrink-0">
                          {item.durationSec && item.durationSec > 0 ? formatTime(item.durationSec) : '—:—'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : externalMediaHistory.length > 0 ? (
                <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto car-scroll pr-1">
                  <div className="px-2.5 py-2 rounded-xl bg-zinc-50 dark:bg-[#333742]/70 border border-zinc-200/70 dark:border-zinc-700/70 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t(
                      '{} не передаёт полный плейлист — показана история прослушивания',
                      externalMedia.appName || externalMedia.packageName || t('Внешний плеер'),
                    )}
                  </div>
                  {externalMediaHistory.map((item) => {
                    const isCurrentHistoryItem =
                      item.title === externalMedia.title &&
                      (!externalMedia.artist || item.artist === externalMedia.artist) &&
                      (!externalMedia.packageName || item.packageName === externalMedia.packageName);
                    return (
                      <div
                        key={item.key}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-left ${
                          isCurrentHistoryItem
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                            : 'bg-zinc-50 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{item.title}</div>
                          <div className="text-xs opacity-70 truncate">
                            {item.artist}
                            {item.appName && item.appName !== item.artist ? ` · ${item.appName}` : ''}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-xs shrink-0">
                          {item.durationSec && item.durationSec > 0 ? formatTime(item.durationSec) : '—:—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 px-4 text-xs text-zinc-500 dark:text-zinc-400">
                  <ListMusic className="w-7 h-7 opacity-40" />
                  <span>
                    {t(
                      '{} не передаёт список треков через MediaSession',
                      externalMedia.appName || externalMedia.packageName || t('Внешний плеер'),
                    )}
                  </span>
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
        <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-between gap-2">
          {renderPlayerStage(false)}
          {renderTransportControls(false)}
          {renderSourceSwitcher('w-full')}
        </div>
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
            } inset-0 z-[45] flex flex-col justify-between gap-3 bg-[#F4F5F7] dark:bg-[#21232A] text-[#1E2024] dark:text-[#F1F2F4] p-3 sm:p-5 select-none`}
          >
            {/* Full-Viewport Interactive Canvas Visualizer (click Canvas to collapse) */}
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
                onModeChange={handleVisualizerModeChange}
                onCanvasClick={() => setIsVisualizerFullscreen(false)}
                overlayHeader={
                  <div className="inline-flex flex-col min-w-0 max-w-full">
                    <h2 className="font-display text-base sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-white truncate drop-shadow-sm">
                      {activeSource === 'fm'
                        ? t('FM {} МГц', fmFrequency)
                        : track
                          ? track.title
                          : getSourceLabel(activeSource)}
                    </h2>
                    <div className="my-1.5 h-px w-full bg-zinc-900/15 dark:bg-white/20" aria-hidden="true" />
                    <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300/85 truncate">
                      {activeSource === 'fm'
                        ? t('FM Радио ГУ')
                        : track
                          ? `${track.artist}${track.album ? ` · ${track.album}` : ''}`
                          : t('Визуализация спектра звука')}
                    </p>
                  </div>
                }
              />
            </div>

            {/* Bottom Strip: Progress + Transport Controls */}
            <div className="flex items-center justify-between gap-4 shrink-0 md-card px-4 py-2.5">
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

