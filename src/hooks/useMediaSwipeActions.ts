import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { FmPreset } from './useAudioEngine';
import type { MediaSource } from '../types/launcher';

interface UseMediaSwipeActionsParams {
  activeSource: MediaSource;
  fmFrequency: string;
  fmPresets: FmPreset[];
  currentTrackId: string | null;
  setFmFrequency: (freq: string) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  toggleLike: (trackId: string) => void;
  setShuffle: Dispatch<SetStateAction<boolean>>;
  setRepeat: Dispatch<SetStateAction<boolean>>;
}

export function useMediaSwipeActions({
  activeSource,
  fmFrequency,
  fmPresets,
  currentTrackId,
  setFmFrequency,
  nextTrack,
  prevTrack,
  toggleLike,
  setShuffle,
  setRepeat,
}: UseMediaSwipeActionsParams) {
  const stepFmBySwipe = useCallback(
    (dir: 1 | -1) => {
      if (fmPresets.length > 0) {
        const idx = fmPresets.findIndex((p) => p.freq === fmFrequency);
        const nextIdx =
          idx >= 0
            ? (idx + dir + fmPresets.length) % fmPresets.length
            : dir > 0
              ? 0
              : fmPresets.length - 1;
        setFmFrequency(fmPresets[nextIdx].freq);
        return;
      }
      const cur = parseFloat(fmFrequency);
      const base = Number.isFinite(cur) ? cur : 101.2;
      let next = Number((base + dir * 0.1).toFixed(1));
      if (next > 108.0) next = 87.5;
      if (next < 87.5) next = 108.0;
      setFmFrequency(next.toFixed(1));
    },
    [fmFrequency, fmPresets, setFmFrequency],
  );

  const handleSwipeNext = useCallback(() => {
    if (activeSource === 'fm') {
      stepFmBySwipe(1);
    } else {
      nextTrack();
    }
  }, [activeSource, nextTrack, stepFmBySwipe]);

  const handleSwipePrev = useCallback(() => {
    if (activeSource === 'fm') {
      stepFmBySwipe(-1);
    } else {
      prevTrack();
    }
  }, [activeSource, prevTrack, stepFmBySwipe]);

  const handleToggleLikeCurrent = useCallback(() => {
    if (currentTrackId) toggleLike(currentTrackId);
  }, [currentTrackId, toggleLike]);

  const handleToggleShuffle = useCallback(() => setShuffle((s) => !s), [setShuffle]);
  const handleToggleRepeat = useCallback(() => setRepeat((r) => !r), [setRepeat]);

  return {
    handleSwipeNext,
    handleSwipePrev,
    handleToggleLikeCurrent,
    handleToggleShuffle,
    handleToggleRepeat,
  };
}
