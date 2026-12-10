import React from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Compass,
  Droplets,
  MapPin,
  Moon,
  RefreshCw,
  Sun,
  Wind,
} from 'lucide-react';
import type { WeatherData } from '../../hooks/useWeather';
import { describeWmoCode } from '../../hooks/useWeather';
import type { GpsReading, TempUnit, WidgetSize } from '../../types/launcher';
import { getAppLocale, t, useLang } from '../../utils/i18n';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { WidgetSizeButton } from './WidgetSizeButton';
import { useNow } from '../../hooks/useNow';

interface ClockWeatherWidgetProps {
  size: WidgetSize;
  now: Date;
  gps: GpsReading;
  showMapTile: boolean;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  tempUnit?: TempUnit;
  onRefreshWeather: () => void;
  onCycleSize: () => void;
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

function formatTemp(tempC: number, tempUnit: TempUnit, withUnit = true): string {
  const val = Math.round(convTemp(tempC, tempUnit));
  const prefix = val > 0 ? `+${val}` : `${val}`;
  return withUnit ? `${prefix}${tempUnitLabel(tempUnit)}` : `${prefix}°`;
}

export const ClockWeatherWidget: React.FC<ClockWeatherWidgetProps> = ({
  size,
  now,
  gps,
  showMapTile,
  weather,
  weatherLoading,
  weatherError,
  tempUnit = 'c',
  onRefreshWeather,
  onCycleSize,
}) => {
  useLang();
  const emptyTempWithUnit = `—${tempUnitLabel(tempUnit)}`;
  const clock = useNow(1000);
  const timeStr = `${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}`;
  const secStr = String(clock.getSeconds()).padStart(2, '0');
  const dateStr = now.toLocaleDateString(getAppLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });

  const headingPart = gps.headingDeg !== null ? t('Курс {}°', gps.headingDeg) : null;
  const gpsSummary =
    gps.available && gps.latitude !== null && gps.longitude !== null
      ? `${headingPart ? `${headingPart} · ` : ''}${gps.latitude.toFixed(3)}, ${gps.longitude.toFixed(3)}`
      : gps.error || t('GPS неактивен');

  const hourlySlots = weather?.hourly3h.length
    ? weather.hourly3h
    : [
        { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
        { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
        { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
      ];

  const dailySlots = weather?.daily5d.length
    ? weather.daily5d
    : Array.from({ length: 5 }, (_, i) => ({
        dayLabel: t('День {}', i + 1),
        weatherCode: undefined,
        tempMaxC: null,
        tempMinC: null,
      }));

  return (
    <section
      className={`bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl flex flex-col justify-between gap-1 h-full min-h-0 relative ${
        size === 'full'
          ? 'p-4 sm:p-5 overflow-y-auto car-scroll'
          : size === 'compact'
            ? 'p-2.5 overflow-hidden'
            : 'p-3 overflow-hidden'
      }`}
    >
      {/* Top Row: Clock (compact/column) + Size Button */}
      <div className={`flex items-start gap-2 shrink-0 ${size === 'full' ? 'justify-end' : 'justify-between'}`}>
        {size !== 'full' && (
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-mono-tabular font-bold leading-none tracking-tight text-zinc-900 dark:text-zinc-100 ${
                  size === 'column' ? 'text-4xl' : 'text-2xl sm:text-[26px]'
                }`}
              >
                {timeStr}
              </span>
              <span
                className={`font-mono-tabular font-semibold leading-none ${
                  size === 'column' ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                }`}
                style={{ color: 'var(--accent-color)' }}
              >
                :{secStr}
              </span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 capitalize truncate mt-0.5 leading-tight">
              {dateStr}
            </p>
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>
      </div>

      {/* COMPACT (1/6): Clock top, Unboxed large temperature & condition bottom */}
      {size === 'compact' && (
        <div className="flex-1 min-h-0 flex flex-col justify-end gap-1">
          <div className="flex items-end justify-between gap-2 min-w-0">
            <div className="min-w-0 flex items-center gap-2.5">
              <span className="text-[var(--accent-color)] shrink-0">
                {renderWeatherIcon(weather?.weatherCode, weather?.isDay ?? true, 'w-9 h-9 sm:w-10 sm:h-10')}
              </span>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono-tabular text-2xl sm:text-[26px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100 leading-none">
                    {weather ? formatTemp(weather.temperatureC, tempUnit) : emptyTempWithUnit}
                  </span>
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 truncate">
                    {weather
                      ? describeWmoCode(weather.weatherCode)
                      : weatherLoading
                        ? t('Обновление...')
                        : weatherError || t('Нет данных')}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[11px] text-zinc-600 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {weather ? weather.locationLabel : t('Город задается в настройках')}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefreshWeather}
              title={t('Обновить погоду')}
              aria-label={t('Обновить погоду')}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 car-transition cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {showMapTile && (
            <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 pt-1.5 border-t border-zinc-100 dark:border-zinc-700/80">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Compass className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span className="truncate">{gpsSummary}</span>
              </span>
            </div>
          )}
        </div>
      )}

      {/* COLUMN (1/3): Unboxed large hero temperature + compact 3h forecast strip + Wind/Humidity & GPS */}
      {size === 'column' && (
        <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 pt-1">
          {/* Unboxed Large Hero Weather */}
          <div className="flex-1 min-h-0 flex flex-col justify-center gap-2 px-0.5">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-[var(--accent-color)] shrink-0">
                  {renderWeatherIcon(weather?.weatherCode, weather?.isDay ?? true, 'w-8 h-8')}
                </span>
                <span className="font-mono-tabular text-4xl sm:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 leading-none">
                  {weather ? formatTemp(weather.temperatureC, tempUnit) : emptyTempWithUnit}
                </span>
              </div>

              <button
                type="button"
                onClick={onRefreshWeather}
                title={t('Обновить погоду')}
                aria-label={t('Обновить погоду')}
                className="w-8 h-8 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 car-transition cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">
                {weather
                  ? describeWmoCode(weather.weatherCode)
                  : weatherLoading
                    ? t('Обновление...')
                    : weatherError || t('Нет данных')}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 truncate">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {weather ? weather.locationLabel : t('Город в настройках')}
                </span>
                {weather && (
                  <span className="font-mono-tabular shrink-0">
                    · {t('Ощущ. {}', formatTemp(weather.apparentTempC, tempUnit, false))}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Compact 3-Hour Forecast Strip */}
          <div className="shrink-0 grid grid-cols-3 gap-1.5">
            {hourlySlots.map((h, idx) => (
              <div
                key={`${h.timeLabel}-${idx}`}
                className="bg-zinc-50 dark:bg-[#333742] rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-1 min-w-0"
              >
                <span className="font-mono-tabular text-[11px] text-zinc-600 dark:text-zinc-400">
                  {h.timeLabel}
                </span>
                <span className="text-[var(--accent-color)]">
                  {renderWeatherIcon(h.weatherCode, h.isDay, 'w-4 h-4')}
                </span>
                <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {h.temperatureC !== null ? formatTemp(h.temperatureC, tempUnit, false) : '—°'}
                </span>
              </div>
            ))}
          </div>

          {/* Wind / Humidity + GPS */}
          <div className="space-y-1.5 shrink-0">
            <div className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-2 grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Wind className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-tight">{t('Ветер')}</div>
                  <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {weather ? t('{} км/ч', weather.windKmh) : '—'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <Droplets className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-tight">{t('Влажность')}</div>
                  <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {weather ? `${weather.humidityPct}%` : '—'}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-zinc-50 dark:bg-[#333742] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Compass className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span className="text-[11px] font-normal text-zinc-600 dark:text-zinc-400 truncate">
                  {gpsSummary}
                </span>
              </div>
              {gps.accuracyM !== null && (
                <span className="font-mono-tabular text-[11px] text-zinc-600 dark:text-zinc-400 shrink-0">
                  {t('±{} м', gps.accuracyM)}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FULL (6/6): Top-Left Clock | Top-Right Unboxed Large Weather & 3h Hourly, Bottom 5-Day Forecast */}
      {size === 'full' && (
        <div className="flex-1 min-h-0 flex flex-col justify-between gap-4">
          {/* Top Half: Left = Clock | Right = Weather */}
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[0.9fr_1.3fr] gap-4 items-center">
            {/* Left: Clock */}
            <div className="h-full flex flex-col items-center justify-center text-center p-2 gap-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono-tabular text-5xl sm:text-6xl xl:text-7xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                  {timeStr}
                </span>
                <span
                  className="font-mono-tabular text-2xl sm:text-3xl xl:text-4xl font-semibold"
                  style={{ color: 'var(--accent-color)' }}
                >
                  :{secStr}
                </span>
              </div>
              <div className="text-sm font-normal text-zinc-600 dark:text-zinc-400 capitalize">
                {dateStr}
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 pt-1">
                <Compass className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span className="truncate">{gpsSummary}</span>
              </div>
            </div>

            {/* Right: Unboxed Large Weather + 3-Hour Hourly Forecast */}
            <div className="h-full flex flex-col justify-center gap-3 min-w-0">
              <div className="px-1 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="text-[var(--accent-color)] shrink-0">
                    {renderWeatherIcon(weather?.weatherCode, weather?.isDay ?? true, 'w-10 h-10')}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <span className="font-mono-tabular text-4xl sm:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 leading-none">
                        {weather ? formatTemp(weather.temperatureC, tempUnit) : emptyTempWithUnit}
                      </span>
                      <span className="text-sm sm:text-base font-normal text-zinc-700 dark:text-zinc-300 truncate">
                        {weather
                          ? describeWmoCode(weather.weatherCode)
                          : weatherLoading
                            ? t('Обновление...')
                            : weatherError || t('Нет данных')}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-2 truncate mt-1">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        {weather ? weather.locationLabel : t('Город в настройках')}
                      </span>
                      {weather && (
                        <span className="font-mono-tabular shrink-0">
                          · {t('Ощущ. {}', formatTemp(weather.apparentTempC, tempUnit, false))}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-3 font-mono-tabular text-xs text-zinc-600 dark:text-zinc-300">
                    <span className="inline-flex items-center gap-1">
                      <Wind className="w-4 h-4 text-[var(--accent-color)]" />
                      {weather ? t('{} км/ч', weather.windKmh) : '—'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Droplets className="w-4 h-4 text-[var(--accent-color)]" />
                      {weather ? `${weather.humidityPct}%` : '—'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onRefreshWeather}
                    title={t('Обновить погоду')}
                    aria-label={t('Обновить погоду')}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 car-transition cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-4 h-4 ${weatherLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {hourlySlots.map((h, idx) => (
                  <div
                    key={`${h.timeLabel}-${idx}`}
                    className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-3 flex items-center justify-between gap-2 min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="font-mono-tabular text-xs text-zinc-600 dark:text-zinc-400">
                        {h.timeLabel}
                      </div>
                      <div className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100">
                        {h.temperatureC !== null ? formatTemp(h.temperatureC, tempUnit, false) : '—°'}
                      </div>
                    </div>
                    <span className="text-[var(--accent-color)] shrink-0">
                      {renderWeatherIcon(h.weatherCode, h.isDay, 'w-5 h-5')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Half: Full-Width 5-Day Forecast */}
          <div className="space-y-2 pt-3 border-t border-zinc-100 dark:border-zinc-700 shrink-0">
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
              {t('Прогноз на 5 дней')}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {dailySlots.map((d, idx) => (
                <div
                  key={`${d.dayLabel}-${idx}`}
                  className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200 truncate">
                      {d.dayLabel}
                    </span>
                    <span className="text-[var(--accent-color)] shrink-0">
                      {renderWeatherIcon(d.weatherCode, true, 'w-4 h-4')}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                    {d.weatherCode !== undefined ? describeWmoCode(d.weatherCode) : t('Нет данных')}
                  </div>
                  <div className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {d.tempMaxC !== null && d.tempMinC !== null
                      ? `${formatTemp(d.tempMaxC, tempUnit, false)} / ${formatTemp(d.tempMinC, tempUnit, false)}`
                      : '—° / —°'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
