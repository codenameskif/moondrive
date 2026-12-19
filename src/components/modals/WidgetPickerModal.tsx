import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Check,
  Clock,
  CloudSun,
  LayoutGrid,
  MapPinned,
  Music2,
  Phone,
  Settings,
  X,
} from 'lucide-react';
import { WIDGET_CATALOG } from '../../data/defaults';
import type { WidgetId } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { useLauncherOverlay } from '../LauncherOverlayContext';

const PICKABLE_WIDGETS: readonly WidgetId[] = ['apps', 'clock', 'weather'];

interface WidgetPickerModalProps {
  open: boolean;
  targetWidgetId: WidgetId | null;
  onClose: () => void;
  onSelectWidget: (nextWidgetId: WidgetId) => void;
}

export const WidgetPickerModal: React.FC<WidgetPickerModalProps> = ({
  open,
  targetWidgetId,
  onClose,
  onSelectWidget,
}) => {
  useLang();
  const { modalHostEl } = useLauncherOverlay();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !targetWidgetId) return null;

  const targetMeta = WIDGET_CATALOG[targetWidgetId];

  const renderPreview = (widgetId: WidgetId) => {
    if (widgetId === 'clock') {
      return (
        <div
          aria-hidden="true"
          className="rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200/80 dark:border-zinc-700/70 p-2.5 h-[98px] flex flex-col justify-center gap-1.5"
        >
          <div className="flex items-center gap-1 text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
            <Clock className="w-3 h-3 text-[var(--accent-color)]" />
            <span>{t('Часы')}</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="font-mono-tabular font-bold text-3xl leading-none text-zinc-900 dark:text-zinc-100">
              12:45
            </span>
            <span
              className="font-mono-tabular font-semibold text-xs leading-none"
              style={{ color: 'var(--accent-color)' }}
            >
              :08
            </span>
          </div>
          <div className="h-1 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden mt-0.5">
            <div
              className="h-full w-1/3 rounded-full"
              style={{ backgroundColor: 'var(--accent-color)' }}
            />
          </div>
        </div>
      );
    }

    if (widgetId === 'weather') {
      return (
        <div
          aria-hidden="true"
          className="rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200/80 dark:border-zinc-700/70 p-2.5 h-[98px] flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-200">
              <CloudSun className="w-5 h-5 text-[var(--accent-color)]" />
              <span className="text-[11px] font-semibold">{t('Облачно')}</span>
            </div>
            <span className="font-mono-tabular font-bold text-2xl leading-none text-zinc-900 dark:text-zinc-100">
              +18°
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {['12:00', '15:00', '18:00'].map((slot, idx) => (
              <div
                key={slot}
                className="rounded-lg bg-zinc-100 dark:bg-[#333742] px-1 py-1 text-center"
              >
                <div className="text-[9px] font-mono-tabular text-zinc-500 dark:text-zinc-400 leading-none">
                  {slot}
                </div>
                <div className="text-[10px] font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5 leading-none">
                  {idx === 0 ? '+18°' : idx === 1 ? '+20°' : '+16°'}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div
        aria-hidden="true"
        className="rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200/80 dark:border-zinc-700/70 p-2.5 h-[98px] grid grid-cols-3 grid-rows-2 gap-1.5"
      >
        {[MapPinned, Music2, Phone, Activity, CloudSun, Settings].map((Icon, idx) => (
          <div
            key={idx}
            className="rounded-lg bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-700 dark:text-zinc-200"
          >
            <Icon className="w-4 h-4" />
          </div>
        ))}
      </div>
    );
  };

  const modalContent = (
    <div
      className={`${
        modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
      } inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('Выбор виджета')}
    >
      <div
        className="w-full max-w-3xl rounded-3xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700/80 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 flex flex-col gap-4 max-h-full overflow-y-auto car-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-2">
              <LayoutGrid className="w-5 h-5 text-[var(--accent-color)] shrink-0" />
              {t('Выбор виджета')}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
              {t('Замена: {}', t(targetMeta.title))}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть')}
            title={t('Закрыть')}
            className="min-w-[40px] min-h-[40px] rounded-xl grid place-items-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer car-transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {PICKABLE_WIDGETS.map((widgetId) => {
            const meta = WIDGET_CATALOG[widgetId];
            const isCurrent = targetWidgetId === widgetId;

            return (
              <button
                key={widgetId}
                type="button"
                onClick={() => onSelectWidget(widgetId)}
                className={`w-full p-3.5 rounded-2xl border text-left flex flex-col justify-between gap-3 cursor-pointer car-transition ${
                  isCurrent
                    ? 'border-[var(--accent-color)] bg-zinc-50 dark:bg-[#2b2f3a]'
                    : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]/70 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {t(meta.title)}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {t(meta.subtitle)}
                    </div>
                  </div>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-color)]/15 text-[var(--accent-color)] text-[11px] font-semibold shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      {t('Выбран')}
                    </span>
                  )}
                </div>

                {renderPreview(widgetId)}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-full text-sm font-semibold bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 cursor-pointer car-transition"
        >
          {t('Отмена')}
        </button>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, modalHostEl ?? document.body);
};
