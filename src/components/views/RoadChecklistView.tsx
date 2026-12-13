import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BatteryCharging,
  Bluetooth,
  Check,
  CheckCircle2,
  Clock3,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Coffee,
  Droplets,
  Fuel,
  Gauge,
  HeartPulse,
  MapPin,
  Moon,
  Navigation,
  RefreshCw,
  RotateCcw,
  Snowflake,
  Sun,
  Thermometer,
  Wind,
  Wrench,
} from 'lucide-react';
import { DEFAULT_OBD_THRESHOLDS } from '../../data/defaults';
import { describeWmoCode, type HourlyRoadWeatherItem, type WeatherData } from '../../hooks/useWeather';
import type {
  CanBusStatus,
  CarTelemetry,
  EcoScoreSummary,
  FatigueStatus,
  FirstAidSettings,
  MaintenanceSettings,
  ObdDiagnosticsState,
  OsmNearbyPoi,
  OsmPoiKind,
  SafetySettings,
  TempUnit,
} from '../../types/launcher';
import { buildRoadSituationSlide } from '../../utils/driverBriefing';
import { evaluateTourniquetTimer, summarizeFirstAid } from '../../utils/firstAid';
import { formatDriveDurationShort, getEcoStyleLabel } from '../../utils/longTripAssistant';
import { convTemp, evaluateObdMetricLevel, tempUnitLabel } from '../../utils/obdDiagnostics';
import { formatPoiDistance } from '../../utils/osmPoiSearch';
import { t, useLang } from '../../utils/i18n';
import {
  BACKUP_RESTORED_EVENT,
  notifyExtraStoreDirty,
  sanitizeChecklistIds,
} from '../../utils/backup';
import { safeLocalStorageSet } from '../../utils/errorLog';
import { useTimedConfirm } from '../../hooks/useTimedConfirm';

interface RoadChecklistViewProps {
  now: Date;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  tempUnit: TempUnit;
  onRefreshWeather: () => void;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  maintenanceSettings: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  safetySettings: SafetySettings;
  ecoSummary?: EcoScoreSummary;
  fatigueStatus?: FatigueStatus;
  fuelPois?: OsmNearbyPoi[];
  repairPois?: OsmNearbyPoi[];
  restPois?: OsmNearbyPoi[];
  poiLoading?: boolean;
  hasGpsFix?: boolean;
  navigatorLabel?: string;
  onMarkRested?: () => void;
  onSnoozeFatigue?: () => void;
  onResetEco?: () => void;
  onRefreshPois?: () => void;
  onNavigateToPoi?: (poi: OsmNearbyPoi) => void;
  onSearchNavigatorPoi?: (kind: OsmPoiKind) => void;
  onOpenTelemetry: () => void;
  onOpenKit?: () => void;
}

interface ChecklistItemDef {
  id: string;
  label: string;
}

const CHECKLIST_STORAGE_KEY = 'moondrive_road_checklist_v1';

const VALID_ITEM_IDS = new Set(['fuel', 'fluids', 'tires', 'docs', 'safety', 'supplies']);

function loadCheckedIds(): string[] {
  try {
    const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return sanitizeChecklistIds(parsed).filter((id) => VALID_ITEM_IDS.has(id));
  } catch {
    return [];
  }
}

function renderWeatherIcon(code: number | undefined, isDay: boolean, className: string) {
  if (code === undefined) {
    return <Cloud className={className} />;
  }
  if (code === 0) {
    return isDay ? <Sun className={className} /> : <Moon className={className} />;
  }
  if (code === 1 || code === 2) {
    return <CloudSun className={className} />;
  }
  if (code === 45 || code === 48) {
    return <CloudFog className={className} />;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className={className} />;
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return <CloudSnow className={className} />;
  }
  if (code >= 95 && code <= 99) {
    return <CloudLightning className={className} />;
  }
  return <Cloud className={className} />;
}

function formatTempShort(tempC: number, unit: TempUnit): string {
  const val = Math.round(convTemp(tempC, unit));
  if (val > 0) return `+${val}°`;
  if (val < 0) return `−${Math.abs(val)}°`;
  return '0°';
}

function formatRelativeMinutes(nowMs: number, updatedAt: number): string {
  const mins = Math.max(0, Math.floor((nowMs - updatedAt) / 60_000));
  if (mins < 1) return t('только что');
  return t('{} мин назад', mins);
}

function describeSlotPrecip(slot: HourlyRoadWeatherItem): { kind: 'snow' | 'rain' | 'dry'; label: string } {
  const isSnowCode =
    (slot.weatherCode >= 71 && slot.weatherCode <= 77) ||
    slot.weatherCode === 85 ||
    slot.weatherCode === 86;
  const isRainCode =
    (slot.weatherCode >= 51 && slot.weatherCode <= 67) ||
    (slot.weatherCode >= 80 && slot.weatherCode <= 82) ||
    slot.weatherCode >= 95;

  if (slot.snowfallCm >= 0.1 || (isSnowCode && slot.temperatureC <= 1)) {
    return { kind: 'snow', label: t('снег') };
  }
  if (slot.precipitationMm >= 0.1 || isRainCode) {
    return { kind: 'rain', label: t('дождь') };
  }
  return { kind: 'dry', label: t('сухо') };
}

type CardSeverity = 'ok' | 'warn' | 'crit' | 'none';

interface DiagnosticMiniCard {
  id: string;
  severity: CardSeverity;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
}

export const RoadChecklistView: React.FC<RoadChecklistViewProps> = ({
  now,
  weather,
  weatherLoading,
  weatherError,
  tempUnit,
  onRefreshWeather,
  telemetry,
  canStatus,
  obdState,
  maintenanceSettings,
  firstAidSettings,
  safetySettings,
  ecoSummary,
  fatigueStatus,
  fuelPois = [],
  repairPois = [],
  restPois = [],
  poiLoading = false,
  hasGpsFix = false,
  navigatorLabel = '',
  onMarkRested,
  onSnoozeFatigue,
  onResetEco,
  onRefreshPois,
  onNavigateToPoi,
  onSearchNavigatorPoi,
  onOpenTelemetry,
  onOpenKit,
}) => {
  const lang = useLang();
  const [checkedIds, setCheckedIds] = useState<string[]>(() => loadCheckedIds());
  const skipDirtyRef = useRef<boolean>(true);
  const [confirmResetChecklist, setConfirmResetChecklist] = useTimedConfirm<boolean>();
  const [activePoiTab, setActivePoiTab] = useState<OsmPoiKind>('fuel');

  const checklistItems = useMemo<ChecklistItemDef[]>(
    () => [
      { id: 'fuel', label: t('Топлива хватит до следующей АЗС с запасом') },
      { id: 'fluids', label: t('Масло и ОЖ по меткам, омывайка') },
      { id: 'tires', label: t('Давление в шинах, запаска и домкрат') },
      { id: 'docs', label: t('Документы: права, СТС, страховка') },
      { id: 'safety', label: t('Аптечка, огнетушитель, знак аварийной остановки') },
      { id: 'supplies', label: t('Вода, телефон заряжен, карта скачана офлайн') },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const kitSummary = useMemo(
    () => (firstAidSettings ? summarizeFirstAid(firstAidSettings, now) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [firstAidSettings, now, lang],
  );
  const tourniquetEval = useMemo(
    () =>
      firstAidSettings
        ? evaluateTourniquetTimer(firstAidSettings.tourniquetTimer, now.getTime())
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [firstAidSettings, now, lang],
  );

  useEffect(() => {
    const onBackupRestored = () => {
      skipDirtyRef.current = true;
      setCheckedIds(loadCheckedIds());
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
  }, []);

  useEffect(() => {
    safeLocalStorageSet(
      CHECKLIST_STORAGE_KEY,
      JSON.stringify(checkedIds),
      'CHECKLIST_SAVE_ERROR',
    );
    if (skipDirtyRef.current) {
      skipDirtyRef.current = false;
      return;
    }
    notifyExtraStoreDirty();
  }, [checkedIds]);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const totalCount = checklistItems.length;
  const checkedCount = checkedIds.length;
  const allChecked = checkedCount >= totalCount;

  const toggleItem = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleReset = () => {
    setCheckedIds([]);
  };

  // Road weather analysis
  const roadSlide = useMemo(
    () => buildRoadSituationSlide(weather, weatherLoading, weatherError),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weather, weatherError, weatherLoading, lang],
  );

  const weatherRangeText = useMemo(() => {
    if (!weather) return null;
    const temps = weather.hourly12h.length
      ? weather.hourly12h.map((h) => h.temperatureC)
      : weather.daily5d.length
        ? [weather.daily5d[0].tempMinC, weather.daily5d[0].tempMaxC]
        : [weather.temperatureC];
    const minT = formatTempShort(Math.min(...temps), tempUnit);
    const maxT = formatTempShort(Math.max(...temps), tempUnit);
    return t('от {} до {}', minT, maxT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempUnit, weather, lang]);

  const hourlySlots = useMemo(
    () => (weather?.hourly12h.length ? weather.hourly12h.slice(0, 6) : []),
    [weather],
  );

  // 4 live diagnostic mini-cards
  const diagnosticCards = useMemo<DiagnosticMiniCard[]>(() => {
    const obdConnected = canStatus.connected || Boolean(obdState?.demo);
    const alertsEnabled = safetySettings?.obdAlertsEnabled ?? true;
    const thresholds = safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;

    // 1. OBD Adapter
    const obdCard: DiagnosticMiniCard = obdConnected
      ? {
          id: 'obd',
          severity: 'ok',
          title: t('OBD подключён'),
          subtitle: obdState?.demo
            ? t('Демо-режим ELM327')
            : canStatus.adapterName || canStatus.protocol || t('Связь активна'),
          icon: <Bluetooth className="w-4 h-4" />,
        }
      : {
          id: 'obd',
          severity: 'none',
          title: t('Адаптер OBD не подключён'),
          subtitle: t('Нажмите, чтобы подключить'),
          icon: <Bluetooth className="w-4 h-4" />,
        };

    // 2. 12V Voltage
    const volt = telemetry.voltage12v ?? obdState?.values.volt ?? null;
    const voltLvl = evaluateObdMetricLevel('voltage', volt, thresholds, alertsEnabled);
    const voltCard: DiagnosticMiniCard =
      volt !== null && Number.isFinite(volt)
        ? {
            id: 'voltage',
            severity: voltLvl === 'bad' ? 'crit' : voltLvl === 'warn' ? 'warn' : 'ok',
            title: t('Бортсеть: {} В', volt.toFixed(1)),
            subtitle:
              voltLvl === 'ok'
                ? t('Заряд в норме')
                : volt >= thresholds.voltage.warn
                  ? t('Повышенное напряжение')
                  : t('Низкий заряд АКБ'),
            icon: <BatteryCharging className="w-4 h-4" />,
          }
        : {
            id: 'voltage',
            severity: 'none',
            title: t('Бортсеть: нет данных'),
            subtitle: t('Нужен адаптер OBD'),
            icon: <BatteryCharging className="w-4 h-4" />,
          };

    // 3. Fuel level
    const fuel = telemetry.fuelLevelPct ?? obdState?.values.fuel ?? null;
    const fuelLvl = evaluateObdMetricLevel('fuel', fuel, thresholds, alertsEnabled);
    const tankLiters = maintenanceSettings?.tankLiters || 55;
    const fuelCard: DiagnosticMiniCard =
      fuel !== null && Number.isFinite(fuel)
        ? {
            id: 'fuel',
            severity: fuelLvl === 'bad' ? 'crit' : fuelLvl === 'warn' ? 'warn' : 'ok',
            title: t('Топливо: {}%', Math.round(fuel)),
            subtitle:
              fuelLvl === 'ok'
                ? t('~{} л в баке', Math.round((fuel / 100) * tankLiters))
                : t('Мало топлива (~{} л)', Math.round((fuel / 100) * tankLiters)),
            icon: <Fuel className="w-4 h-4" />,
          }
        : {
            id: 'fuel',
            severity: 'none',
            title: t('Топливо: нет данных'),
            subtitle: t('Проверьте по приборной панели'),
            icon: <Fuel className="w-4 h-4" />,
          };

    // 4. Engine coolant & MIL/DTC
    const coolant = telemetry.coolantTempC ?? obdState?.values.tmp ?? null;
    const dtcCount = canStatus.dtcCount ?? obdState?.mil?.n ?? null;
    const milOn = Boolean(obdState?.mil?.on) || (dtcCount !== null && dtcCount > 0);
    const coolLvl = evaluateObdMetricLevel('coolant', coolant, thresholds, alertsEnabled);

    let engineCard: DiagnosticMiniCard;
    if (milOn) {
      engineCard = {
        id: 'engine',
        severity: 'crit',
        title: dtcCount && dtcCount > 0 ? t('Двигатель: {} ош.', dtcCount) : t('Двигатель: Check Engine'),
        subtitle: canStatus.dtcCodes.length
          ? t('Коды: {}', canStatus.dtcCodes.slice(0, 2).join(', '))
          : t('Требуется диагностика ЭБУ'),
        icon: <Thermometer className="w-4 h-4" />,
      };
    } else if (coolant !== null && Number.isFinite(coolant)) {
      const dispTemp = Math.round(convTemp(coolant, tempUnit));
      engineCard = {
        id: 'engine',
        severity: coolLvl === 'bad' ? 'crit' : coolLvl === 'warn' ? 'warn' : 'ok',
        title: t('Двигатель: {} {}', dispTemp, tempUnitLabel(tempUnit)),
        subtitle:
          coolLvl !== 'ok'
            ? t('Повышенная температура ОЖ')
            : coolant < 60
              ? t('Прогрев · ошибок нет')
              : t('Ошибок нет · в норме'),
        icon: <Thermometer className="w-4 h-4" />,
      };
    } else if (obdConnected) {
      engineCard = {
        id: 'engine',
        severity: 'ok',
        title: t('Двигатель: ошибок нет'),
        subtitle: t('Ожидание датчика ОЖ'),
        icon: <Thermometer className="w-4 h-4" />,
      };
    } else {
      engineCard = {
        id: 'engine',
        severity: 'none',
        title: t('Двигатель: нет данных'),
        subtitle: t('Нужен адаптер OBD'),
        icon: <Thermometer className="w-4 h-4" />,
      };
    }

    return [obdCard, voltCard, fuelCard, engineCard];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canStatus, maintenanceSettings?.tankLiters, obdState, safetySettings, telemetry, tempUnit, lang]);

  const okCount = diagnosticCards.filter((c) => c.severity === 'ok').length;
  const warnCount = diagnosticCards.filter((c) => c.severity === 'warn').length;
  const critCount = diagnosticCards.filter((c) => c.severity === 'crit').length;
  const attentionCount = warnCount + critCount;
  const noDataCount = diagnosticCards.filter((c) => c.severity === 'none').length;

  // Progress ring math
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const progressRatio = totalCount > 0 ? checkedCount / totalCount : 0;
  const strokeDashoffset = circumference * (1 - progressRatio);

  const summaryAccentColor =
    critCount > 0 ? '#ef4444' : allChecked ? '#10b981' : 'var(--accent-color)';

  const summaryTitle =
    critCount > 0
      ? t('Есть замечания')
      : allChecked
        ? t('Готов в путь!')
        : t('Почти готово');

  const summarySubtitle =
    critCount > 0
      ? t('Проверьте предупреждения автомобиля перед выездом.')
      : allChecked
        ? t('Все пункты отмечены. Счастливого пути!')
        : t('Закройте оставшиеся пункты перед дальней дорогой.');

  const badgeIconClass = (sev: CardSeverity) => {
    switch (sev) {
      case 'ok':
        return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
      case 'warn':
        return 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
      case 'crit':
        return 'bg-red-500/15 text-red-600 dark:text-red-400';
      default:
        return 'bg-zinc-100 dark:bg-[#333742] text-zinc-500 dark:text-zinc-400';
    }
  };

  return (
    <div className="h-full p-2 sm:p-2.5 overflow-y-auto car-scroll">
      <div className="flex flex-col gap-2 pb-1">
        {/* Top Row: Left Summary (~30%) + Right Weather & Diagnostics (~70%) */}
        <div className="grid grid-cols-1 md:grid-cols-[minmax(230px,30%)_minmax(0,1fr)] gap-2 shrink-0">
          {/* Top-Left Summary Card */}
          <section className="relative rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 p-2.5 sm:p-3.5 flex flex-col items-center justify-center text-center overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-32"
            style={{
              background: `radial-gradient(ellipse 90% 70% at 50% 0%, color-mix(in srgb, ${summaryAccentColor} 18%, transparent), transparent 72%)`,
            }}
          />

          {/* Circular Progress Ring */}
          <div className="relative w-22 h-22 sm:w-24 sm:h-24 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="8"
                className="stroke-zinc-200 dark:stroke-zinc-700/80"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                style={{
                  stroke: summaryAccentColor,
                  transition: 'stroke-dashoffset 280ms ease, stroke 240ms ease',
                }}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 sm:w-5 sm:h-5"
                style={{ color: summaryAccentColor }}
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M7.5 3h9l3.2 18h-15.4L7.5 3zm3.75 2.5v3h1.5v-3h-1.5zm0 5v3h1.5v-3h-1.5zm0 5v3h1.5v-3h-1.5z" />
              </svg>
              <span className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('{} из {}', checkedCount, totalCount)}
              </span>
            </div>
          </div>

          <h2 className="mt-2.5 font-display text-base sm:text-lg font-bold text-zinc-900 dark:text-white tracking-tight">
            {summaryTitle}
          </h2>
          <p className="mt-1 text-[11px] sm:text-xs leading-snug text-zinc-500 dark:text-zinc-400 max-w-[230px]">
            {summarySubtitle}
          </p>

          {/* Live vehicle status badges */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            <span className="px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 font-mono-tabular">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              {t('В норме {}', okCount)}
            </span>

            {attentionCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 font-mono-tabular">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    critCount > 0 ? 'bg-red-500' : 'bg-amber-500'
                  }`}
                />
                {t('Внимание {}', attentionCount)}
              </span>
            )}

            {noDataCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 font-mono-tabular">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 dark:bg-zinc-500 shrink-0" />
                {t('Нет данных {}', noDataCount)}
              </span>
            )}
          </div>
        </section>

        {/* Top-Right Stack: Weather + 2x2 Diagnostics */}
        <div className="flex flex-col gap-1.5 min-w-0">
          {/* 1. Weather & Road Situation Card */}
          <section className="rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 p-2 sm:p-2.5 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Current weather summary */}
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0 text-blue-500 dark:text-blue-400">
                  {renderWeatherIcon(weather?.weatherCode, weather?.isDay ?? true, 'w-7 h-7')}
                </span>
                <div className="font-mono-tabular text-2xl sm:text-[26px] font-bold leading-none tracking-tight text-zinc-900 dark:text-white shrink-0">
                  {weather ? formatTempShort(weather.temperatureC, tempUnit) : '—°'}
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {weather
                      ? describeWmoCode(weather.weatherCode)
                      : weatherLoading
                        ? t('Загрузка погоды...')
                        : t('Погода недоступна')}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular truncate">
                    {weather
                      ? `${weather.locationLabel}${weatherRangeText ? ` · ${weatherRangeText}` : ''} · ${formatRelativeMinutes(now.getTime(), weather.updatedAt)}`
                      : weatherError || t('Нет данных о маршруте')}
                  </div>
                </div>
              </div>

              {/* Road safety badge */}
              <button
                type="button"
                onClick={onRefreshWeather}
                title={t('Обновить прогноз погоды')}
                className={`min-h-[28px] px-2.5 py-1 rounded-xl border text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 car-transition cursor-pointer shrink-0 ${
                  roadSlide.level === 'ok'
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
                    : roadSlide.level === 'warn'
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                      : roadSlide.level === 'crit'
                        ? 'bg-red-500/15 border-red-500/35 text-red-700 dark:text-red-300 hover:bg-red-500/25'
                        : 'bg-zinc-100 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
                }`}
              >
                {roadSlide.level === 'ok' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : roadSlide.level === 'warn' ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                ) : roadSlide.level === 'crit' ? (
                  <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${weatherLoading ? 'animate-spin' : ''}`} />
                )}
                <span>{roadSlide.title}</span>
              </button>
            </div>

            {/* 6-hour forecast tiles */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {hourlySlots.length > 0
                ? hourlySlots.map((slot, idx) => {
                    const timeLabel = idx === 0 ? t('сейчас') : slot.timeIso.slice(11, 16);
                    const hr = Number(slot.timeIso.slice(11, 13));
                    const slotIsDay = idx === 0
                      ? weather?.isDay ?? true
                      : Number.isFinite(hr)
                        ? hr >= 7 && hr < 19
                        : true;
                    const precip = describeSlotPrecip(slot);
                    const windMs = Math.max(0, Math.round(slot.windGustsMs));
                    return (
                      <div
                        key={slot.timeIso}
                        className="rounded-xl bg-zinc-50 dark:bg-[#333742]/75 border border-zinc-200/70 dark:border-zinc-700/70 py-1 px-1.5 flex flex-col items-center justify-center text-center gap-0.5"
                      >
                        <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 font-mono-tabular leading-tight">
                          {timeLabel}
                        </span>
                        <span className="text-zinc-700 dark:text-zinc-200 my-0.5">
                          {renderWeatherIcon(slot.weatherCode, slotIsDay, 'w-4 h-4')}
                        </span>
                        <span className="font-mono-tabular text-xs sm:text-[13px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
                          {formatTempShort(slot.temperatureC, tempUnit)}
                        </span>
                        <span className="text-[10px] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-0.5 leading-tight">
                          {precip.kind === 'snow' ? (
                            <Snowflake className="w-2.5 h-2.5 text-sky-500 dark:text-sky-400" />
                          ) : precip.kind === 'rain' ? (
                            <Droplets className="w-2.5 h-2.5 text-blue-500 dark:text-blue-400" />
                          ) : (
                            <Droplets className="w-2.5 h-2.5 opacity-50" />
                          )}
                          {precip.label}
                        </span>
                        <span className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-0.5 leading-tight">
                          <Wind className="w-2.5 h-2.5 opacity-75" />
                          {t('{} м/с', windMs)}
                        </span>
                      </div>
                    );
                  })
                : Array.from({ length: 6 }, (_, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-zinc-50 dark:bg-[#333742]/75 border border-zinc-200/70 dark:border-zinc-700/70 py-1.5 px-1.5 flex flex-col items-center justify-center text-center gap-0.5"
                    >
                      <span className="text-[10px] font-medium text-zinc-400 dark:text-zinc-500 font-mono-tabular">
                        {idx === 0 ? t('сейчас') : '—:—'}
                      </span>
                      <Cloud className="w-4 h-4 text-zinc-400 dark:text-zinc-500 my-0.5" />
                      <span className="font-mono-tabular text-xs font-bold text-zinc-500 dark:text-zinc-400">
                        —°
                      </span>
                      <span className="text-[10px] text-zinc-400 dark:text-zinc-500">—</span>
                      <span className="text-[10px] font-mono-tabular text-zinc-400 dark:text-zinc-500">
                        {t('— м/с')}
                      </span>
                    </div>
                  ))}
            </div>
          </section>

          {/* 2. Four Live Diagnostic Cells (2x2 cross-divided, no card bg/border) */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-0">
            {diagnosticCards.map((card, idx) => {
              const isTopRow = idx < 2;
              const isLeftCol = idx % 2 === 0;
              const isLastMobile = idx === diagnosticCards.length - 1;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={onOpenTelemetry}
                  className={`px-2.5 py-1.5 flex items-center gap-2.5 text-left min-w-0 car-transition cursor-pointer hover:bg-zinc-200/40 dark:hover:bg-white/[0.03] ${
                    !isLastMobile ? 'border-b border-zinc-200/80 dark:border-zinc-700/80' : ''
                  } ${!isTopRow ? 'sm:border-b-0' : ''} ${
                    isLeftCol ? 'sm:border-r sm:border-zinc-200/80 dark:sm:border-zinc-700/80' : ''
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${badgeIconClass(
                      card.severity,
                    )}`}
                  >
                    {card.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
                      {card.title}
                    </span>
                    <span className="block text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                      {card.subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </section>
        </div>
      </div>

      {/* Middle Row: Long-Trip Assistant (Eco-score + Fatigue Timer + Nearby Fuel/Repair/Rest) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 shrink-0">
        {/* Eco-score & Fatigue Rest Timer */}
        <section className="rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 p-3 flex flex-col justify-between gap-2.5">
          {/* Eco-score */}
          {(safetySettings?.ecoScoreEnabled ?? true) && ecoSummary ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  <Gauge className="w-3.5 h-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                  <span>{t('Плавность вождения (Eco-score)')}</span>
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span
                    className={`font-mono-tabular text-2xl font-bold leading-none ${
                      ecoSummary.sampleCount === 0
                        ? 'text-zinc-400 dark:text-zinc-500'
                        : ecoSummary.style === 'smooth'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ecoSummary.style === 'moderate'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {ecoSummary.sampleCount > 0 ? ecoSummary.score : '—'}
                  </span>
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    {ecoSummary.sampleCount > 0
                      ? `${getEcoStyleLabel(ecoSummary.style)} · ${ecoSummary.mode === 'obd' ? 'OBD' : 'GPS'}`
                      : t('Ожидание начала движения')}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                  {t(
                    'Резкие старты: {} · Торможения: {} · Высокие об/мин: {}',
                    ecoSummary.harshAccelCount,
                    ecoSummary.harshBrakeCount,
                    ecoSummary.highRpmCount,
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                  {ecoSummary.tip}
                </div>
              </div>
              {ecoSummary.sampleCount > 0 && onResetEco && (
                <button
                  type="button"
                  onClick={onResetEco}
                  className="min-h-[34px] px-2.5 rounded-lg bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0"
                >
                  {t('Сбросить')}
                </button>
              )}
            </div>
          ) : (
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Оценка плавности вождения отключена в настройках безопасности')}
            </div>
          )}

          {/* Fatigue / Rest Timer */}
          <div className="pt-2.5 border-t border-zinc-200/80 dark:border-zinc-700/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                <Clock3 className="w-3.5 h-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                <span>{t('Таймер усталости')}</span>
                {fatigueStatus?.isNightMode && (safetySettings?.fatigueNightShorten ?? true) && (
                  <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                    · {t('Ночной режим')}
                  </span>
                )}
              </div>
              <div className="mt-0.5 font-mono-tabular text-xs text-zinc-600 dark:text-zinc-300">
                {!fatigueStatus?.enabled
                  ? t('Отключён в настройках')
                  : fatigueStatus.due
                    ? t(
                        'Пора отдохнуть · за рулём {} (лимит {})',
                        formatDriveDurationShort(fatigueStatus.drivingMinutes),
                        formatDriveDurationShort(fatigueStatus.limitMinutes),
                      )
                    : fatigueStatus.drivingMinutes > 0
                      ? t(
                          'В пути: {} · отдых через {}',
                          formatDriveDurationShort(fatigueStatus.drivingMinutes),
                          formatDriveDurationShort(fatigueStatus.remainingMinutes),
                        )
                      : t('Интервал напоминания: {}', formatDriveDurationShort(fatigueStatus.limitMinutes))}
              </div>
            </div>
            {fatigueStatus?.enabled && (
              <div className="flex items-center gap-1.5 shrink-0">
                {fatigueStatus.due && onSnoozeFatigue && (
                  <button
                    type="button"
                    onClick={onSnoozeFatigue}
                    className="min-h-[36px] px-2.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                  >
                    {t('Отложить 15м')}
                  </button>
                )}
                {fatigueStatus.drivingMinutes > 0 && onMarkRested && (
                  <button
                    type="button"
                    onClick={onMarkRested}
                    className="min-h-[36px] px-3 rounded-lg bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold text-zinc-800 dark:text-zinc-100 cursor-pointer"
                  >
                    {t('Я отдохнул')}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Quick Nearby Fuel / Repair / Rest Stops */}
        <section className="rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 p-3 flex flex-col justify-between gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-xl bg-zinc-100 dark:bg-[#333742]">
              {(
                [
                  { id: 'fuel' as const, label: t('АЗС рядом'), icon: <Fuel className="w-3.5 h-3.5" /> },
                  { id: 'repair' as const, label: t('СТО рядом'), icon: <Wrench className="w-3.5 h-3.5" /> },
                  { id: 'rest' as const, label: t('Отдых'), icon: <Coffee className="w-3.5 h-3.5" /> },
                ] as const
              ).map((tab) => {
                const active = activePoiTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActivePoiTab(tab.id)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 car-transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#22252D] text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {onRefreshPois && (
              <button
                type="button"
                onClick={onRefreshPois}
                disabled={poiLoading || !hasGpsFix}
                title={t('Обновить список ближайших точек')}
                className="min-h-[34px] px-2.5 rounded-lg bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${poiLoading ? 'animate-spin' : ''}`} />
                <span>{t('Обновить')}</span>
              </button>
            )}
          </div>

          {(() => {
            const list =
              activePoiTab === 'fuel'
                ? fuelPois
                : activePoiTab === 'repair'
                  ? repairPois
                  : restPois;
            if (list.length > 0 && onNavigateToPoi) {
              return (
                <div className="space-y-1">
                  {list.slice(0, 3).map((poi) => (
                    <button
                      key={poi.id}
                      type="button"
                      onClick={() => onNavigateToPoi(poi)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-zinc-50 dark:bg-[#333742]/75 hover:bg-zinc-100 dark:hover:bg-[#333742] border border-zinc-200/80 dark:border-zinc-700 hover:border-[var(--accent-color)] flex items-center justify-between gap-2 text-left cursor-pointer car-transition"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {poi.name}
                        </span>
                        {poi.is24h && (
                          <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                            24/7
                          </span>
                        )}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-zinc-700 dark:text-zinc-200 shrink-0 inline-flex items-center gap-1">
                        <span>{formatPoiDistance(poi.distanceM)}</span>
                        <Navigation className="w-3 h-3 opacity-75" />
                      </span>
                    </button>
                  ))}
                </div>
              );
            }

            return (
              <div className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {poiLoading
                    ? t('Загрузка ближайших точек по GPS...')
                    : !hasGpsFix
                      ? t('Включите GPS для поиска ближайших АЗС и СТО')
                      : t('Список OSM пуст или нет сети — откройте поиск в навигаторе')}
                </span>
                {onSearchNavigatorPoi && (
                  <button
                    type="button"
                    onClick={() => onSearchNavigatorPoi(activePoiTab)}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>
                      {navigatorLabel
                        ? t('Найти в {}', navigatorLabel)
                        : t('Открыть в навигаторе')}
                    </span>
                  </button>
                )}
              </div>
            );
          })()}
        </section>
      </div>

      {/* Bottom Row: Full-Width Interactive Road Checklist */}
      <section className="flex flex-col gap-1.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
            {t('ВЗЯТЬ С СОБОЙ И ПРОВЕРИТЬ')}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenKit && (
              <button
                type="button"
                onClick={onOpenKit}
                className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 car-transition cursor-pointer ${
                  (kitSummary && kitSummary.critCount > 0) || tourniquetEval?.overLimit
                    ? 'bg-red-500/12 border-red-500/35 text-red-700 dark:text-red-300 hover:bg-red-500/20'
                    : (kitSummary && kitSummary.warnCount > 0) || tourniquetEval?.running
                      ? 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                      : 'bg-white dark:bg-[#2A2D36] border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-[#333742]'
                }`}
              >
                <HeartPulse className="w-3.5 h-3.5 text-red-500 shrink-0" />
                <span>{t('Аптечка и ЧС')}</span>
                {tourniquetEval?.running && (
                  <span className="font-mono-tabular text-[10px] font-bold">{t('· ЖГУТ')}</span>
                )}
                {!tourniquetEval?.running && kitSummary && kitSummary.critCount > 0 && (
                  <span className="font-mono-tabular text-[10px] font-bold">
                    {t('· просрочено {}', kitSummary.critCount)}
                  </span>
                )}
                {!tourniquetEval?.running &&
                  kitSummary &&
                  kitSummary.critCount === 0 &&
                  kitSummary.warnCount > 0 && (
                    <span className="font-mono-tabular text-[10px] font-bold">
                      {t('· до 30 дн.: {}', kitSummary.warnCount)}
                    </span>
                  )}
              </button>
            )}
            {confirmResetChecklist && checkedCount > 0 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    handleReset();
                    setConfirmResetChecklist(null);
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  {t('Подтвердить')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetChecklist(null)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  {t('Отмена')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetChecklist(true)}
                disabled={checkedCount === 0}
                className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#333742] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1 car-transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {t('Сбросить')}
              </button>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-2">
          {checklistItems.map((item, idx) => {
            const checked = checkedSet.has(item.id);
            const isLastMobile = idx === checklistItems.length - 1;
            const lastDesktopRow = Math.floor((checklistItems.length - 1) / 2);
            const isLastDesktopRow = Math.floor(idx / 2) === lastDesktopRow;

            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggleItem(item.id)}
                className={`min-h-[38px] px-3.5 py-2 flex items-center gap-2.5 text-left hover:bg-zinc-50 dark:hover:bg-[#333742]/50 car-transition cursor-pointer ${
                  !isLastMobile ? 'border-b border-zinc-200/70 dark:border-zinc-700/70' : ''
                } ${isLastDesktopRow ? 'sm:border-b-0' : ''}`}
              >
                <span
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 car-transition ${
                    checked
                      ? 'bg-emerald-500 border-emerald-500 text-white'
                      : 'border-zinc-300 dark:border-zinc-500'
                  }`}
                >
                  {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <span
                  className={`text-xs sm:text-[13px] leading-snug ${
                    checked
                      ? 'text-zinc-400 dark:text-zinc-500 line-through'
                      : 'font-medium text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      </div>
    </div>
  );
};
