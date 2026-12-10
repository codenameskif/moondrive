import { useCallback, useEffect, useRef, useState } from 'react';
import { EQ_FREQ_LABELS } from '../data/defaults';
import type { AudioSettings, MediaSource, MediaTrack } from '../types/launcher';
import type { ExternalMediaSessionState, NativeMediaControlAction } from '../types/nativeBridge';
import { recordAppError } from '../utils/errorLog';
import { t } from '../utils/i18n';
import { getNativeBridge, parseBridgePayload, subscribeNativeEvent } from '../utils/nativeBridge';

const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];
const FM_PRESETS_KEY = 'moondrive_fm_presets_v1';
const LEGACY_FM_PRESETS_KEY = 'monodrive_fm_presets_v1';

export interface FmPreset {
  freq: string;
  name: string;
}

function loadFmPresets(): FmPreset[] {
  try {
    const raw =
      localStorage.getItem(FM_PRESETS_KEY) ??
      localStorage.getItem(LEGACY_FM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FmPreset[]) : [];
  } catch {
    return [];
  }
}

export function computeEffectiveVolume(
  baseVolume: number,
  speedVolumeComp: boolean,
  speedKmh: number | null,
): number {
  const clampedBase = Math.min(100, Math.max(0, Math.round(baseVolume)));
  if (clampedBase <= 0) return 0;
  if (!speedVolumeComp || speedKmh === null || !Number.isFinite(speedKmh) || speedKmh <= 0) {
    return clampedBase;
  }
  return Math.min(100, Math.round(clampedBase + speedKmh * 0.12));
}

export function useAudioEngine(
  audioSettings: AudioSettings,
  speedKmh: number | null,
  interceptExternalMedia = true,
) {
  const [tracks, setTracks] = useState<MediaTrack[]>([]);
  const [trackIndex, setTrackIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<boolean>(true);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [activeSource, setActiveSource] = useState<MediaSource>('local');
  const [fmFrequency, setFmFrequencyState] = useState<string>('87.5');
  const [fmPresets, setFmPresets] = useState<FmPreset[]>(() => loadFmPresets());
  const [externalMedia, setExternalMedia] = useState<ExternalMediaSessionState | null>(null);
  const [externalElapsedSec, setExternalElapsedSec] = useState<number>(0);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const tracksRef = useRef<MediaTrack[]>([]);
  tracksRef.current = tracks;
  const prevExternalMediaRef = useRef<ExternalMediaSessionState | null>(null);
  const lastExternalSeekRef = useRef<{ targetSec: number; at: number } | null>(null);
  const externalSeekTimerRef = useRef<number | null>(null);
  const lastExternalSeekSentAtRef = useRef<number>(0);
  const pendingExternalSeekSecRef = useRef<number | null>(null);

  const localTrack: MediaTrack | null = tracks[trackIndex] ?? null;

  const usingExternalMedia =
    interceptExternalMedia &&
    Boolean(externalMedia?.active) &&
    activeSource !== 'fm' &&
    (!localTrack || activeSource === 'bluetooth');

  const hasNativeMediaBridge = typeof getNativeBridge()?.mediaControl === 'function';
  const canControlExternalMedia =
    usingExternalMedia ||
    (interceptExternalMedia &&
      hasNativeMediaBridge &&
      activeSource !== 'fm' &&
      (!localTrack || activeSource === 'bluetooth'));

  const currentTrack: MediaTrack | null = usingExternalMedia && externalMedia
    ? {
        id: `ext-${externalMedia.packageName || 'session'}`,
        title: externalMedia.title || externalMedia.appName || t('Внешний плеер'),
        artist: externalMedia.artist || externalMedia.appName || 'Android MediaSession',
        album: externalMedia.album || externalMedia.appName || '',
        durationSec: externalMedia.durationSec ?? 0,
        source: 'bluetooth',
        coverTint: '#18181B',
      }
    : localTrack;

  const effectiveIsPlaying = usingExternalMedia
    ? Boolean(externalMedia?.isPlaying)
    : isPlaying;

  const effectiveElapsedSec = usingExternalMedia ? externalElapsedSec : elapsedSec;

  const effectiveVolume = computeEffectiveVolume(
    audioSettings.volume,
    audioSettings.speedVolumeComp,
    speedKmh,
  );

  useEffect(() => {
    localStorage.setItem(FM_PRESETS_KEY, JSON.stringify(fmPresets));
  }, [fmPresets]);

  // Listen to Android MediaSession bridge events
  useEffect(() => {
    if (!interceptExternalMedia) {
      prevExternalMediaRef.current = null;
      lastExternalSeekRef.current = null;
      if (externalSeekTimerRef.current !== null) {
        window.clearTimeout(externalSeekTimerRef.current);
        externalSeekTimerRef.current = null;
      }
      setExternalMedia(null);
      setExternalElapsedSec(0);
      return;
    }

    const applySession = (session: ExternalMediaSessionState | null) => {
      if (!session || !session.active) {
        prevExternalMediaRef.current = null;
        lastExternalSeekRef.current = null;
        setExternalMedia(null);
        setExternalElapsedSec(0);
        return;
      }
      const prev = prevExternalMediaRef.current;
      const trackChanged =
        prev?.packageName !== session.packageName || prev?.title !== session.title;
      prevExternalMediaRef.current = session;
      setExternalMedia(session);

      if (trackChanged) {
        lastExternalSeekRef.current = null;
        pendingExternalSeekSecRef.current = null;
        if (externalSeekTimerRef.current !== null) {
          window.clearTimeout(externalSeekTimerRef.current);
          externalSeekTimerRef.current = null;
        }
      }

      if (typeof session.positionSec === 'number' && Number.isFinite(session.positionSec)) {
        const nextPos = Math.max(0, Math.floor(session.positionSec));
        const recentSeek = lastExternalSeekRef.current;
        if (!trackChanged && recentSeek && Date.now() - recentSeek.at < 1500) {
          if (Math.abs(nextPos - recentSeek.targetSec) <= 3) {
            lastExternalSeekRef.current = null;
            setExternalElapsedSec(nextPos);
          }
        } else {
          lastExternalSeekRef.current = null;
          setExternalElapsedSec(nextPos);
        }
      } else if (trackChanged) {
        setExternalElapsedSec(0);
      }
    };

    const bridge = getNativeBridge();
    const initial = parseBridgePayload<ExternalMediaSessionState>(
      bridge?.getExternalMediaState?.(),
    );
    if (initial) applySession(initial);

    const onMediaEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<ExternalMediaSessionState>).detail;
      if (detail && typeof detail === 'object') {
        applySession(detail);
      }
    };
    return subscribeNativeEvent('media', onMediaEvent);
  }, [interceptExternalMedia]);

  // Smooth local progress ticker for active external Android MediaSession
  useEffect(() => {
    if (!usingExternalMedia || !externalMedia?.isPlaying) return;
    const id = window.setInterval(() => {
      setExternalElapsedSec((prev) => {
        const dur = externalMedia.durationSec ?? 0;
        if (dur > 0 && prev >= dur) return dur;
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [usingExternalMedia, externalMedia?.isPlaying, externalMedia?.durationSec]);

  const ensureAudioGraph = useCallback(() => {
    if (!audioElRef.current) {
      const el = new Audio();
      el.preload = 'metadata';
      audioElRef.current = el;
    }
    const el = audioElRef.current;

    if (!audioCtxRef.current) {
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        audioCtxRef.current = ctx;

        const srcNode = ctx.createMediaElementSource(el);
        const filters = EQ_FREQUENCIES.map((hz, i) => {
          const bq = ctx.createBiquadFilter();
          bq.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
          bq.frequency.value = hz;
          bq.Q.value = 1.0;
          bq.gain.value = audioSettings.eqBands[i] ?? 0;
          return bq;
        });

        for (let i = 0; i < filters.length - 1; i++) {
          filters[i].connect(filters[i + 1]);
        }

        const panner = ctx.createStereoPanner();
        panner.pan.value = audioSettings.balanceX / 10;

        const gain = ctx.createGain();
        gain.gain.value = effectiveVolume / 100;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        analyser.minDecibels = -85;
        analyser.maxDecibels = -15;

        srcNode.connect(filters[0]);
        filters[filters.length - 1].connect(panner);
        panner.connect(analyser);
        analyser.connect(gain);
        gain.connect(ctx.destination);

        filtersRef.current = filters;
        pannerRef.current = panner;
        masterGainRef.current = gain;
        analyserRef.current = analyser;
      } catch {
        // Fallback: HTMLAudioElement plays directly without Web Audio DSP graph
      }
    }

    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
  }, [audioSettings.balanceX, audioSettings.eqBands, effectiveVolume]);

  // Apply volume, EQ, and balance updates to real audio graph
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(
        effectiveVolume / 100,
        audioCtxRef.current.currentTime,
        0.04,
      );
    } else if (audioElRef.current) {
      audioElRef.current.volume = effectiveVolume / 100;
    }

    if (pannerRef.current && audioCtxRef.current) {
      pannerRef.current.pan.setTargetAtTime(
        audioSettings.balanceX / 10,
        audioCtxRef.current.currentTime,
        0.04,
      );
    }

    filtersRef.current.forEach((filter, idx) => {
      if (audioCtxRef.current) {
        filter.gain.setTargetAtTime(
          audioSettings.eqBands[idx] ?? 0,
          audioCtxRef.current.currentTime,
          0.04,
        );
      }
    });
  }, [effectiveVolume, audioSettings.eqBands, audioSettings.balanceX]);

  // Initialize HTMLAudioElement events once
  useEffect(() => {
    const el = audioElRef.current ?? new Audio();
    audioElRef.current = el;

    const onTimeUpdate = () => {
      setElapsedSec(Math.floor(el.currentTime));
    };
    const onLoadedMetadata = () => {
      const dur = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      if (dur > 0) {
        setTracks((prev) =>
          prev.map((t, idx) => (idx === trackIndex ? { ...t, durationSec: dur } : t)),
        );
      }
    };
    const onEnded = () => {
      const list = tracksRef.current;
      if (list.length === 0) {
        setIsPlaying(false);
        return;
      }
      if (repeat && list.length === 1) {
        el.currentTime = 0;
        void el.play();
        return;
      }
      const nextIdx = shuffle
        ? Math.floor(Math.random() * list.length)
        : (trackIndex + 1) % list.length;
      setTrackIndex(nextIdx);
      setElapsedSec(0);
    };

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('ended', onEnded);

    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('ended', onEnded);
    };
  }, [repeat, shuffle, trackIndex]);

  // Load localTrack URL into HTMLAudioElement when track changes
  useEffect(() => {
    const el = audioElRef.current;
    if (!el) return;
    if (!localTrack?.url) {
      el.pause();
      el.removeAttribute('src');
      setElapsedSec(0);
      setIsPlaying(false);
      return;
    }

    if (el.src !== localTrack.url) {
      el.src = localTrack.url;
      el.load();
      setElapsedSec(0);
      if (isPlaying) {
        ensureAudioGraph();
        void el.play().catch(() => setIsPlaying(false));
      }
    }

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: localTrack.title,
        artist: localTrack.artist,
        album: localTrack.album,
      });
    }
  }, [localTrack, ensureAudioGraph, isPlaying]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      tracksRef.current.forEach((t) => {
        if (t.url) URL.revokeObjectURL(t.url);
      });
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  const addAudioFiles = useCallback(
    (fileList: FileList | File[], source: MediaSource = 'local') => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(f.name));
      if (files.length === 0) return;

      const added: MediaTrack[] = files.map((file, i) => {
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        const parts = cleanName.split(' - ');
        return {
          id: `file-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          title: parts.length > 1 ? parts.slice(1).join(' - ') : cleanName,
          artist: parts.length > 1 ? parts[0] : source === 'usb' ? t('USB накопитель') : t('Локальный файл'),
          album: file.type || 'Audio',
          durationSec: 0,
          source,
          url: URL.createObjectURL(file),
          coverTint: '#18181B',
        };
      });

      setTracks((prev) => {
        const next = [...prev, ...added];
        if (prev.length === 0 && added.length > 0) {
          setTrackIndex(0);
        }
        return next;
      });
    },
    [],
  );

  const sendNativeSeek = useCallback((positionSec: number) => {
    const bridge = getNativeBridge();
    if (!bridge) return;
    try {
      if (typeof bridge.mediaSeek === 'function') {
        bridge.mediaSeek(positionSec);
      } else if (typeof bridge.mediaControl === 'function') {
        bridge.mediaControl('seek', positionSec);
      }
    } catch (err) {
      recordAppError({
        level: 'error',
        source: 'bridge',
        code: 'MEDIA_SEEK_INVOKE_ERROR',
        message: err instanceof Error ? err.message : t('Ошибка перемотки внешнего плеера'),
      });
    }
  }, []);

  const dispatchExternalSeek = useCallback(
    (positionSec: number) => {
      const nowMs = Date.now();
      const elapsedSinceLast = nowMs - lastExternalSeekSentAtRef.current;
      pendingExternalSeekSecRef.current = positionSec;

      if (elapsedSinceLast >= 160) {
        if (externalSeekTimerRef.current !== null) {
          window.clearTimeout(externalSeekTimerRef.current);
          externalSeekTimerRef.current = null;
        }
        lastExternalSeekSentAtRef.current = nowMs;
        pendingExternalSeekSecRef.current = null;
        sendNativeSeek(positionSec);
        return;
      }

      if (externalSeekTimerRef.current === null) {
        const waitMs = Math.max(40, 160 - elapsedSinceLast);
        externalSeekTimerRef.current = window.setTimeout(() => {
          externalSeekTimerRef.current = null;
          const pending = pendingExternalSeekSecRef.current;
          if (pending !== null) {
            pendingExternalSeekSecRef.current = null;
            lastExternalSeekSentAtRef.current = Date.now();
            sendNativeSeek(pending);
          }
        }, waitMs);
      }
    },
    [sendNativeSeek],
  );

  useEffect(() => {
    return () => {
      if (externalSeekTimerRef.current !== null) {
        window.clearTimeout(externalSeekTimerRef.current);
        externalSeekTimerRef.current = null;
      }
    };
  }, []);

  const invokeMediaControl = useCallback(
    (action: NativeMediaControlAction, positionSec = 0) => {
      if (action === 'seek') {
        sendNativeSeek(positionSec);
        return;
      }
      const bridge = getNativeBridge();
      if (typeof bridge?.mediaControl !== 'function') return;
      try {
        bridge.mediaControl(action, positionSec);
      } catch (err) {
        recordAppError({
          level: 'error',
          source: 'bridge',
          code: 'MEDIA_CONTROL_INVOKE_ERROR',
          message: err instanceof Error ? err.message : t('Ошибка управления медиаплеером ({})', action),
        });
      }
    },
    [sendNativeSeek],
  );

  const seekTo = useCallback(
    (sec: number) => {
      const safeRaw = Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0;
      const dur = currentTrack?.durationSec ?? 0;
      const targetSec = dur > 0 ? Math.min(dur, safeRaw) : safeRaw;

      if (usingExternalMedia) {
        setExternalElapsedSec(targetSec);
        lastExternalSeekRef.current = { targetSec, at: Date.now() };
        dispatchExternalSeek(targetSec);
        return;
      }
      setElapsedSec(targetSec);
      if (audioElRef.current && Number.isFinite(targetSec)) {
        audioElRef.current.currentTime = targetSec;
      }
    },
    [usingExternalMedia, currentTrack?.durationSec, dispatchExternalSeek],
  );

  const togglePlay = useCallback(() => {
    if (canControlExternalMedia) {
      const action: NativeMediaControlAction = usingExternalMedia
        ? externalMedia?.isPlaying
          ? 'pause'
          : 'play'
        : 'toggle';
      invokeMediaControl(action, 0);
      return;
    }

    const el = audioElRef.current;
    if (!localTrack?.url || !el) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      ensureAudioGraph();
      void el
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [
    canControlExternalMedia,
    usingExternalMedia,
    externalMedia?.isPlaying,
    invokeMediaControl,
    localTrack,
    ensureAudioGraph,
    isPlaying,
  ]);

  const nextTrack = useCallback(() => {
    if (canControlExternalMedia) {
      invokeMediaControl('next', 0);
      return;
    }
    if (tracks.length === 0) return;
    setTrackIndex((prev) =>
      shuffle ? Math.floor(Math.random() * tracks.length) : (prev + 1) % tracks.length,
    );
    setElapsedSec(0);
  }, [canControlExternalMedia, invokeMediaControl, shuffle, tracks.length]);

  const prevTrack = useCallback(() => {
    if (canControlExternalMedia) {
      invokeMediaControl('prev', 0);
      return;
    }
    if (tracks.length === 0) return;
    setTrackIndex((prev) => (prev - 1 + tracks.length) % tracks.length);
    setElapsedSec(0);
  }, [canControlExternalMedia, invokeMediaControl, tracks.length]);

  const selectTrack = useCallback(
    (index: number) => {
      if (!tracks[index]) return;
      setTrackIndex(index);
      setElapsedSec(0);
      ensureAudioGraph();
      setIsPlaying(true);
    },
    [ensureAudioGraph, tracks],
  );

  const toggleLike = useCallback((id: string) => {
    setLikedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  const setFmFrequency = useCallback((freq: string) => {
    setFmFrequencyState(freq);
    getNativeBridge()?.setFmFrequency?.(freq);
  }, []);

  const saveFmPreset = useCallback((freq: string, name?: string) => {
    setFmPresets((prev) => {
      const filtered = prev.filter((p) => p.freq !== freq);
      return [{ freq, name: name?.trim() || `FM ${freq}` }, ...filtered].slice(0, 6);
    });
  }, []);

  const removeFmPreset = useCallback((freq: string) => {
    setFmPresets((prev) => prev.filter((p) => p.freq !== freq));
  }, []);

  const readSpectrum = useCallback((target: Uint8Array<ArrayBuffer>) => {
    const analyser = analyserRef.current;
    if (!analyser) return false;
    analyser.getByteFrequencyData(target);
    return true;
  }, []);

  const readWaveform = useCallback((target: Uint8Array<ArrayBuffer>) => {
    const analyser = analyserRef.current;
    if (!analyser) return false;
    analyser.getByteTimeDomainData(target);
    return true;
  }, []);

  return {
    tracks,
    currentTrack,
    trackIndex,
    isPlaying: effectiveIsPlaying,
    elapsedSec: effectiveElapsedSec,
    externalMedia,
    usingExternalMedia,
    setElapsedSec: seekTo,
    shuffle,
    setShuffle,
    repeat,
    setRepeat,
    likedIds,
    toggleLike,
    activeSource,
    setActiveSource,
    fmFrequency,
    setFmFrequency,
    fmPresets,
    saveFmPreset,
    removeFmPreset,
    effectiveVolume,
    togglePlay,
    nextTrack,
    prevTrack,
    selectTrack,
    addAudioFiles,
    readSpectrum,
    readWaveform,
    eqLabels: EQ_FREQ_LABELS,
  };
}
