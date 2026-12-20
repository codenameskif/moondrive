import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Map as MapIcon,
  Minus,
  Music,
  Palette,
  PinOff,
  Plus,
  RotateCcw,
  Sliders,
  X,
} from 'lucide-react';
import {
  ALL_DOCK_APP_IDS,
  DEFAULT_DOCK_MAX_APPS,
  DOCK_ICON_CHOICES,
  getDockItemMeta,
  isAndroidDockId,
  MAX_DOCK_APPS,
  MIN_DOCK_APPS,
  renderDockIcon,
  renderDockIconByKey,
  resolveDockIconKey,
  toAndroidDockId,
} from '../data/dockIcons';
import type {
  ActiveScreen,
  DockIconKey,
  DockItemId,
  DockPosition,
  DockStyle,
  PinnedAndroidAppMeta,
} from '../types/launcher';
import type { InstalledAndroidApp } from '../types/nativeBridge';
import { t, useLang } from '../utils/i18n';
import { useLauncherOverlay } from './LauncherOverlayContext';
import type { SettingsCategory } from './views/SettingsView';

interface BottomDockProps {
  activeScreen: ActiveScreen;
  activeUtility?: 'none' | 'obd';
  settingsCategory?: SettingsCategory;
  dockStyle?: DockStyle;
  dockPosition?: DockPosition;
  dockApps: DockItemId[];
  maxDockApps?: number;
  dockIconOverrides?: Partial<Record<DockItemId, DockIconKey>>;
  pinnedAndroidApps?: Record<string, PinnedAndroidAppMeta>;
  androidApps?: InstalledAndroidApp[];
  volume: number;
  baseVolume?: number;
  speedVolumeBoost?: number;
  isDark?: boolean;
  onDockAction: (id: DockItemId) => void;
  onChangeDock: (
    nextApps: DockItemId[],
    nextOverrides?: Partial<Record<DockItemId, DockIconKey>>,
  ) => void;
  onConfigureQuickLaunch?: (target: 'navi' | 'media') => void;
  onBackHome: () => void;
  onVolumeDelta: (delta: number) => void;
}

export const BottomDock = React.memo<BottomDockProps>(({
  activeScreen,
  activeUtility = 'none',
  settingsCategory,
  dockStyle = 'classic',
  dockPosition = 'bottom',
  dockApps,
  maxDockApps = DEFAULT_DOCK_MAX_APPS,
  dockIconOverrides,
  pinnedAndroidApps,
  androidApps = [],
  volume,
  baseVolume,
  speedVolumeBoost = 0,
  isDark = false,
  onDockAction,
  onChangeDock,
  onConfigureQuickLaunch,
  onBackHome,
  onVolumeDelta,
}) => {
  useLang();
  const isM3Expressive = dockStyle === 'm3-expressive';
  const isSide = dockPosition === 'left' || dockPosition === 'right';
  const effectiveMaxApps = Math.max(MIN_DOCK_APPS, Math.min(MAX_DOCK_APPS, Math.round(maxDockApps)));
  const { frameEl, modalHostEl } = useLauncherOverlay();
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
  const [iconPickerFor, setIconPickerFor] = useState<DockItemId | null>(null);
  const [draggingId, setDraggingId] = useState<DockItemId | null>(null);

  const visibleDockApps: DockItemId[] = dockApps
    .filter((item): item is DockItemId => item !== 'home')
    .slice(0, effectiveMaxApps);

  const itemRefs = useRef<Map<DockItemId, HTMLButtonElement>>(new Map());
  const latestAppsRef = useRef<DockItemId[]>(visibleDockApps);
  latestAppsRef.current = visibleDockApps;
  const latestOverridesRef = useRef(dockIconOverrides);
  latestOverridesRef.current = dockIconOverrides;

  const lpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lpFired = useRef(false);
  const suppressClick = useRef(false);
  const suppressClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragState = useRef<{
    id: DockItemId | null;
    pointerId: number | null;
    pointerType: string;
    startX: number;
    startY: number;
    didDrag: boolean;
  }>({
    id: null,
    pointerId: null,
    pointerType: 'mouse',
    startX: 0,
    startY: 0,
    didDrag: false,
  });

  const clearLongPressTimer = () => {
    if (lpTimer.current) {
      clearTimeout(lpTimer.current);
      lpTimer.current = null;
    }
  };

  const openMenuForButton = (btn: HTMLElement, slot: number, appId: DockItemId) => {
    const r = btn.getBoundingClientRect();
    const frameRect = frameEl?.getBoundingClientRect() ?? null;
    const boundsWidth = frameRect ? frameRect.width : window.innerWidth;
    const boundsHeight = frameRect ? frameRect.height : window.innerHeight;
    const originLeft = frameRect ? frameRect.left : 0;
    const originTop = frameRect ? frameRect.top : 0;
    const originBottom = frameRect ? frameRect.bottom : window.innerHeight;
    const w = Math.min(248, boundsWidth - 16);

    if (isSide) {
      const left =
        dockPosition === 'left'
          ? Math.max(8, Math.min(boundsWidth - w - 8, r.right - originLeft + 10))
          : Math.max(8, Math.min(boundsWidth - w - 8, r.left - originLeft - w - 10));
      const relTop = r.top - originTop;
      const estimatedMenuHeight = 250;
      if (relTop + estimatedMenuHeight > boundsHeight - 8) {
        const bottom = Math.max(8, originBottom - r.bottom);
        setQuickMenu({ slot, appId, left, bottom });
      } else {
        const top = Math.max(8, relTop);
        setQuickMenu({ slot, appId, left, top });
      }
      return;
    }

    const relCenter = r.left - originLeft + r.width / 2;
    const left = Math.max(8, Math.min(boundsWidth - w - 8, relCenter - w / 2));
    const bottom = Math.max(8, originBottom - r.top + 10);
    setQuickMenu({ slot, appId, left, bottom });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickMenu(null);
        setPickerState(null);
        setIconPickerFor(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const reorderByPointer = useCallback(
    (activeId: DockItemId, clientX: number, clientY: number) => {
      const current = latestAppsRef.current;
      const fromIndex = current.indexOf(activeId);
      if (fromIndex === -1) return;

      const pointerPos = isSide ? clientY : clientX;
      let targetIndex = fromIndex;
      for (let i = 0; i < current.length; i++) {
        const el = itemRefs.current.get(current[i]);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const mid = isSide ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
        if (i < fromIndex && pointerPos < mid) {
          targetIndex = i;
          break;
        }
        if (i > fromIndex && pointerPos > mid) {
          targetIndex = i;
        }
      }

      if (targetIndex !== fromIndex) {
        const next = [...current];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(targetIndex, 0, moved);
        latestAppsRef.current = next;
        onChangeDock(next, latestOverridesRef.current);
      }
    },
    [isSide, onChangeDock],
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const st = dragState.current;
      if (!st.id || st.pointerId !== e.pointerId || lpFired.current) return;

      const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
      if (!st.didDrag && dist > 10) {
        clearLongPressTimer();
        // On touch devices, let drag gestures scroll the dock natively instead of reordering items.
        // Mouse dragging keeps immediate reorder; touch users reorder via long-press quick menu.
        if (st.pointerType !== 'mouse') {
          st.id = null;
          st.pointerId = null;
          return;
        }
        st.didDrag = true;
        setDraggingId(st.id);
        setQuickMenu(null);
      }
      if (st.didDrag) {
        reorderByPointer(st.id, e.clientX, e.clientY);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const st = dragState.current;
      if (st.pointerId !== null && st.pointerId !== e.pointerId) return;
      clearLongPressTimer();
      if (st.didDrag) {
        suppressClick.current = true;
        if (suppressClickTimerRef.current) {
          clearTimeout(suppressClickTimerRef.current);
        }
        suppressClickTimerRef.current = setTimeout(() => {
          suppressClick.current = false;
          suppressClickTimerRef.current = null;
        }, 160);
      }
      st.id = null;
      st.pointerId = null;
      st.didDrag = false;
      setDraggingId(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      if (suppressClickTimerRef.current) {
        clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
    };
  }, [reorderByPointer]);

  const handleReplaceSlot = (slot: number, appId: DockItemId) => {
    if (visibleDockApps[slot] === appId) {
      setPickerState(null);
      return;
    }
    const next = visibleDockApps.filter((d) => d !== appId);
    const insertIdx = Math.min(slot, next.length);
    next.splice(insertIdx, 0, appId);
    onChangeDock(next.slice(0, effectiveMaxApps), dockIconOverrides);
    setPickerState(null);
  };

  const handleAddApp = (appId: DockItemId) => {
    if (visibleDockApps.length >= effectiveMaxApps || visibleDockApps.includes(appId)) {
      setPickerState(null);
      return;
    }
    onChangeDock([appId, ...visibleDockApps], dockIconOverrides);
    setPickerState(null);
  };

  const handleUnpinSlot = (slot: number) => {
    if (visibleDockApps.length <= 1) return;
    const next = visibleDockApps.slice();
    next.splice(slot, 1);
    onChangeDock(next, dockIconOverrides);
  };

  const handleShiftSlot = (slot: number, dir: -1 | 1) => {
    const target = slot + dir;
    if (target < 0 || target >= visibleDockApps.length) return;
    const next = [...visibleDockApps];
    [next[slot], next[target]] = [next[target], next[slot]];
    onChangeDock(next, dockIconOverrides);
    setQuickMenu((prev) => (prev ? { ...prev, slot: target } : null));
  };

  const handleSelectIcon = (appId: DockItemId, iconKey: DockIconKey) => {
    onChangeDock(visibleDockApps, {
      ...(dockIconOverrides ?? {}),
      [appId]: iconKey,
    });
    setIconPickerFor(null);
  };

  const handleResetIcon = (appId: DockItemId) => {
    if (!dockIconOverrides?.[appId]) {
      setIconPickerFor(null);
      return;
    }
    const nextOverrides = { ...dockIconOverrides };
    delete nextOverrides[appId];
    onChangeDock(visibleDockApps, nextOverrides);
    setIconPickerFor(null);
  };

  const isDockItemActive = (id: DockItemId) => {
    switch (id) {
      case 'media':
      case 'radio':
        return activeScreen === 'media';
      case 'phone':
        return activeScreen === 'phone';
      case 'apps':
        return activeScreen === 'apps' && activeUtility === 'none';
      case 'obd':
        return activeScreen === 'apps' && activeUtility === 'obd';
      case 'checklist':
        return activeScreen === 'checklist';
      case 'weather':
        return activeScreen === 'weather';
      case 'kit':
        return activeScreen === 'settings' && settingsCategory === 'kit';
      case 'settings':
        return activeScreen === 'settings' && settingsCategory !== 'kit';
      default:
        return false;
    }
  };

  const availableBuiltinForPicker = pickerState
    ? ALL_DOCK_APP_IDS.filter(
        (k) =>
          (pickerState.mode === 'replace' && k === visibleDockApps[pickerState.slot]) ||
          !visibleDockApps.includes(k),
      )
    : [];

  const availableAndroidForPicker: DockItemId[] = pickerState
    ? androidApps
        .map((a) => toAndroidDockId(a.packageName))
        .filter(
          (k) =>
            (pickerState.mode === 'replace' && k === visibleDockApps[pickerState.slot]) ||
            !visibleDockApps.includes(k),
        )
    : [];

  const totalAvailableForPicker =
    availableBuiltinForPicker.length + availableAndroidForPicker.length;

  const renderDockItems = (expressive: boolean) => (
    <>
      {visibleDockApps.length < effectiveMaxApps && (
        <button
          type="button"
          onClick={() => setPickerState({ mode: 'add', slot: 0 })}
          aria-label={t('Добавить программу')}
          title={t('Добавить программу ({}/{})', visibleDockApps.length, effectiveMaxApps)}
          className={
            expressive
              ? 'w-[42px] h-[42px] rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-zinc-700/70 m3e-spring cursor-pointer shrink-0 active:scale-90'
              : isSide
                ? 'w-[42px] h-[42px] rounded-xl flex items-center justify-center text-zinc-400 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer shrink-0'
                : 'min-w-[40px] sm:min-w-[48px] min-h-[42px] px-2 rounded-xl flex items-center justify-center text-zinc-400 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer shrink-0'
          }
        >
          <span
            className={
              expressive
                ? 'w-[28px] h-[28px] rounded-full border-2 border-dashed border-zinc-300 dark:border-zinc-500/80 flex items-center justify-center'
                : 'p-1.5 rounded-full border-2 border-dashed border-zinc-300 dark:border-zinc-600'
            }
          >
            <Plus className={expressive ? 'w-[16px] h-[16px] block' : 'w-4 h-4 block'} />
          </span>
        </button>
      )}

      {visibleDockApps.map((item, slot) => {
        const active = isDockItemActive(item);
        const isDragging = draggingId === item;
        const meta = getDockItemMeta(item, androidApps, pinnedAndroidApps);
        const itemLabel = isAndroidDockId(item) ? meta.label : t(meta.label);
        const btnClass = expressive
          ? `w-[42px] h-[42px] rounded-full flex items-center justify-center m3e-spring cursor-pointer whitespace-nowrap shrink-0 active:scale-90 ${
              isDragging
                ? 'scale-110 m3e-dock-btn-active ring-2 ring-[var(--accent-color)]'
                : active
                  ? 'm3e-dock-btn-active'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-zinc-700/70'
            }`
          : `${
              isSide ? 'w-[42px] h-[42px]' : 'min-w-[40px] sm:min-w-[48px] min-h-[42px] px-2'
            } md-dock-btn flex items-center justify-center car-transition cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
              isDragging
                ? 'scale-110 md-dock-btn-active ring-2 ring-[var(--accent-color)] shadow-md'
                : active
                  ? 'md-dock-btn-active'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70'
            }`;

        return (
          <button
            key={item}
            ref={(el) => {
              if (el) itemRefs.current.set(item, el);
              else itemRefs.current.delete(item);
            }}
            type="button"
            aria-label={itemLabel}
            title={t('{} (удерживайте или перетащите для настройки)', itemLabel)}
            onPointerDown={(e) => {
              if (e.button > 0) return;
              if (suppressClickTimerRef.current) {
                clearTimeout(suppressClickTimerRef.current);
                suppressClickTimerRef.current = null;
              }
              suppressClick.current = false;
              lpFired.current = false;
              dragState.current = {
                id: item,
                pointerId: e.pointerId,
                pointerType: e.pointerType || 'mouse',
                startX: e.clientX,
                startY: e.clientY,
                didDrag: false,
              };
              const target = e.currentTarget;
              clearLongPressTimer();
              lpTimer.current = setTimeout(() => {
                lpFired.current = true;
                if (navigator.vibrate) navigator.vibrate(15);
                openMenuForButton(target, slot, item);
              }, 520);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              clearLongPressTimer();
              lpFired.current = true;
              dragState.current.id = null;
              openMenuForButton(e.currentTarget, slot, item);
            }}
            onClick={() => {
              if (lpFired.current || suppressClick.current) {
                lpFired.current = false;
                suppressClick.current = false;
                if (suppressClickTimerRef.current) {
                  clearTimeout(suppressClickTimerRef.current);
                  suppressClickTimerRef.current = null;
                }
                return;
              }
              onDockAction(item);
            }}
            style={isDragging ? { touchAction: 'none' } : undefined}
            className={btnClass}
          >
            {item === 'theme' && !dockIconOverrides?.theme
              ? renderDockIconByKey(
                  isDark ? 'moon' : 'sun',
                  expressive ? 'w-[20px] h-[20px] block shrink-0' : 'w-5 h-5 block shrink-0',
                )
              : renderDockIcon(
                  item,
                  dockIconOverrides,
                  expressive ? 'w-[20px] h-[20px] block shrink-0' : 'w-5 h-5 block shrink-0',
                  androidApps,
                  pinnedAndroidApps,
                )}
          </button>
        );
      })}
    </>
  );

  const volumeTitle =
    speedVolumeBoost > 0 && typeof baseVolume === 'number'
      ? t('Громкость {}% (база {}% + {}% от скорости)', volume, baseVolume, speedVolumeBoost)
      : t('Громкость {}%', volume);

  const dockAriaLabel = isSide ? t('Панель навигации лаунчера') : t('Нижняя панель лаунчера');

  return (
    <>
      {isSide ? (
        isM3Expressive ? (
          <aside
            aria-label={dockAriaLabel}
            data-dock-style="m3-expressive"
            data-dock-position={dockPosition}
            data-gesture-ignore="true"
            className={`relative z-20 shrink-0 py-[8px] select-none ${
              dockPosition === 'left' ? 'pl-[8px] pr-0' : 'pr-[8px] pl-0'
            }`}
          >
            {/* Full-height Borderless Floating Pill Sidebar matching bottom dock 50px height */}
            <div className="h-full w-[50px] box-border m3e-dock-island rounded-full p-[4px] flex flex-col items-center justify-between gap-[8px]">
              {/* Top: Circular Expressive App Buttons */}
              <nav
                aria-label={dockAriaLabel}
                className="flex flex-col items-center gap-[4px] sm:gap-[6px] w-[42px] min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {renderDockItems(true)}
              </nav>

              {/* Bottom: Vertical Volume Touch Controls + Circular Home Button */}
              <div className="flex flex-col items-center gap-[6px] w-[42px] shrink-0">
                <div className="hidden sm:flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => onVolumeDelta(5)}
                    aria-label={t('Увеличить громкость')}
                    className="w-[42px] h-[42px] rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/60 m3e-spring cursor-pointer active:scale-90 shrink-0"
                  >
                    <Plus className="w-[20px] h-[20px] block" strokeWidth={2.2} />
                  </button>
                  <span
                    title={volumeTitle}
                    className={`w-[42px] h-[36px] inline-flex items-center justify-center font-mono-tabular text-sm font-bold leading-none text-center ${
                      speedVolumeBoost > 0
                        ? 'text-[var(--accent-color)]'
                        : 'text-zinc-800 dark:text-zinc-100'
                    }`}
                  >
                    {volume}
                  </span>
                  <button
                    type="button"
                    onClick={() => onVolumeDelta(-5)}
                    aria-label={t('Уменьшить громкость')}
                    className="w-[42px] h-[42px] rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/60 m3e-spring cursor-pointer active:scale-90 shrink-0"
                  >
                    <Minus className="w-[20px] h-[20px] block" strokeWidth={2.2} />
                  </button>
                </div>

                <span
                  aria-hidden="true"
                  className="hidden sm:block w-5 h-px bg-zinc-200 dark:bg-zinc-700 shrink-0"
                />

                <button
                  type="button"
                  onClick={onBackHome}
                  title={t('Домой')}
                  aria-label={t('Домой')}
                  className={`w-[42px] h-[42px] rounded-full flex items-center justify-center m3e-spring cursor-pointer active:scale-90 shrink-0 ${
                    activeScreen === 'home'
                      ? 'm3e-dock-btn-active'
                      : 'bg-zinc-100/90 dark:bg-zinc-700/60 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-700'
                  }`}
                >
                  <Circle
                    className="w-[24px] h-[24px] block"
                    strokeWidth={activeScreen === 'home' ? 2.4 : 2.1}
                  />
                </button>
              </div>
            </div>
          </aside>
        ) : (
          <aside
            aria-label={dockAriaLabel}
            data-dock-style="classic"
            data-dock-position={dockPosition}
            data-gesture-ignore="true"
            className={`w-13 shrink-0 py-2 px-1 flex flex-col items-center justify-between gap-2 select-none z-20 ${
              dockPosition === 'left' ? 'md-sidedock-left' : 'md-sidedock-right'
            }`}
          >
            {/* Top: Clean TRON-style Side Dock */}
            <nav
              aria-label={dockAriaLabel}
              className="flex flex-col items-center gap-1 sm:gap-1.5 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden w-full"
            >
              {renderDockItems(false)}
            </nav>

            {/* Bottom: Vertical Volume Touch Controls + Home (Circle) */}
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              <div className="hidden sm:flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => onVolumeDelta(5)}
                  aria-label={t('Увеличить громкость')}
                  className="w-[42px] h-[42px] rounded-xl flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer"
                >
                  <Plus className="w-5 h-5 block" />
                </button>
                <span
                  title={volumeTitle}
                  className={`w-[42px] font-mono-tabular text-sm font-semibold h-[36px] inline-flex items-center justify-center text-center ${
                    speedVolumeBoost > 0
                      ? 'text-[var(--accent-color)]'
                      : 'text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {volume}
                </span>
                <button
                  type="button"
                  onClick={() => onVolumeDelta(-5)}
                  aria-label={t('Уменьшить громкость')}
                  className="w-[42px] h-[42px] rounded-xl flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer"
                >
                  <Minus className="w-5 h-5 block" />
                </button>
              </div>

              <span
                aria-hidden="true"
                className="hidden sm:block w-6 h-px bg-zinc-200 dark:bg-zinc-700 shrink-0"
              />

              <button
                type="button"
                onClick={onBackHome}
                title={t('Домой')}
                aria-label={t('Домой')}
                className={`w-[42px] h-[42px] md-dock-btn flex items-center justify-center car-transition cursor-pointer hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70 ${
                  activeScreen === 'home'
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Circle className="w-7 h-7" />
              </button>
            </div>
          </aside>
        )
      ) : isM3Expressive ? (
        <footer
          data-dock-style="m3-expressive"
          data-dock-position="bottom"
          data-gesture-ignore="true"
          className="relative z-20 shrink-0 px-[8px] pt-0 pb-[8px] select-none"
        >
          {/* Full-width Borderless Floating Pill Bar aligned flush with 8px widget grid */}
          <div className="w-full h-[50px] box-border m3e-dock-island rounded-full p-[4px] flex items-center justify-between gap-[8px]">
            {/* Left: Circular Home Button + Volume Touch Controls */}
            <div className="flex items-center gap-[6px] h-[42px] shrink-0">
              <button
                type="button"
                onClick={onBackHome}
                title={t('Домой')}
                aria-label={t('Домой')}
                className={`w-[42px] h-[42px] rounded-full flex items-center justify-center m3e-spring cursor-pointer active:scale-90 shrink-0 ${
                  activeScreen === 'home'
                    ? 'm3e-dock-btn-active'
                    : 'bg-zinc-100/90 dark:bg-zinc-700/60 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-700'
                }`}
              >
                <Circle
                  className="w-[24px] h-[24px] block"
                  strokeWidth={activeScreen === 'home' ? 2.4 : 2.1}
                />
              </button>

              <span
                aria-hidden="true"
                className="hidden sm:block h-5 w-px bg-zinc-200 dark:bg-zinc-700 shrink-0"
              />

              <div className="hidden sm:flex items-center h-[42px]">
                <button
                  type="button"
                  onClick={() => onVolumeDelta(-5)}
                  aria-label={t('Уменьшить громкость')}
                  className="w-[42px] h-[42px] rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/60 m3e-spring cursor-pointer active:scale-90 shrink-0"
                >
                  <Minus className="w-[20px] h-[20px] block" strokeWidth={2.2} />
                </button>
                <span
                  title={volumeTitle}
                  className={`h-[42px] min-w-[36px] px-1 inline-flex items-center justify-center font-mono-tabular text-sm font-bold leading-none text-center ${
                    speedVolumeBoost > 0
                      ? 'text-[var(--accent-color)]'
                      : 'text-zinc-800 dark:text-zinc-100'
                  }`}
                >
                  {volume}
                </span>
                <button
                  type="button"
                  onClick={() => onVolumeDelta(5)}
                  aria-label={t('Увеличить громкость')}
                  className="w-[42px] h-[42px] rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/60 m3e-spring cursor-pointer active:scale-90 shrink-0"
                >
                  <Plus className="w-[20px] h-[20px] block" strokeWidth={2.2} />
                </button>
              </div>
            </div>

            {/* Right: Circular Expressive App Buttons */}
            <nav
              aria-label={dockAriaLabel}
              className="flex items-center gap-[4px] sm:gap-[6px] h-[42px] min-w-0 overflow-x-auto touch-pan-x overscroll-contain car-scroll"
            >
              {renderDockItems(true)}
            </nav>
          </div>
        </footer>
      ) : (
        <footer
          data-dock-style="classic"
          data-dock-position="bottom"
          data-gesture-ignore="true"
          className="h-13 shrink-0 px-2 sm:px-3 flex items-center justify-between gap-2 md-bottomdock select-none z-20"
        >
          {/* Left: Home (Circle) + Volume Touch Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onBackHome}
              title={t('Домой')}
              aria-label={t('Домой')}
              className={`min-w-[40px] sm:min-w-[44px] min-h-[42px] md-dock-btn flex items-center justify-center car-transition cursor-pointer hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70 ${
                activeScreen === 'home'
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Circle className="w-7 h-7" />
            </button>

            <span
              aria-hidden="true"
              className="hidden sm:block h-6 w-px bg-zinc-200 dark:bg-zinc-700 shrink-0"
            />

            <div className="hidden sm:flex items-center">
              <button
                type="button"
                onClick={() => onVolumeDelta(-5)}
                aria-label={t('Уменьшить громкость')}
                className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer"
              >
                <Minus className="w-5 h-5 block" />
              </button>
              <span
                title={volumeTitle}
                className={`font-mono-tabular text-sm font-semibold min-w-[36px] px-1 text-center ${
                  speedVolumeBoost > 0
                    ? 'text-[var(--accent-color)]'
                    : 'text-zinc-800 dark:text-zinc-200'
                }`}
              >
                {volume}
              </span>
              <button
                type="button"
                onClick={() => onVolumeDelta(5)}
                aria-label={t('Увеличить громкость')}
                className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer"
              >
                <Plus className="w-5 h-5 block" />
              </button>
            </div>
          </div>

          {/* Right: Clean TRON-style Dock (dashed "+" button on left when < 8 + up to 8 apps) */}
          <nav
            aria-label={dockAriaLabel}
            className="flex items-center gap-1 sm:gap-1.5 min-w-0 overflow-x-auto touch-pan-x overscroll-contain car-scroll"
          >
            {renderDockItems(false)}
          </nav>
        </footer>
      )}

      {/* TRON-style Long-Press / Context Menu */}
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
              } z-50 w-62 max-h-[calc(100%-72px)] overflow-y-auto car-scroll p-1.5 md-card shadow-lg flex flex-col ${
                isM3Expressive ? 'rounded-3xl' : ''
              }`}
            >
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-zinc-100 dark:border-zinc-700/80 mb-1">
                <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400 truncate">
                  {(() => {
                    const meta = getDockItemMeta(quickMenu.appId, androidApps, pinnedAndroidApps);
                    return isAndroidDockId(quickMenu.appId) ? meta.label : t(meta.label);
                  })()}
                </span>
                {visibleDockApps.length > 1 && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={quickMenu.slot <= 0}
                      onClick={() => handleShiftSlot(quickMenu.slot, -1)}
                      aria-label={isSide ? t('Сдвинуть вверх') : t('Сдвинуть влево')}
                      title={isSide ? t('Сдвинуть вверх') : t('Сдвинуть влево')}
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-30 cursor-pointer"
                    >
                      {isSide ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronLeft className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={quickMenu.slot >= visibleDockApps.length - 1}
                      onClick={() => handleShiftSlot(quickMenu.slot, 1)}
                      aria-label={isSide ? t('Сдвинуть вниз') : t('Сдвинуть вправо')}
                      title={isSide ? t('Сдвинуть вниз') : t('Сдвинуть вправо')}
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-30 cursor-pointer"
                    >
                      {isSide ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                )}
              </div>

            {onConfigureQuickLaunch &&
              (quickMenu.appId === 'media' || quickMenu.appId === 'navi') && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const target = quickMenu.appId === 'media' ? 'media' : 'navi';
                    setQuickMenu(null);
                    onConfigureQuickLaunch(target);
                  }}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-left cursor-pointer"
                >
                  {quickMenu.appId === 'media' ? (
                    <Music className="w-4 h-4 text-[var(--accent-color)]" />
                  ) : (
                    <MapIcon className="w-4 h-4 text-[var(--accent-color)]" />
                  )}
                  {quickMenu.appId === 'media'
                    ? t('Какой плеер открывать')
                    : t('Какую карту открывать')}
                </button>
              )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const s = quickMenu.slot;
                setQuickMenu(null);
                setPickerState({ mode: 'replace', slot: s });
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-left cursor-pointer"
            >
              <Sliders className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
              {t('Сменить приложение')}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetId = quickMenu.appId;
                setQuickMenu(null);
                setIconPickerFor(targetId);
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-left cursor-pointer"
            >
              <Palette className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
              {t('Сменить иконку')}
            </button>

            {visibleDockApps.length > 1 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const s = quickMenu.slot;
                  setQuickMenu(null);
                  handleUnpinSlot(s);
                }}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-left cursor-pointer"
              >
                <PinOff className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                {t('Открепить')}
              </button>
            )}
          </div>
        </>,
        modalHostEl ?? document.body,
      )}

      {/* TRON-style App Picker Dialog (Add / Replace) */}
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
                    {pickerState.mode === 'replace' ? t('Сменить приложение') : t('Добавить программу')}
                  </h4>
                  <span className="font-mono-tabular text-xs text-zinc-600 dark:text-zinc-400 shrink-0">
                    {visibleDockApps.length}/{effectiveMaxApps}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerState(null)}
                  aria-label={t('Закрыть')}
                  title={t('Закрыть')}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

            {totalAvailableForPicker === 0 ? (
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 py-4 text-left">
                {t('Все доступные программы уже закреплены в доке.')}
              </p>
            ) : (
              <>
                {availableBuiltinForPicker.map((k) => {
                  const cur =
                    pickerState.mode === 'replace' && visibleDockApps[pickerState.slot] === k;
                  const meta = getDockItemMeta(k, androidApps, pinnedAndroidApps);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        if (pickerState.mode === 'replace') {
                          handleReplaceSlot(pickerState.slot, k);
                        } else {
                          handleAddApp(k);
                        }
                      }}
                      className={`flex items-center gap-3.5 p-3 rounded-2xl bg-zinc-50 dark:bg-[#333742] text-left hover:bg-zinc-100 dark:hover:bg-zinc-700/90 car-transition cursor-pointer ${
                        cur ? 'ring-2 ring-[var(--accent-color)]' : ''
                      }`}
                    >
                      <span className="text-[var(--accent-color)] shrink-0">
                        {renderDockIcon(k, dockIconOverrides, 'w-6 h-6', androidApps, pinnedAndroidApps)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <b className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {t(meta.label)}
                        </b>
                        <small className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {t(meta.sub)}
                        </small>
                      </div>
                      {cur && <Check className="w-5 h-5 text-[var(--accent-color)] shrink-0" />}
                    </button>
                  );
                })}

                {availableAndroidForPicker.length > 0 && (
                  <>
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 px-1 pt-2">
                      {t('Приложения Android ({})', availableAndroidForPicker.length)}
                    </div>
                    {availableAndroidForPicker.map((k) => {
                      const cur =
                        pickerState.mode === 'replace' && visibleDockApps[pickerState.slot] === k;
                      const meta = getDockItemMeta(k, androidApps, pinnedAndroidApps);
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            if (pickerState.mode === 'replace') {
                              handleReplaceSlot(pickerState.slot, k);
                            } else {
                              handleAddApp(k);
                            }
                          }}
                          className={`flex items-center gap-3.5 p-3 rounded-2xl bg-zinc-50 dark:bg-[#333742] text-left hover:bg-zinc-100 dark:hover:bg-zinc-700/90 car-transition cursor-pointer ${
                            cur ? 'ring-2 ring-[var(--accent-color)]' : ''
                          }`}
                        >
                          <span className="text-[var(--accent-color)] shrink-0 w-6 h-6 flex items-center justify-center">
                            {renderDockIcon(k, dockIconOverrides, 'w-6 h-6', androidApps, pinnedAndroidApps)}
                          </span>
                          <div className="flex-1 min-w-0">
                            <b className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {meta.label}
                            </b>
                            <small className="block text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                              {meta.sub}
                            </small>
                          </div>
                          {cur && <Check className="w-5 h-5 text-[var(--accent-color)] shrink-0" />}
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
              className="mt-2 min-h-[44px] py-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              {t('Отмена')}
            </button>
          </div>
        </div>,
        modalHostEl ?? document.body,
      )}

      {/* Icon Picker Dialog */}
      {iconPickerFor !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`${
              modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
            } inset-0 z-50 bg-black/60 grid place-items-center p-3 sm:p-4`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIconPickerFor(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('Сменить иконку')}
              className="w-full max-w-md max-h-full overflow-y-auto car-scroll p-4 sm:p-5 md-card-lg shadow-lg flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {t('Сменить иконку')}
                  </h4>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                    {(() => {
                      const meta = getDockItemMeta(iconPickerFor, androidApps, pinnedAndroidApps);
                      return isAndroidDockId(iconPickerFor) ? meta.label : t(meta.label);
                    })()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {dockIconOverrides?.[iconPickerFor] && (
                    <button
                      type="button"
                      onClick={() => handleResetIcon(iconPickerFor)}
                      className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('Сбросить')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIconPickerFor(null)}
                    aria-label={t('Закрыть')}
                    title={t('Закрыть')}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

            <div className="grid grid-cols-6 gap-2">
              {DOCK_ICON_CHOICES.map((choice) => {
                const selected =
                  resolveDockIconKey(
                    iconPickerFor,
                    dockIconOverrides,
                    getDockItemMeta(iconPickerFor, androidApps, pinnedAndroidApps).category,
                  ) === choice.key;
                const choiceLabel = t(choice.label);
                return (
                  <button
                    key={choice.key}
                    type="button"
                    onClick={() => handleSelectIcon(iconPickerFor, choice.key)}
                    title={choiceLabel}
                    aria-label={choiceLabel}
                    className={`h-12 rounded-2xl flex items-center justify-center border car-transition cursor-pointer ${
                      selected
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white ring-2 ring-[var(--accent-color)]'
                        : 'bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    {renderDockIconByKey(choice.key, 'w-5 h-5')}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setIconPickerFor(null)}
              className="mt-1 min-h-[44px] py-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              {t('Отмена')}
            </button>
          </div>
        </div>,
        modalHostEl ?? document.body,
      )}
    </>
  );
});
