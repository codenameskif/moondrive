import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  HeartPulse,
  MapPinned,
  Moon,
  Music2,
  Phone,
  Settings,
  Sun,
} from 'lucide-react';
import { renderDockIconByKey } from '../../data/dockIcons';
import type {
  ActiveScreen,
  HomeWidgetStyle,
  QuickMapAppTarget,
  WidgetSize,
} from '../../types/launcher';
import type { InstalledAndroidApp } from '../../types/nativeBridge';
import { getNavigatorLabel } from '../../utils/navigation';
import { getNativeBridge } from '../../utils/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { WidgetSizeButton } from './WidgetSizeButton';

export const APPS_WIDGET_PER_PAGE = 6;
const SWIPE_THRESHOLD_PX = 34;

interface AppsWidgetItem {
  id: string;
  label: string;
  sub?: string;
  icon: React.ReactNode;
  ariaLabel?: string;
  action: () => void;
}

interface AppsWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  reduceMotion?: boolean;
  quickMapApp?: QuickMapAppTarget;
  androidApps?: InstalledAndroidApp[];
  isDark?: boolean;
  onNavigate?: (screen: ActiveScreen) => void;
  onOpenMaps?: () => void;
  onOpenObd?: () => void;
  onOpenKit?: () => void;
  onToggleTheme?: () => void;
  onCycleSize: () => void;
}

export const AppsWidget = React.memo<AppsWidgetProps>(({
  size,
  widgetStyle = 'compact',
  reduceMotion = false,
  quickMapApp = 'google',
  androidApps = [],
  isDark = false,
  onNavigate,
  onOpenMaps,
  onOpenObd,
  onOpenKit,
  onToggleTheme,
  onCycleSize,
}) => {
  useLang();
  const isExpandedStyle = widgetStyle === 'expanded';
  const isFull = size === 'full';
  const isColumn = size === 'column';

  const iconClass = isFull ? 'w-8 h-8' : isColumn || isExpandedStyle ? 'w-7 h-7' : 'w-6 h-6';

  const items = useMemo<AppsWidgetItem[]>(() => {
    const builtins: AppsWidgetItem[] = [
      {
        id: 'navi',
        label: t('Карты'),
        sub: getNavigatorLabel(quickMapApp),
        icon: <MapPinned className={iconClass} />,
        action: () => (onOpenMaps ? onOpenMaps() : onNavigate?.('home')),
      },
      {
        id: 'media',
        label: t('Мультимедиа'),
        sub: t('Плеер и эквалайзер'),
        icon: <Music2 className={iconClass} />,
        action: () => onNavigate?.('media'),
      },
      {
        id: 'phone',
        label: t('Телефон BT'),
        sub: t('Звонки и контакты'),
        icon: <Phone className={iconClass} />,
        action: () => onNavigate?.('phone'),
      },
      {
        id: 'obd',
        label: 'OBD-II',
        sub: 'OBD-II CAN',
        icon: <Activity className={iconClass} />,
        action: () => (onOpenObd ? onOpenObd() : onNavigate?.('apps')),
      },
      {
        id: 'weather',
        label: t('Погода'),
        sub: t('Ощущения и прогноз'),
        icon: <CloudSun className={iconClass} />,
        action: () => onNavigate?.('weather'),
      },
      {
        id: 'checklist',
        label: t('В дорогу'),
        sub: t('Чек-лист дальней поездки'),
        icon: renderDockIconByKey('road', iconClass),
        action: () => onNavigate?.('checklist'),
      },
      {
        id: 'kit',
        label: t('Аптечка и ЧС'),
        sub: t('Аптечка · жгут · 112'),
        icon: <HeartPulse className={iconClass} />,
        action: () => (onOpenKit ? onOpenKit() : onNavigate?.('settings')),
      },
      {
        id: 'settings',
        label: t('Настройки'),
        sub: t('Экран · Тема · OBD'),
        icon: <Settings className={iconClass} />,
        action: () => onNavigate?.('settings'),
      },
    ];

    if (onToggleTheme) {
      builtins.push({
        id: 'theme',
        label: t('Тема'),
        sub: isDark ? t('Тёмная') : t('Светлая'),
        icon: isDark ? <Moon className={iconClass} /> : <Sun className={iconClass} />,
        ariaLabel: t('Переключить тему День / Ночь'),
        action: onToggleTheme,
      });
    }

    const nativeItems: AppsWidgetItem[] = androidApps.map((nativeApp) => ({
      id: `android:${nativeApp.packageName}`,
      label: nativeApp.label,
      sub: nativeApp.packageName,
      icon: nativeApp.iconDataUrl ? (
        <img
          src={nativeApp.iconDataUrl}
          alt={nativeApp.label}
          className={
            isFull
              ? 'w-8 h-8 object-contain'
              : isColumn || isExpandedStyle
                ? 'w-7 h-7 object-contain'
                : 'w-6 h-6 object-contain'
          }
          draggable={false}
        />
      ) : (
        <AppWindow className={iconClass} />
      ),
      action: () => {
        getNativeBridge()?.launchApp?.(nativeApp.packageName);
      },
    }));

    return [...builtins, ...nativeItems];
  }, [
    androidApps,
    iconClass,
    isColumn,
    isDark,
    isExpandedStyle,
    isFull,
    onNavigate,
    onOpenKit,
    onOpenMaps,
    onOpenObd,
    onToggleTheme,
    quickMapApp,
  ]);

  const pages = useMemo<AppsWidgetItem[][]>(() => {
    const result: AppsWidgetItem[][] = [];
    for (let i = 0; i < items.length; i += APPS_WIDGET_PER_PAGE) {
      result.push(items.slice(i, i + APPS_WIDGET_PER_PAGE));
    }
    return result.length > 0 ? result : [[]];
  }, [items]);

  const pageCount = pages.length;
  const [page, setPage] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const swipeStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);
  const pageRef = useRef(page);
  const pageCountRef = useRef(pageCount);
  const detachWindowListenersRef = useRef<(() => void) | null>(null);
  const clickGuardTimerRef = useRef<number | null>(null);

  pageRef.current = page;
  pageCountRef.current = pageCount;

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

  const resetSwipeState = () => {
    detachWindowListenersRef.current?.();
    detachWindowListenersRef.current = null;
    swipeStartRef.current = null;
    setDragOffsetPx(0);
    setIsDragging(false);
  };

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
      } else if (dx >= SWIPE_THRESHOLD_PX && currentPage > 0) {
        setPage(currentPage - 1);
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
    };
  }, []);

  const goToPage = (next: number) => {
    setPage(Math.max(0, Math.min(pageCount - 1, next)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || pageCount <= 1) return;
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
        setIsDragging(true);
      } else if (Math.abs(dy) > 12) {
        resetSwipeState();
        return;
      }
    }

    if (didSwipeRef.current) {
      // Gently dampen overscroll on edge pages
      const atStart = page === 0 && dx > 0;
      const atEnd = page === pageCount - 1 && dx < 0;
      setDragOffsetPx(atStart || atEnd ? dx * 0.28 : dx);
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
            <WidgetSizeButton size={size} onCycle={onCycleSize} />
          </div>
        </div>
      )}

      {/* Swipeable 6-app viewport */}
      <div
        data-testid="apps-widget-viewport"
        data-gesture-ignore={pageCount > 1 ? 'true' : undefined}
        className="flex-1 min-h-0 overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={cancelSwipe}
        onDragStart={(e) => e.preventDefault()}
      >
        <div className="flex h-full w-full" style={trackStyle}>
          {pages.map((pageItems, pageIdx) => (
            <div
              key={pageIdx}
              aria-hidden={pageIdx !== page}
              className={`w-full h-full shrink-0 grid ${gridClass} ${
                isFull ? 'gap-3 sm:gap-4' : isColumn || isExpandedStyle ? 'gap-2' : 'gap-1.5'
              }`}
            >
              {pageItems.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  draggable={false}
                  tabIndex={pageIdx === page ? 0 : -1}
                  aria-label={app.ariaLabel}
                  onClick={(e) => {
                    if (didSwipeRef.current) {
                      e.preventDefault();
                      e.stopPropagation();
                      return;
                    }
                    app.action();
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
                    {app.icon}
                  </span>
                  <span
                    className={`block max-w-full truncate font-medium text-zinc-900 dark:text-zinc-100 leading-tight ${
                      isFull ? 'text-sm sm:text-base' : isColumn || isExpandedStyle ? 'text-xs' : 'text-[11px]'
                    }`}
                  >
                    {app.label}
                  </span>
                  {isFull && app.sub && (
                    <span className="block max-w-full truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {app.sub}
                    </span>
                  )}
                </button>
              ))}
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
    </section>
  );
});
