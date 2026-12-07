import React, { useEffect } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Droplets,
  Snowflake,
  Sun,
  Wrench,
} from 'lucide-react';
import type { WeatherData } from '../../hooks/useWeather';
import type {
  CarTelemetry,
  DistanceUnitMode,
  LanguageCode,
  LauncherSettings,
  MaintenanceSettings,
  SpeedUnitMode,
} from '../../types/launcher';
import {
  type MaintenanceUrgencyLevel,
  evaluateTireStatus,
} from '../../utils/maintenance';
import { formatDistanceValue } from '../../utils/units';

export type MaintenanceModalTarget =
  | { kind: 'tires' }
  | { kind: 'oil' }
  | { kind: 'service' }
  | { kind: 'custom'; customItemId: string };

interface NearestMaintenanceModalProps {
  open: boolean;
  target: MaintenanceModalTarget | null;
  now: Date;
  telemetry: CarTelemetry;
  maintenanceSettings: MaintenanceSettings;
  weather: WeatherData | null;
  distanceUnit?: DistanceUnitMode;
  speedUnit?: SpeedUnitMode;
  language?: LanguageCode;
  onClose: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

const TIRE_COUNTRY_ADVISORY: Record<string, { title: string; body: string }> = {
  ru: {
    title: 'Правила РФ (ТР ТС 018/2011).',
    body: 'С 1 декабря по 1 марта на легковых автомобилях обязательны зимние шины: шипованные или фрикционные («липучки»).',
  },
  kz: {
    title: 'Правила РК.',
    body: 'С 1 декабря по 1 марта водители обязаны ездить на зимних шинах: шипованных или фрикционных («липучках»), выбор зависит от региона.',
  },
  by: {
    title: 'ПДД Беларуси.',
    body: 'С 1 декабря по 1 марта легковые автомобили обязаны быть оборудованы зимними шинами.',
  },
  ua: {
    title: 'Сезонные рекомендации.',
    body: 'Зимние шины рекомендуется устанавливать с 1 ноября по 1 апреля при понижении среднесуточной температуры.',
  },
  eu: {
    title: 'Правило «O bis O» (ЕС).',
    body: 'Рекомендуемый зимний период — с октября по апрель и обязательно при гололёде или снеге.',
  },
  fi: {
    title: 'Правила Скандинавии.',
    body: 'Зимние шины обязательны в зимний период с 1 ноября по 1 апреля при зимних дорожных условиях.',
  },
  ca: {
    title: 'Правила Квебека (CA).',
    body: 'Обязательные зимние шины с 1 декабря по 15 марта.',
  },
};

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

export const NearestMaintenanceModal: React.FC<NearestMaintenanceModalProps> = ({
  open,
  target,
  now,
  telemetry,
  maintenanceSettings,
  weather,
  distanceUnit = 'same',
  speedUnit = 'auto',
  language = 'auto',
  onClose,
  onUpdateSettings,
}) => {
  const fmtDist = (km: number) => formatDistanceValue(km, distanceUnit, speedUnit, language);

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

  if (!open || !target) return null;

  const odo = telemetry.odometerKm ?? maintenanceSettings.currentOdoKm;
  const lastTireLog = maintenanceSettings.log.find((l) =>
    l.title.toLowerCase().includes('резин'),
  );
  const lastTireDateStr = lastTireLog
    ? new Date(lastTireLog.dateIso).toLocaleDateString('ru-RU')
    : now.toLocaleDateString('ru-RU');

  const renderTiresContent = () => {
    const tireEval = evaluateTireStatus({
      now,
      telemetry,
      maintenanceSettings,
      weather,
    });
    const advisory =
      tireEval.ruleMode === 'country'
        ? TIRE_COUNTRY_ADVISORY[tireEval.countryCode] ?? TIRE_COUNTRY_ADVISORY.ru
        : {
            title: 'Свой график.',
            body: `Установленный зимний период: ${tireEval.winterPeriodLabel}.`,
          };

    const handleSetTireType = (nextType: 'winter' | 'summer') => {
      onUpdateSettings((prev) => ({
        ...prev,
        maintenanceSettings: {
          ...prev.maintenanceSettings,
          tireType: nextType,
          log: [
            {
              id: `log-${Date.now()}`,
              title: nextType === 'winter' ? 'Смена резины: зимняя' : 'Смена резины: летняя',
              note:
                tireEval.tempC !== null
                  ? `Температура ${tireEval.tempC > 0 ? '+' : ''}${Math.round(tireEval.tempC)} °C`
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
      ? `Отмечено ${lastTireDateStr} · ${tireEval.statusMeta}`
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
            Летняя резина твердеет и теряет сцепление уже при +7 °C и ниже, поэтому не тяните:
            как только температура опускается до +7 °C — пора менять.
          </p>
        </div>

        <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleSetTireType('winter')}
            className="w-full p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-2.5 cursor-pointer car-transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-sky-500 text-white grid place-items-center shrink-0">
                <Snowflake className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Поставил(а) зимнюю
              </span>
            </div>
            {tireEval.tireType === 'winter' && (
              <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-color)' }} />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSetTireType('summer')}
            className="w-full p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-2.5 cursor-pointer car-transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-amber-400 text-zinc-950 grid place-items-center shrink-0">
                <Sun className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Поставил(а) летнюю
              </span>
            </div>
            {tireEval.tireType === 'summer' && (
              <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-color)' }} />
            )}
          </button>
        </div>
      </>
    );
  };

  const renderOilOrServiceOrCustom = () => {
    if (target.kind === 'oil' || target.kind === 'service') {
      const isOil = target.kind === 'oil';
      const title = isOil ? 'Замена масла' : 'Плановое ТО';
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

      const handleMarkDone = () => {
        onUpdateSettings((prev) => ({
          ...prev,
          maintenanceSettings: {
            ...prev.maintenanceSettings,
            ...(isOil ? { oilLastOdoKm: odo } : { serviceLastOdoKm: odo }),
            log: [
              {
                id: `log-${Date.now()}`,
                title,
                note: `Интервал ${interval.toLocaleString('ru-RU')} км`,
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
                {title} · пробег {fmtDist(odo)}
              </div>
              <div className={`text-xs font-medium mt-0.5 leading-snug ${statusTextColor(level)}`}>
                {leftKm <= 0
                  ? `Просрочено на ${fmtDist(Math.abs(leftKm))}`
                  : `До следующего обслуживания: ${fmtDist(leftKm)}`}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono-tabular">
                Последнее на {fmtDist(lastOdo)} · интервал {fmtDist(interval)}
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs sm:text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
            После выполнения работ отметьте обслуживание здесь — отсчёт нового интервала начнётся
            с текущего пробега и добавится запись в журнал.
          </p>

          <div className="mt-3.5">
            <button
              type="button"
              onClick={handleMarkDone}
              className="w-full p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-3 cursor-pointer car-transition"
            >
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {isOil ? 'Замену масла сделал(а)' : 'Плановое ТО прошёл(а)'}
                </span>
              </div>
              {alreadyDoneHere && (
                <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-color)' }} />
              )}
            </button>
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

    const handleMarkCustomDone = () => {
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
              title: customItem.title,
              note: 'Отмечено с главного экрана',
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
              {customItem.title}
            </div>
            <div className={`text-xs font-medium mt-0.5 leading-snug ${statusTextColor(level)}`}>
              {kmLeft !== null
                ? kmLeft <= 0
                  ? `Просрочено на ${fmtDist(Math.abs(kmLeft))}`
                  : `Осталось ${fmtDist(kmLeft)}`
                : daysLeft !== null
                  ? daysLeft <= 0
                    ? `Просрочено на ${Math.abs(daysLeft)} дн.`
                    : `Осталось ${daysLeft} дн.`
                  : 'Отслеживается'}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono-tabular">
              {customItem.intervalKm > 0
                ? `Интервал ${fmtDist(customItem.intervalKm)}`
                : `Интервал ${customItem.intervalDays} дн.`}
            </div>
          </div>
        </div>

        <div className="mt-3.5">
          <button
            type="button"
            onClick={handleMarkCustomDone}
            className="w-full p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200/70 dark:hover:bg-zinc-700/80 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-3 cursor-pointer car-transition"
          >
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-emerald-500 text-white grid place-items-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Обслуживание выполнено
              </span>
            </div>
          </button>
        </div>
      </>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Обслуживание"
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700/80 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 max-h-[90vh] overflow-y-auto car-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        {target.kind === 'tires' ? renderTiresContent() : renderOilOrServiceOrCustom()}

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full h-11 rounded-full text-sm font-semibold cursor-pointer car-transition hover:opacity-95"
          style={{
            backgroundColor: 'var(--accent-color)',
            color: 'var(--accent-contrast)',
          }}
        >
          Закрыть
        </button>
      </div>
    </div>
  );
};
