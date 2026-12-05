import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { WIDGET_CATALOG } from '../data/defaults';
import {
  ALL_DOCK_APP_IDS,
  DOCK_ICON_CHOICES,
  getDockItemMeta,
  MAX_DOCK_APPS,
  renderDockIcon,
  renderDockIconByKey,
  resolveDockIconKey,
} from '../data/dockIcons';
import type {
  DockIconKey,
  DockItemId,
  LauncherLayout,
  WidgetId,
  WidgetSize,
} from '../types/launcher';
import type { InstalledAndroidApp } from '../types/nativeBridge';
import {
  applyWidgetSizeChange,
  computeHomeGridPlan,
  WIDGET_SIZE_LABELS,
} from '../utils/gridLayout';
import { SegmentedSwitch } from './SegmentedSwitch';

interface WidgetCustomizerModalProps {
  open: boolean;
  onClose: () => void;
  layout: LauncherLayout;
  androidApps?: InstalledAndroidApp[];
  onChangeLayout: (next: LauncherLayout) => void;
}

const ALL_WIDGETS: WidgetId[] = [
  'media',
  'vehicle_tpms',
  'connectivity',
  'clock_weather',
  'speed_trip',
];

const ALL_SIZES: WidgetSize[] = ['compact', 'column', 'full'];

export const WidgetCustomizerModal: React.FC<WidgetCustomizerModalProps> = ({
  open,
  onClose,
  layout,
  androidApps = [],
  onChangeLayout,
}) => {
  const [iconPickerFor, setIconPickerFor] = useState<DockItemId | null>(null);
  const [draggingDockId, setDraggingDockId] = useState<DockItemId | null>(null);

  const dockItemRefs = useRef<Map<DockItemId, HTMLDivElement>>(new Map());
  const latestLayoutRef = useRef(layout);
  latestLayoutRef.current = layout;

  const dragRef = useRef<{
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

  const activeDockApps: DockItemId[] = layout.dockApps
    .filter((id): id is DockItemId => id !== 'home')
    .slice(0, MAX_DOCK_APPS);
  const unusedDockApps = ALL_DOCK_APP_IDS.filter(
    (id) => !activeDockApps.includes(id),
  );

  const reorderDockByPointer = useCallback(
    (activeId: DockItemId, clientX: number, clientY: number) => {
      const current: DockItemId[] = latestLayoutRef.current.dockApps.filter(
        (d): d is DockItemId => d !== 'home',
      );
      const fromIndex = current.indexOf(activeId);
      if (fromIndex === -1) return;

      let bestIndex = fromIndex;
      let bestDist = Infinity;

      current.forEach((candidateId, index) => {
        const el = dockItemRefs.current.get(candidateId);
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = index;
        }
      });

      if (bestIndex !== fromIndex) {
        const next = [...current];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(bestIndex, 0, moved);
        onChangeLayout({
          ...latestLayoutRef.current,
          dockApps: next,
        });
      }
    },
    [onChangeLayout],
  );

  useEffect(() => {
    if (!open) {
      setIconPickerFor(null);
      setDraggingDockId(null);
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      const st = dragRef.current;
      if (!st.id || st.pointerId !== e.pointerId) return;
      const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
      if (!st.didDrag && dist > 6) {
        st.didDrag = true;
        setDraggingDockId(st.id);
      }
      if (st.didDrag) {
        reorderDockByPointer(st.id, e.clientX, e.clientY);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const st = dragRef.current;
      if (st.pointerId !== null && st.pointerId !== e.pointerId) return;
      st.id = null;
      st.pointerId = null;
      st.didDrag = false;
      setDraggingDockId(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [open, reorderDockByPointer]);

  if (!open) return null;

  const plan = computeHomeGridPlan(layout.homeWidgets, layout.widgetSizes);

  const toggleWidget = (id: WidgetId) => {
    const exists = layout.homeWidgets.includes(id);
    if (exists) {
      if (layout.homeWidgets.length <= 1) return;
      onChangeLayout({
        ...layout,
        homeWidgets: layout.homeWidgets.filter((w) => w !== id),
      });
    } else {
      if (layout.homeWidgets.length >= 6) return;
      onChangeLayout({
        ...layout,
        homeWidgets: [...layout.homeWidgets, id],
      });
    }
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    const idx = layout.homeWidgets.indexOf(id);
    if (idx === -1) return;
    const target = idx + dir;
    if (target < 0 || target >= layout.homeWidgets.length) return;
    const next = [...layout.homeWidgets];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangeLayout({ ...layout, homeWidgets: next });
  };

  const setWidgetSize = (id: WidgetId, size: WidgetSize) => {
    onChangeLayout(applyWidgetSizeChange(layout, id, size));
  };

  const removeDockItem = (id: DockItemId) => {
    if (activeDockApps.length <= 1) return;
    if (iconPickerFor === id) setIconPickerFor(null);
    onChangeLayout({
      ...layout,
      dockApps: activeDockApps.filter((d) => d !== id),
    });
  };

  const addDockItem = (id: DockItemId) => {
    if (activeDockApps.length >= MAX_DOCK_APPS || activeDockApps.includes(id)) return;
    onChangeLayout({
      ...layout,
      dockApps: [...activeDockApps, id],
    });
  };

  const setDockIconOverride = (id: DockItemId, iconKey: DockIconKey) => {
    onChangeLayout({
      ...layout,
      dockIconOverrides: {
        ...(layout.dockIconOverrides ?? {}),
        [id]: iconKey,
      },
    });
    setIconPickerFor(null);
  };

  const resetDockIconOverride = (id: DockItemId) => {
    if (!layout.dockIconOverrides?.[id]) {
      setIconPickerFor(null);
      return;
    }
    const nextOverrides = { ...layout.dockIconOverrides };
    delete nextOverrides[id];
    onChangeLayout({
      ...layout,
      dockIconOverrides: nextOverrides,
    });
    setIconPickerFor(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] overflow-y-auto car-scroll bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Настройка виджетов главного экрана
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Сетка из 6 областей (3×2) · У каждого виджета 3 размера: 1/6, колонка (1/3) и весь экран · Занято: {plan.usedSlots}/6
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройку виджетов"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Home Widgets Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {ALL_WIDGETS.map((id) => {
            const activeIdx = layout.homeWidgets.indexOf(id);
            const isActive = activeIdx !== -1;
            const currentSize = layout.widgetSizes[id] ?? 'compact';
            const isOverflow = isActive && plan.overflow.includes(id);

            return (
              <div
                key={id}
                className={`p-3.5 rounded-xl border flex flex-col gap-2.5 ${
                  isActive
                    ? 'bg-zinc-50 dark:bg-zinc-900/90 border-zinc-900 dark:border-zinc-200'
                    : 'bg-white dark:bg-[#141417] border-zinc-200 dark:border-zinc-800 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleWidget(id)}
                    className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer min-h-[44px]"
                  >
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                        isActive
                          ? 'border-transparent text-white'
                          : 'border-zinc-300 dark:border-zinc-700'
                      }`}
                      style={
                        isActive
                          ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                          : undefined
                      }
                    >
                      {isActive && <Check className="w-4 h-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {isActive ? `${activeIdx + 1}. ` : ''}
                        {WIDGET_CATALOG[id].title}
                      </span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {isOverflow
                          ? plan.fullWidgetId
                            ? 'Скрыт (активен полноэкранный виджет)'
                            : 'Не помещается в 6 областей'
                          : WIDGET_CATALOG[id].subtitle}
                      </span>
                    </span>
                  </button>

                  {isActive && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveWidget(id, -1)}
                        disabled={activeIdx === 0}
                        aria-label="Переместить выше"
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveWidget(id, 1)}
                        disabled={activeIdx === layout.homeWidgets.length - 1}
                        aria-label="Переместить ниже"
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {isActive && (
                  <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
                    <SegmentedSwitch<WidgetSize>
                      value={currentSize}
                      options={ALL_SIZES.map((sz) => ({
                        value: sz,
                        label: WIDGET_SIZE_LABELS[sz].title,
                      }))}
                      onChange={(sz) => setWidgetSize(id, sz)}
                      size="xs"
                      fullWidth
                      ariaLabel={`Размер виджета ${WIDGET_CATALOG[id].title}`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Dock Apps Customization (up to 8, drag, add, remove, icon replace) */}
        <div className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Кнопки нижней панели (до {MAX_DOCK_APPS})
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Перетаскивайте за плитку для порядка · Нажмите на иконку, чтобы заменить значок
              </div>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              Выбрано: {activeDockApps.length}/{MAX_DOCK_APPS}
            </span>
          </div>

          {/* Active Dock Items (Reorder / Pick Icon / Remove) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {activeDockApps.map((dockId) => {
              const isDragging = draggingDockId === dockId;
              const isPicking = iconPickerFor === dockId;
              const meta = getDockItemMeta(dockId, androidApps, layout.pinnedAndroidApps);
              return (
                <div
                  key={dockId}
                  ref={(el) => {
                    if (el) dockItemRefs.current.set(dockId, el);
                    else dockItemRefs.current.delete(dockId);
                  }}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragRef.current = {
                      id: dockId,
                      pointerId: e.pointerId,
                      startX: e.clientX,
                      startY: e.clientY,
                      didDrag: false,
                    };
                  }}
                  style={{ touchAction: 'none' }}
                  className={`p-2 rounded-xl border flex items-center gap-2 car-transition cursor-grab active:cursor-grabbing select-none ${
                    isDragging
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-[var(--accent-color)] ring-2 ring-[var(--accent-color)] scale-[1.02]'
                      : isPicking
                        ? 'bg-zinc-100 dark:bg-zinc-900 border-zinc-900 dark:border-zinc-200'
                        : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <GripVertical className="w-3.5 h-3.5 opacity-45 shrink-0" />
                  <button
                    type="button"
                    onClick={() =>
                      setIconPickerFor((prev) => (prev === dockId ? null : dockId))
                    }
                    title="Заменить иконку"
                    aria-label={`Заменить иконку ${meta.label}`}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border car-transition cursor-pointer ${
                      isPicking
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-transparent'
                        : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {renderDockIcon(
                      dockId,
                      layout.dockIconOverrides,
                      'w-4 h-4',
                      androidApps,
                      layout.pinnedAndroidApps,
                    )}
                  </button>
                  <span className="text-xs font-medium truncate flex-1 min-w-0">
                    {meta.label}
                  </span>
                  {activeDockApps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDockItem(dockId)}
                      title={`Удалить ${meta.label}`}
                      aria-label={`Удалить ${meta.label}`}
                      className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-[var(--accent-color)] hover:bg-zinc-200/70 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Inline Icon Picker */}
          {iconPickerFor && (
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Выбор иконки для «{getDockItemMeta(iconPickerFor, androidApps, layout.pinnedAndroidApps).label}»
                </span>
                <div className="flex items-center gap-1.5">
                  {layout.dockIconOverrides?.[iconPickerFor] && (
                    <button
                      type="button"
                      onClick={() => resetDockIconOverride(iconPickerFor)}
                      className="min-h-[28px] px-2.5 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      По умолчанию
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIconPickerFor(null)}
                    aria-label="Скрыть выбор иконки"
                    className="w-7 h-7 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                {DOCK_ICON_CHOICES.map((choice) => {
                  const selected =
                    resolveDockIconKey(
                      iconPickerFor,
                      layout.dockIconOverrides,
                      getDockItemMeta(iconPickerFor, androidApps, layout.pinnedAndroidApps).category,
                    ) === choice.key;
                  return (
                    <button
                      key={choice.key}
                      type="button"
                      onClick={() => setDockIconOverride(iconPickerFor, choice.key)}
                      title={choice.label}
                      aria-label={choice.label}
                      className={`h-9 rounded-lg flex items-center justify-center border car-transition cursor-pointer ${
                        selected
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                      }`}
                    >
                      {renderDockIconByKey(choice.key, 'w-4 h-4')}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Available Programs to Add */}
          {unusedDockApps.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Доступные программы для добавления:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {unusedDockApps.map((dockId) => {
                  const full = activeDockApps.length >= MAX_DOCK_APPS;
                  const meta = getDockItemMeta(dockId, androidApps, layout.pinnedAndroidApps);
                  return (
                    <button
                      key={dockId}
                      type="button"
                      disabled={full}
                      onClick={() => addDockItem(dockId)}
                      className="min-h-[36px] px-3 rounded-xl text-xs font-medium border bg-white dark:bg-[#141417] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 car-transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                      {renderDockIcon(
                        dockId,
                        layout.dockIconOverrides,
                        'w-3.5 h-3.5',
                        androidApps,
                        layout.pinnedAndroidApps,
                      )}
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Optional compact navigation/compass toggle */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Компактный компас и навигационный информер
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              По умолчанию скрыт (приоритет — мультимедиа и управление автомобилем)
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChangeLayout({ ...layout, showMapTile: !layout.showMapTile })}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
              layout.showMapTile
                ? 'bg-[var(--accent-color)] text-white'
                : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800'
            }`}
          >
            {layout.showMapTile ? 'Включен' : 'Выключен'}
          </button>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-6 rounded-xl text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
