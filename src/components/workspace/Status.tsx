import React from 'react';
import { useNow } from '../../hooks/useNow';
import {
  Activity,
  ArrowUpDown,
  Bell,
  Plane,
  Satellite,
  Signal,
  Thermometer,
  ThermometerSnowflake,
  Wind,
} from 'lucide-react';
import {
  BluetoothSolid,
  CloudSunSolid,
  CpuSolid,
  DropletSolid,
  FlameSolid,
  FuelSolid,
  GaugeSolid,
  MoonSolid,
  RadioSolid,
  SunSolid,
  WifiSolid,
  WrenchSolid,
} from '../icons/SolidIcons';
import { DEFAULT_OBD_THRESHOLDS, DEFAULT_STATUS_BAR_ICON_ORDER } from '../../data/defaults';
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

import { convTemp, evaluateObdMetricLevel, tempUnitLabel } from '../../utils/obdDiagnostics';
import { getAppLocale, t } from '../../utils/i18n';
import { convertSpeedValue, formatDistanceValue, speedUnitLabel } from '../../utils/units';
import type { DateDisplayMode, LanguageCode, StatusBarIconId } from '../../types/launcher';
import { Time, type Props } from './Widgets';

function LiveClock({ p }: Props) {
  const now = useNow(1000);
  return <Time p={{ ...p, now }} small seconds />;
}
export function Status({ p, warnings = 0 }: Props & { warnings?: number }) {
  const ctx = p.workspace!;
  const cfg = ctx.bar;
  if (!ctx.status || !cfg || cfg.enabled === false) return null;
  const { telemetry, obdState, maintenanceSettings, language, now, tempUnit = 'c', gps } = p;
  const { speedUnit, distanceUnit } = p.vehicleSettings;
  const { network } = ctx,
    hw = p.hardwareModules,
    flight = !!hw?.airplaneMode;
  const obdThresholds = p.safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;
  const obdAlertsEnabled = p.safetySettings?.obdAlertsEnabled ?? true;
  const iconSizeClass = 'shrink-0';
  const active: Partial<Record<StatusBarIconId, boolean>> = {
    wifi: !flight && (ctx.wifi ?? (network.connectionType === 'wifi' && network.online)),
    bt: !flight && !!hw?.bluetoothEnabled,
    gsm: flight || (network.online && !!hw?.gsmEnabled && network.connectionType !== 'wifi'),
    data: network.online && !flight,
    gps: !!gps?.available && hw?.gpsEnabled !== false,
    hotspot: !flight && !!hw?.hotspotEnabled,
    alerts: warnings > 0,
    weather: !!p.weather,
  };
  const date = formatDateByMode(now, cfg.dateDisplay, language);
  const vals = obdState?.values ?? {};
  const tempSuffix = tempUnitLabel(tempUnit);

  const formatObdTemp = (cVal: number | null | undefined) => {
    if (typeof cVal !== 'number' || !Number.isFinite(cVal)) return `—${tempSuffix}`;
    return `${Math.round(convTemp(cVal, tempUnit))}${tempSuffix}`;
  };

  const levelColorClass = (lvl: 'ok' | 'warn' | 'bad') =>
    lvl === 'bad' ? 'text-red-500 font-semibold' : lvl === 'warn' ? 'text-amber-500 font-semibold' : '';

  const iconLevelClass = (lvl: 'ok' | 'warn' | 'bad') =>
    lvl === 'bad' ? 'text-red-500' : lvl === 'warn' ? 'text-amber-500' : 'text-zinc-500 dark:text-zinc-400';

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
            <GaugeSolid className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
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
            <GaugeSolid className={`${iconSizeClass} text-zinc-500 dark:text-zinc-400 shrink-0`} />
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
            <DropletSolid className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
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
            <FlameSolid className={`${iconSizeClass} text-zinc-500 dark:text-zinc-400 shrink-0`} />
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
            <CpuSolid className={`${iconSizeClass} shrink-0 ${iconLevelClass(lvl)}`} />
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
  const renderMaintenanceBadge = () => {
    const odo = telemetry.odometerKm ?? maintenanceSettings?.currentOdoKm ?? 0;
    const oilLeft = maintenanceSettings
      ? maintenanceSettings.oilIntervalKm - Math.max(0, odo - maintenanceSettings.oilLastOdoKm)
      : null;
    const serviceLeft = maintenanceSettings
      ? maintenanceSettings.serviceIntervalKm - Math.max(0, odo - maintenanceSettings.serviceLastOdoKm)
      : null;
    const minLeft =
      oilLeft !== null && serviceLeft !== null ? Math.min(oilLeft, serviceLeft) : (oilLeft ?? serviceLeft);
    const warn = minLeft !== null && minLeft <= 500;

    return (
      <button
        key="maint"
        data-icon="maint"
        aria-label={t('Статус обслуживания')}
        onClick={p.onOpenMaintenance}
        style={{ color: warn ? 'var(--hot)' : undefined }}
      >
        <WrenchSolid />
        {minLeft == null
          ? t('ТО')
          : minLeft <= 0
            ? t('ТО просрочено')
            : t('ТО {}', formatDistanceValue(minLeft, distanceUnit, speedUnit, language))}
      </button>
    );
  };
  const hidden = new Set(cfg.hiddenIcons);
  const icons = (cfg.iconOrder ?? DEFAULT_STATUS_BAR_ICON_ORDER).map((id) => {
    if (hidden.has(id) || (cfg.showOnlyActive && active[id] === false)) return null;
    if (OBD_ICON_IDS.has(id))
      return (
        <button key={id} data-icon={id} onClick={p.onOpenVehicleView}>
          {renderObdMetric(id)}
        </button>
      );
    if (id === 'maint') return renderMaintenanceBadge();
    if (id === 'theme')
      return (
        <button key={id} data-icon={id} aria-label={t('Тема')} onClick={p.onToggleTheme}>
          {p.isDark ? <MoonSolid /> : <SunSolid />}
        </button>
      );
    if (id === 'weather')
      return (
        <button key={id} data-icon={id} onClick={p.onOpenFullWeather ?? p.onOpenWeatherSettings}>
          <CloudSunSolid />
          {cfg.showCityInWeather && (
            <span className="truncate max-w-32">{p.weather?.locationLabel || ctx.city}</span>
          )}
          {formatObdTemp(p.weather?.temperatureC)}
        </button>
      );
    if (id === 'alerts')
      return (
        <button key={id} data-icon={id} onClick={p.onOpenWarnings}>
          <Bell />
          {warnings}
        </button>
      );
    const net = network.online ? (network.effectiveType || '').toUpperCase() : '—';
    const icon =
      id === 'wifi' ? (
        <WifiSolid />
      ) : id === 'bt' ? (
        <BluetoothSolid />
      ) : id === 'gps' ? (
        <Satellite />
      ) : id === 'hotspot' ? (
        <RadioSolid />
      ) : id === 'data' ? (
        <ArrowUpDown />
      ) : flight ? (
        <Plane />
      ) : (
        <Signal />
      );
    return (
      <button
        key={id}
        data-icon={id}
        aria-label={
          id === 'wifi'
            ? t('Подключения')
            : id === 'bt'
              ? 'Bluetooth'
              : id === 'gsm'
                ? t('Сеть')
                : id === 'gps'
                  ? 'GPS'
                  : id === 'hotspot'
                    ? t('Точка доступа')
                    : t('Данные')
        }
        onClick={p.onOpenConnectivity}
        style={{ opacity: active[id] === false ? 0.4 : 1 }}
      >
        {icon}
        {id === 'gsm' && !flight && <small>{net}</small>}
        {id === 'data' && net}
      </button>
    );
  });
  const time =
    cfg.showClock || date ? (
      <>
        {cfg.showClock && (cfg.showSeconds ? <LiveClock p={p} /> : <Time p={p} small />)}
        {date}
      </>
    ) : null;
  if (!time && !icons.some(Boolean)) return null;
  return (
    <div className="ws-status" data-style={cfg.style} data-gesture-ignore="true">
      {time &&
        (cfg.openCalendarOnClockClick && p.onOpenCalendar ? (
          <button aria-label={t('Календарь')} onClick={p.onOpenCalendar}>
            {time}
          </button>
        ) : (
          <span className="inline-flex gap-2">{time}</span>
        ))}
      {icons}
    </div>
  );
}
