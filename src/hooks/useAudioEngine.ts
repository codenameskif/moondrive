import { useCallback, useEffect, useRef, useState } from 'react';
import { EQ_FREQ_LABELS, MEDIA_TRACKS } from '../data/defaults';
import type { AudioSettings, MediaSource, MediaTrack } from '../types/launcher';

const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];

export function useAudioEngine(audioSettings: AudioSettings, speedKmh: number) {
  const [tracks] = useState<MediaTrack[]>(MEDIA_TRACKS);
  const [trackIndex, setTrackIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(48);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<boolean>(true);
  const [likedIds, setLikedIds] = useState<string[]>(['trk-1']);
  const [activeSource, setActiveSource] = useState<MediaSource>('local');
  const [fmFrequency, setFmFrequency] = useState<string>('104.2');
  const [soundPreviewActive, setSoundPreviewActive] = useState<boolean>(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const oscNodesRef = useRef<OscillatorNode[]>([]);

  const currentTrack = tracks[trackIndex] ?? tracks[0];

  const effectiveVolume = audioSettings.speedVolumeComp
    ? Math.min(100, Math.round(audioSettings.volume + speedKmh * 0.12))
    : audioSettings.volume;

  // Apply volume, EQ, and balance updates to live Web Audio chain
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      const targetGain = isPlaying && soundPreviewActive ? (effectiveVolume / 100) * 0.08 : 0;
      masterGainRef.current.gain.setTargetAtTime(targetGain, audioCtxRef.current.currentTime, 0.05);
    }
    if (pannerRef.current && audioCtxRef.current) {
      pannerRef.current.pan.setTargetAtTime(audioSettings.balanceX / 10, audioCtxRef.current.currentTime, 0.05);
    }
    filtersRef.current.forEach((filter, idx) => {
      if (audioCtxRef.current) {
        const db = audioSettings.eqBands[idx] ?? 0;
        filter.gain.setTargetAtTime(db, audioCtxRef.current.currentTime, 0.05);
      }
    });
  }, [effectiveVolume, audioSettings.eqBands, audioSettings.balanceX, isPlaying, soundPreviewActive]);

  const stopAudioOscillators = useCallback(() => {
    oscNodesRef.current.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore stopped oscillator
      }
    });
    oscNodesRef.current = [];
  }, []);

  const startAmbientSynth = useCallback(
    (freq: number) => {
      try {
        if (!audioCtxRef.current) {
          const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new Ctx();
          audioCtxRef.current = ctx;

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
          gain.gain.value = 0;

          filters[filters.length - 1].connect(panner);
          panner.connect(gain);
          gain.connect(ctx.destination);

          filtersRef.current = filters;
          pannerRef.current = panner;
          masterGainRef.current = gain;
        }

        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }

        stopAudioOscillators();

        const ratios = [1, 1.25, 1.5];
        const oscs = ratios.map((ratio, idx) => {
          const osc = ctx.createOscillator();
          osc.type = idx === 0 ? 'sine' : 'triangle';
          osc.frequency.value = freq * ratio;
          osc.connect(filtersRef.current[0]);
          osc.start();
          return osc;
        });

        oscNodesRef.current = oscs;
      } catch {
        // Browser blocked audio context or unsupported
      }
    },
    [audioSettings.balanceX, audioSettings.eqBands, stopAudioOscillators],
  );

  // Cleanup Web Audio on unmount
  useEffect(() => {
    return () => {
      stopAudioOscillators();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, [stopAudioOscillators]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || activeSource === 'fm') return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => {
        if (prev + 1 >= currentTrack.durationSec) {
          if (repeat) return 0;
          setTrackIndex((idx) => (idx + 1) % tracks.length);
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying, activeSource, currentTrack.durationSec, repeat, tracks.length]);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next && soundPreviewActive) {
        startAmbientSynth(currentTrack.baseFreq);
      } else if (!next) {
        stopAudioOscillators();
      }
      return next;
    });
  }, [soundPreviewActive, startAmbientSynth, currentTrack.baseFreq, stopAudioOscillators]);

  const toggleSoundPreview = useCallback(() => {
    setSoundPreviewActive((prev) => {
      const next = !prev;
      if (next && isPlaying) {
        startAmbientSynth(currentTrack.baseFreq);
      } else if (!next) {
        stopAudioOscillators();
      }
      return next;
    });
  }, [isPlaying, startAmbientSynth, currentTrack.baseFreq, stopAudioOscillators]);

  const nextTrack = useCallback(() => {
    setTrackIndex((prev) => {
      const nextIdx = shuffle
        ? Math.floor(Math.random() * tracks.length)
        : (prev + 1) % tracks.length;
      if (isPlaying && soundPreviewActive) {
        startAmbientSynth(tracks[nextIdx].baseFreq);
      }
      return nextIdx;
    });
    setElapsedSec(0);
  }, [shuffle, tracks, isPlaying, soundPreviewActive, startAmbientSynth]);

  const prevTrack = useCallback(() => {
    setTrackIndex((prev) => {
      const nextIdx = (prev - 1 + tracks.length) % tracks.length;
      if (isPlaying && soundPreviewActive) {
        startAmbientSynth(tracks[nextIdx].baseFreq);
      }
      return nextIdx;
    });
    setElapsedSec(0);
  }, [tracks, isPlaying, soundPreviewActive, startAmbientSynth]);

  const selectTrack = useCallback(
    (index: number) => {
      setTrackIndex(index);
      setElapsedSec(0);
      setIsPlaying(true);
      if (soundPreviewActive) {
        startAmbientSynth(tracks[index].baseFreq);
      }
    },
    [soundPreviewActive, startAmbientSynth, tracks],
  );

  const toggleLike = useCallback((id: string) => {
    setLikedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  return {
    tracks,
    currentTrack,
    trackIndex,
    isPlaying,
    elapsedSec,
    setElapsedSec,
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
    effectiveVolume,
    soundPreviewActive,
    toggleSoundPreview,
    togglePlay,
    nextTrack,
    prevTrack,
    selectTrack,
    eqLabels: EQ_FREQ_LABELS,
  };
}
