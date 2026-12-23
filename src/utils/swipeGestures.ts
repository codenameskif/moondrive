import type {
  SwipeGesturesSettings,
  SwipeSensitivity,
  VerticalSwipeAction,
} from '../types/launcher';

export type SwipeAxisLock = 'horizontal' | 'vertical';
export type TrackSwipeDirection = 'next' | 'prev';

const EXCLUDED_SELECTOR =
  'input, textarea, select, option, [role="slider"], [contenteditable="true"], [data-gesture-ignore="true"], [data-no-gesture="true"], .leaflet-container, [role="dialog"][aria-modal="true"]:not([data-gesture-surface="true"])';

export function isGestureExcludedTarget(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined') return false;
  const el = target instanceof Element ? target : null;
  if (!el) return false;
  return Boolean(el.closest(EXCLUDED_SELECTOR));
}

export function hasScrollableAncestor(
  target: EventTarget | null,
  axis: 'x' | 'y',
  boundary: HTMLElement | null,
): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false;
  let el: HTMLElement | null =
    target instanceof HTMLElement
      ? target
      : target instanceof Element
        ? target.parentElement
        : null;

  while (el && el !== boundary) {
    const style = window.getComputedStyle(el);
    if (axis === 'y') {
      const oy = style.overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 2) {
        return true;
      }
    } else {
      const ox = style.overflowX;
      if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 2) {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

export function classifySwipeLock(
  dx: number,
  dy: number,
  canHorizontal: boolean,
  canVertical: boolean,
): SwipeAxisLock | null {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (canHorizontal && absX >= 22 && absX > absY * 1.35) {
    return 'horizontal';
  }
  if (canVertical && absY >= 20 && absY > absX * 1.35) {
    return 'vertical';
  }
  return null;
}

export function sensitivityToPxPerPercent(sensitivity: SwipeSensitivity = 'medium'): number {
  switch (sensitivity) {
    case 'low':
      return 9;
    case 'high':
      return 3.5;
    case 'medium':
    default:
      return 6;
  }
}

export function resolveVerticalSwipeAction(
  clientX: number,
  bounds: { left: number; width: number },
  config: Pick<SwipeGesturesSettings, 'leftZoneAction' | 'rightZoneAction' | 'zoneSplit'>,
): VerticalSwipeAction {
  const hasLeft = config.leftZoneAction !== 'none';
  const hasRight = config.rightZoneAction !== 'none';

  if (!hasLeft && !hasRight) return 'none';
  if (hasLeft && !hasRight) return config.leftZoneAction;
  if (!hasLeft && hasRight) return config.rightZoneAction;

  const width = Math.max(1, bounds.width);
  const ratio = Math.min(1, Math.max(0, (clientX - bounds.left) / width));

  return ratio < 0.5 ? config.leftZoneAction : config.rightZoneAction;
}

/**
 * Converts accumulated vertical drag distance (down positive, up negative)
 * into whole percentage steps while preserving fractional pixel remainder.
 */
export function computeVolumeDeltaStep(
  accumulatedDy: number,
  pxPerPercent = 6,
  invert = false,
): { stepDelta: number; remainderPx: number } {
  const unit = Math.max(1, pxPerPercent);
  // By default, dragging up (negative dy) increases value; dragging down (positive dy) decreases it.
  const signedDy = invert ? accumulatedDy : -accumulatedDy;
  const rawSteps = Math.trunc(signedDy / unit);
  if (rawSteps === 0) {
    return { stepDelta: 0, remainderPx: accumulatedDy };
  }
  const consumedPx = (invert ? rawSteps : -rawSteps) * unit;
  return {
    stepDelta: rawSteps,
    remainderPx: accumulatedDy - consumedPx,
  };
}

export function resolveTrackSwipeDirection(
  dx: number,
  elapsedMs: number,
): TrackSwipeDirection | null {
  const absX = Math.abs(dx);
  const safeMs = Math.max(1, elapsedMs);
  const velocityPxPerMs = absX / safeMs;
  const isCommitted = absX >= 48 || (absX >= 28 && velocityPxPerMs >= 0.35);
  if (!isCommitted) return null;
  // Swipe left -> previous track; swipe right -> next track
  return dx < 0 ? 'prev' : 'next';
}

export function computeSwipeDragRatio(dx: number): number {
  return Number(Math.tanh(dx / 72).toFixed(4));
}
