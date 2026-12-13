import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  HeartPulse,
  Snowflake,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { MAINT_PRESETS } from '../../data/settingsCatalog';
import type { WeatherData } from '../../hooks/useWeather';
import type {
  CarTelemetry,
  DistanceUnitMode,
  FirstAidSettings,
  LanguageCode,
  LauncherSettings,
  MaintenanceSettings,
  SpeedUnitMode,
} from '../../types/launcher';
import { evaluateTourniquetTimer, summarizeFirstAid } from '../../utils/firstAid';
import {
  type MaintenanceUrgencyLevel,
  evaluateTireStatus,
  isTireLogTitle,
} from '../../utils/maintenance';
import {
  convertDistanceValue,
  distanceUnitLabel,
  formatDistanceValue,
  toCanonicalKm,
} from '../../utils/units';
import { getAppLocale, t, useLang } from '../../utils/i18n';
import { NumericInput } from '../NumericInput';

export type MaintenanceModalTarget =
  | { kind: 'tires' }
  | { kind: 'oil' }
  | { kind: 'service' }
  | { kind: 'kit' }
  | { kind: 'custom'; customItemId: string };

interface NearestMaintenanceModalProps {
  open: boolean;
  target: MaintenanceModalTarget | null;
  now: Date;
  telemetry: CarTelemetry;
  maintenanceSettings: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  weather: WeatherData | null;
  distanceUnit?: DistanceUnitMode;
  speedUnit?: SpeedUnitMode;
  language?: LanguageCode;
  onClose: () => void;
  onOpenKit?: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

function getTireCountryAdvisory(code: string): { title: string; body: string } {
  switch (code) {
    case 'ru':
      return {
        title: t('Правила РФ (ТР ТС 018/2011).'),
        body: t('С 1 декабря по 1 марта на легковых автомобилях обязательны зимние шины: шипованные или фрикционные («липучки»).'),
      };
    case 'by':
      return {
        title: t('ПДД Беларуси.'),
        body: t('С 1 декабря по 1 марта легковые автомобили обязаны быть оборудованы зимними шинами.'),
      };
    case 'ua':
      return {
        title: t('Сезонные рекомендации.'),
        body: t('Зимние шины рекомендуется устанавливать с 1 ноября по 1 апреля при понижении среднесуточной температуры.'),
      };
    case 'eu':
      return {
        title: t('Правило «O bis O» (ЕС).'),
        body: t('Рекомендуемый зимний период — с октября по апрель и обязательно при гололёде или снеге.'),
      };
    case 'fi':
      return {
        title: t('Правила Скандинавии.'),
        body: t('Зимние шины обязательны в зимний период с 1 ноября по 1 апреля при зимних дорожных условиях.'),
      };
    case 'ca':
      return {
        title: t('Правила Квебека (CA).'),
        body: t('Обязательные зимние шины с 1 декабря по 15 марта.'),
      };
    case 'kz':
    default:
      return {
        title: t('Правила РК.'),
        body: t('С 1 декабря по 1 марта водители обязаны ездить на зимних шинах: шипованных или фрикционных («липучках»), выбор зависит от региона.'),
      };
  }
}

function statusBadgeColors(level: MaintenanceUrgencyLevel): string {
  switch (level) {
    case 'crit':
      return 'bg-red-500 text-white';
    case 'warn':
    case 'info':
      return 'bg-amber-500 text-white';
    default:
      return 'bg-emerald-500 text-white';
  }
}

function statusTextColor(level: MaintenanceUrgencyLevel): string {
  switch (level) {
    case 'crit':
      return 'text-red-500';
    case 'warn':
    case 'info':
      return 'text-amber-500';
    default:
      return 'text-emerald-600 dark:text-emerald-400';
  }
}

const ACTION_DEBOUNCE_MS = 2500;

export const NearestMaintenanceModal: React.FC<NearestMaintenanceModalProps> = ({
  open,
  target,
  now,
  telemetry,
  maintenanceSettings,
  firstAidSettings,
  weather,
  distanceUnit = 'same',
  speedUnit = 'auto',
  language = 'auto',
  onClose,
  onOpenKit,
  onUpdateSettings,
}) => {
  useLang();
  const fmtDist = (km: number) => formatDistanceValue(km, distanceUnit, speedUnit, language);
  const distLabel = distanceUnitLabel(distanceUnit, speedUnit, language);

  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [cooldownKey, setCooldownKey] = useState<string | null>(null);
  const lastActionRef = useRef<{ key: string; at: number } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);

  const clearActionTimers = () => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    if (cooldownTimerRef.current !== null) {
      window.clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearActionTimers();
  }, []);

  useEffect(() => {
    clearActionTimers();
    setSavedNotice(null);
    setCooldownKey(null);
    lastActionRef.current = null;
  }, [open, target]);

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

  const tryBeginLogAction = (actionKey: string, noticeText = t('Сохранено')): boolean => {
    const nowMs = Date.now();
    const prev = lastActionRef.current;
    if (prev && prev.key === actionKey && nowMs - prev.at < ACTION_DEBOUNCE_MS) {
      return false;
    }
    lastActionRef.current = { key: actionKey, at: nowMs };
    setCooldownKey(actionKey);
    setSavedNotice(noticeText);
    clearActionTimers();
    cooldownTimerRef.current = window.setTimeout(() => {
      setCooldownKey((cur) => (cur === actionKey ? null : cur));
      cooldownTimerRef.current = null;
    }, ACTION_DEBOUNCE_MS);
    noticeTimerRef.current = window.setTimeout(() => {
      setSavedNotice(null);
      noticeTimerRef.current = null;
    }, ACTION_DEBOUNCE_MS);
    return true;
  };

  if (!open || !target) return null;

  const odo = telemetry.odometerKm ?? maintenanceSettings.currentOdoKm;
  const lastTireLog = maintenanceSettings.log.find((l) => isTireLogTitle(l.title));
  const appLocale = getAppLocale(language);
  const lastTireDateStr = lastTireLog
    ? new Date(lastTireLog.dateIso).toLocaleDateString(appLocale)
    : now.toLocaleDateString(appLocale);

  const renderTiresContent = () => {
    const tireEval = evaluateTireStatus({
      now,
      telemetry,
      maintenanceSettings,
      weather,
      language,
    });
    const advisory =
      tireEval.ruleMode === 'country'
        ? getTireCountryAdvisory(tireEval.countryCode)
        : {
            title: t('Свой график.'),
            body: t('Установленный зимний период: {}.', tireEval.winterPeriodLabel),
          };

    const handleSetTireType = (nextType: 'winter' | 'summer') => {
      if (!tryBeginLogAction(`tires:${nextType}`, t('Сохранено'))) return;
      onUpdateSettings((prev) => ({
        ...prev,
        maintenanceSettings: {
          ...prev.maintenanceSettings,
          tireType: nextType,
          log: [
            {
              id: `log-${Date.now()}`,
              title: nextType === 'winter' ? t('Смена резины: зимняя') : t('Смена резины: летняя'),
              note:
                tireEval.tempC !== null
                  ? t(
                      'Температура {} °C',
                      `${tireEval.tempC > 0 ? '+' : ''}${Math.round(tireEval.tempC)}`,
                    )
                  : '',
              odoKm: odo,
              dateIso: new Date().toISOString(),
            },
            ...prev.maintenanceSettings.log,
          ],
        },
      }));
    };

    const metaWithMark = lastTireLog
      ? t('Отмечено {} · {}', lastTireDateStr, tireEval.statusMeta)
      : tireEval.statusMeta;

    return (
      <>
        <div className="rounded-2xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 p-3.5 sm:p-4 flex items-start gap-3.5">
          <div
            className={`w-9 h-9 rounded-full grid place-items-center shrink-0 mt-0.5 ${statusBadgeColors(tireEval.level)}`}
          >
            {tireEval.level === 'ok' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertCircle className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {tireEval.statusHeadline}
            </div>
            <div className={`text-xs font-medium mt-0.5 leading-snug ${statusTextColor(tireEval.level)}`}>
              {tireEval.statusDetail}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono-tabular">
              {metaWithMark}
            </div>
          </div>
        </div>

        <div className="mt-3 space-y-1.5 text-xs sm:text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
          <p>
            <strong className="text-zinc-900 dark:text-zinc-100 font-semibold">
              {advisory.title}
            </strong>{' '}
            {advisory.body}
          </p>
          <p>
            {t('Летняя резина твердеет и теряет сцепление уже при +7 °C и ниже, поэтому не тяните: как только температура опускается до +7 °C — пора менять.')}
          </p>
        </div>

        <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={cooldownKey === 'tires:winter'}
            onClick={() => handleSetTireType('winter')}
            className="w-full min-h-[44px] p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-2.5 cursor-pointer car-transition disabled:cursor-default disabled:opacity-90"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-sky-500 text-white grid place-items-center shrink-0">
                <Snowflake className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {t('Зимняя')}
              </span>
            </div>
            {tireEval.tireType === 'winter' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
          </button>

          <button
            type="button"
            disabled={cooldownKey === 'tires:summer'}
            onClick={() => handleSetTireType('summer')}
            className="w-full min-h-[44px] p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-2.5 cursor-pointer car-transition disabled:cursor-default disabled:opacity-90"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-amber-400 text-zinc-950 grid place-items-center shrink-0">
                <Sun className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {t('Летняя')}
              </span>
            </div>
            {tireEval.tireType === 'summer' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
          </button>
        </div>
      </>
    );
  };

  const renderOilOrServiceOrCustom = () => {
    if (target.kind === 'oil' || target.kind === 'service') {
      const isOil = target.kind === 'oil';
      const title = isOil ? t('Замена масла') : t('Плановое ТО');
      const interval = isOil
        ? maintenanceSettings.oilIntervalKm
        : maintenanceSettings.serviceIntervalKm;
      const lastOdo = isOil
        ? maintenanceSettings.oilLastOdoKm
        : maintenanceSettings.serviceLastOdoKm;
      const leftKm = lastOdo + interval - odo;
      const level: MaintenanceUrgencyLevel =
        leftKm <= 0 ? 'crit' : leftKm <= (isOil ? 500 : 700) ? 'warn' : 'ok';
      const alreadyDoneHere = lastOdo === odo && leftKm === interval;

      const actionKey = target.kind;
      const handleMarkDone = () => {
        if (!tryBeginLogAction(actionKey, t('Сохранено'))) return;
        onUpdateSettings((prev) => ({
          ...prev,
          maintenanceSettings: {
            ...prev.maintenanceSettings,
            ...(isOil ? { oilLastOdoKm: odo } : { serviceLastOdoKm: odo }),
            log: [
              {
                id: `log-${Date.now()}`,
                title,
                note: t('Интервал {}', fmtDist(interval)),
                odoKm: odo,
                dateIso: new Date().toISOString(),
              },
              ...prev.maintenanceSettings.log,
            ],
          },
        }));
      };

      return (
        <>
          <div className="rounded-2xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 p-3.5 sm:p-4 flex items-start gap-3.5">
            <div
              className={`w-9 h-9 rounded-full grid place-items-center shrink-0 mt-0.5 ${statusBadgeColors(level)}`}
            >
              {isOil ? <Droplets className="w-5 h-5" /> : <Wrench className="w-5 h-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('{} · пробег {}', title, fmtDist(odo))}
              </div>
              <div className={`text-xs font-medium mt-0.5 leading-snug ${statusTextColor(level)}`}>
                {leftKm <= 0
                  ? t('Просрочено на {}', fmtDist(Math.abs(leftKm)))
                  : t('До следующего обслуживания: {}', fmtDist(leftKm))}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono-tabular">
                {t('Последнее на {} · интервал {}', fmtDist(lastOdo), fmtDist(interval))}
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs sm:text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
            {t('После выполнения работ отметьте обслуживание здесь — отсчёт нового интервала начнётся с текущего пробега и добавится запись в журнал.')}
          </p>

          <div className="mt-3.5 space-y-2.5">
            <button
              type="button"
              disabled={cooldownKey === actionKey}
              onClick={handleMarkDone}
              className="w-full min-h-[44px] p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-3 cursor-pointer car-transition disabled:cursor-default disabled:opacity-90"
            >
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {isOil ? t('Замену масла сделал(а)') : t('Плановое ТО прошёл(а)')}
                </span>
              </div>
              {alreadyDoneHere && (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
            </button>

            <label className="px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-[#333742]/75 border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-between gap-3">
              <span className="text-xs text-zinc-600 dark:text-zinc-300">
                {isOil
                  ? t('Меняли на пробеге ({})', distLabel)
                  : t('Последнее ТО на ({})', distLabel)}
              </span>
              <NumericInput
                min={0}
                max={2_000_000}
                fallback={0}
                integer
                value={Math.round(
                  convertDistanceValue(lastOdo, distanceUnit, speedUnit, language) ?? 0,
                )}
                onChange={(nextVal) => {
                  const canonical = toCanonicalKm(nextVal, distanceUnit, speedUnit, language);
                  onUpdateSettings((prev) => ({
                    ...prev,
                    maintenanceSettings: {
                      ...prev.maintenanceSettings,
                      ...(isOil ? { oilLastOdoKm: canonical } : { serviceLastOdoKm: canonical }),
                    },
                  }));
                }}
                className="w-28 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold text-right focus:outline-none"
              />
            </label>
          </div>
        </>
      );
    }

    if (target.kind !== 'custom') return null;

    const customItem = maintenanceSettings.customItems.find(
      (c) => c.id === target.customItemId,
    );
    if (!customItem) return null;

    const kmLeft =
      customItem.intervalKm > 0 ? customItem.lastOdoKm + customItem.intervalKm - odo : null;
    const elapsedDays = Math.max(
      0,
      (now.getTime() - Date.parse(customItem.lastDateIso || now.toISOString())) / 86_400_000,
    );
    const daysLeft =
      customItem.intervalDays > 0 ? Math.round(customItem.intervalDays - elapsedDays) : null;
    const level: MaintenanceUrgencyLevel =
      (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0)
        ? 'crit'
        : (kmLeft !== null && kmLeft <= 500) || (daysLeft !== null && daysLeft <= 14)
          ? 'warn'
          : 'ok';

    const customActionKey = `custom:${customItem.id}`;
    const customTitleDisplay = MAINT_PRESETS.some((p) => p.title === customItem.title)
      ? t(customItem.title)
      : customItem.title;
    const handleMarkCustomDone = () => {
      if (!tryBeginLogAction(customActionKey, t('Сохранено'))) return;
      const iso = new Date().toISOString();
      onUpdateSettings((prev) => ({
        ...prev,
        maintenanceSettings: {
          ...prev.maintenanceSettings,
          customItems: prev.maintenanceSettings.customItems.map((c) =>
            c.id === customItem.id ? { ...c, lastOdoKm: odo, lastDateIso: iso } : c,
          ),
          log: [
            {
              id: `log-${Date.now()}`,
              title: customTitleDisplay,
              note: t('Отмечено с главного экрана'),
              odoKm: odo,
              dateIso: iso,
            },
            ...prev.maintenanceSettings.log,
          ],
        },
      }));
    };

    return (
      <>
        <div className="rounded-2xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 p-3.5 sm:p-4 flex items-start gap-3.5">
          <div
            className={`w-9 h-9 rounded-full grid place-items-center shrink-0 mt-0.5 ${statusBadgeColors(level)}`}
          >
            <Wrench className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {customTitleDisplay}
            </div>
            <div className={`text-xs font-medium mt-0.5 leading-snug ${statusTextColor(level)}`}>
              {kmLeft !== null
                ? kmLeft <= 0
                  ? t('Просрочено на {}', fmtDist(Math.abs(kmLeft)))
                  : t('Осталось {}', fmtDist(kmLeft))
                : daysLeft !== null
                  ? daysLeft <= 0
                    ? t('Просрочено на {} дн.', Math.abs(daysLeft))
                    : t('Осталось {} дн.', daysLeft)
                  : t('Отслеживается')}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono-tabular">
              {customItem.intervalKm > 0
                ? t('Интервал {}', fmtDist(customItem.intervalKm))
                : t('Интервал {} дн.', customItem.intervalDays)}
            </div>
          </div>
        </div>

        <div className="mt-3.5 space-y-2.5">
          <button
            type="button"
            disabled={cooldownKey === customActionKey}
            onClick={handleMarkCustomDone}
            className="w-full min-h-[44px] p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-3 cursor-pointer car-transition disabled:cursor-default disabled:opacity-90"
          >
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Обслуживание выполнено')}
              </span>
            </div>
            {cooldownKey === customActionKey && (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
          </button>

          <div
            className={`grid gap-2 ${
              customItem.mode !== 'time' && customItem.intervalKm > 0 && customItem.mode !== 'mileage' && customItem.intervalDays > 0
                ? 'grid-cols-2'
                : 'grid-cols-1'
            }`}
          >
            {customItem.mode !== 'time' && customItem.intervalKm > 0 && (
              <label className="px-3 py-2 rounded-2xl bg-zinc-50 dark:bg-[#333742]/75 border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t('Меняли на ({})', distLabel)}
                </span>
                <NumericInput
                  min={0}
                  max={2_000_000}
                  fallback={0}
                  integer
                  value={Math.round(
                    convertDistanceValue(customItem.lastOdoKm, distanceUnit, speedUnit, language) ?? 0,
                  )}
                  onChange={(nextVal) => {
                    const canonical = toCanonicalKm(nextVal, distanceUnit, speedUnit, language);
                    onUpdateSettings((prev) => ({
                      ...prev,
                      maintenanceSettings: {
                        ...prev.maintenanceSettings,
                        customItems: prev.maintenanceSettings.customItems.map((c) =>
                          c.id === customItem.id ? { ...c, lastOdoKm: canonical } : c,
                        ),
                      },
                    }));
                  }}
                  className="w-24 px-2 py-1 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold text-right focus:outline-none"
                />
              </label>
            )}

            {customItem.mode !== 'mileage' && customItem.intervalDays > 0 && (
              <label className="px-3 py-2 rounded-2xl bg-zinc-50 dark:bg-[#333742]/75 border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('Дата замены')}</span>
                <input
                  type="date"
                  value={
                    typeof customItem.lastDateIso === 'string' &&
                    /^\d{4}-\d{2}-\d{2}/.test(customItem.lastDateIso)
                      ? customItem.lastDateIso.slice(0, 10)
                      : now.toISOString().slice(0, 10)
                  }
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const iso = new Date(`${e.target.value}T12:00:00`).toISOString();
                    onUpdateSettings((prev) => ({
                      ...prev,
                      maintenanceSettings: {
                        ...prev.maintenanceSettings,
                        customItems: prev.maintenanceSettings.customItems.map((c) =>
                          c.id === customItem.id ? { ...c, lastDateIso: iso } : c,
                        ),
                      },
                    }));
                  }}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold focus:outline-none"
                />
              </label>
            )}
          </div>
        </div>
      </>
    );
  };

  const renderKitContent = () => {
    if (!firstAidSettings) return null;
    const summary = summarizeFirstAid(firstAidSettings, now);
    const tEval = evaluateTourniquetTimer(firstAidSettings.tourniquetTimer, now.getTime());
    const level: MaintenanceUrgencyLevel =
      summary.critCount > 0 || tEval.overLimit
        ? 'crit'
        : summary.warnCount > 0 || tEval.running || (summary.kitTotalCount > 0 && summary.gearMissingCount > 0)
          ? 'warn'
          : 'ok';
    const headline = tEval.running
      ? t('Таймер жгута активен ({} мин)', Math.floor(tEval.elapsedSec / 60))
      : summary.critCount > 0
        ? t('Просрочено позиций: {}', summary.critCount)
        : summary.warnCount > 0
          ? t('Истекает в ближайшие 30 дн.: {}', summary.warnCount)
          : summary.kitTotalCount === 0
            ? t('Состав аптечки не заполнен')
            : summary.gearMissingCount > 0
              ? t('Не хватает автокомплекта: {}', summary.gearMissingCount)
              : t('Аптечка и автокомплект в норме');
    const detail = summary.worstItem
      ? `${t(summary.worstItem.name)} · ${summary.worstItem.eval.label}`
      : t('Проверьте сроки годности и комплектность в разделе «Аптечка и ЧС»');

    return (
      <>
        <div className="rounded-2xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 p-3.5 sm:p-4 flex items-start gap-3.5">
          <div
            className={`w-9 h-9 rounded-full grid place-items-center shrink-0 mt-0.5 ${statusBadgeColors(level)}`}
          >
            <HeartPulse className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{headline}</div>
            <div className={`text-xs font-medium mt-0.5 leading-snug ${statusTextColor(level)}`}>
              {detail}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono-tabular">
              {t(
                'В аптечке: {} поз. · Просрочено: {} · До 30 дн.: {}',
                summary.kitTotalCount,
                summary.critCount,
                summary.warnCount,
              )}
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs sm:text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
          {t('Вы можете быстро продлить срок годности на 1–3 года, сверить список со стандартом РК или открыть инструкцию по первой помощи и таймер жгута.')}
        </p>

        {onOpenKit && (
          <div className="mt-3.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenKit();
              }}
              className="w-full min-h-[44px] px-4 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer car-transition"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-contrast)',
              }}
            >
              <HeartPulse className="w-4 h-4" />
              {t('Открыть «Аптечка и ЧС»')}
            </button>
          </div>
        )}
      </>
    );
  };

  const modalTitle =
    target.kind === 'tires'
      ? t('Сезонная резина')
      : target.kind === 'oil'
        ? t('Замена масла')
        : target.kind === 'service'
          ? t('Плановое ТО')
          : target.kind === 'kit'
            ? t('Аптечка и ЧС')
            : t('Обслуживание');

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700/80 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 max-h-full overflow-y-auto car-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="font-display text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {modalTitle}
          </h3>
          <div className="flex items-center gap-2.5 shrink-0">
            <div aria-live="polite" className="flex items-center">
              {savedNotice && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {savedNotice}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Закрыть')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0 car-transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {target.kind === 'tires'
          ? renderTiresContent()
          : target.kind === 'kit'
            ? renderKitContent()
            : renderOilOrServiceOrCustom()}
      </div>
    </div>
  );
};
