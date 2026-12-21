import React from 'react';
import {
  Bluetooth,
  ChevronRight,
  Download,
  Minus,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../../../data/defaults';
import { MONTHS_SHORT_RU, TIRE_COUNTRY_RULES } from '../../../../data/settingsCatalog';
import type {
  DistanceUnitMode,
  LauncherSettings,
  SpeedUnitMode,
} from '../../../../types/launcher';
import { getAppLocale, t } from '../../../../utils/i18n';
import {
  convertDistanceValue,
  distanceUnitLabel,
  formatDistanceValue,
  toCanonicalKm,
} from '../../../../utils/units';
import {
  evaluateMaintenanceMileageReminders,
  markMaintenanceMileageDone,
} from '../../../../utils/maintenance';
import { MaintenancePickerModal } from '../../../modals/MaintenancePickerModal';
import { CustomSelect } from '../../../CustomSelect';
import { NumericInput } from '../../../NumericInput';
import { SegmentedSwitch } from '../../../SegmentedSwitch';
import { ToggleCard } from './ToggleCard';

export interface MaintTabProps {
  settings: LauncherSettings;
  maint: LauncherSettings['maintenanceSettings'];
  currencySymbol: string;
  hasTpmsData: boolean;
  logTitle: string;
  setLogTitle: React.Dispatch<React.SetStateAction<string>>;
  logNote: string;
  setLogNote: React.Dispatch<React.SetStateAction<string>>;
  backupMsg: string | null;
  maintPickerOpen: boolean;
  setMaintPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  editingSpeedOffset: boolean;
  setEditingSpeedOffset: React.Dispatch<React.SetStateAction<boolean>>;
  confirmAction: string | null;
  setConfirmAction: (key: string | null) => void;
  importInputRef: React.RefObject<HTMLInputElement | null>;
  exportSettingsJson: () => void;
  handleImportJson: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export const MaintTab: React.FC<MaintTabProps> = ({
  settings,
  maint,
  currencySymbol,
  hasTpmsData,
  logTitle,
  setLogTitle,
  logNote,
  setLogNote,
  backupMsg,
  maintPickerOpen,
  setMaintPickerOpen,
  editingSpeedOffset,
  setEditingSpeedOffset,
  confirmAction,
  setConfirmAction,
  importInputRef,
  exportSettingsJson,
  handleImportJson,
  onUpdateSettings,
}) => {
    const activeRule =
      TIRE_COUNTRY_RULES.find((r) => r.code === maint.tireCountry) ?? TIRE_COUNTRY_RULES[0];
    const vSet = settings.vehicleSettings;
    const lang = settings.systemSettings.language;
    const distLabel = distanceUnitLabel(vSet.distanceUnit, vSet.speedUnit, lang);
    const displayOdo = Math.round(
      convertDistanceValue(maint.currentOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayOilLastOdo = Math.round(
      convertDistanceValue(maint.oilLastOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayServiceLastOdo = Math.round(
      convertDistanceValue(maint.serviceLastOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayOilInterval = Math.round(
      convertDistanceValue(maint.oilIntervalKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const displayServiceInterval = Math.round(
      convertDistanceValue(maint.serviceIntervalKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
    );
    const oilLeftKm = maint.oilLastOdoKm + maint.oilIntervalKm - maint.currentOdoKm;
    const serviceLeftKm = maint.serviceLastOdoKm + maint.serviceIntervalKm - maint.currentOdoKm;
    const minIntervalDisplay = Math.max(
      500,
      Math.round(convertDistanceValue(1000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 1000),
    );
    const maxOdoDisplay = Math.round(
      convertDistanceValue(2_000_000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 2_000_000,
    );
    const maxOilDisplay = Math.round(
      convertDistanceValue(50_000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 50_000,
    );
    const maxServiceDisplay = Math.round(
      convertDistanceValue(100_000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 100_000,
    );

    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Обслуживание')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Компас и TPMS на главном экране, пробег, интервалы ТО, единицы измерения, топливо, сезонная резина и журнал обслуживания')}
          </p>
        </div>

        {/* Виджеты главного экрана */}
        <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
          <ToggleCard
            grouped
            label={t('Компас на главном экране')}
            hint={t('Всегда показывает стороны света и курс в левом верхнем углу')}
            checked={settings.launcherLayout.showHomeCompass}
            onChange={(showHomeCompass) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeCompass },
              }))
            }
          />
          <ToggleCard
            grouped
            label={t('Давление в шинах (TPMS)')}
            hint={
              hasTpmsData
                ? t('Данные TPMS поступают — виджет отображается на главном экране')
                : t('Отображается автоматически на главном экране, когда поступают данные из OBD-II или Bluetooth')
            }
            checked={settings.launcherLayout.showHomeTpms}
            onChange={(showHomeTpms) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeTpms },
              }))
            }
          />
          <ToggleCard
            grouped
            label={t('Обслуживание на главном экране')}
            hint={t('В верхнем виджете показывается ближайший по срочности параметр (масло, ТО, резина, другое).')}
            checked={maint.showOnHome}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, showOnHome: v },
              }))
            }
          />
          <ToggleCard
            grouped
            label={t('Автопробег и напоминания по ТО')}
            hint={t('Автоматически обновляет одометр по данным OBD-II или пройденной дистанции и отслеживает сроки по пробегу')}
            checked={maint.autoSyncOdometer ?? false}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, autoSyncOdometer: v },
              }))
            }
          />
        </div>

        {/* Автоматические напоминания по пробегу */}
        {(() => {
          const reminders = evaluateMaintenanceMileageReminders({
            odoKm: maint.currentOdoKm,
            maintenanceSettings: maint,
            distanceUnit: vSet.distanceUnit,
            speedUnit: vSet.speedUnit,
            language: lang,
          });
          return (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                  {t('Напоминания по пробегу')}
                </div>
                <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
                  {t('Одометр: {}', formatDistanceValue(maint.currentOdoKm, vSet.distanceUnit, vSet.speedUnit, lang))}
                </div>
              </div>
              <div className="space-y-2">
                {reminders.map((item) => {
                  const pctBar = Math.min(100, Math.max(0, item.progressPct));
                  const barColor =
                    item.level === 'crit'
                      ? 'bg-red-500'
                      : item.level === 'warn'
                        ? 'bg-amber-500'
                        : item.level === 'info'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500';
                  const textTone =
                    item.level === 'crit'
                      ? 'text-red-500'
                      : item.level === 'warn'
                        ? 'text-amber-500'
                        : 'text-zinc-500 dark:text-zinc-400';
                  return (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg bg-white/80 dark:bg-[#2A2D36]/80 border border-zinc-200/80 dark:border-zinc-700/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {item.title}
                          </div>
                          <div className={`text-[11px] font-mono-tabular ${textTone}`}>
                            {item.detail} · {t('на {}', formatDistanceValue(item.dueOdoKm, vSet.distanceUnit, vSet.speedUnit, lang))}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings((p) => ({
                              ...p,
                              maintenanceSettings: markMaintenanceMileageDone(
                                p.maintenanceSettings,
                                {
                                  kind: item.kind,
                                  customItemId: item.customItemId,
                                  title: item.title,
                                },
                                p.maintenanceSettings.currentOdoKm,
                              ),
                            }))
                          }
                          className="min-h-[32px] px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-700/80 hover:bg-zinc-200 dark:hover:bg-zinc-600 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 shrink-0 cursor-pointer car-transition"
                        >
                          {t('Выполнено')}
                        </button>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${pctBar}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Модель авто и пробег / интервалы */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Модель автомобиля (отображается на виджете)')}
            </span>
            <input
              type="text"
              maxLength={64}
              placeholder={t('Автомобиль')}
              value={settings.vehicleName}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  vehicleName: e.target.value,
                }))
              }
              onBlur={() => {
                const trimmed = settings.vehicleName.trim();
                const next = trimmed || DEFAULT_SETTINGS.vehicleName;
                if (next !== settings.vehicleName) {
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleName: next,
                  }));
                }
              }}
              className="w-full mt-1 bg-transparent text-sm font-semibold focus:outline-none placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Текущий пробег ({})', distLabel)}
            </span>
            <NumericInput
              min={0}
              max={maxOdoDisplay}
              fallback={0}
              integer
              value={displayOdo}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    currentOdoKm: toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{t('Последняя замена масла ({})', distLabel)}</span>
              <span
                className={`font-mono-tabular text-[11px] font-medium ${
                  oilLeftKm <= 0
                    ? 'text-red-500'
                    : oilLeftKm <= 500
                      ? 'text-amber-500'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {oilLeftKm <= 0
                  ? t('просрочено {}', formatDistanceValue(Math.abs(oilLeftKm), vSet.distanceUnit, vSet.speedUnit, lang))
                  : t('осталось {}', formatDistanceValue(oilLeftKm, vSet.distanceUnit, vSet.speedUnit, lang))}
              </span>
            </span>
            <NumericInput
              min={0}
              max={maxOdoDisplay}
              fallback={0}
              integer
              value={displayOilLastOdo}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    oilLastOdoKm: toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Интервал масла ({})', distLabel)}
            </span>
            <NumericInput
              min={minIntervalDisplay}
              max={maxOilDisplay}
              fallback={Math.round(convertDistanceValue(8000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 8000)}
              integer
              value={displayOilInterval}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    oilIntervalKm: Math.max(
                      1000,
                      toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                    ),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{t('Последнее ТО ({})', distLabel)}</span>
              <span
                className={`font-mono-tabular text-[11px] font-medium ${
                  serviceLeftKm <= 0
                    ? 'text-red-500'
                    : serviceLeftKm <= 700
                      ? 'text-amber-500'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {serviceLeftKm <= 0
                  ? t('просрочено {}', formatDistanceValue(Math.abs(serviceLeftKm), vSet.distanceUnit, vSet.speedUnit, lang))
                  : t('осталось {}', formatDistanceValue(serviceLeftKm, vSet.distanceUnit, vSet.speedUnit, lang))}
              </span>
            </span>
            <NumericInput
              min={0}
              max={maxOdoDisplay}
              fallback={0}
              integer
              value={displayServiceLastOdo}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    serviceLastOdoKm: toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Интервал ТО ({})', distLabel)}
            </span>
            <NumericInput
              min={minIntervalDisplay}
              max={maxServiceDisplay}
              fallback={Math.round(convertDistanceValue(15000, vSet.distanceUnit, vSet.speedUnit, lang) ?? 15000)}
              integer
              value={displayServiceInterval}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    serviceIntervalKm: Math.max(
                      1000,
                      toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                    ),
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">{t('Объём бака (литры)')}</span>
            <NumericInput
              min={10}
              max={200}
              fallback={55}
              integer
              value={maint.tankLiters}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    tankLiters: nextVal,
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>

          <label className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 block">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
              {t('Цена топлива за 1 л ({})', currencySymbol)}
            </span>
            <NumericInput
              min={0}
              max={10_000}
              fallback={0}
              value={maint.fuelPrice}
              onChange={(nextVal) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: {
                    ...p.maintenanceSettings,
                    fuelPrice: nextVal,
                  },
                }))
              }
              className="w-full mt-1 bg-transparent font-mono-tabular text-sm font-semibold focus:outline-none"
            />
          </label>
        </div>

        {/* Единицы измерения */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-sm font-semibold">{t('Единицы измерения')}</div>

          <div className="rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-200 dark:divide-zinc-700/80 overflow-hidden">
            {/* Скорость */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{t('Скорость')}</div>
              </div>
              <SegmentedSwitch<SpeedUnitMode>
                value={vSet.speedUnit}
                options={[
                  { value: 'auto', label: t('Авто') },
                  { value: 'kmh', label: 'km/h' },
                  { value: 'mph', label: 'mph' },
                ]}
                onChange={(speedUnit) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleSettings: { ...p.vehicleSettings, speedUnit },
                  }))
                }
                size="sm"
                className="font-mono-tabular"
                ariaLabel={t('Единицы скорости')}
              />
            </div>

            {/* Обслуживание */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t('Обслуживание')}
                </div>
              </div>
              <SegmentedSwitch<DistanceUnitMode>
                value={vSet.distanceUnit}
                options={[
                  { value: 'same', label: t('Как у скорости') },
                  { value: 'km', label: 'km' },
                  { value: 'mi', label: 'mi' },
                ]}
                onChange={(distanceUnit) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleSettings: { ...p.vehicleSettings, distanceUnit },
                  }))
                }
                size="sm"
                className="font-mono-tabular"
                ariaLabel={t('Единицы пробега и обслуживания')}
              />
            </div>

            {/* Единицы давления в шинах (TPMS) */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t('Единицы давления в шинах (TPMS)')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('Давление в шинах на виджете и в диагностике')}
                </div>
              </div>
              <SegmentedSwitch<'bar' | 'psi'>
                value={vSet.tpmsUnit}
                options={[
                  { value: 'bar', label: 'BAR' },
                  { value: 'psi', label: 'PSI' },
                ]}
                onChange={(tpmsUnit) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    vehicleSettings: { ...p.vehicleSettings, tpmsUnit },
                  }))
                }
                size="sm"
                className="font-mono-tabular"
                ariaLabel={t('Единицы давления в шинах')}
              />
            </div>

            {/* Корректировка спидометра */}
            <div className="p-3.5 space-y-3">
              <button
                type="button"
                aria-expanded={editingSpeedOffset}
                onClick={() => setEditingSpeedOffset((prev) => !prev)}
                className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('Корректировка спидометра')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t('Прибавляет или вычитает из скорости GPS, чтобы она совпадала с приборной панелью автомобиля')}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-mono-tabular font-semibold text-zinc-500 dark:text-zinc-300">
                    {vSet.gpsSpeedOffsetKmh === 0
                      ? t('Нет')
                      : t(
                          '{} км/ч',
                          vSet.gpsSpeedOffsetKmh > 0
                            ? `+${vSet.gpsSpeedOffsetKmh}`
                            : vSet.gpsSpeedOffsetKmh,
                        )}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-zinc-400 car-transition ${
                      editingSpeedOffset ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              {editingSpeedOffset && (
                <div className="pt-2.5 border-t border-zinc-200/70 dark:border-zinc-700/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={t('Уменьшить корректировку')}
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          vehicleSettings: {
                            ...p.vehicleSettings,
                            gpsSpeedOffsetKmh: Math.max(-30, p.vehicleSettings.gpsSpeedOffsetKmh - 1),
                          },
                        }))
                      }
                      className="w-9 h-9 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 grid place-items-center text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <NumericInput
                      min={-30}
                      max={30}
                      fallback={0}
                      integer
                      value={vSet.gpsSpeedOffsetKmh}
                      onChange={(nextVal) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          vehicleSettings: {
                            ...p.vehicleSettings,
                            gpsSpeedOffsetKmh: nextVal,
                          },
                        }))
                      }
                      className="w-16 min-h-[36px] px-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold text-center focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={t('Увеличить корректировку')}
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          vehicleSettings: {
                            ...p.vehicleSettings,
                            gpsSpeedOffsetKmh: Math.min(30, p.vehicleSettings.gpsSpeedOffsetKmh + 1),
                          },
                        }))
                      }
                      className="w-9 h-9 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 grid place-items-center text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 ml-1">{t('км/ч')}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {([-5, -2, 0, 2, 5, 10] as const).map((preset) => {
                      const active = vSet.gpsSpeedOffsetKmh === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            onUpdateSettings((p) => ({
                              ...p,
                              vehicleSettings: {
                                ...p.vehicleSettings,
                                gpsSpeedOffsetKmh: preset,
                              },
                            }))
                          }
                          className={`min-h-[32px] px-2.5 rounded-lg text-xs font-mono-tabular font-semibold border cursor-pointer car-transition ${
                            active
                              ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                              : 'bg-white dark:bg-[#22252D] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                          }`}
                        >
                          {preset === 0 ? '0' : preset > 0 ? `+${preset}` : preset}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Сезонная резина */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-sm font-semibold">{t('Сезонная резина')}</div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
            <div>
              <div className="text-sm font-medium">{t('Установленная резина')}</div>
            </div>
            <SegmentedSwitch<'winter' | 'summer'>
              value={maint.tireType}
              options={[
                { value: 'winter', label: t('Зимняя') },
                { value: 'summer', label: t('Летняя') },
              ]}
              onChange={(tireType) =>
                onUpdateSettings((p) => ({
                  ...p,
                  maintenanceSettings: { ...p.maintenanceSettings, tireType },
                }))
              }
              size="sm"
              ariaLabel={t('Установленная резина')}
            />
          </div>

          {/* Настройка дат смены резины */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">{t('Настройка дат смены резины')}</div>
                {maint.tireRuleMode === 'country' && (
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t('По закону страны: {}', t(activeRule.name))}
                  </div>
                )}
              </div>
              <SegmentedSwitch<'country' | 'custom'>
                value={maint.tireRuleMode}
                options={[
                  { value: 'country', label: t('По закону страны') },
                  { value: 'custom', label: t('Своя дата') },
                ]}
                onChange={(tireRuleMode) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    maintenanceSettings: { ...p.maintenanceSettings, tireRuleMode },
                  }))
                }
                size="sm"
                ariaLabel={t('Настройка дат смены резины')}
              />
            </div>

            {maint.tireRuleMode === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                <div className="p-3 rounded-xl bg-white/70 dark:bg-[#22252D]/60 border border-zinc-200/80 dark:border-zinc-700/80 space-y-2">
                  <div className="font-semibold">{t('Переход на зимнюю')}</div>
                  <div className="flex items-center gap-2">
                    <NumericInput
                      min={1}
                      max={31}
                      fallback={1}
                      integer
                      value={maint.winterStartDay}
                      onChange={(nextVal) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          maintenanceSettings: {
                            ...p.maintenanceSettings,
                            winterStartDay: nextVal,
                          },
                        }))
                      }
                      className="w-16 min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                    />
                    <div className="flex-1 min-w-0">
                      <CustomSelect<number>
                        size="sm"
                        value={maint.winterStartMonth}
                        ariaLabel={t('Месяц перехода на зимнюю резину')}
                        options={MONTHS_SHORT_RU.map((m, idx) => ({
                          value: idx + 1,
                          label: t(m),
                        }))}
                        onChange={(winterStartMonth) =>
                          onUpdateSettings((p) => ({
                            ...p,
                            maintenanceSettings: {
                              ...p.maintenanceSettings,
                              winterStartMonth,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/70 dark:bg-[#22252D]/60 border border-zinc-200/80 dark:border-zinc-700/80 space-y-2">
                  <div className="font-semibold">{t('Переход на летнюю')}</div>
                  <div className="flex items-center gap-2">
                    <NumericInput
                      min={1}
                      max={31}
                      fallback={1}
                      integer
                      value={maint.summerStartDay}
                      onChange={(nextVal) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          maintenanceSettings: {
                            ...p.maintenanceSettings,
                            summerStartDay: nextVal,
                          },
                        }))
                      }
                      className="w-16 min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                    />
                    <div className="flex-1 min-w-0">
                      <CustomSelect<number>
                        size="sm"
                        value={maint.summerStartMonth}
                        ariaLabel={t('Месяц перехода на летнюю резину')}
                        options={MONTHS_SHORT_RU.map((m, idx) => ({
                          value: idx + 1,
                          label: t(m),
                        }))}
                        onChange={(summerStartMonth) =>
                          onUpdateSettings((p) => ({
                            ...p,
                            maintenanceSettings: {
                              ...p.maintenanceSettings,
                              summerStartMonth,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <ToggleCard
            label={t('Учитывать температуру по погоде')}
            hint={t('Подскажет переобуться раньше при похолодании ≤ +5 °C или потеплении ≥ +10 °C')}
            checked={maint.tireWeatherAware}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: { ...p.maintenanceSettings, tireWeatherAware: v },
              }))
            }
          />
        </div>

        {/* Другое обслуживание */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div>
            <div className="text-sm font-semibold">{t('Другое обслуживание')}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Добавить обслуживание: масло, ТО, фильтры, свечи, тормоза, страховка...')}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {t('Отслеживаемые пункты')}
              {maint.customItems.length > 0 && (
                <span className="ml-2 text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
                  ({maint.customItems.length})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMaintPickerOpen(true)}
              className="min-h-[38px] px-4 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer car-transition"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
              {t('Выбрать из списка')}
            </button>
          </div>
          <MaintenancePickerModal
            open={maintPickerOpen}
            currentOdoKm={maint.currentOdoKm}
            customItems={maint.customItems}
            distanceUnit={vSet.distanceUnit}
            speedUnit={vSet.speedUnit}
            language={lang}
            onClose={() => setMaintPickerOpen(false)}
            onUpdateSettings={onUpdateSettings}
          />
          {maint.customItems.length > 0 && (
            <div className="space-y-2">
              {maint.customItems.map((item) => {
                const useKm = item.mode !== 'time' && item.intervalKm > 0;
                const useDays = item.mode !== 'mileage' && item.intervalDays > 0;
                const kmLeft = useKm ? item.lastOdoKm + item.intervalKm - maint.currentOdoKm : null;
                const lastMs = Date.parse(item.lastDateIso || '');
                const elapsedDays = Number.isFinite(lastMs)
                  ? Math.max(0, (Date.now() - lastMs) / 86_400_000)
                  : 0;
                const daysLeft = useDays ? Math.round(item.intervalDays - elapsedDays) : null;
                const displayItemLastOdo = Math.round(
                  convertDistanceValue(item.lastOdoKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
                );
                const displayItemInterval = Math.round(
                  convertDistanceValue(item.intervalKm, vSet.distanceUnit, vSet.speedUnit, lang) ?? 0,
                );
                const dateVal =
                  typeof item.lastDateIso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.lastDateIso)
                    ? item.lastDateIso.slice(0, 10)
                    : new Date().toISOString().slice(0, 10);

                const statusText =
                  kmLeft !== null
                    ? kmLeft <= 0
                      ? t('просрочено {}', formatDistanceValue(Math.abs(kmLeft), vSet.distanceUnit, vSet.speedUnit, lang))
                      : t('осталось {}', formatDistanceValue(kmLeft, vSet.distanceUnit, vSet.speedUnit, lang))
                    : daysLeft !== null
                      ? daysLeft <= 0
                        ? t('просрочено {} дн.', Math.abs(daysLeft))
                        : t('осталось {} дн.', daysLeft)
                      : null;

                const isCrit =
                  (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0);
                const isWarn =
                  !isCrit &&
                  ((kmLeft !== null && kmLeft <= 500) || (daysLeft !== null && daysLeft <= 14));

                const updateCustomItem = (patch: Partial<typeof item>) => {
                  onUpdateSettings((p) => ({
                    ...p,
                    maintenanceSettings: {
                      ...p.maintenanceSettings,
                      customItems: p.maintenanceSettings.customItems.map((x) =>
                        x.id === item.id ? { ...x, ...patch } : x,
                      ),
                    },
                  }));
                };

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                          {t(item.title)}
                        </span>
                        {statusText && (
                          <span
                            className={`font-mono-tabular text-[11px] font-medium ${
                              isCrit
                                ? 'text-red-500'
                                : isWarn
                                  ? 'text-amber-500'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            · {statusText}
                          </span>
                        )}
                      </div>
                      {confirmAction === `del-custom:${item.id}` ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmAction(null);
                              onUpdateSettings((p) => ({
                                ...p,
                                maintenanceSettings: {
                                  ...p.maintenanceSettings,
                                  customItems: p.maintenanceSettings.customItems.filter(
                                    (x) => x.id !== item.id,
                                  ),
                                },
                              }));
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            {t('Удалить')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                          >
                            {t('Отмена')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmAction(`del-custom:${item.id}`)}
                          aria-label={t('Удалить {}', t(item.title))}
                          className="w-9 h-9 rounded-lg grid place-items-center text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div
                      className={`grid gap-2 ${
                        useKm && useDays
                          ? 'grid-cols-2 sm:grid-cols-3'
                          : 'grid-cols-2'
                      }`}
                    >
                      {useKm && (
                        <>
                          <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                              {t('Меняли на ({})', distLabel)}
                            </span>
                            <NumericInput
                              min={0}
                              max={maxOdoDisplay}
                              fallback={0}
                              integer
                              value={displayItemLastOdo}
                              onChange={(nextVal) =>
                                updateCustomItem({
                                  lastOdoKm: toCanonicalKm(
                                    nextVal,
                                    vSet.distanceUnit,
                                    vSet.speedUnit,
                                    lang,
                                  ),
                                })
                              }
                              className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                            />
                          </label>

                          <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                              {t('Интервал ({})', distLabel)}
                            </span>
                            <NumericInput
                              min={Math.max(100, Math.round(minIntervalDisplay / 2))}
                              max={maxServiceDisplay}
                              fallback={10000}
                              integer
                              value={displayItemInterval}
                              onChange={(nextVal) =>
                                updateCustomItem({
                                  intervalKm: Math.max(
                                    100,
                                    toCanonicalKm(nextVal, vSet.distanceUnit, vSet.speedUnit, lang),
                                  ),
                                })
                              }
                              className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                            />
                          </label>
                        </>
                      )}

                      {useDays && !useKm && (
                        <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                            {t('Интервал (дн.)')}
                          </span>
                          <NumericInput
                            min={1}
                            max={3650}
                            fallback={365}
                            integer
                            value={item.intervalDays}
                            onChange={(nextVal) =>
                              updateCustomItem({ intervalDays: Math.max(1, nextVal) })
                            }
                            className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          />
                        </label>
                      )}

                      {useDays && (
                        <label className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 block">
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                            {t('Дата замены')}
                          </span>
                          <input
                            type="date"
                            value={dateVal}
                            onChange={(e) => {
                              if (!e.target.value) return;
                              updateCustomItem({
                                lastDateIso: new Date(`${e.target.value}T12:00:00`).toISOString(),
                              });
                            }}
                            className="w-full mt-0.5 bg-transparent font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Журнал обслуживания + Экспорт/Импорт */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-sm font-semibold">{t('Журнал обслуживания')}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={logTitle}
              onChange={(e) => setLogTitle(e.target.value)}
              placeholder={t('Работа (напр. Замена свечей и фильтров)')}
              className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
            />
            <input
              type="text"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              placeholder={t('Масло/детали/стоимость (необяз.)')}
              className="min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!logTitle.trim()) return;
              onUpdateSettings((p) => ({
                ...p,
                maintenanceSettings: {
                  ...p.maintenanceSettings,
                  log: [
                    {
                      id: `log-${Date.now()}`,
                      title: logTitle.trim(),
                      note: logNote.trim(),
                      odoKm: p.maintenanceSettings.currentOdoKm,
                      dateIso: new Date().toISOString(),
                    },
                    ...p.maintenanceSettings.log,
                  ],
                },
              }));
              setLogTitle('');
              setLogNote('');
            }}
            className="min-h-[40px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Добавить запись (на {})', formatDistanceValue(maint.currentOdoKm, vSet.distanceUnit, vSet.speedUnit, lang))}
          </button>

          {maint.log.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto car-scroll">
              {maint.log.map((entry) => (
                <div
                  key={entry.id}
                  className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold">{entry.title}</div>
                    <div className="text-zinc-500 dark:text-zinc-400">
                      {new Date(entry.dateIso).toLocaleDateString(getAppLocale(lang))} ·{' '}
                      {formatDistanceValue(entry.odoKm, vSet.distanceUnit, vSet.speedUnit, lang)}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </div>
                  </div>
                  {confirmAction === `del-maint-log:${entry.id}` ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmAction(null);
                          onUpdateSettings((p) => ({
                            ...p,
                            maintenanceSettings: {
                              ...p.maintenanceSettings,
                              log: p.maintenanceSettings.log.filter((x) => x.id !== entry.id),
                            },
                          }));
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {t('Удалить')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                      >
                        {t('Отмена')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={t('Удалить запись')}
                      onClick={() => setConfirmAction(`del-maint-log:${entry.id}`)}
                      className="w-9 h-9 rounded-lg grid place-items-center text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">{t('Резервная копия настроек и истории ТО')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('Сохраните JSON-файл при смене устройства или браузера')}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportSettingsJson}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('Экспорт')}
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {t('Импорт')}
              </button>
            </div>
          </div>
          {backupMsg && <div className="text-xs text-zinc-500 dark:text-zinc-400">{backupMsg}</div>}
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
      </div>
    );
};
