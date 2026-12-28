import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ActiveScreen } from '../types/launcher';

export type ScreenTransitionDirection = 'forward' | 'backward' | 'lift';

interface ScreenTransitionProps {
  activeScreen: ActiveScreen;
  /** Optional sub-view key (e.g. apps:obd) to also animate switches within a dock slot */
  transitionKey?: string;
  /** Canonical order of screens (derived from dock order) for directional slide */
  screenOrder: readonly ActiveScreen[];
  reduceMotion: boolean;
  children: React.ReactNode;
}

interface ScreenSlot {
  key: string;
  screen: ActiveScreen;
  node: React.ReactNode;
  direction: ScreenTransitionDirection;
}

interface TransitionState {
  currentScreen: ActiveScreen;
  currentTransitionKey: string;
  currentKey: string;
  seq: number;
  entering: boolean;
  direction: ScreenTransitionDirection;
  exiting: ScreenSlot | null;
}

const EXIT_CLEANUP_MS = 320;
const ENTER_CLEANUP_MS = 500;

function resolveDirection(
  from: ActiveScreen,
  to: ActiveScreen,
  order: readonly ActiveScreen[],
  fromTransitionKey?: string,
  toTransitionKey?: string,
): ScreenTransitionDirection {
  if (from === to && fromTransitionKey && toTransitionKey && fromTransitionKey !== toTransitionKey) {
    if (toTransitionKey.endsWith(':none')) return 'backward';
    return 'forward';
  }
  if (from === 'home' && (to === 'weather' || to === 'checklist')) {
    return 'lift';
  }
  if ((from === 'weather' || from === 'checklist') && to === 'home') {
    return 'backward';
  }
  if (from === 'home') return 'forward';
  if (to === 'home') return 'backward';

  const fromIdx = order.indexOf(from);
  const toIdx = order.indexOf(to);
  if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
    return toIdx > fromIdx ? 'forward' : 'backward';
  }
  return 'forward';
}

let cachedReducedMotionQuery: MediaQueryList | null = null;

function isReducedMotionPreferred(reduceMotion: boolean): boolean {
  if (reduceMotion) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (!cachedReducedMotionQuery) {
      cachedReducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    }
    return cachedReducedMotionQuery.matches;
  }
  return false;
}

export const ScreenTransition: React.FC<ScreenTransitionProps> = ({
  activeScreen,
  transitionKey,
  screenOrder,
  reduceMotion,
  children,
}) => {
  const effectiveKey = transitionKey ?? activeScreen;
  const committedNodeRef = useRef<React.ReactNode>(children);
  const [state, setState] = useState<TransitionState>(() => ({
    currentScreen: activeScreen,
    currentTransitionKey: effectiveKey,
    currentKey: `${effectiveKey}-0`,
    seq: 0,
    entering: false,
    direction: 'forward',
    exiting: null,
  }));

  if (state.currentScreen !== activeScreen || state.currentTransitionKey !== effectiveKey) {
    const nextSeq = state.seq + 1;
    const nextKey = `${effectiveKey}-${nextSeq}`;
    if (isReducedMotionPreferred(reduceMotion)) {
      setState({
        currentScreen: activeScreen,
        currentTransitionKey: effectiveKey,
        currentKey: nextKey,
        seq: nextSeq,
        entering: false,
        direction: 'forward',
        exiting: null,
      });
    } else {
      const direction = resolveDirection(
        state.currentScreen,
        activeScreen,
        screenOrder,
        state.currentTransitionKey,
        effectiveKey,
      );
      setState({
        currentScreen: activeScreen,
        currentTransitionKey: effectiveKey,
        currentKey: nextKey,
        seq: nextSeq,
        entering: true,
        direction,
        exiting: {
          key: state.currentKey,
          screen: state.currentScreen,
          node: committedNodeRef.current,
          direction,
        },
      });
    }
  }

  useLayoutEffect(() => {
    committedNodeRef.current = children;
  });

  const activeSeq = state.seq;
  const hasExiting = state.exiting !== null;
  const isEntering = state.entering;

  useEffect(() => {
    if (!hasExiting) return;
    const exitTimer = window.setTimeout(() => {
      setState((cur) => (cur.seq === activeSeq ? { ...cur, exiting: null } : cur));
    }, EXIT_CLEANUP_MS);
    return () => window.clearTimeout(exitTimer);
  }, [activeSeq, hasExiting]);

  useEffect(() => {
    if (!isEntering) return;
    const enterTimer = window.setTimeout(() => {
      setState((cur) => (cur.seq === activeSeq ? { ...cur, entering: false } : cur));
    }, ENTER_CLEANUP_MS);
    return () => window.clearTimeout(enterTimer);
  }, [activeSeq, isEntering]);

  const enterClass = state.entering
    ? state.direction === 'backward'
      ? 'md-screen-enter-backward'
      : state.direction === 'lift'
        ? 'md-screen-enter-lift'
        : 'md-screen-enter-forward'
    : '';

  const exitClass = state.exiting
    ? state.exiting.direction === 'backward'
      ? 'md-screen-exit-backward'
      : state.exiting.direction === 'lift'
        ? 'md-screen-exit-lift'
        : 'md-screen-exit-forward'
    : '';

  return (
    <div className="relative h-full w-full overflow-hidden">
      {state.exiting && (
        <div
          key={state.exiting.key}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-0 h-full w-full overflow-hidden ${exitClass}`}
        >
          {state.exiting.node}
        </div>
      )}
      <div
        key={state.currentKey}
        data-active-screen={state.currentScreen}
        className={`relative z-10 h-full w-full overflow-hidden ${enterClass}`}
      >
        {children}
      </div>
    </div>
  );
};
