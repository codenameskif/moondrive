// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  buildLaneGlyphGeometry,
  LaneGuidanceStrip,
  LANE_ARROW_VIEWBOX,
  normalizeLaneIndication,
} from './LaneGuidanceStrip';

function distance(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

describe('LaneGuidanceStrip geometry & rendering', () => {
  it('centers single arrows and deduplicates equivalent indications', () => {
    const straight = buildLaneGlyphGeometry(['straight']);
    expect(straight.isMulti).toBe(false);
    expect(straight.trunkPath).toBeNull();
    expect(straight.branches).toHaveLength(1);
    expect(straight.branches[0].tip).toEqual([18, 5.5]);

    const deduped = buildLaneGlyphGeometry(['through', 'straight', 'none']);
    expect(deduped.isMulti).toBe(false);
    expect(deduped.branches).toHaveLength(1);
    expect(normalizeLaneIndication('u_turn')).toBe('uturn');
  });

  it('branches multi-arrow combinations cleanly with well-separated arrowheads', () => {
    const straightRight = buildLaneGlyphGeometry(['straight', 'right']);
    expect(straightRight.isMulti).toBe(true);
    expect(straightRight.stemX).toBe(12);
    expect(straightRight.trunkPath).toBeTruthy();
    const [srStraight, srRight] = straightRight.branches;
    expect(distance(srStraight.tip, srRight.tip)).toBeGreaterThan(15);

    const leftStraight = buildLaneGlyphGeometry(['left', 'straight']);
    expect(leftStraight.isMulti).toBe(true);
    expect(leftStraight.stemX).toBe(24);
    expect(distance(leftStraight.branches[0].tip, leftStraight.branches[1].tip)).toBeGreaterThan(15);

    const threeWay = buildLaneGlyphGeometry(['left', 'straight', 'right']);
    expect(threeWay.isMulti).toBe(true);
    expect(threeWay.stemX).toBe(18);
    expect(distance(threeWay.branches[0].tip, threeWay.branches[1].tip)).toBeGreaterThan(12);
    expect(distance(threeWay.branches[1].tip, threeWay.branches[2].tip)).toBeGreaterThan(12);

    const slightAndRight = buildLaneGlyphGeometry(['slight right', 'right']);
    expect(slightAndRight.branches[1].tip[1] - slightAndRight.branches[0].tip[1]).toBeGreaterThan(10);
  });

  it('separates primary and secondary layers when a lane has a specific validIndication', () => {
    const { container } = render(
      <LaneGuidanceStrip
        lanes={[
          { indications: ['straight'], valid: true },
          { indications: ['straight', 'right'], valid: true, validIndication: 'straight' },
        ]}
      />,
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const svgs = container.querySelectorAll('svg');
    expect(svgs[0].getAttribute('viewBox')).toBe(LANE_ARROW_VIEWBOX);
    expect(svgs[1].getAttribute('viewBox')).toBe(LANE_ARROW_VIEWBOX);

    const secondary = svgs[1].querySelector('[data-lane-layer="secondary"]');
    const primary = svgs[1].querySelector('[data-lane-layer="primary"]');
    expect(secondary).not.toBeNull();
    expect(primary).not.toBeNull();
    // Primary includes shared trunk + straight shaft + straight head (3 paths).
    expect(primary?.querySelectorAll('path')).toHaveLength(3);
    // Secondary includes only the right branch + head (2 paths).
    expect(secondary?.querySelectorAll('path')).toHaveLength(2);
  });

  it('renders all branches brightly on the primary layer when no validIndication restricts the lane', () => {
    const { container } = render(
      <LaneGuidanceStrip
        lanes={[
          { indications: ['straight'], valid: true },
          { indications: ['straight', 'right'], valid: true },
        ]}
      />,
    );

    const svgs = container.querySelectorAll('svg');
    expect(svgs[1].querySelector('[data-lane-layer="secondary"]')).toBeNull();
    const primary = svgs[1].querySelector('[data-lane-layer="primary"]');
    // Shared trunk + 2 branches (shaft + head each) = 5 paths.
    expect(primary?.querySelectorAll('path')).toHaveLength(5);
  });

  it('matches aliased validIndication values when splitting primary and secondary layers', () => {
    const { container } = render(
      <LaneGuidanceStrip
        lanes={[
          { indications: ['through', 'right'], valid: true, validIndication: 'straight' },
        ]}
      />,
    );

    const svg = container.querySelector('svg');
    expect(svg?.querySelector('[data-lane-layer="secondary"]')?.querySelectorAll('path')).toHaveLength(2);
    expect(svg?.querySelector('[data-lane-layer="primary"]')?.querySelectorAll('path')).toHaveLength(3);
  });
});
