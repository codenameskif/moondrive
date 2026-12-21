import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  PinOff,
  Plus,
  Sliders,
  X,
} from 'lucide-react';
import {
  ALL_DOCK_APP_IDS,
  getAndroidPackageFromDockId,
  getDockItemMeta,
  isAndroidDockId,
  renderDockIcon,
  renderDockIconByKey,
  toAndroidDockId,
} from '../../data/dockIcons';
import type {
  ActiveScreen,
  DockItemId,
  HomeWidgetStyle,
  PinnedAndroidAppMeta,
  QuickMapAppTarget,
  WidgetSize,
} from '../../types/launcher';
import type { InstalledAndroidApp } from '../../types/nativeBridge';
import { getNavigatorLabel } from '../../utils/navigation';
import { getNativeBridge } from '../../utils/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { WidgetSizeButton } from './WidgetSizeButton';

export const APPS_WIDGET_PER_PAGE = 6;
export const APPS_WIDGET_MAX_APPS = 18;
const SWIPE_THRESHOLD_PX = 34;
const ADD_PAGE_THRESHOLD_PX = 82;
const LONG_PRESS_MS = 520;

interface AppsWidgetAppCell {
  kind: 'app';
  slot: number;
  id: DockItemId;
  label: string;
  sub?: string;
  icon: React.ReactNode;
  ariaLabel?: string;
  action: () => void;
}

interface AppsWidgetEmptyCell {
  kind: 'empty';
  slot: number;
}

type AppsWidgetCell = AppsWidgetAppCell | AppsWidgetEmptyCell;

interface AppsWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  reduceMotion?: boolean;
  quickMapApp?: QuickMapAppTarget;
  widgetApps?: DockItemId[];
  pinnedAndroidApps?: Record<string, PinnedAndroidAppMeta>;
  androidApps?: InstalledAndroidApp[];
  isDark?: boolean;
  onNavigate?: (screen: ActiveScreen) => void;
  onOpenMaps?: () => void;
  onOpenObd?: () => void;
  onOpenKit?: () => void;
  onOpenVehicle?: () => void;
  onOpenConnectivity?: () => void;
  onToggleTheme?: () => void;
  onChangeWidgetApps?: (next: DockItemId[]) => void;
  onCycleSize: () => void;
}

export const AppsWidget = React.memo<AppsWidgetProps>(({
  size,
  widgetStyle = 'compact',
  reduceMotion = false,
  quickMapApp = 'google',
  widgetApps = [],
  pinnedAndroidApps,
  androidApps = [],
  isDark = false,
  onNavigate,
  onOpenMaps,
  onOpenObd,
  onOpenKit,
  onOpenVehicle,
  onOpenConnectivity,
  onToggleTheme,
  onChangeWidgetApps,
  onCycleSize,
}) => {
  useLang();
  const { frameEl, modalHostEl } = useLauncherOverlay();
  const isExpandedStyle = widgetStyle === 'expanded';
  const isFull = size === 'full';
  const isColumn = size === 'column';

  const iconClass = isFull ? 'w-8 h-8' : isColumn || isExpandedStyle ? 'w-7 h-7' : 'w-6 h-6';

  const selectedIds = useMemo<DockItemId[]>(() => {
    const seen = new Set<DockItemId>();
    const out: DockItemId[] = [];
    for (const id of widgetApps) {
      if (id === 'home' || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= APPS_WIDGET_MAX_APPS) break;
    }
    return out;
  }, [widgetApps]);

  const [quickMenu, setQuickMenu] = useState<{
    slot: number;
    appId: DockItemId;
    left: number;
    top?: number;
    bottom?: number;
  } | null>(null);
  const [pickerState, setPickerState] = useState<{
    mode: 'add' | 'replace';
    slot: number;
  } | null>(null);
  const [extraDraftPage, setExtraDraftPage] = useState(false);

  const canAddExtraPage = Boolean(
    onChangeWidgetApps &&
      !extraDraftPage &&
      selectedIds.length > 0 &&
      selectedIds.length % APPS_WIDGET_PER_PAGE === 0 &&
      selectedIds.length < APPS_WIDGET_MAX_APPS,
  );

  // If apps change so the trailing draft page is no longer needed (e.g. an app was added or removed), clear the draft flag.
  useEffect(() => {
    if (
      extraDraftPage &&
      (selectedIds.length === 0 ||
        selectedIds.length % APPS_WIDGET_PER_PAGE !== 0 ||
        selectedIds.length >= APPS_WIDGET_MAX_APPS)
    ) {
      setExtraDraftPage(false);
    }
  }, [extraDraftPage, selectedIds.length]);

  useEffect(() => {
    if (!quickMenu && !pickerState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickMenu(null);
        setPickerState(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [quickMenu, pickerState]);

  const resolveItemAction = useCallback(
    (id: DockItemId) => {
      const pkg = getAndroidPackageFromDockId(id);
      if (pkg !== null) {
        return () => {
          getNativeBridge()?.launchApp?.(pkg);
        };
      }
      switch (id) {
        case 'navi':
          return () => (onOpenMaps ? onOpenMaps() : onNavigate?.('home'));
        case 'media':
        case 'radio':
          return () => onNavigate?.('media');
        case 'phone':
          return () => onNavigate?.('phone');
        case 'obd':
          return () => (onOpenObd ? onOpenObd() : onNavigate?.('apps'));
        case 'vehicle':
          return () => (onOpenVehicle ? onOpenVehicle() : onNavigate?.('apps'));
        case 'connectivity':
          return () => (onOpenConnectivity ? onOpenConnectivity() : onNavigate?.('settings'));
        case 'weather':
          return () => onNavigate?.('weather');
        case 'checklist':
          return () => onNavigate?.('checklist');
        case 'kit':
          return () => (onOpenKit ? onOpenKit() : onNavigate?.('settings'));
        case 'apps':
          return () => onNavigate?.('apps');
        case 'settings':
          return () => onNavigate?.('settings');
        case 'theme':
          return () => onToggleTheme?.();
        default:
          return () => onNavigate?.('home');
      }
    },
    [
      onNavigate,
      onOpenConnectivity,
      onOpenKit,
      onOpenMaps,
      onOpenObd,
      onOpenVehicle,
      onToggleTheme,
    ],
  );

  const pages = useMemo<AppsWidgetCell[][]>(() => {
    const appCells: AppsWidgetAppCell[] = selectedIds.map((id, slot) => {
      const isNative = isAndroidDockId(id);
      const meta = getDockItemMeta(id, androidApps, pinnedAndroidApps);
      const isTheme = id === 'theme';
      const isNavi = id === 'navi';
      const label = isNative ? meta.label : t(meta.label);
      const sub = isNavi
        ? getNavigatorLabel(quickMapApp)
        : isTheme
          ? isDark
            ? t('Тёмная')
            : t('Светлая')
          : isNative
            ? meta.sub
            : meta.sub
              ? t(meta.sub)
              : undefined;
      const icon = isTheme
        ? renderDockIconByKey(isDark ? 'moon' : 'sun', iconClass, true)
        : renderDockIcon(id, undefined, iconClass, androidApps, pinnedAndroidApps, true);

      return {
        kind: 'app',
        slot,
        id,
        label,
        sub,
        icon,
        ariaLabel: isTheme ? t('Переключить тему День / Ночь') : undefined,
        action: resolveItemAction(id),
      };
    });

    const totalApps = appCells.length;
    const basePageCount =
      totalApps === 0 ? 1 : Math.ceil(totalApps / APPS_WIDGET_PER_PAGE);
    const shouldAppendDraft =
      Boolean(onChangeWidgetApps) &&
      extraDraftPage &&
      totalApps > 0 &&
      totalApps % APPS_WIDGET_PER_PAGE === 0 &&
      totalApps < APPS_WIDGET_MAX_APPS;
    const pageCount = Math.min(3, Math.max(1, basePageCount + (shouldAppendDraft ? 1 : 0)));

    const result: AppsWidgetCell[][] = [];
    for (let p = 0; p < pageCount; p += 1) {
      const start = p * APPS_WIDGET_PER_PAGE;
      const pageApps = appCells.slice(start, start + APPS_WIDGET_PER_PAGE);
      const cells: AppsWidgetCell[] = [...pageApps];
      if (onChangeWidgetApps) {
        let nextSlot = totalApps;
        while (cells.length < APPS_WIDGET_PER_PAGE && start + cells.length < APPS_WIDGET_MAX_APPS) {
          cells.push({ kind: 'empty', slot: nextSlot });
          nextSlot += 1;
        }
      }
      result.push(cells);
    }
    return result;
  }, [
    androidApps,
    extraDraftPage,
    iconClass,
    isDark,
    onChangeWidgetApps,
    pinnedAndroidApps,
    quickMapApp,
    resolveItemAction,
    selectedIds,
  ]);

  const pageCount = pages.length;
  const [page, setPage] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const swipeStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);
  const addPageArmedRef = useRef(false);
  const pageRef = useRef(page);
  const pageCountRef = useRef(pageCount);
  const canAddExtraPageRef = useRef(canAddExtraPage);
  const extraDraftPageRef = useRef(extraDraftPage);
  const detachWindowListenersRef = useRef<(() => void) | null>(null);
  const clickGuardTimerRef = useRef<number | null>(null);

  const tileLpTimerRef = useRef<number | null>(null);
  const tileLpStartRef = useRef<{ x: number; y: number } | null>(null);
  const tileLpFiredRef = useRef(false);

  pageRef.current = page;
  pageCountRef.current = pageCount;
  canAddExtraPageRef.current = canAddExtraPage;
  extraDraftPageRef.current = extraDraftPage;

  useEffect(() => {
    if (page >= pageCount) {
      setPage(Math.max(0, pageCount - 1));
    }
  }, [page, pageCount]);

  const clearClickGuardTimer = () => {
    if (clickGuardTimerRef.current !== null) {
      window.clearTimeout(clickGuardTimerRef.current);
      clickGuardTimerRef.current = null;
    }
  };

  const clearTileLongPress = () => {
    if (tileLpTimerRef.current !== null) {
      window.clearTimeout(tileLpTimerRef.current);
      tileLpTimerRef.current = null;
    }
    tileLpStartRef.current = null;
  };

  const resetSwipeState = () => {
    detachWindowListenersRef.current?.();
    detachWindowListenersRef.current = null;
    swipeStartRef.current = null;
    addPageArmedRef.current = false;
    setDragOffsetPx(0);
    setIsDragging(false);
  };

  const goToPage = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(pageCount - 1, next));
      setPage(clamped);
      // Auto-collapse an empty draft page when user intentionally navigates back to an earlier page.
      if (extraDraftPage && clamped < pageCount - 1) {
        setExtraDraftPage(false);
      }
    },
    [extraDraftPage, pageCount],
  );

  const createAndOpenDraftPage = useCallback(() => {
    if (!canAddExtraPageRef.current) return;
    const nextPageIndex = pageCountRef.current;
    setExtraDraftPage(true);
    setPage(nextPageIndex);
  }, []);

  const finishSwipeByClientX = (clientX: number | null) => {
    const start = swipeStartRef.current;
    if (!start) return;
    const wasSwipe = didSwipeRef.current;

    if (wasSwipe && clientX !== null) {
      const dx = clientX - start.x;
      const currentPage = pageRef.current;
      const totalPages = pageCountRef.current;
      if (dx <= -SWIPE_THRESHOLD_PX && currentPage < totalPages - 1) {
        setPage(currentPage + 1);
      } else if (
        dx <= -ADD_PAGE_THRESHOLD_PX &&
        currentPage === totalPages - 1 &&
        canAddExtraPageRef.current
      ) {
        createAndOpenDraftPage();
      } else if (dx >= SWIPE_THRESHOLD_PX && currentPage > 0) {
        const nextIdx = currentPage - 1;
        setPage(nextIdx);
        if (extraDraftPageRef.current && nextIdx < totalPages - 1) {
          setExtraDraftPage(false);
        }
      }
    }

    resetSwipeState();

    clearClickGuardTimer();
    if (wasSwipe) {
      clickGuardTimerRef.current = window.setTimeout(() => {
        didSwipeRef.current = false;
        clickGuardTimerRef.current = null;
      }, 0);
    } else {
      didSwipeRef.current = false;
    }
  };

  useEffect(() => {
    return () => {
      detachWindowListenersRef.current?.();
      detachWindowListenersRef.current = null;
      swipeStartRef.current = null;
      clearClickGuardTimer();
      clearTileLongPress();
    };
  }, []);

  const openQuickMenuForTile = (btn: HTMLElement, slot: number, appId: DockItemId) => {
    const r = btn.getBoundingClientRect();
    const frameRect = frameEl?.getBoundingClientRect() ?? null;
    const boundsWidth = frameRect ? frameRect.width : window.innerWidth;
    const boundsHeight = frameRect ? frameRect.height : window.innerHeight;
    const originLeft = frameRect ? frameRect.left : 0;
    const originTop = frameRect ? frameRect.top : 0;
    const originBottom = frameRect ? frameRect.bottom : window.innerHeight;

    const menuWidth = Math.min(240, boundsWidth - 16);
    const relCenter = r.left - originLeft + r.width / 2;
    const left = Math.max(8, Math.min(boundsWidth - menuWidth - 8, relCenter - menuWidth / 2));
    const relTop = r.bottom - originTop + 6;
    const estimatedHeight = 168;

    if (relTop + estimatedHeight > boundsHeight - 8) {
      const bottom = Math.max(8, originBottom - r.top + 6);
      setQuickMenu({ slot, appId, left, bottom });
    } else {
      setQuickMenu({ slot, appId, left, top: Math.max(8, relTop) });
    }
  };

  const handleTilePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    slot: number,
    appId: DockItemId,
  ) => {
    if (!onChangeWidgetApps || e.button !== 0) return;
    clearTileLongPress();
    tileLpFiredRef.current = false;
    const btn = e.currentTarget;
    tileLpStartRef.current = { x: e.clientX, y: e.clientY };
    tileLpTimerRef.current = window.setTimeout(() => {
      tileLpTimerRef.current = null;
      tileLpStartRef.current = null;
      tileLpFiredRef.current = true;
      try {
        navigator.vibrate?.(16);
      } catch {
        // Ignore unsupported vibration
      }
      openQuickMenuForTile(btn, slot, appId);
    }, LONG_PRESS_MS);
  };

  const handleTilePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = tileLpStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      clearTileLongPress();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (pageCount <= 1 && !canAddExtraPage)) return;
    resetSwipeState();
    clearClickGuardTimer();
    didSwipeRef.current = false;

    const pointerId = e.pointerId;
    swipeStartRef.current = { pointerId, x: e.clientX, y: e.clientY };

    const onWindowPointerUp = (ev: PointerEvent) => {
      if (swipeStartRef.current?.pointerId !== ev.pointerId) return;
      finishSwipeByClientX(ev.clientX);
    };
    const onWindowPointerCancel = (ev: PointerEvent) => {
      if (swipeStartRef.current?.pointerId !== ev.pointerId) return;
      didSwipeRef.current = false;
      resetSwipeState();
    };
    const onWindowBlur = () => {
      didSwipeRef.current = false;
      resetSwipeState();
    };

    window.addEventListener('pointerup', onWindowPointerUp, true);
    window.addEventListener('pointercancel', onWindowPointerCancel, true);
    window.addEventListener('blur', onWindowBlur);

    detachWindowListenersRef.current = () => {
      window.removeEventListener('pointerup', onWindowPointerUp, true);
      window.removeEventListener('pointercancel', onWindowPointerCancel, true);
      window.removeEventListener('blur', onWindowBlur);
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;

    // If a mouse button is no longer held down, release immediately so it can never stick.
    if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
      finishSwipeByClientX(e.clientX);
      return;
    }

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!didSwipeRef.current) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.1) {
        didSwipeRef.current = true;
        clearTileLongPress();
        setIsDragging(true);
      } else if (Math.abs(dy) > 12) {
        resetSwipeState();
        return;
      }
    }

    if (didSwipeRef.current) {
      const atStart = page === 0 && dx > 0;
      const atEnd = page === pageCount - 1 && dx < 0;
      const pullingToAdd = atEnd && canAddExtraPageRef.current;

      if (pullingToAdd) {
        const armed = dx <= -ADD_PAGE_THRESHOLD_PX;
        if (armed && !addPageArmedRef.current) {
          addPageArmedRef.current = true;
          try {
            navigator.vibrate?.(12);
          } catch {
            // Ignore unsupported vibration
          }
        } else if (!armed && addPageArmedRef.current) {
          addPageArmedRef.current = false;
        }
        // Tactile rubber-band travel up to ~88px so the right-edge "+ page" pill peeks in smoothly.
        const absDx = Math.abs(dx);
        const damped =
          absDx <= ADD_PAGE_THRESHOLD_PX
            ? absDx * 0.65
            : ADD_PAGE_THRESHOLD_PX * 0.65 + (absDx - ADD_PAGE_THRESHOLD_PX) * 0.25;
        setDragOffsetPx(-Math.min(92, damped));
      } else {
        setDragOffsetPx(atStart || atEnd ? dx * 0.28 : dx);
      }
    }
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    finishSwipeByClientX(e.clientX);
  };

  const cancelSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    didSwipeRef.current = false;
    resetSwipeState();
  };

  const handleAddApp = (appId: DockItemId) => {
    if (!onChangeWidgetApps) return;
    if (selectedIds.includes(appId) || selectedIds.length >= APPS_WIDGET_MAX_APPS) {
      setPickerState(null);
      return;
    }
    onChangeWidgetApps([...selectedIds, appId]);
    setPickerState(null);
  };

  const handleReplaceSlot = (slot: number, appId: DockItemId) => {
    if (!onChangeWidgetApps) return;
    if (slot < 0 || slot >= selectedIds.length) {
      handleAddApp(appId);
      return;
    }
    if (selectedIds[slot] === appId) {
      setPickerState(null);
      return;
    }
    const existingIdx = selectedIds.indexOf(appId);
    const next = [...selectedIds];
    if (existingIdx !== -1) {
      [next[slot], next[existingIdx]] = [next[existingIdx], next[slot]];
    } else {
      next[slot] = appId;
    }
    onChangeWidgetApps(next);
    setPickerState(null);
  };

  const handleRemoveSlot = (slot: number) => {
    if (!onChangeWidgetApps) return;
    const next = selectedIds.slice();
    next.splice(slot, 1);
    onChangeWidgetApps(next);
  };

  const handleShiftSlot = (slot: number, dir: -1 | 1) => {
    if (!onChangeWidgetApps) return;
    const target = slot + dir;
    if (target < 0 || target >= selectedIds.length) return;
    const next = [...selectedIds];
    [next[slot], next[target]] = [next[target], next[slot]];
    onChangeWidgetApps(next);
    setQuickMenu((prev) => (prev ? { ...prev, slot: target } : null));
  };

  const builtinChoices = useMemo<DockItemId[]>(() => {
    const base = onToggleTheme
      ? ALL_DOCK_APP_IDS
      : ALL_DOCK_APP_IDS.filter((id) => id !== 'theme');
    return base.filter(
      (id) =>
        !selectedIds.includes(id) ||
        (pickerState?.mode === 'replace' && selectedIds[pickerState.slot] === id),
    );
  }, [onToggleTheme, pickerState, selectedIds]);

  const androidChoices = useMemo<DockItemId[]>(() => {
    return androidApps
      .map((app) => toAndroidDockId(app.packageName))
      .filter(
        (id) =>
          !selectedIds.includes(id) ||
          (pickerState?.mode === 'replace' && selectedIds[pickerState.slot] === id),
      );
  }, [androidApps, pickerState, selectedIds]);

  const totalChoices = builtinChoices.length + androidChoices.length;

  const gridClass = isColumn
    ? 'grid-cols-2 grid-rows-3'
    : 'grid-cols-3 grid-rows-2';

  const trackStyle: React.CSSProperties = {
    transform: `translate3d(calc(-${page * 100}% + ${dragOffsetPx}px), 0, 0)`,
    transition:
      isDragging || reduceMotion ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
  };

  return (
    <section
      aria-label={t('Приложения')}
      className={`h-full md-card overflow-hidden flex flex-col select-none ${
        isFull
          ? 'p-4 sm:p-5 gap-3'
          : isColumn
            ? 'p-3 gap-2'
            : isExpandedStyle
              ? 'min-h-[172px] md:min-h-0 px-3 pt-2.5 pb-2 gap-1.5'
              : 'min-h-[144px] md:min-h-0 px-2.5 pt-2 pb-1.5 gap-1'
      }`}
    >
      {/* Header (only shown in expanded column/full modes so users can navigate and collapse back) */}
      {(isFull || isColumn) && (
        <div className="flex items-center justify-between gap-2 shrink-0 min-h-[26px]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
                isFull ? 'text-base sm:text-lg' : 'text-xs'
              }`}
            >
              {t('Приложения')}
            </span>
            {pageCount > 1 && (
              <span className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
                {page + 1}/{pageCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {pageCount > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => goToPage(page - 1)}
                  disabled={page === 0}
                  aria-label={t('Предыдущая страница')}
                  className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#333742] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer car-transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => goToPage(page + 1)}
                  disabled={page === pageCount - 1}
                  aria-label={t('Следующая страница')}
                  className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#333742] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer car-transition"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {canAddExtraPage && (
              <button
                type="button"
                onClick={createAndOpenDraftPage}
                aria-label={t('Добавить страницу')}
                title={t('Добавить страницу')}
                className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-[var(--accent-color)] hover:bg-zinc-100 dark:hover:bg-white/[0.08] cursor-pointer car-transition"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
            <WidgetSizeButton size={size} onCycle={onCycleSize} />
          </div>
        </div>
      )}

      {/* Swipeable 6-slot viewport */}
      <div
        data-testid="apps-widget-viewport"
        data-gesture-ignore={pageCount > 1 || canAddExtraPage ? 'true' : undefined}
        className="relative flex-1 min-h-0 overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={cancelSwipe}
        onDragStart={(e) => e.preventDefault()}
      >
        {canAddExtraPage && page === pageCount - 1 && dragOffsetPx < -8 && (() => {
          const thresholdDamped = ADD_PAGE_THRESHOLD_PX * 0.65;
          const progress = Math.min(1, Math.abs(dragOffsetPx) / thresholdDamped);
          const armed = progress >= 1;
          const ringRadius = 15;
          const ringCirc = 2 * Math.PI * ringRadius;
          const dashOffset = ringCirc * (1 - progress);
          return (
            <div
              data-testid="apps-widget-add-page-hint"
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 flex flex-col items-center justify-center gap-1 pr-1.5 z-10"
              style={{
                width: `${Math.max(44, Math.min(82, Math.abs(dragOffsetPx) + 8))}px`,
                opacity: Math.min(1, progress * 1.15),
              }}
            >
              <div
                className="relative w-9 h-9 flex items-center justify-center rounded-full"
                style={{
                  transform: `scale(${0.82 + progress * 0.2})`,
                  backgroundColor: armed
                    ? 'color-mix(in srgb, var(--accent-color) 20%, transparent)'
                    : undefined,
                }}
              >
                <svg className="absolute inset-0 w-9 h-9 -rotate-90" viewBox="0 0 36 36">
                  <circle
                    cx="18"
                    cy="18"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className="text-zinc-300/60 dark:text-white/[0.12]"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r={ringRadius}
                    fill="none"
                    stroke="var(--accent-color)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={dashOffset}
                  />
                </svg>
                <Plus
                  className={`w-4 h-4 ${
                    armed ? 'text-[var(--accent-color)]' : 'text-zinc-500 dark:text-zinc-300'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] font-medium leading-none text-center whitespace-nowrap ${
                  armed ? 'text-[var(--accent-color)]' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {armed ? t('Отпустите') : t('Новая стр.')}
              </span>
            </div>
          );
        })()}
        <div className="flex h-full w-full" style={trackStyle}>
          {pages.map((pageCells, pageIdx) => (
            <div
              key={pageIdx}
              aria-hidden={pageIdx !== page}
              className={`w-full h-full shrink-0 grid ${gridClass} ${
                isFull ? 'gap-3 sm:gap-4' : isColumn || isExpandedStyle ? 'gap-2' : 'gap-1.5'
              }`}
            >
              {pageCells.map((cell) => {
                if (cell.kind === 'empty') {
                  return (
                    <button
                      key={`empty-${pageIdx}-${cell.slot}`}
                      type="button"
                      draggable={false}
                      data-widget-longpress-ignore="true"
                      tabIndex={pageIdx === page ? 0 : -1}
                      aria-label={t('Добавить приложение')}
                      title={t('Добавить приложение')}
                      onClick={(e) => {
                        if (didSwipeRef.current) {
                          e.preventDefault();
                          e.stopPropagation();
                          return;
                        }
                        setPickerState({ mode: 'add', slot: cell.slot });
                      }}
                      className={`min-w-0 min-h-0 border border-dashed border-zinc-300/90 dark:border-zinc-700/75 bg-zinc-100/45 dark:bg-white/[0.025] hover:bg-zinc-200/65 dark:hover:bg-white/[0.07] hover:border-[var(--accent-color)]/60 text-zinc-400 dark:text-zinc-500 hover:text-[var(--accent-color)] active:scale-[0.96] flex flex-col items-center justify-center text-center cursor-pointer car-transition ${
                        isFull
                          ? 'rounded-2xl p-4 gap-2'
                          : isColumn || isExpandedStyle
                            ? 'rounded-xl p-2 gap-1'
                            : 'rounded-xl px-1.5 py-1 gap-0.5'
                      }`}
                    >
                      <Plus className={isFull ? 'w-7 h-7' : 'w-5 h-5'} />
                      {(isFull || isColumn) && (
                        <span className={isFull ? 'text-xs font-medium' : 'text-[10px] font-medium'}>
                          {t('Добавить')}
                        </span>
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={`${cell.id}-${cell.slot}`}
                    type="button"
                    draggable={false}
                    data-widget-longpress-ignore="true"
                    tabIndex={pageIdx === page ? 0 : -1}
                    aria-label={cell.ariaLabel}
                    onPointerDown={(e) => handleTilePointerDown(e, cell.slot, cell.id)}
                    onPointerMove={handleTilePointerMove}
                    onPointerUp={clearTileLongPress}
                    onPointerCancel={clearTileLongPress}
                    onPointerLeave={clearTileLongPress}
                    onContextMenu={
                      onChangeWidgetApps
                        ? (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            clearTileLongPress();
                            openQuickMenuForTile(e.currentTarget, cell.slot, cell.id);
                          }
                        : undefined
                    }
                    onClick={(e) => {
                      if (didSwipeRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                      }
                      if (tileLpFiredRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        tileLpFiredRef.current = false;
                        return;
                      }
                      cell.action();
                    }}
                    className={`min-w-0 min-h-0 bg-zinc-100/80 dark:bg-white/[0.06] hover:bg-zinc-200/80 dark:hover:bg-white/[0.11] active:scale-[0.96] flex flex-col items-center justify-center text-center cursor-pointer car-transition ${
                      isFull
                        ? 'rounded-2xl p-4 gap-2.5'
                        : isColumn || isExpandedStyle
                          ? 'rounded-xl p-2 gap-1.5'
                          : 'rounded-xl px-1.5 py-1 gap-1'
                    }`}
                  >
                    <span className="flex items-center justify-center text-zinc-800 dark:text-zinc-100 shrink-0">
                      {cell.icon}
                    </span>
                    <span
                      className={`block max-w-full truncate font-medium text-zinc-900 dark:text-zinc-100 leading-tight ${
                        isFull ? 'text-sm sm:text-base' : isColumn || isExpandedStyle ? 'text-xs' : 'text-[11px]'
                      }`}
                    >
                      {cell.label}
                    </span>
                    {isFull && cell.sub && (
                      <span className="block max-w-full truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {cell.sub}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Page indicator dots */}
      {pageCount > 1 && (
        <div
          className="flex items-center justify-center gap-1.5 shrink-0 pt-0.5"
          role="tablist"
          aria-label={t('Страницы приложений')}
        >
          {pages.map((_, idx) => {
            const active = idx === page;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={t('Страница {}', idx + 1)}
                onClick={() => goToPage(idx)}
                className={`h-1.5 rounded-full car-transition cursor-pointer ${
                  active
                    ? 'w-4 bg-[var(--accent-color)]'
                    : 'w-1.5 bg-zinc-300 dark:bg-zinc-600 hover:bg-zinc-400 dark:hover:bg-zinc-500'
                }`}
              />
            );
          })}
        </div>
      )}

      {/* Long-press / Context Menu for an occupied tile */}
      {quickMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className={`${modalHostEl ? 'pointer-events-auto absolute' : 'fixed'} inset-0 z-40`}
              onClick={() => setQuickMenu(null)}
            />
            <div
              role="menu"
              style={{
                left: quickMenu.left,
                ...(quickMenu.top !== undefined
                  ? { top: quickMenu.top }
                  : { bottom: quickMenu.bottom }),
              }}
              className={`${
                modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
              } z-50 w-60 p-1.5 md-card shadow-lg flex flex-col rounded-2xl`}
            >
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-zinc-100 dark:border-white/[0.06] mb-1">
                <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300 truncate">
                  {(() => {
                    const meta = getDockItemMeta(quickMenu.appId, androidApps, pinnedAndroidApps);
                    return isAndroidDockId(quickMenu.appId) ? meta.label : t(meta.label);
                  })()}
                </span>
                {selectedIds.length > 1 && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={quickMenu.slot <= 0}
                      onClick={() => handleShiftSlot(quickMenu.slot, -1)}
                      aria-label={t('Сдвинуть влево')}
                      title={t('Сдвинуть влево')}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={quickMenu.slot >= selectedIds.length - 1}
                      onClick={() => handleShiftSlot(quickMenu.slot, 1)}
                      aria-label={t('Сдвинуть вправо')}
                      title={t('Сдвинуть вправо')}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const s = quickMenu.slot;
                  setQuickMenu(null);
                  setPickerState({ mode: 'replace', slot: s });
                }}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.08] text-left cursor-pointer"
              >
                <Sliders className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                {t('Сменить приложение')}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const s = quickMenu.slot;
                  setQuickMenu(null);
                  handleRemoveSlot(s);
                }}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.08] text-left cursor-pointer"
              >
                <PinOff className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                {t('Убрать из виджета')}
              </button>
            </div>
          </>,
          modalHostEl ?? document.body,
        )}

      {/* App Picker Modal (Add / Replace) */}
      {pickerState !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`${
              modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
            } inset-0 z-50 bg-black/60 grid place-items-center p-3 sm:p-4`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setPickerState(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('Выбор программы')}
              className="w-full max-w-md max-h-full overflow-y-auto car-scroll p-4 sm:p-5 md-card-lg shadow-lg flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h4 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {pickerState.mode === 'replace'
                      ? t('Сменить приложение')
                      : t('Добавить приложение')}
                  </h4>
                  <span className="font-mono-tabular text-xs text-zinc-600 dark:text-zinc-400 shrink-0">
                    {selectedIds.length}/{APPS_WIDGET_MAX_APPS}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerState(null)}
                  aria-label={t('Закрыть')}
                  title={t('Закрыть')}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.12] text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {totalChoices === 0 ? (
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 py-4 text-left">
                  {t('Все доступные приложения уже добавлены в виджет.')}
                </p>
              ) : (
                <>
                  {builtinChoices.map((id) => {
                    const isCurrent =
                      pickerState.mode === 'replace' && selectedIds[pickerState.slot] === id;
                    const meta = getDockItemMeta(id, androidApps, pinnedAndroidApps);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          if (pickerState.mode === 'replace') {
                            handleReplaceSlot(pickerState.slot, id);
                          } else {
                            handleAddApp(id);
                          }
                        }}
                        className={`flex items-center gap-3.5 p-3 rounded-2xl bg-zinc-50 dark:bg-white/[0.05] text-left hover:bg-zinc-100 dark:hover:bg-white/[0.1] car-transition cursor-pointer ${
                          isCurrent ? 'ring-2 ring-[var(--accent-color)]' : ''
                        }`}
                      >
                        <span className="text-[var(--accent-color)] shrink-0">
                          {id === 'theme'
                            ? renderDockIconByKey(isDark ? 'moon' : 'sun', 'w-6 h-6', true)
                            : renderDockIcon(id, undefined, 'w-6 h-6', androidApps, pinnedAndroidApps, true)}
                        </span>
                        <div className="flex-1 min-w-0">
                          <b className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {t(meta.label)}
                          </b>
                          <small className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                            {t(meta.sub)}
                          </small>
                        </div>
                        {isCurrent && (
                          <Check className="w-5 h-5 text-[var(--accent-color)] shrink-0" />
                        )}
                      </button>
                    );
                  })}

                  {androidChoices.length > 0 && (
                    <>
                      <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 px-1 pt-2">
                        {t('Приложения Android ({})', androidChoices.length)}
                      </div>
                      {androidChoices.map((id) => {
                        const isCurrent =
                          pickerState.mode === 'replace' && selectedIds[pickerState.slot] === id;
                        const meta = getDockItemMeta(id, androidApps, pinnedAndroidApps);
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              if (pickerState.mode === 'replace') {
                                handleReplaceSlot(pickerState.slot, id);
                              } else {
                                handleAddApp(id);
                              }
                            }}
                            className={`flex items-center gap-3.5 p-3 rounded-2xl bg-zinc-50 dark:bg-white/[0.05] text-left hover:bg-zinc-100 dark:hover:bg-white/[0.1] car-transition cursor-pointer ${
                              isCurrent ? 'ring-2 ring-[var(--accent-color)]' : ''
                            }`}
                          >
                            <span className="text-[var(--accent-color)] shrink-0 w-6 h-6 flex items-center justify-center">
                              {renderDockIcon(
                                id,
                                undefined,
                                'w-6 h-6',
                                androidApps,
                                pinnedAndroidApps,
                                true,
                              )}
                            </span>
                            <div className="flex-1 min-w-0">
                              <b className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {meta.label}
                              </b>
                              <small className="block text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                                {meta.sub}
                              </small>
                            </div>
                            {isCurrent && (
                              <Check className="w-5 h-5 text-[var(--accent-color)] shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setPickerState(null)}
                className="mt-2 min-h-[44px] py-3 rounded-xl bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.11] text-sm font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer car-transition"
              >
                {t('Отмена')}
              </button>
            </div>
          </div>,
          modalHostEl ?? document.body,
        )}
    </section>
  );
});
