import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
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
  DOCK_ICON_CHOICES,
  getDockItemMeta,
  isAndroidDockId,
  MAX_DOCK_APPS,
  renderDockIcon,
  renderDockIconByKey,
  resolveDockIconKey,
  toAndroidDockId,
} from '../data/dockIcons';
import type {
  ActiveScreen,
  DockIconKey,
  DockItemId,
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
  dockApps: DockItemId[];
  dockIconOverrides?: Partial<Record<DockItemId, DockIconKey>>;
  pinnedAndroidApps?: Record<string, PinnedAndroidAppMeta>;
  androidApps?: InstalledAndroidApp[];
  volume: number;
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
  dockApps,
  dockIconOverrides,
  pinnedAndroidApps,
  androidApps = [],
  volume,
  onDockAction,
  onChangeDock,
  onConfigureQuickLaunch,
  onBackHome,
  onVolumeDelta,
}) => {
  useLang();
  const { frameEl, modalHostEl } = useLauncherOverlay();
  const [quickMenu, setQuickMenu] = useState<{
    slot: number;
    appId: DockItemId;
    left: number;
    bottom: number;
  } | null>(null);
  const [pickerState, setPickerState] = useState<{
    mode: 'add' | 'replace';
    slot: number;
  } | null>(null);
  const [iconPickerFor, setIconPickerFor] = useState<DockItemId | null>(null);
  const [draggingId, setDraggingId] = useState<DockItemId | null>(null);

  const visibleDockApps: DockItemId[] = dockApps
    .filter((item): item is DockItemId => item !== 'home')
    .slice(0, MAX_DOCK_APPS);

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
    startX: number;
    startY: number;
    didDrag: boolean;
  }>({
    id: null,
    pointerId: null,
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
    const originLeft = frameRect ? frameRect.left : 0;
    const originBottom = frameRect ? frameRect.bottom : window.innerHeight;
    const w = Math.min(248, boundsWidth - 16);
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

  const reorderByPointerX = useCallback(
    (activeId: DockItemId, clientX: number) => {
      const current = latestAppsRef.current;
      const fromIndex = current.indexOf(activeId);
      if (fromIndex === -1) return;

      let targetIndex = fromIndex;
      for (let i = 0; i < current.length; i++) {
        const el = itemRefs.current.get(current[i]);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midX = rect.left + rect.width / 2;
        if (i < fromIndex && clientX < midX) {
          targetIndex = i;
          break;
        }
        if (i > fromIndex && clientX > midX) {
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
    [onChangeDock],
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const st = dragState.current;
      if (!st.id || st.pointerId !== e.pointerId || lpFired.current) return;

      const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
      if (!st.didDrag && dist > 10) {
        clearLongPressTimer();
        st.didDrag = true;
        setDraggingId(st.id);
        setQuickMenu(null);
      }
      if (st.didDrag) {
        reorderByPointerX(st.id, e.clientX);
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
  }, [reorderByPointerX]);

  const handleReplaceSlot = (slot: number, appId: DockItemId) => {
    if (visibleDockApps[slot] === appId) {
      setPickerState(null);
      return;
    }
    const next = visibleDockApps.filter((d) => d !== appId);
    const insertIdx = Math.min(slot, next.length);
    next.splice(insertIdx, 0, appId);
    onChangeDock(next.slice(0, MAX_DOCK_APPS), dockIconOverrides);
    setPickerState(null);
  };

  const handleAddApp = (appId: DockItemId) => {
    if (visibleDockApps.length >= MAX_DOCK_APPS || visibleDockApps.includes(appId)) {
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

  return (
    <>
      <footer className="h-13 shrink-0 px-2 sm:px-3 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#2A2D36]/95 border-t border-zinc-200 dark:border-zinc-700 select-none z-20">
        {/* Left: Home (Circle) + Volume Touch Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onBackHome}
            title={t('Домой')}
            aria-label={t('Домой')}
            className={`min-w-[40px] sm:min-w-[44px] min-h-[42px] rounded-xl flex items-center justify-center car-transition cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-700 ${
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
              className="min-w-[36px] min-h-[40px] rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="font-mono-tabular text-xs font-semibold w-7 text-center text-zinc-800 dark:text-zinc-200">
              {volume}
            </span>
            <button
              type="button"
              onClick={() => onVolumeDelta(5)}
              aria-label={t('Увеличить громкость')}
              className="min-w-[36px] min-h-[40px] rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Clean TRON-style Dock (dashed "+" button on left when < 8 + up to 8 apps) */}
        <nav
          aria-label={t('Нижняя панель лаунчера')}
          className="flex items-center gap-1 sm:gap-1.5 min-w-0 overflow-x-auto car-scroll"
        >
          {visibleDockApps.length < MAX_DOCK_APPS && (
            <button
              type="button"
              onClick={() => setPickerState({ mode: 'add', slot: 0 })}
              aria-label={t('Добавить программу')}
              title={t('Добавить программу ({}/{})', visibleDockApps.length, MAX_DOCK_APPS)}
              className="min-w-[40px] sm:min-w-[48px] min-h-[42px] px-2 rounded-xl flex items-center justify-center text-zinc-400 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 car-transition cursor-pointer shrink-0"
            >
              <span className="p-1.5 rounded-full border-2 border-dashed border-zinc-300 dark:border-zinc-600">
                <Plus className="w-4 h-4" />
              </span>
            </button>
          )}

          {visibleDockApps.map((item, slot) => {
            const active = isDockItemActive(item);
            const isDragging = draggingId === item;
            const meta = getDockItemMeta(item, androidApps, pinnedAndroidApps);
            const itemLabel = isAndroidDockId(item) ? meta.label : t(meta.label);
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
                style={{ touchAction: 'none' }}
                className={`min-w-[40px] sm:min-w-[48px] min-h-[42px] px-2 rounded-xl flex items-center justify-center car-transition cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
                  isDragging
                    ? 'scale-110 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 ring-2 ring-[var(--accent-color)] shadow-md'
                    : active
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                }`}
              >
                {renderDockIcon(item, dockIconOverrides, 'w-5 h-5', androidApps, pinnedAndroidApps)}
              </button>
            );
          })}
        </nav>
      </footer>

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
              style={{ left: quickMenu.left, bottom: quickMenu.bottom }}
              className={`${
                modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
              } z-50 w-62 max-h-[calc(100%-72px)] overflow-y-auto car-scroll p-1.5 rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 shadow-lg flex flex-col`}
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
                      aria-label={t('Сдвинуть влево')}
                      title={t('Сдвинуть влево')}
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={quickMenu.slot >= visibleDockApps.length - 1}
                      onClick={() => handleShiftSlot(quickMenu.slot, 1)}
                      aria-label={t('Сдвинуть вправо')}
                      title={t('Сдвинуть вправо')}
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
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
              className="w-full max-w-md max-h-full overflow-y-auto car-scroll p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 shadow-lg flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h4 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {pickerState.mode === 'replace' ? t('Сменить приложение') : t('Добавить программу')}
                  </h4>
                  <span className="font-mono-tabular text-xs text-zinc-600 dark:text-zinc-400 shrink-0">
                    {visibleDockApps.length}/{MAX_DOCK_APPS}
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
              className="w-full max-w-md max-h-full overflow-y-auto car-scroll p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 shadow-lg flex flex-col gap-3"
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
