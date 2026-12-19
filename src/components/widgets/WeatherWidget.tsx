import React from 'react';
import { Droplets, MapPin, RefreshCw, Wind } from 'lucide-react';
import type { WeatherData } from '../../hooks/useWeather';
import { describeWmoCode } from '../../hooks/useWeather';
import type { GpsReading, HomeWidgetStyle, TempUnit, WidgetSize } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { tempUnitLabel } from '../../utils/obdDiagnostics';
import { formatSignedTemp } from '../../utils/weatherInsights';
import { WeatherView } from '../views/WeatherView';
import { renderWeatherGlyph } from '../weather/WeatherIcon';
import { WidgetSizeButton } from './WidgetSizeButton';

interface WeatherWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  now: Date;
  gps: GpsReading;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  tempUnit?: TempUnit;
  onRefreshWeather: () => void;
  onOpenFullWeather?: () => void;
  onOpenWeatherSettings?: () => void;
  onCycleSize: () => void;
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({
  size,
  widgetStyle = 'compact',
  now,
  gps,
  weather,
  weatherLoading,
  weatherError,
  tempUnit = 'c',
  onRefreshWeather,
  onOpenFullWeather,
  onOpenWeatherSettings,
  onCycleSize,
}) => {
  useLang();
  const isExpandedStyle = widgetStyle === 'expanded';

  if (size === 'full') {
    return (
      <WeatherView
        isEmbeddedWidget
        weather={weather}
        weatherLoading={weatherLoading}
        weatherError={weatherError}
        tempUnit={tempUnit}
        gps={gps}
        now={now}
        onRefreshWeather={onRefreshWeather}
        onOpenWeatherSettings={onOpenWeatherSettings}
        onCycleSize={onCycleSize}
      />
    );
  }

  const isColumn = size === 'column';
  const emptyTemp = `—${tempUnitLabel(tempUnit)}`;
  const tempDisplay = weather ? formatSignedTemp(weather.temperatureC, tempUnit) : emptyTemp;
  const feelsDisplay = weather ? formatSignedTemp(weather.apparentTempC, tempUnit) : emptyTemp;
  const conditionText = weather
    ? describeWmoCode(weather.weatherCode)
    : weatherLoading
      ? t('Обновление...')
      : weatherError || t('Нет данных');
  const locationText = weather?.locationLabel || t('Погода');
  const hourlySlots = (weather?.hourly3h ?? []).slice(0, 3);
  const displaySlots =
    hourlySlots.length > 0
      ? hourlySlots
      : [
          { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
          { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
          { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
        ];

  const isRainOrSnow =
    weather !== null &&
    ((weather.weatherCode >= 51 && weather.weatherCode <= 86) ||
      (weather.weatherCode >= 95 && weather.weatherCode <= 99));

  return (
    <section
      aria-label={t('Погода')}
      className={`h-full md-card overflow-hidden flex flex-col justify-between relative ${
        isColumn
          ? isExpandedStyle
            ? 'p-4 gap-3'
            : 'p-3 gap-2.5'
          : isExpandedStyle
            ? 'p-3.5 gap-2'
            : 'px-3 pt-2 pb-2.5 gap-1'
      }`}
    >
      {/* Header: Location + Refresh + Size Button */}
      <div className="flex items-center justify-between gap-2 shrink-0 min-h-[26px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <MapPin className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {locationText}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRefreshWeather();
            }}
            title={t('Обновить погоду')}
            aria-label={t('Обновить погоду')}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 car-transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
          </button>
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>
      </div>

      {isColumn ? (
        /* Column (1x2) layout */
        <button
          type="button"
          onClick={onOpenFullWeather}
          disabled={!onOpenFullWeather}
          title={onOpenFullWeather ? t('Открыть подробный прогноз погоды') : undefined}
          className={`flex-1 min-h-0 w-full flex flex-col justify-between gap-3 text-left ${
            onOpenFullWeather ? 'cursor-pointer hover:opacity-95' : 'cursor-default'
          } transition-opacity duration-200 ${weatherLoading ? 'opacity-65' : 'opacity-100'}`}
        >
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2">
            <span
              className={`w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center ${
                isRainOrSnow ? 'text-[var(--accent-color)]' : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {renderWeatherGlyph(weather?.weatherCode, weather?.isDay ?? true, 'w-9 h-9')}
            </span>
            <div className="font-mono-tabular font-bold text-5xl leading-none tracking-tight text-zinc-900 dark:text-zinc-100 mt-1">
              {tempDisplay}
            </div>
            <div className="text-sm font-semibold text-zinc-700 dark:text-zinc-200 truncate max-w-full">
              {conditionText}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
              {t('Ощущ. {}', feelsDisplay)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 shrink-0">
            <div className="rounded-xl bg-zinc-100/80 dark:bg-[#333742]/80 px-2.5 py-2 flex items-center gap-2 min-w-0">
              <Wind className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-none">
                  {t('Ветер')}
                </div>
                <div className="text-xs font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
                  {weather ? t('{} км/ч', weather.windKmh) : '—'}
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-zinc-100/80 dark:bg-[#333742]/80 px-2.5 py-2 flex items-center gap-2 min-w-0">
              <Droplets className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-none">
                  {t('Влажность')}
                </div>
                <div className="text-xs font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
                  {weather ? `${weather.humidityPct}%` : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 shrink-0">
            {displaySlots.map((slot, idx) => (
              <div
                key={`${slot.timeLabel}-${idx}`}
                className="rounded-xl bg-zinc-100/70 dark:bg-[#333742]/70 py-2 px-1.5 flex flex-col items-center gap-1 min-w-0"
              >
                <span className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 leading-none">
                  {slot.timeLabel}
                </span>
                <span className="text-zinc-800 dark:text-zinc-200">
                  {renderWeatherGlyph(slot.weatherCode, slot.isDay, 'w-4 h-4')}
                </span>
                <span className="text-xs font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100 leading-none">
                  {slot.temperatureC !== null
                    ? formatSignedTemp(slot.temperatureC, tempUnit)
                    : '—°'}
                </span>
              </div>
            ))}
          </div>
        </button>
      ) : (
        /* Compact (1x1) layout */
        <button
          type="button"
          onClick={onOpenFullWeather}
          disabled={!onOpenFullWeather}
          title={onOpenFullWeather ? t('Открыть подробный прогноз погоды') : undefined}
          className={`flex-1 min-h-0 w-full flex flex-col justify-between gap-1.5 text-left ${
            onOpenFullWeather ? 'cursor-pointer hover:opacity-95' : 'cursor-default'
          } transition-opacity duration-200 ${weatherLoading ? 'opacity-65' : 'opacity-100'}`}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`shrink-0 ${
                  isRainOrSnow ? 'text-[var(--accent-color)]' : 'text-zinc-800 dark:text-zinc-100'
                }`}
              >
                {renderWeatherGlyph(
                  weather?.weatherCode,
                  weather?.isDay ?? true,
                  isExpandedStyle ? 'w-9 h-9' : 'w-7 h-7',
                )}
              </span>
              <div className="min-w-0">
                <div
                  className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight ${
                    isExpandedStyle ? 'text-sm' : 'text-xs'
                  }`}
                >
                  {conditionText}
                </div>
                <div className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                  {weather
                    ? `${t('Ощущ. {}', feelsDisplay)} · ${t('{} км/ч', weather.windKmh)}`
                    : '—'}
                </div>
              </div>
            </div>

            <div
              className={`font-mono-tabular font-bold leading-none tracking-tight text-zinc-900 dark:text-zinc-100 shrink-0 ${
                isExpandedStyle ? 'text-4xl' : 'text-3xl'
              }`}
            >
              {tempDisplay}
            </div>
          </div>

          {/* 3-slot forecast strip */}
          <div className="grid grid-cols-3 gap-1.5 shrink-0">
            {displaySlots.map((slot, idx) => (
              <div
                key={`${slot.timeLabel}-${idx}`}
                className={`rounded-lg bg-zinc-100/80 dark:bg-[#333742]/80 px-1.5 flex items-center justify-between gap-1 min-w-0 ${
                  isExpandedStyle ? 'py-2' : 'py-1'
                }`}
              >
                <span className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 leading-none truncate">
                  {slot.timeLabel}
                </span>
                <span className="text-zinc-700 dark:text-zinc-200 shrink-0">
                  {renderWeatherGlyph(slot.weatherCode, slot.isDay, 'w-3 h-3')}
                </span>
                <span className="text-[10px] font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100 leading-none shrink-0">
                  {slot.temperatureC !== null
                    ? formatSignedTemp(slot.temperatureC, tempUnit)
                    : '—°'}
                </span>
              </div>
            ))}
          </div>
        </button>
      )}
    </section>
  );
};
