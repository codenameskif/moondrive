import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, X } from 'lucide-react';
import { MAINT_PRESETS } from '../../data/settingsCatalog';
import type {
  CustomMaintenanceItem,
  DistanceUnitMode,
  LanguageCode,
  LauncherSettings,
  SpeedUnitMode,
} from '../../types/launcher';
import {
  convertDistanceValue,
  distanceUnitLabel,
  formatDistanceValue,
  toCanonicalKm,
} from '../../utils/units';
import { t, useLang } from '../../utils/i18n';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { NumericInput } from '../NumericInput';

interface MaintenancePickerModalProps {
  open: boolean;
  currentOdoKm: number;
  customItems: CustomMaintenanceItem[];
  distanceUnit?: DistanceUnitMode;
  speedUnit?: SpeedUnitMode;
  language?: LanguageCode;
  onClose: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export const MaintenancePickerModal: React.FC<MaintenancePickerModalProps> = ({
  open,
  currentOdoKm,
  customItems,
  distanceUnit = 'same',
  speedUnit = 'auto',
  language = 'auto',
  onClose,
  onUpdateSettings,
}) => {
  useLang();
  const { modalHostEl } = useLauncherOverlay();
  const distLabel = distanceUnitLabel(distanceUnit, speedUnit, language);
  const displayCurrentOdo = Math.round(
    convertDistanceValue(currentOdoKm, distanceUnit, speedUnit, language) ?? 0,
  );
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customValue, setCustomValue] = useState<number>(10000);
  const [customLastOdo, setCustomLastOdo] = useState<number>(displayCurrentOdo);

  useEffect(() => {
    if (open) {
      setCustomLastOdo(displayCurrentOdo);
    }
  }, [displayCurrentOdo, open]);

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

  if (!open) return null;

  const addedTitles = new Set(customItems.map((i) => i.title));

  const handleTogglePreset = (preset: {
    title: string;
    intervalKm: number;
    intervalDays: number;
  }) => {
    onUpdateSettings((p) => {
      const exists = p.maintenanceSettings.customItems.some(
        (x) => x.title === preset.title,
      );
      if (exists) {
        return {
          ...p,
          maintenanceSettings: {
            ...p.maintenanceSettings,
            customItems: p.maintenanceSettings.customItems.filter(
              (x) => x.title !== preset.title,
            ),
          },
        };
      }
      return {
        ...p,
        maintenanceSettings: {
          ...p.maintenanceSettings,
          customItems: [
            ...p.maintenanceSettings.customItems,
            {
              id: `maint-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title: preset.title,
              mode: preset.intervalKm > 0 ? 'both' : 'time',
              intervalKm: preset.intervalKm,
              lastOdoKm: p.maintenanceSettings.currentOdoKm,
              intervalDays: preset.intervalDays,
              lastDateIso: new Date().toISOString(),
            },
          ],
        },
      };
    });
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customTitle.trim();
    if (!trimmed) return;
    const lastOdoCanonical = toCanonicalKm(customLastOdo, distanceUnit, speedUnit, language);
    onUpdateSettings((p) => ({
      ...p,
      maintenanceSettings: {
        ...p.maintenanceSettings,
        customItems: [
          ...p.maintenanceSettings.customItems,
          {
            id: `maint-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: trimmed,
            mode: 'mileage',
            intervalKm: Math.max(
              500,
              toCanonicalKm(customValue, distanceUnit, speedUnit, language),
            ),
            lastOdoKm: lastOdoCanonical,
            intervalDays: 365,
            lastDateIso: new Date().toISOString(),
          },
        ],
      },
    }));
    setCustomTitle('');
  };

  const modalContent = (
    <div
      className={`${
        modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
      } inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('Добавить обслуживание')}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700/80 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 flex flex-col max-h-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              {t('Добавить обслуживание')}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono-tabular">
              {t(
                'Пробег {} · прошлую замену можно уточнить в списке',
                formatDistanceValue(currentOdoKm, distanceUnit, speedUnit, language),
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть')}
            title={t('Закрыть')}
            className="min-w-[44px] min-h-[44px] rounded-xl grid place-items-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer car-transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2 overflow-y-auto car-scroll pr-0.5 flex-1 min-h-0">
          {MAINT_PRESETS.map((preset) => {
            const selected = addedTitles.has(preset.title);
            return (
              <button
                key={preset.title}
                type="button"
                onClick={() => handleTogglePreset(preset)}
                className={`p-3 rounded-2xl border text-left flex items-center justify-between gap-2.5 cursor-pointer car-transition ${
                  selected
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                    : 'bg-zinc-50 dark:bg-[#333742] text-zinc-900 dark:text-zinc-100 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold truncate">{t(preset.title)}</div>
                  <div
                    className={`text-[11px] font-mono-tabular mt-0.5 ${
                      selected
                        ? 'text-white/75 dark:text-zinc-600'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {preset.intervalKm > 0
                      ? t('Каждые {}', formatDistanceValue(preset.intervalKm, distanceUnit, speedUnit, language))
                      : t('Раз в {} дн.', preset.intervalDays)}
                  </div>
                </div>
                <span
                  className={`w-6 h-6 rounded-full grid place-items-center shrink-0 ${
                    selected
                      ? 'bg-white/20 dark:bg-zinc-900/10'
                      : 'bg-zinc-200/70 dark:bg-zinc-700/70'
                  }`}
                >
                  {selected ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Свой пункт */}
        <form
          onSubmit={handleAddCustom}
          className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-700/80 flex flex-wrap sm:flex-nowrap items-center gap-2"
        >
          <input
            type="text"
            maxLength={48}
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder={t('Свой пункт (напр. Ролики)')}
            className="flex-1 min-w-[150px] min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
          />
          <label className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs shrink-0">
            <NumericInput
              min={500}
              max={200_000}
              fallback={10000}
              integer
              value={customValue}
              onChange={setCustomValue}
              className="w-16 bg-transparent font-mono-tabular text-xs font-semibold text-center focus:outline-none"
            />
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
              {distLabel}
            </span>
          </label>
          <label className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs shrink-0">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
              {t('Было на:')}
            </span>
            <NumericInput
              min={0}
              max={2_000_000}
              fallback={displayCurrentOdo}
              integer
              value={customLastOdo}
              onChange={setCustomLastOdo}
              className="w-16 bg-transparent font-mono-tabular text-xs font-semibold focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={!customTitle.trim()}
            className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Добавить')}
          </button>
        </form>

        <button
          type="button"
          onClick={onClose}
          className="mt-3.5 w-full h-11 rounded-full text-sm font-semibold cursor-pointer car-transition hover:opacity-95 shrink-0"
          style={{
            backgroundColor: 'var(--accent-color)',
            color: 'var(--accent-contrast)',
          }}
        >
          {t('Готово')}
        </button>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, modalHostEl ?? document.body);
};
