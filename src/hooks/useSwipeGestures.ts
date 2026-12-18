import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifySwipeLock,
  computeSwipeDragRatio,
  computeVolumeDeltaStep,
  hasScrollableAncestor,
  isGestureExcludedTarget,
  resolveTrackSwipeDirection,
  type SwipeAxisLock,
  type TrackSwipeDirection,
} from '../utils/swipeGestures';

export type GestureHudState =
  | { kind: 'volume'; timestamp: number }
  | {
      kind: 'track-preview';
      direction: TrackSwipeDirection;
      ready: boolean;
      progress: number;
      dragRatio: number;
    }
  | {
      kind: 'track-committed';
      direction: TrackSwipeDirection;
      timestamp: number;
    }
  | null;

interface UseSwipeGesturesOptions {
  enabled: boolean;
  containerEl: HTMLElement | null;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onVolumeDelta: (delta: number) => void;
  hudDurationMs?: number;
}

interface ActivePointerState {
  pointerId: number;
  startX: number;
  startY: number;
  lastY: number;
  startTime: number;
  lock: SwipeAxisLock | null;
  canHorizontal: boolean;
  canVertical: boolean;
  accumDy: number;
  didMutateVolume: boolean;
}

export function useSwipeGestures({
  enabled,
  containerEl,
  onNextTrack,
  onPrevTrack,
  onVolumeDelta,
  hudDurationMs = 1250,
}: UseSwipeGesturesOptions) {
  const [hudState, setHudState] = useState<GestureHudState>(null);
  const activeRef = useRef<ActivePointerState | null>(null);
  const suppressClickUntilRef = useRef<number>(0);
  const hideTimerRef = useRef<number | null>(null);

  const callbacksRef = useRef({ onNextTrack, onPrevTrack, onVolumeDelta });
  callbacksRef.current = { onNextTrack, onPrevTrack, onVolumeDelta };

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHudDismiss = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setHudState((curr) => (curr && curr.kind !== 'track-preview' ? null : curr));
      hideTimerRef.current = null;
    }, hudDurationMs);
  }, [clearHideTimer, hudDurationMs]);

  useEffect(() => {
    if (!enabled) {
      activeRef.current = null;
      clearHideTimer();
      setHudState(null);
    }
  }, [enabled, clearHideTimer]);

  useEffect(() => {
    return () => {
      clearHideTimer();
    };
  }, [clearHideTimer]);

  useEffect(() => {
    if (!enabled || !containerEl) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (!e.isPrimary) {
        activeRef.current = null;
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isGestureExcludedTarget(e.target)) return;

      const canHorizontal = !hasScrollableAncestor(e.target, 'x', containerEl);
      const canVertical = !hasScrollableAncestor(e.target, 'y', containerEl);
      if (!canHorizontal && !canVertical) return;

      activeRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastY: e.clientY,
        startTime: performance.now(),
        lock: null,
        canHorizontal,
        canVertical,
        accumDy: 0,
        didMutateVolume: false,
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const st = activeRef.current;
      if (!st || st.pointerId !== e.pointerId) return;

      if (e.pointerType === 'mouse' && e.buttons === 0) {
        activeRef.current = null;
        return;
      }

      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;

      if (!st.lock) {
        const nextLock = classifySwipeLock(dx, dy, st.canHorizontal, st.canVertical);
        if (!nextLock) return;
        st.lock = nextLock;
        st.lastY = e.clientY;
        st.accumDy = 0;
        clearHideTimer();
        window.getSelection?.()?.removeAllRanges();
      }

      if (st.lock === 'horizontal') {
        const dir: TrackSwipeDirection = dx < 0 ? 'prev' : 'next';
        const absX = Math.abs(dx);
        const progress = Math.min(1, absX / 48);
        setHudState({
          kind: 'track-preview',
          direction: dir,
          ready: absX >= 48,
          progress,
          dragRatio: computeSwipeDragRatio(dx),
        });
        return;
      }

      if (st.lock === 'vertical') {
        const deltaY = e.clientY - st.lastY;
        st.lastY = e.clientY;
        st.accumDy += deltaY;

        const { stepDelta, remainderPx } = computeVolumeDeltaStep(st.accumDy, 6);
        st.accumDy = remainderPx;
        if (stepDelta !== 0) {
          st.didMutateVolume = true;
          callbacksRef.current.onVolumeDelta(stepDelta);
        }
        setHudState({ kind: 'volume', timestamp: Date.now() });
      }
    };

    const finishGesture = (e: PointerEvent, cancelled: boolean) => {
      const st = activeRef.current;
      if (!st || st.pointerId !== e.pointerId) return;
      activeRef.current = null;

      if (st.lock === 'horizontal') {
        suppressClickUntilRef.current = performance.now() + 260;
        if (!cancelled) {
          const dx = e.clientX - st.startX;
          const elapsed = performance.now() - st.startTime;
          const dir = resolveTrackSwipeDirection(dx, elapsed);
          if (dir === 'next') {
            callbacksRef.current.onNextTrack();
            setHudState({ kind: 'track-committed', direction: 'next', timestamp: Date.now() });
            scheduleHudDismiss();
            return;
          }
          if (dir === 'prev') {
            callbacksRef.current.onPrevTrack();
            setHudState({ kind: 'track-committed', direction: 'prev', timestamp: Date.now() });
            scheduleHudDismiss();
            return;
          }
        }
        setHudState(null);
        return;
      }

      if (st.lock === 'vertical') {
        if (st.didMutateVolume) {
          suppressClickUntilRef.current = performance.now() + 260;
          setHudState({ kind: 'volume', timestamp: Date.now() });
          scheduleHudDismiss();
        } else {
          setHudState(null);
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => finishGesture(e, false);
    const handlePointerCancel = (e: PointerEvent) => finishGesture(e, true);

    const handleClickCapture = (e: MouseEvent) => {
      if (performance.now() <= suppressClickUntilRef.current) {
        e.preventDefault();
        e.stopPropagation();
        suppressClickUntilRef.current = 0;
      }
    };

    containerEl.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerCancel, { passive: true });
    containerEl.addEventListener('click', handleClickCapture, true);

    return () => {
      containerEl.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      containerEl.removeEventListener('click', handleClickCapture, true);
    };
  }, [enabled, containerEl, clearHideTimer, scheduleHudDismiss]);

  return hudState;
}
