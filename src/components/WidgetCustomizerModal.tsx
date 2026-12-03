import React from 'react';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import { DOCK_CATALOG, WIDGET_CATALOG } from '../data/defaults';
import type { DockItemId, LauncherLayout, WidgetId } from '../types/launcher';

interface WidgetCustomizerModalProps {
  open: boolean;
  onClose: () => void;
  layout: LauncherLayout;
  onChangeLayout: (next: LauncherLayout) => void;
}

const ALL_WIDGETS: WidgetId[] = [
  'media',
  'vehicle_tpms',
  'connectivity',
  'climate',
  'clock_weather',
  'speed_trip',
];

const ALL_DOCK_ITEMS: DockItemId[] = [
  'media',
  'vehicle',
  'phone',
  'apps',
  'settings',
  'climate',
  'connectivity',
];

export const WidgetCustomizerModal: React.FC<WidgetCustomizerModalProps> = ({
  open,
  onClose,
  layout,
  onChangeLayout,
}) => {
  if (!open) return null;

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

  const toggleDockItem = (id: DockItemId) => {
    const exists = layout.dockApps.includes(id);
    if (exists) {
      if (layout.dockApps.length <= 3) return;
      onChangeLayout({
        ...layout,
        dockApps: layout.dockApps.filter((d) => d !== id),
      });
    } else {
      if (layout.dockApps.length >= 6) return;
      onChangeLayout({
        ...layout,
        dockApps: [...layout.dockApps, id],
      });
    }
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
              Выберите от 1 до 6 виджетов и задайте порядок отображения · Сохраняется локально на ГУ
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
            return (
              <div
                key={id}
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  isActive
                    ? 'bg-zinc-50 dark:bg-zinc-900/90 border-zinc-900 dark:border-zinc-200'
                    : 'bg-white dark:bg-[#141417] border-zinc-200 dark:border-zinc-800 opacity-75'
                }`}
              >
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
                      {WIDGET_CATALOG[id].subtitle}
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
            );
          })}
        </div>

        {/* Dock Apps Customization */}
        <div className="space-y-2.5 pt-3 border-t border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Кнопки нижней панели (до 6)
            </span>
            <span className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
              Выбрано: {layout.dockApps.length}/6
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALL_DOCK_ITEMS.map((dockId) => {
              const selected = layout.dockApps.includes(dockId);
              return (
                <button
                  key={dockId}
                  type="button"
                  onClick={() => toggleDockItem(dockId)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border car-transition cursor-pointer ${
                    selected
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {DOCK_CATALOG[dockId].label}
                </button>
              );
            })}
          </div>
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
