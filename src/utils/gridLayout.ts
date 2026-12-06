import type { HomeLayoutPreset, LauncherLayout, WidgetId, WidgetSize } from '../types/launcher';

export interface PlacedWidget {
  id: WidgetId;
  size: WidgetSize;
  colStart: 1 | 2 | 3;
  colSpan: 1 | 3;
  rowStart: 1 | 2;
  rowSpan: 1 | 2;
}

export interface HomeGridPlan {
  placed: PlacedWidget[];
  overflow: WidgetId[];
  usedSlots: number;
  fullWidgetId: WidgetId | null;
}

export const WIDGET_SIZE_LABELS: Record<WidgetSize, { short: string; title: string; slots: string }> = {
  compact: { short: 'Комп.', title: 'Компактный', slots: '1 область' },
  column: { short: 'Блок', title: 'Блок', slots: '1 колонка' },
  full: { short: 'Весь', title: 'Весь экран', slots: '6 областей' },
};

/**
 * Packs widgets into the 3-column × 2-row (6-region) home workspace.
 * - compact: 1×1 (1 region)
 * - column:  1×2 (1 full column = 2 regions)
 * - full:    3×2 (entire home screen = 6 regions)
 */
export function computeHomeGridPlan(
  homeWidgets: WidgetId[],
  widgetSizes: Record<WidgetId, WidgetSize>,
  homePreset: HomeLayoutPreset = 'bottom-row',
): HomeGridPlan {
  if (homeWidgets.length === 0) {
    return { placed: [], overflow: [], usedSlots: 0, fullWidgetId: null };
  }

  const fullWidgetId = homeWidgets.find((id) => widgetSizes[id] === 'full') ?? null;
  if (fullWidgetId) {
    return {
      placed: [
        {
          id: fullWidgetId,
          size: 'full',
          colStart: 1,
          colSpan: 3,
          rowStart: 1,
          rowSpan: 2,
        },
      ],
      overflow: homeWidgets.filter((id) => id !== fullWidgetId),
      usedSlots: 6,
      fullWidgetId,
    };
  }

  const fitted: Array<{ id: WidgetId; size: 'compact' | 'column' }> = [];
  const overflow: WidgetId[] = [];
  let columnCount = 0;
  let compactCount = 0;

  for (const id of homeWidgets) {
    const size = widgetSizes[id] === 'column' ? 'column' : 'compact';
    if (size === 'column') {
      if (columnCount + 1 + Math.ceil(compactCount / 2) <= 3) {
        fitted.push({ id, size });
        columnCount += 1;
      } else {
        overflow.push(id);
      }
    } else {
      if (columnCount + Math.ceil((compactCount + 1) / 2) <= 3) {
        fitted.push({ id, size });
        compactCount += 1;
      } else {
        overflow.push(id);
      }
    }
  }

  const placed: PlacedWidget[] = [];
  const columnItems = fitted
    .map((item, idx) => ({ ...item, idx }))
    .filter((item) => item.size === 'column');
  const compactItems = fitted
    .map((item, idx) => ({ ...item, idx }))
    .filter((item) => item.size === 'compact');

  let assignedColsForColumns: (1 | 2 | 3)[] = [];
  let compactCols: (1 | 2 | 3)[] = [1, 2, 3];

  if (columnItems.length === 0) {
    assignedColsForColumns = [];
    compactCols = [1, 2, 3];
  } else if (columnItems.length === 3) {
    assignedColsForColumns = [1, 2, 3];
    compactCols = [];
  } else if (columnItems.length === 1) {
    const idx = columnItems[0].idx;
    let col: 1 | 2 | 3 = 2;
    if (idx === 0) {
      col = 1;
    } else if (idx === fitted.length - 1 && fitted.length >= 3) {
      col = 3;
    }
    assignedColsForColumns = [col];
    compactCols = ([1, 2, 3] as const).filter((c) => c !== col);
  } else {
    // columnItems.length === 2
    const c1 = columnItems[0].idx;
    const c2 = columnItems[1].idx;
    const hasBefore = compactItems.some((c) => c.idx < c1);
    const hasBetween = compactItems.some((c) => c.idx > c1 && c.idx < c2);
    const hasAfter = compactItems.some((c) => c.idx > c2);

    if (hasBefore && !hasAfter) {
      compactCols = [1];
      assignedColsForColumns = [2, 3];
    } else if (hasBetween) {
      compactCols = [2];
      assignedColsForColumns = [1, 3];
    } else if (hasAfter) {
      compactCols = [3];
      assignedColsForColumns = [1, 2];
    } else {
      compactCols = [3];
      assignedColsForColumns = [1, 2];
    }
  }

  columnItems.forEach((item, i) => {
    placed.push({
      id: item.id,
      size: 'column',
      colStart: assignedColsForColumns[i],
      colSpan: 1,
      rowStart: 1,
      rowSpan: 2,
    });
  });

  const compactCells: Array<{ col: 1 | 2 | 3; row: 1 | 2 }> = [];
  const rowOrder: readonly (1 | 2)[] = homePreset === 'bottom-row' ? [2, 1] : [1, 2];
  for (const row of rowOrder) {
    for (const col of compactCols) {
      compactCells.push({ col, row });
    }
  }

  compactItems.forEach((item, i) => {
    const cell = compactCells[i];
    if (cell) {
      placed.push({
        id: item.id,
        size: 'compact',
        colStart: cell.col,
        colSpan: 1,
        rowStart: cell.row,
        rowSpan: 1,
      });
    }
  });

  // Preserve visual DOM order for responsive <md single-column stacking
  placed.sort((a, b) => {
    const idxA = fitted.findIndex((f) => f.id === a.id);
    const idxB = fitted.findIndex((f) => f.id === b.id);
    return idxA - idxB;
  });

  const usedSlots = columnCount * 2 + compactCount;
  return { placed, overflow, usedSlots, fullWidgetId: null };
}

export function applyWidgetSizeChange(
  layout: LauncherLayout,
  id: WidgetId,
  nextSize: WidgetSize,
): LauncherLayout {
  const nextSizes: Record<WidgetId, WidgetSize> = { ...layout.widgetSizes };

  // Ensure at most one widget has 'full' size at a time
  if (nextSize === 'full') {
    (Object.keys(nextSizes) as WidgetId[]).forEach((k) => {
      if (k !== id && nextSizes[k] === 'full') {
        nextSizes[k] = 'compact';
      }
    });
  }
  nextSizes[id] = nextSize;

  let nextWidgets = [...layout.homeWidgets];
  if (!nextWidgets.includes(id)) {
    nextWidgets.push(id);
  }

  // If the resized widget got pushed into overflow (e.g., 6th widget resized to column),
  // bubble it forward until it fits in the visible 6-slot grid.
  if (nextSize === 'column') {
    let plan = computeHomeGridPlan(nextWidgets, nextSizes);
    let idx = nextWidgets.indexOf(id);
    while (plan.overflow.includes(id) && idx > 0) {
      [nextWidgets[idx - 1], nextWidgets[idx]] = [nextWidgets[idx], nextWidgets[idx - 1]];
      idx -= 1;
      plan = computeHomeGridPlan(nextWidgets, nextSizes);
    }
  }

  return {
    ...layout,
    homeWidgets: nextWidgets,
    widgetSizes: nextSizes,
  };
}

export function applyHomeLayoutPreset(
  layout: LauncherLayout,
  preset: HomeLayoutPreset,
): LauncherLayout {
  const presetSize: WidgetSize = preset === 'three-columns' ? 'column' : 'compact';
  return {
    ...layout,
    homePreset: preset,
    homeWidgets: ['media', 'clock_weather', 'speed_trip'],
    widgetSizes: {
      ...layout.widgetSizes,
      media: presetSize,
      clock_weather: presetSize,
      speed_trip: presetSize,
    },
  };
}
