import React from 'react';
import { useNow } from '../hooks/useNow';
import {
  Activity,
  ArrowUpDown,
  Bell,
  Bluetooth,
  CloudSun,
  Cpu,
  Droplets,
  Flame,
  Gauge,
  Moon,
  Plane,
  Radio,
  Satellite,
  Signal,
  Sun,
  Thermometer,
  ThermometerSnowflake,
  Wifi,
  WifiOff,
  Wind,
  Wrench,
} from 'lucide-react';
import { FuelSolid, MapPinSolid } from './icons/SolidIcons';
import { DEFAULT_OBD_THRESHOLDS, DEFAULT_STATUS_BAR_ICON_ORDER } from '../data/defaults';
import type { WeatherData } from '../hooks/useWeather';
import type {
  CanBusStatus,
  CarTelemetry,
  DateDisplayMode,
  DistanceUnitMode,
  GpsReading,
  HardwareModules,
  LanguageCode,
  MaintenanceSettings,
  NetworkLiveStatus,
  ObdDiagnosticsState,
  SafetySettings,
  SpeedUnitMode,
  StatusBarIconId,
  StatusBarSettings,
  TempUnit,
  ThemeMode,
} from '../types/launcher';
import { convTemp, evaluateObdMetricLevel, tempUnitLabel } from '../utils/obdDiagnostics';
import { getAppLocale, t, useLang } from '../utils/i18n';
import { convertSpeedValue, formatDistanceValue, speedUnitLabel } from '../utils/units';

interface TopStatusBarProps {
  now: Date;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  obdAlertsCount?: number;
  warningsCount?: number;
  obdThresholds?: SafetySettings['obdThresholds'];
  obdAlertsEnabled?: boolean;
  speedUnit?: SpeedUnitMode;
  distanceUnit?: DistanceUnitMode;
  hardware: HardwareModules;
  network: NetworkLiveStatus;
  gps?: GpsReading;
  weather?: WeatherData | null;
  savedCityName?: string | null;
  maintenanceSettings?: MaintenanceSettings;
  language?: LanguageCode;
  isDark: boolean;
  themeMode: ThemeMode;
  currentLux: number | null;
  statusBarSettings?: StatusBarSettings;
  tempUnit?: TempUnit;
  onOpenConnections: (tab?: 'bluetooth' | 'wifi' | 'vehicle' | 'system') => void;
  onQuickToggleNight: () => void;
  onOpenTelemetry?: () => void;
  onOpenWarnings?: () => void;
  onOpenMaintenance?: () => void;
  onOpenWeatherSettings?: () => void;
  onOpenCalendar?: () => void;
  calendarOpen?: boolean;
  demoTripActive?: boolean;
  onToggleDemoTrip?: () => void;
  leftSlot?: React.ReactNode;
}

const OBD_ICON_IDS = new Set<StatusBarIconId>([
  'fuel',
  'coolant',
  'voltage',
  'rpm',
  'speed',
  'oilTemp',
  'oilPress',
  'cons',
  'load',
  'iat',
  'outTemp',
]);

const CarBatteryIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M6 7V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2" />
    <path d="M14 7V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2" />
    <rect x="2" y="7" width="20" height="13" rx="2" />
    <path d="M6 13h4" />
    <path d="M14 13h4" />
    <path d="M16 11v4" />
  </svg>
);

function resolveLocale(language?: LanguageCode): string {
  switch (language) {
    case 'ru':
      return 'ru-RU';
    case 'en':
      return 'en-US';
    case 'kk':
      return 'kk-KZ';
    default:
      return getAppLocale(language);
  }
}

function formatDateByMode(now: Date, mode: DateDisplayMode, language?: LanguageCode): string | null {
  if (mode === 3) return null;
  const locale = resolveLocale(language);
  const clean = (s: string) => s.replace(/\.$/, '').trim();
  if (mode === 1) {
    const day = clean(now.toLocaleDateString(locale, { weekday: 'short' }));
    return day ? day[0].toUpperCase() + day.slice(1) : '';
  }
  if (mode === 2) {
    return clean(now.toLocaleDateString(locale, { day: 'numeric', month: 'short' }));
  }
  const weekday = clean(now.toLocaleDateString(locale, { weekday: 'short' }));
  const capWeekday = weekday ? weekday[0].toUpperCase() + weekday.slice(1) : '';
  const datePart = clean(now.toLocaleDateString(locale, { day: 'numeric', month: 'short' }));
  return `${capWeekday}, ${datePart}`;
}

export const TopStatusBar = React.memo<TopStatusBarProps>(({
  now,
  telemetry,
  canStatus,
  obdState,
  obdAlertsCount = 0,
  warningsCount,
  obdThresholds = DEFAULT_OBD_THRESHOLDS,
  obdAlertsEnabled = true,
  speedUnit = 'auto',
  distanceUnit = 'same',
  hardware,
  network,
  gps,
  weather,
  savedCityName,
  maintenanceSettings,
  language = 'auto',
  isDark,
  statusBarSettings,
  tempUnit = 'c',
  onOpenConnections,
  onQuickToggleNight,
  onOpenTelemetry,
  onOpenWarnings,
  onOpenMaintenance,
  onOpenWeatherSettings,
  onOpenCalendar,
  calendarOpen = false,
  demoTripActive = false,
  onToggleDemoTrip,
  leftSlot,
}) => {
  useLang();
  const showClock = statusBarSettings?.showClock ?? false;
  const showSeconds = statusBarSettings?.showSeconds ?? false;
  const barStyle = statusBarSettings?.style ?? 'pill';
  const isPill = barStyle === 'pill';
  const showOnlyActive = statusBarSettings?.showOnlyActive ?? false;
  const iconSizeClass = isPill ? 'w-4.5 h-4.5' : 'w-3.5 h-3.5';
  const iconBtnSizeClass = isPill ? 'w-8 h-8' : 'w-7 h-7';
  const iconBtnHeightClass = isPill ? 'h-8 px-1.5' : 'h-7 px-1.5';
  const sysTextClass = isPill ? 'text-xs' : 'text-[11px]';
  const weatherTextClass = isPill ? 'text-xs' : 'text-xs';
  const obdTextClass = isPill ? 'text-xs' : 'text-xs';
  const clockTextClass = isPill ? 'text-sm sm:text-base' : 'text-sm sm:text-base';
  const satIconClass = isPill ? 'w-3.5 h-3.5' : 'w-3 h-3';
  const clock = useNow(showSeconds ? 1000 : 60_000);
  const timeFormat = statusBarSettings?.timeFormat ?? 'auto';
  const dateDisplay = statusBarSettings?.dateDisplay ?? 3;
  const showCityInWeather = statusBarSettings?.showCityInWeather ?? false;
  const openCalendarOnClockClick = statusBarSettings?.openCalendarOnClockClick ?? true;
  const canOpenCalendar = Boolean(onOpenCalendar) && openCalendarOnClockClick;
  const hiddenSet = new Set(statusBarSettings?.hiddenIcons ?? []);
  const iconOrder =
    statusBarSettings?.iconOrder && statusBarSettings.iconOrder.length > 0
      ? statusBarSettings.iconOrder
      : DEFAULT_STATUS_BAR_ICON_ORDER;

  const totalAlerts = warningsCount ?? obdAlertsCount + (canStatus.dtcCount ?? 0);

  const isSystemIconActive = (id: StatusBarIconId): boolean => {
    switch (id) {
      case 'bt':
        return hardware.bluetoothEnabled && !hardware.airplaneMode;
      case 'wifi':
        return network.online && hardware.wifiEnabled && !hardware.airplaneMode;
      case 'gsm':
        return hardware.airplaneMode || (network.online && hardware.gsmEnabled);
      case 'data':
        return network.online && !hardware.airplaneMode;
      case 'gps':
        return Boolean(gps?.available && hardware.gpsEnabled && !hardware.airplaneMode);
      case 'hotspot':
        return hardware.hotspotEnabled && !hardware.airplaneMode;
      case 'alerts':
        return totalAlerts > 0;
      default:
        return true;
    }
  };

  const visibleOrder = iconOrder.filter((id) => !hiddenSet.has(id));
  const obdVisibleIds = visibleOrder.filter((id) => OBD_ICON_IDS.has(id));
  const systemVisibleIds = visibleOrder.filter(
    (id) => !OBD_ICON_IDS.has(id) && (!showOnlyActive || isSystemIconActive(id)),
  );

  const timeLocale =
    timeFormat === '12'
      ? 'en-US'
      : timeFormat === '24'
        ? 'ru-RU'
        : resolveLocale(language);

  const timeStr = clock.toLocaleTimeString(timeLocale, {
    hour: '2-digit',
    minute: '2-digit',
    ...(showSeconds ? { second: '2-digit' } : {}),
    ...(timeFormat === '12' ? { hour12: true } : timeFormat === '24' ? { hour12: false } : {}),
  });

  const dateStr = formatDateByMode(now, dateDisplay, language);

  const netLabel = !network.online
    ? t('Офлайн')
    : network.effectiveType
      ? network.effectiveType.toUpperCase()
      : t('Сеть');

  const vals = obdState?.values ?? {};
  const tempSuffix = tempUnitLabel(tempUnit);

  const formatObdTemp = (cVal: number | null | undefined) => {
    if (typeof cVal !== 'number' || !Number.isFinite(cVal)) return `—${tempSuffix}`;
    return `${Math.round(convTemp(cVal, tempUnit))}${tempSuffix}`;
  };

  const levelColorClass = (lvl: 'ok' | 'warn' | 'bad') =>
    lvl === 'bad'
      ? 'text-red-500 font-semibold'
      : lvl === 'warn'
        ? 'text-amber-500 font-semibold'
        : '';

  const iconLevelClass = (lvl: 'ok' | 'warn' | 'bad') =>
    lvl === 'bad'
      ? 'text-red-500'
      : lvl === 'warn'
        ? 'text-amber-500'
        : 'text-zinc-500 dark:text-zinc-400';

  const renderObdMetric = (id: StatusBarIconId): React.ReactNode => {
    switch (id) {
      case 'fuel': {
        const v = vals.fuel ?? telemetry.fuelLevelPct ?? null;
        const lvl = evaluateObdMetricLevel('fuel', v, obdThresholds, obdAlertsEnabled);
        return (
          <span
            key={id}
            title={t('Уровень топлива')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <FuelSolid className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
            <span>{v !== null ? `${Math.round(v)}%` : '—%'}</span>
          </span>
        );
      }
      case 'coolant': {
        const v = vals.tmp ?? telemetry.coolantTempC ?? null;
        const lvl = evaluateObdMetricLevel('coolant', v, obdThresholds, obdAlertsEnabled);
        return (
          <span
            key={id}
            title={t('Температура ОЖ')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <Thermometer className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
            <span>{formatObdTemp(v)}</span>
          </span>
        );
      }
      case 'voltage': {
        const v = vals.volt ?? telemetry.voltage12v ?? null;
        const lvl = evaluateObdMetricLevel('voltage', v, obdThresholds, obdAlertsEnabled);
        return (
          <span
            key={id}
            title={t('Напряжение АКБ')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <CarBatteryIcon className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
            <span>{v !== null ? t('{} В', v.toFixed(1)) : t('— В')}</span>
          </span>
        );
      }
      case 'rpm': {
        const v = vals.rpm ?? telemetry.rpm ?? null;
        const lvl = evaluateObdMetricLevel('rpm', v, obdThresholds, obdAlertsEnabled);
        return (
          <span
            key={id}
            title={t('Обороты двигателя')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <Gauge className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
            <span>{v !== null ? t('{} об', Math.round(v)) : t('— об')}</span>
          </span>
        );
      }
      case 'speed': {
        const v = vals.spd ?? telemetry.speedKmh ?? null;
        const disp = convertSpeedValue(v, speedUnit, language);
        const unit = speedUnitLabel(speedUnit, language);
        return (
          <span key={id} title={t('Скорость (ЭБУ)')} className="inline-flex items-center gap-1">
            <Gauge className={`${iconSizeClass} text-zinc-500 dark:text-zinc-400 shrink-0`} />
            <span>{disp !== null ? `${disp} ${unit}` : `— ${unit}`}</span>
          </span>
        );
      }
      case 'oilTemp': {
        const v = vals.oil ?? null;
        const lvl = evaluateObdMetricLevel('oil', v, obdThresholds, obdAlertsEnabled);
        return (
          <span
            key={id}
            title={t('Температура масла')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <Droplets className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} fill="currentColor" />
            <span>{t('Масло {}', formatObdTemp(v))}</span>
          </span>
        );
      }
      case 'oilPress': {
        const v = vals.oilp ?? null;
        const rpm = vals.rpm ?? telemetry.rpm ?? null;
        const lvl: 'ok' | 'warn' | 'bad' =
          obdAlertsEnabled && v !== null && rpm !== null && rpm > 1200 && v < 1.15 ? 'bad' : 'ok';
        return (
          <span
            key={id}
            title={t('Давление масла')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <Activity className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
            <span>{v !== null ? t('{} бар', v.toFixed(1)) : t('— бар')}</span>
          </span>
        );
      }
      case 'cons': {
        const v = vals.cons ?? null;
        return (
          <span key={id} title={t('Мгновенный расход')} className="inline-flex items-center gap-1">
            <Flame className={`${iconSizeClass} text-zinc-500 dark:text-zinc-400 shrink-0`} fill="currentColor" />
            <span>{v !== null ? t('{} л', v.toFixed(1)) : t('— л')}</span>
          </span>
        );
      }
      case 'load': {
        const v = vals.load ?? null;
        const lvl = evaluateObdMetricLevel('load', v, obdThresholds, obdAlertsEnabled);
        return (
          <span
            key={id}
            title={t('Нагрузка двигателя')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <Cpu className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
            <span>{v !== null ? `${Math.round(v)}%` : '—%'}</span>
          </span>
        );
      }
      case 'iat': {
        const v = vals.iat ?? null;
        const lvl = evaluateObdMetricLevel('iat', v, obdThresholds, obdAlertsEnabled);
        return (
          <span
            key={id}
            title={t('Температура впуска')}
            className={`inline-flex items-center gap-1 ${levelColorClass(lvl)}`}
          >
            <Wind className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
            <span>{t('Впуск {}', formatObdTemp(v))}</span>
          </span>
        );
      }
      case 'outTemp': {
        const v = vals.out ?? telemetry.outsideTempC ?? null;
        return (
          <span key={id} title={t('За бортом (ЭБУ)')} className="inline-flex items-center gap-1">
            <ThermometerSnowflake className={`${iconSizeClass} text-zinc-500 dark:text-zinc-400 shrink-0`} />
            <span>{formatObdTemp(v)}</span>
          </span>
        );
      }
      default:
        return null;
    }
  };

  const pillHoverClass = isPill
    ? 'rounded-full hover:bg-black/5 dark:hover:bg-white/10'
    : 'rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-700';

  const renderMaintenanceBadge = () => {
    const odo = telemetry.odometerKm ?? maintenanceSettings?.currentOdoKm ?? 0;
    const oilLeft = maintenanceSettings
      ? maintenanceSettings.oilIntervalKm - Math.max(0, odo - maintenanceSettings.oilLastOdoKm)
      : null;
    const serviceLeft = maintenanceSettings
      ? maintenanceSettings.serviceIntervalKm - Math.max(0, odo - maintenanceSettings.serviceLastOdoKm)
      : null;
    const minLeft =
      oilLeft !== null && serviceLeft !== null
        ? Math.min(oilLeft, serviceLeft)
        : oilLeft ?? serviceLeft;
    const warn = minLeft !== null && minLeft <= 500;
    return (
      <button
        key="maint"
        type="button"
        onClick={onOpenMaintenance}
        title={t('Статус обслуживания')}
        className={`${iconBtnHeightClass} inline-flex items-center gap-1.5 ${sysTextClass} font-mono-tabular ${pillHoverClass} car-transition cursor-pointer ${
          warn
            ? 'text-[var(--accent-color)] font-semibold'
            : 'text-zinc-600 dark:text-zinc-400'
        }`}
      >
        <Wrench className={`${iconSizeClass} shrink-0`} fill="currentColor" />
        <span className="hidden md:inline">
          {minLeft !== null
            ? minLeft <= 0
              ? t('ТО просрочено')
              : t('ТО {}', formatDistanceValue(minLeft, distanceUnit, speedUnit, language))
            : t('ТО')}
        </span>
      </button>
    );
  };

  const renderSystemItem = (id: StatusBarIconId): React.ReactNode => {
    switch (id) {
      case 'weather': {
        const tempVal =
          weather && Number.isFinite(weather.temperatureC)
            ? tempUnit === 'f'
              ? `${Math.round((weather.temperatureC * 9) / 5 + 32)}°F`
              : `${weather.temperatureC > 0 ? '+' : ''}${Math.round(weather.temperatureC)}°C`
            : '—°';
        const cityLabel = savedCityName || weather?.locationLabel || '';
        return (
          <button
            key={id}
            type="button"
            onClick={onOpenWeatherSettings}
            title={cityLabel ? `${cityLabel}: ${tempVal}` : t('Погода')}
            className={`${iconBtnHeightClass} inline-flex items-center gap-1.5 ${weatherTextClass} font-mono-tabular text-zinc-700 dark:text-zinc-300 ${pillHoverClass} car-transition cursor-pointer`}
          >
            <CloudSun className={`${iconSizeClass} text-zinc-500 dark:text-zinc-400 shrink-0`} />
            <span>{tempVal}</span>
            {showCityInWeather && cityLabel && (
              <span className={`font-sans ${sysTextClass} text-zinc-500 dark:text-zinc-400 max-w-[90px] sm:max-w-[120px] truncate`}>
                {cityLabel}
              </span>
            )}
          </button>
        );
      }
      case 'maint':
        return renderMaintenanceBadge();
      case 'alerts':
        return (
          <button
            key={id}
            type="button"
            onClick={onOpenWarnings ?? onOpenTelemetry}
            title={totalAlerts > 0 ? t('Предупреждения: {}', totalAlerts) : t('Предупреждения')}
            aria-label={t('Предупреждения')}
            className={`${iconBtnHeightClass} inline-flex items-center gap-1 ${sysTextClass} font-mono-tabular ${pillHoverClass} car-transition cursor-pointer ${
              totalAlerts > 0
                ? 'text-[var(--accent-color)] font-bold'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Bell className={`${iconSizeClass} shrink-0`} fill="currentColor" />
            {totalAlerts > 0 && <span>{totalAlerts}</span>}
          </button>
        );
      case 'data':
        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpenConnections('wifi')}
            title={t('Передача данных')}
            className={`${iconBtnHeightClass} inline-flex items-center gap-1 ${sysTextClass} font-mono-tabular text-zinc-600 dark:text-zinc-400 ${pillHoverClass} car-transition cursor-pointer`}
          >
            <ArrowUpDown
              className={`${iconSizeClass} shrink-0 ${
                network.online && !hardware.airplaneMode
                  ? 'text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            />
            <span className="hidden lg:inline">
              {network.online && !hardware.airplaneMode
                ? network.downlinkMbps
                  ? t('{} Мб', network.downlinkMbps)
                  : t('Онлайн')
                : t('Нет сети')}
            </span>
          </button>
        );
      case 'gsm':
        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpenConnections('wifi')}
            title={hardware.airplaneMode ? t('Режим полёта') : t('Сеть: {}', netLabel)}
            className={`${iconBtnHeightClass} inline-flex items-center gap-1.5 ${weatherTextClass} font-mono-tabular text-zinc-700 dark:text-zinc-300 ${pillHoverClass} car-transition cursor-pointer`}
          >
            {hardware.airplaneMode ? (
              <Plane className={`${iconSizeClass} text-[var(--accent-color)]`} fill="currentColor" />
            ) : (
              <>
                <Signal
                  className={`${iconSizeClass} ${
                    network.online && hardware.gsmEnabled
                      ? 'text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                />
                <span className={`hidden md:inline ${sysTextClass}`}>{netLabel}</span>
              </>
            )}
          </button>
        );
      case 'wifi':
        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpenConnections('wifi')}
            title="Wi-Fi"
            aria-label="Wi-Fi"
            className={`${iconBtnSizeClass} inline-flex items-center justify-center ${pillHoverClass} car-transition cursor-pointer`}
          >
            {network.online && hardware.wifiEnabled && !hardware.airplaneMode ? (
              <Wifi className={`${iconSizeClass} text-zinc-900 dark:text-zinc-100`} />
            ) : (
              <WifiOff className={`${iconSizeClass} text-zinc-500 dark:text-zinc-400`} />
            )}
          </button>
        );
      case 'bt':
        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpenConnections('bluetooth')}
            title="Bluetooth"
            aria-label="Bluetooth"
            className={`${iconBtnSizeClass} inline-flex items-center justify-center ${pillHoverClass} car-transition cursor-pointer`}
          >
            <Bluetooth
              className={`${iconSizeClass} ${
                hardware.bluetoothEnabled && !hardware.airplaneMode
                  ? 'text-[var(--accent-color)]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            />
          </button>
        );
      case 'gps': {
        const gpsActive = Boolean(gps?.available && hardware.gpsEnabled && !hardware.airplaneMode);
        const hasSatellites = typeof gps?.satellites === 'number' && Number.isFinite(gps.satellites);
        const hasAccuracy = typeof gps?.accuracyM === 'number' && Number.isFinite(gps.accuracyM);
        const satsCount = hasSatellites ? Math.max(0, Math.round(gps!.satellites!)) : null;
        const accMeters = hasAccuracy ? Math.round(gps!.accuracyM!) : null;
        const satsLabel = satsCount !== null ? `${satsCount}` : '—';
        const accLabel = accMeters !== null ? t('±{}м', accMeters) : t('—м');
        const weakSignal = gpsActive && accMeters !== null && accMeters > 15;
        const naLabel = t('н/д');
        const gpsTitle = hardware.airplaneMode
          ? t('GPS: Режим полёта')
          : !hardware.gpsEnabled
            ? t('GPS отключён')
            : gpsActive
              ? t(
                  'GPS активен · Спутники: {} · Точность: {}',
                  satsCount ?? naLabel,
                  accMeters !== null ? t('±{} м', accMeters) : naLabel,
                )
              : gps?.error || t('GPS ожидание сигнала');

        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpenConnections('vehicle')}
            title={gpsTitle}
            className={`${iconBtnHeightClass} inline-flex items-center gap-1 ${sysTextClass} font-mono-tabular ${pillHoverClass} car-transition cursor-pointer`}
          >
            <MapPinSolid
              className={`${iconSizeClass} shrink-0 ${
                gpsActive
                  ? weakSignal
                    ? 'text-amber-500'
                    : 'text-emerald-600 dark:text-emerald-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            />
            <span className="hidden lg:inline text-zinc-600 dark:text-zinc-400">GPS</span>
            {hardware.gpsEnabled && !hardware.airplaneMode && (
              <span
                className={`hidden sm:inline-flex items-center gap-1 ${
                  gpsActive
                    ? weakSignal
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-zinc-700 dark:text-zinc-300'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <span className="inline-flex items-center gap-0.5">
                  <Satellite className={`${satIconClass} opacity-80 shrink-0`} />
                  <span>{satsLabel}</span>
                </span>
                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
                  ·
                </span>
                <span>{accLabel}</span>
              </span>
            )}
          </button>
        );
      }
      case 'hotspot':
        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpenConnections('wifi')}
            title={t('Точка доступа')}
            aria-label={t('Точка доступа')}
            className={`${iconBtnSizeClass} inline-flex items-center justify-center ${pillHoverClass} car-transition cursor-pointer`}
          >
            <Radio
              className={`${iconSizeClass} ${
                hardware.hotspotEnabled && !hardware.airplaneMode
                  ? 'text-[var(--accent-color)]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            />
          </button>
        );
      case 'theme':
        return (
          <button
            key={id}
            type="button"
            onClick={onQuickToggleNight}
            title={isDark ? t('Переключить на дневной режим') : t('Переключить на ночной режим')}
            aria-label={t('Переключить тему День / Ночь')}
            className={`${iconBtnSizeClass} flex items-center justify-center text-zinc-700 dark:text-zinc-300 ${pillHoverClass} car-transition cursor-pointer`}
          >
            {isDark ? (
              <Moon
                className={`${iconSizeClass} text-[var(--accent-color)]`}
                fill="currentColor"
                stroke="currentColor"
                strokeWidth={0.5}
              />
            ) : (
              <Sun
                className={iconSizeClass}
                fill="currentColor"
                stroke="currentColor"
                strokeWidth={2}
              />
            )}
          </button>
        );
      default:
        return null;
    }
  };

  const hasDateOrClock = Boolean(dateStr) || showClock;
  const hasObdMetrics = obdVisibleIds.length > 0;
  const hasSystemContent = systemVisibleIds.length > 0 || hasDateOrClock || Boolean(demoTripActive);

  const obdNode = hasObdMetrics ? (
    <button
      type="button"
      onClick={onOpenTelemetry}
      disabled={!onOpenTelemetry}
      className={`${isPill ? '' : 'flex-1'} min-w-0 flex items-center ${isPill ? 'gap-2.5' : 'gap-2'} ${obdTextClass} text-zinc-600 dark:text-zinc-400 font-mono-tabular whitespace-nowrap overflow-x-auto no-scrollbar text-left ${
        onOpenTelemetry ? 'cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-200' : ''
      }`}
    >
      {obdVisibleIds.map((id, idx) => (
        <React.Fragment key={id}>
          {idx > 0 && (
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600 shrink-0">
              ·
            </span>
          )}
          <span className="shrink-0">{renderObdMetric(id)}</span>
        </React.Fragment>
      ))}
    </button>
  ) : null;

  const systemNode = hasSystemContent ? (
    <div
      className={`flex items-center shrink-0 ${
        isPill ? 'gap-1 sm:gap-1.5' : 'gap-0.5 sm:gap-1'
      }`}
    >
      {demoTripActive && (
        <button
          type="button"
          onClick={onToggleDemoTrip}
          title={t('Демо-поездка активна · Нажмите, чтобы остановить')}
          aria-label={t('Остановить демо-поездку')}
          className={`${isPill ? 'h-7 px-2.5 rounded-full' : 'h-6 px-2 rounded-lg'} inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase cursor-pointer car-transition shrink-0`}
          style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" aria-hidden="true" />
          <span>DEMO</span>
        </button>
      )}
      {systemVisibleIds.map((id) => renderSystemItem(id))}

      {hasDateOrClock && (
        <button
          type="button"
          onClick={canOpenCalendar ? onOpenCalendar : undefined}
          disabled={!canOpenCalendar}
          aria-label={canOpenCalendar ? t('Открыть календарь') : undefined}
          aria-expanded={canOpenCalendar ? calendarOpen : undefined}
          title={canOpenCalendar ? t('Календарь') : undefined}
          className={`${isPill ? 'h-8' : 'h-7'} flex items-center gap-2 whitespace-nowrap car-transition ${
            systemVisibleIds.length > 0 || Boolean(demoTripActive)
              ? isPill
                ? 'pl-3 pr-2 ml-0.5 border-l border-zinc-900/10 dark:border-white/15 rounded-r-full'
                : 'pl-2 pr-1.5 ml-0.5 border-l border-zinc-200 dark:border-zinc-700 rounded-r-lg'
              : isPill
                ? 'px-2.5 rounded-full'
                : 'px-1.5 rounded-lg'
          } ${
            canOpenCalendar && calendarOpen
              ? isPill
                ? 'bg-black/5 dark:bg-white/10 cursor-pointer'
                : 'bg-zinc-100 dark:bg-zinc-700 cursor-pointer'
              : canOpenCalendar
                ? isPill
                  ? 'hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer'
                : 'cursor-default'
          }`}
        >
          {dateStr && (
            <span className={`${sysTextClass} sm:text-xs font-normal text-zinc-600 dark:text-zinc-400`}>
              {dateStr}
            </span>
          )}
          {showClock && (
            <span className={`font-mono-tabular ${clockTextClass} font-bold text-zinc-900 dark:text-zinc-100`}>
              {timeStr}
            </span>
          )}
        </button>
      )}
    </div>
  ) : null;

  if (isPill) {
    const hasLeftSlot = Boolean(leftSlot);
    const hasLeftContent = hasLeftSlot || hasObdMetrics;
    if (!hasLeftContent && !hasSystemContent) {
      return null;
    }
    return (
      <header
        data-status-bar-style="pill"
        className={`relative z-20 shrink-0 px-[8px] pt-[8px] pb-0 flex items-center gap-2 select-none ${
          hasLeftContent && hasSystemContent
            ? 'justify-between'
            : hasLeftContent
              ? 'justify-start'
              : 'justify-end'
        }`}
      >
        {hasLeftSlot ? (
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {leftSlot}
            {hasObdMetrics && (
              <div
                data-pill-group="obd"
                className="md-topbar-pill h-[40px] px-3.5 rounded-full flex items-center shrink-0 max-w-full overflow-hidden"
              >
                {obdNode}
              </div>
            )}
          </div>
        ) : (
          hasObdMetrics && (
            <div
              data-pill-group="obd"
              className="md-topbar-pill h-[40px] px-3.5 rounded-full flex items-center min-w-0 max-w-full overflow-hidden"
            >
              {obdNode}
            </div>
          )
        )}

        {hasSystemContent && (
          <div
            data-pill-group="system"
            className="md-topbar-pill h-[40px] px-2.5 rounded-full flex items-center shrink-0 max-w-full overflow-x-auto no-scrollbar"
          >
            {systemNode}
          </div>
        )}
      </header>
    );
  }

  return (
    <header
      data-status-bar-style="classic"
      className="h-10 shrink-0 px-3 flex items-center justify-between gap-2 md-topbar select-none z-20"
    >
      {obdNode ?? <div className="flex-1 min-w-0" />}
      {systemNode}
    </header>
  );
});
