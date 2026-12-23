import { describe, expect, it } from 'vitest';
import {
  classifySwipeLock,
  computeSwipeDragRatio,
  computeVolumeDeltaStep,
  resolveTrackSwipeDirection,
  resolveVerticalSwipeAction,
  sensitivityToPxPerPercent,
} from './swipeGestures';

describe('swipeGestures utilities', () => {
  describe('classifySwipeLock', () => {
    it('locks horizontal when horizontal delta dominates vertical', () => {
      expect(classifySwipeLock(-32, 8, true, true)).toBe('horizontal');
      expect(classifySwipeLock(40, -10, true, true)).toBe('horizontal');
    });

    it('locks vertical when vertical delta dominates horizontal', () => {
      expect(classifySwipeLock(6, -28, true, true)).toBe('vertical');
      expect(classifySwipeLock(-8, 34, true, true)).toBe('vertical');
    });

    it('returns null below activation thresholds or when diagonal', () => {
      expect(classifySwipeLock(10, 4, true, true)).toBeNull();
      expect(classifySwipeLock(25, 24, true, true)).toBeNull();
    });

    it('respects axis capability flags when inside scrollable containers', () => {
      expect(classifySwipeLock(-36, 4, false, true)).toBeNull();
      expect(classifySwipeLock(4, -36, true, false)).toBeNull();
    });
  });

  describe('sensitivityToPxPerPercent', () => {
    it('maps low, medium, and high presets to expected pixel thresholds', () => {
      expect(sensitivityToPxPerPercent('low')).toBeGreaterThan(sensitivityToPxPerPercent('medium'));
      expect(sensitivityToPxPerPercent('medium')).toBeGreaterThan(sensitivityToPxPerPercent('high'));
    });
  });

  describe('resolveVerticalSwipeAction', () => {
    it('splits screen 50/50 into left and right halves when both zones are enabled', () => {
      const cfg = {
        leftZoneAction: 'brightness' as const,
        rightZoneAction: 'volume' as const,
        zoneSplit: 'half' as const,
      };
      expect(resolveVerticalSwipeAction(100, { left: 0, width: 1000 }, cfg)).toBe('brightness');
      expect(resolveVerticalSwipeAction(500, { left: 0, width: 1000 }, cfg)).toBe('volume');
      expect(resolveVerticalSwipeAction(900, { left: 0, width: 1000 }, cfg)).toBe('volume');
    });

    it('uses 50/50 split even when legacy thirds value is passed', () => {
      const cfg = {
        leftZoneAction: 'brightness' as const,
        rightZoneAction: 'volume' as const,
        zoneSplit: 'thirds' as const,
      };
      expect(resolveVerticalSwipeAction(150, { left: 0, width: 1000 }, cfg)).toBe('brightness');
      expect(resolveVerticalSwipeAction(490, { left: 0, width: 1000 }, cfg)).toBe('brightness');
      expect(resolveVerticalSwipeAction(500, { left: 0, width: 1000 }, cfg)).toBe('volume');
      expect(resolveVerticalSwipeAction(850, { left: 0, width: 1000 }, cfg)).toBe('volume');
    });

    it('expands the active zone to 100% of screen when the other zone is disabled', () => {
      const leftOnly = {
        leftZoneAction: 'volume' as const,
        rightZoneAction: 'none' as const,
        zoneSplit: 'half' as const,
      };
      expect(resolveVerticalSwipeAction(100, { left: 0, width: 1000 }, leftOnly)).toBe('volume');
      expect(resolveVerticalSwipeAction(500, { left: 0, width: 1000 }, leftOnly)).toBe('volume');
      expect(resolveVerticalSwipeAction(900, { left: 0, width: 1000 }, leftOnly)).toBe('volume');

      const rightOnly = {
        leftZoneAction: 'none' as const,
        rightZoneAction: 'brightness' as const,
        zoneSplit: 'half' as const,
      };
      expect(resolveVerticalSwipeAction(100, { left: 0, width: 1000 }, rightOnly)).toBe('brightness');
      expect(resolveVerticalSwipeAction(500, { left: 0, width: 1000 }, rightOnly)).toBe('brightness');
      expect(resolveVerticalSwipeAction(900, { left: 0, width: 1000 }, rightOnly)).toBe('brightness');
    });

    it('returns none when both zones are disabled', () => {
      const cfg = {
        leftZoneAction: 'none' as const,
        rightZoneAction: 'none' as const,
        zoneSplit: 'half' as const,
      };
      expect(resolveVerticalSwipeAction(100, { left: 0, width: 1000 }, cfg)).toBe('none');
      expect(resolveVerticalSwipeAction(900, { left: 0, width: 1000 }, cfg)).toBe('none');
    });
  });

  describe('computeVolumeDeltaStep', () => {
    it('increases volume when dragging up (negative dy) and keeps remainder', () => {
      expect(computeVolumeDeltaStep(-14, 6)).toEqual({
        stepDelta: 2,
        remainderPx: -2,
      });
    });

    it('decreases volume when dragging down (positive dy) and keeps remainder', () => {
      expect(computeVolumeDeltaStep(20, 6)).toEqual({
        stepDelta: -3,
        remainderPx: 2,
      });
    });

    it('inverts step sign when invert flag is enabled', () => {
      expect(computeVolumeDeltaStep(14, 6, true)).toEqual({
        stepDelta: 2,
        remainderPx: 2,
      });
      expect(computeVolumeDeltaStep(-14, 6, true)).toEqual({
        stepDelta: -2,
        remainderPx: -2,
      });
    });

    it('returns 0 stepDelta before reaching one step', () => {
      expect(computeVolumeDeltaStep(-4, 6)).toEqual({
        stepDelta: 0,
        remainderPx: -4,
      });
    });
  });

  describe('resolveTrackSwipeDirection', () => {
    it('maps swipe left to previous track and swipe right to next track', () => {
      expect(resolveTrackSwipeDirection(-60, 250)).toBe('prev');
      expect(resolveTrackSwipeDirection(60, 250)).toBe('next');
    });

    it('supports quick flicks above velocity threshold', () => {
      expect(resolveTrackSwipeDirection(-32, 60)).toBe('prev');
      expect(resolveTrackSwipeDirection(32, 60)).toBe('next');
    });

    it('ignores short slow nudges', () => {
      expect(resolveTrackSwipeDirection(-22, 300)).toBeNull();
      expect(resolveTrackSwipeDirection(36, 400)).toBeNull();
    });
  });

  describe('computeSwipeDragRatio', () => {
    it('returns 0 at rest and smooth signed ratios bounded in (-1, 1)', () => {
      expect(computeSwipeDragRatio(0)).toBe(0);
      expect(computeSwipeDragRatio(-48)).toBeLessThan(0);
      expect(computeSwipeDragRatio(48)).toBeGreaterThan(0);
      expect(computeSwipeDragRatio(-500)).toBeGreaterThanOrEqual(-1);
      expect(computeSwipeDragRatio(500)).toBeLessThanOrEqual(1);
    });
  });
});
