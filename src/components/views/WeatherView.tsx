import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  CloudRain,
  Compass,
  Droplets,
  Gauge,
  Layers,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { WeatherData } from '../../hooks/useWeather';
import { describeWmoCode } from '../../hooks/useWeather';
import type { GpsReading, TempUnit, WidgetSize } from '../../types/launcher';
import { tempUnitLabel } from '../../utils/obdDiagnostics';
import { t, useLang } from '../../utils/i18n';
import {
  classifyThermalShift,
  computeBestOutsideWindow,
  computeComparisonDelta,
  computeDaySwing,
  formatSignedTemp,
  formatTempDelta,
  type WeatherCompareDay,
} from '../../utils/weatherInsights';
import { HourlyForecast24hCard } from '../weather/HourlyForecast24hCard';
import { ThermalShiftBar } from '../weather/ThermalShiftBar';
import { renderWeatherGlyph } from '../weather/WeatherIcon';
import { WidgetSizeButton } from '../widgets/WidgetSizeButton';
import { useNow } from '../../hooks/useNow';

interface WeatherViewProps {
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  tempUnit?: TempUnit;
  gps: GpsReading;
  now: Date;
  onRefreshWeather: () => void;
  onOpenWeatherSettings?: () => void;
  /** When true, rendered inside HomeGrid full widget slot */
  isEmbeddedWidget?: boolean;
  onCycleSize?: () => void;
  onBack?: () => void;
}

export const WeatherView: React.FC<WeatherViewProps> = ({
  weather,
  weatherLoading,
  weatherError,
  tempUnit = 'c',
  gps,
  now,
  onRefreshWeather,
  onOpenWeatherSettings,
  isEmbeddedWidget = false,
  onCycleSize,
  onBack,
}) => {
  useLang();
  const clock = useNow(1000);
  const [compareDay, setCompareDay] = useState<WeatherCompareDay>('yesterday');
  const activityMode = 'drive' as const;
  const calibrationOffset = 0;

  const timeStr = `${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}`;
  const secStr = String(clock.getSeconds()).padStart(2, '0');
  const emptyTemp = `—${tempUnitLabel(tempUnit)}`;

  const todayHours = weather?.todayHours ?? [];
  const next6Hours = useMemo(() => {
    const combined = [...(weather?.todayHours ?? []), ...(weather?.tomorrowHours ?? [])];
    if (combined.length === 0) return [];
    const startIdx = Math.max(
      0,
      Math.min(
        combined.length - 1,
        weather?.currentHourIndex ?? now.getHours(),
      ),
    );
    const slice = combined.slice(startIdx, startIdx + 6);
    return slice.length > 0 ? slice : combined.slice(0, 6);
  }, [weather, now]);

  const comparison = useMemo(() => {
    if (!weather) return null;
    return computeComparisonDelta(
      weather,
      activityMode,
      'same-time',
      compareDay,
      calibrationOffset,
    );
  }, [weather, compareDay]);

  const shiftInfo = useMemo(() => {
    if (!comparison) return classifyThermalShift(0);
    return classifyThermalShift(comparison.actualDeltaC);
  }, [comparison]);

  const bestWindow = useMemo(
    () => computeBestOutsideWindow(todayHours, activityMode, calibrationOffset),
    [todayHours],
  );

  const daySwing = useMemo(
    () => (weather ? computeDaySwing(weather, activityMode, calibrationOffset, true) : null),
    [weather],
  );

  const heroFeelsDisplay = comparison
    ? formatSignedTemp(comparison.heroFeelsLikeC, tempUnit)
    : emptyTemp;
  const heroActualDisplay = comparison
    ? formatSignedTemp(comparison.heroActualC, tempUnit)
    : emptyTemp;
  const deltaDisplay = comparison ? formatTempDelta(comparison.actualDeltaC, tempUnit) : '0°';

  const narrativeSummary = useMemo(() => {
    if (!weather || !comparison) {
      return weatherError || t('Подключите интернет или задайте город в настройках, чтобы загрузить детальный прогноз.');
    }
    const windStr = t('{} км/ч', weather.windKmh);
    const actualStr = formatSignedTemp(weather.temperatureC, tempUnit);
    const feelsStr = formatSignedTemp(comparison.heroFeelsLikeC, tempUnit);

    if (comparison.heroFeelsLikeC < weather.temperatureC) {
      return t(
        'Ветер {} снижает ощущаемую температуру с {} до {}.',
        windStr,
        actualStr,
        feelsStr,
      );
    }
    if (comparison.heroFeelsLikeC > weather.temperatureC) {
      return t(
        'Ощущается теплее факта ({} вместо {}).',
        feelsStr,
        actualStr,
      );
    }
    return t(
      'Ощущается ровно как температура воздуха ({}).',
      feelsStr,
    );
  }, [weather, comparison, weatherError, tempUnit]);

  // 5-day forecast range bounds for thermal range bars
  const forecast5d = (weather?.daily7d ?? weather?.daily5d ?? []).slice(0, 5);
  const forecastBounds = useMemo(() => {
    if (!forecast5d.length) return { min: 0, span: 1 };
    const min = Math.min(...forecast5d.map((d) => d.tempMinC));
    const max = Math.max(...forecast5d.map((d) => d.tempMaxC));
    return { min, span: Math.max(1, max - min) };
  }, [forecast5d]);

  const weatherAnimKey = weather
    ? `${weather.locationLabel}-${weather.updatedAt}`
    : weatherLoading
      ? 'loading'
      : 'empty';
  const loadingFadeClass = weatherLoading ? 'opacity-65' : 'opacity-100';

  const containerClass = isEmbeddedWidget
    ? 'md-card p-2.5 sm:p-3 h-full min-h-0 flex flex-col gap-2 overflow-hidden'
    : 'h-full p-2 sm:p-3 overflow-hidden';

  const innerBody = (
    <div
      className={
        isEmbeddedWidget
          ? 'flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto overflow-x-hidden car-scroll pr-0.5'
          : 'md-card h-full p-2.5 sm:p-3.5 flex flex-col gap-2 overflow-y-auto overflow-x-hidden car-scroll'
      }
    >
      {/* Top Bar: Location / Clock / Compare Controls / Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {!isEmbeddedWidget && onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('Назад')}
              title={t('Назад')}
              className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-[#3d424f] car-transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          <div
            key={weatherAnimKey}
            className={`flex items-center gap-2 min-w-0 weather-item-in transition-opacity duration-200 ${loadingFadeClass}`}
          >
            <span className="text-[var(--accent-color)] shrink-0">
              {renderWeatherGlyph(weather?.weatherCode, weather?.isDay ?? true, 'w-6 h-6')}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-display text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {weather ? weather.locationLabel : t('Погода')}
                </h1>
                <span className="hidden sm:inline-flex items-baseline gap-0.5 font-mono-tabular text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <Clock className="w-3 h-3 mr-0.5 self-center" />
                  {timeStr}
                  <span style={{ color: 'var(--accent-color)' }}>:{secStr}</span>
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {weather ? (
                  <>
                    {describeWmoCode(weather.weatherCode)} ·{' '}
                    {gps.available ? t('GPS активен') : t('По сети / сохранённый город')}
                  </>
                ) : weatherLoading ? (
                  t('Загрузка прогноза...')
                ) : (
                  weatherError || t('Город задается в настройках')
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Right Controls: Settings + Refresh + Size */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">

          {onOpenWeatherSettings && (
            <button
              type="button"
              onClick={onOpenWeatherSettings}
              title={t('Настройки погоды и города')}
              aria-label={t('Настройки погоды и города')}
              className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-[#3d424f] car-transition cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onRefreshWeather}
            title={t('Обновить погоду')}
            aria-label={t('Обновить погоду')}
            className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-[#3d424f] car-transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${weatherLoading ? 'animate-spin' : ''}`} />
          </button>

          {isEmbeddedWidget && onCycleSize && (
            <WidgetSizeButton size={'full' as WidgetSize} onCycle={onCycleSize} />
          )}
        </div>
      </div>

      {/* Main 2-Column Content */}
      <div
        key={weatherAnimKey}
        className={`grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.18fr)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.35fr)] md:flex-1 md:min-h-0 gap-2 sm:gap-2.5 items-stretch min-w-0 transition-opacity duration-200 ${loadingFadeClass}`}
      >
        {/* LEFT COLUMN: Hero Temp + 24h Curve + Daily Range/Walk Window */}
        <div className="flex flex-col gap-2 sm:gap-2.5 min-h-0 min-w-0">
          {/* Hero Thermal Shift Card */}
          <div
            className="shrink-0 bg-zinc-100/85 dark:bg-[#333742]/90 rounded-2xl p-3 flex flex-col justify-between gap-2 weather-item-in"
            style={{ animationDelay: '25ms' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                <span>{t('Сейчас')}</span>
              </div>

              {/* Compare Day: Yesterday vs Tomorrow */}
              <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-white/95 dark:bg-[#22252D]/80 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setCompareDay('yesterday')}
                  className={`min-h-[34px] px-2.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer car-transition ${
                    compareDay === 'yesterday'
                      ? 'bg-zinc-200/85 dark:bg-[#3a3f4c] text-zinc-900 dark:text-white font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      compareDay === 'yesterday' ? 'bg-[var(--accent-color)]' : 'bg-zinc-400/60'
                    }`}
                  />
                  {t('Вчера')}
                </button>
                <button
                  type="button"
                  onClick={() => setCompareDay('tomorrow')}
                  className={`min-h-[34px] px-2.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer car-transition ${
                    compareDay === 'tomorrow'
                      ? 'bg-zinc-200/85 dark:bg-[#3a3f4c] text-zinc-900 dark:text-white font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      compareDay === 'tomorrow' ? 'bg-[var(--accent-color)]' : 'bg-zinc-400/60'
                    }`}
                  />
                  {t('Завтра')}
                </button>
              </div>
            </div>

            {/* Big Actual Temp + Shift Headline */}
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-end justify-between gap-2 min-w-0">
                <div className="font-mono-tabular text-5xl sm:text-6xl xl:text-7xl font-bold tracking-tight leading-none text-zinc-900 dark:text-white shrink-0">
                  {heroActualDisplay}
                </div>

                <div className="text-right min-w-0 flex-1">
                  <div
                    className="font-display text-sm sm:text-base xl:text-xl font-extrabold uppercase tracking-tight leading-tight break-words"
                    style={{ color: shiftInfo.accentHex }}
                  >
                    {shiftInfo.label}
                  </div>
                  <div className="flex items-center justify-end gap-1.5 mt-0.5 flex-wrap">
                    <span
                      className="font-mono-tabular text-base sm:text-lg font-bold leading-none"
                      style={{ color: shiftInfo.accentHex }}
                    >
                      {comparison?.hasComparison ? deltaDisplay : '0°'}
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      {compareDay === 'yesterday' ? t('к вчера') : t('к завтра')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                {t('Ощущается: {}', heroFeelsDisplay)}
                {daySwing && (
                  <span className="ml-2">
                    · {t('Мин {} / Макс {}', formatSignedTemp(daySwing.minC, tempUnit), formatSignedTemp(daySwing.maxC, tempUnit))}
                  </span>
                )}
              </div>
            </div>

            {/* 5-Zone Thermal Shift Spectrum Bar */}
            <ThermalShiftBar positionPct={shiftInfo.positionPct} />

            {/* Narrative Summary */}
            <p className="text-[11px] sm:text-xs leading-snug text-zinc-700 dark:text-zinc-300">
              {narrativeSummary}
            </p>
          </div>

          {/* Rolling Next 6 Hours Temperature Curve */}
          <HourlyForecast24hCard points={next6Hours} tempUnit={tempUnit} />

          {/* 2 Insight Cards: Daily Range / Warm Clothing + Best Time for Walk */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
            <div
              className="bg-zinc-100/85 dark:bg-[#333742]/90 rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between gap-0.5 weather-item-in"
              style={{ animationDelay: '75ms' }}
            >
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                {daySwing && daySwing.minC <= 5 ? (
                  <Thermometer className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {daySwing && daySwing.minC <= 5
                    ? t('Одевайтесь теплее')
                    : daySwing && daySwing.swingC >= 8
                      ? t('Перепад температур')
                      : t('Температура за день')}
                </span>
              </div>
              <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 font-mono-tabular">
                {daySwing
                  ? t(
                      'От {} до {}',
                      formatSignedTemp(daySwing.minC, tempUnit),
                      formatSignedTemp(daySwing.maxC, tempUnit),
                    )
                  : '—'}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {daySwing
                  ? t(
                      'Перепад {}° за день',
                      tempUnit === 'f' ? Math.round((daySwing.swingC * 9) / 5) : daySwing.swingC,
                    )
                  : t('Нет почасовых данных')}
              </div>
            </div>

            <div
              className="bg-zinc-100/85 dark:bg-[#333742]/90 rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between gap-0.5 weather-item-in"
              style={{ animationDelay: '115ms' }}
            >
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <Sun className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t('Лучше для прогулки')}</span>
              </div>
              <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 font-mono-tabular">
                {bestWindow ? `${bestWindow.startLabel} – ${bestWindow.endLabel}` : '—'}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {bestWindow
                  ? t(
                      'Темп. {}…{} · {}',
                      formatSignedTemp(bestWindow.minTempC, tempUnit),
                      formatSignedTemp(bestWindow.maxTempC, tempUnit),
                      bestWindow.windSummary,
                    )
                  : t('Ожидаем прогноз')}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: 5-Day Forecast + Conditions */}
        <div className="flex flex-col gap-2 sm:gap-2.5 min-h-0 min-w-0">
          <div
            className="flex-1 bg-zinc-100/85 dark:bg-[#333742]/90 rounded-2xl p-3 flex flex-col gap-2.5 weather-item-in"
            style={{ animationDelay: '55ms' }}
          >
            {/* 5-Day Forecast */}
            <div className="flex-1 min-h-0 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {t('Прогноз на 5 дней')}
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                  {t('{} дней', forecast5d.length)}
                </span>
              </div>

              <div className="flex-1 min-h-0 flex flex-col gap-1 sm:gap-1.5">
                {forecast5d.length > 0 ? (
                  forecast5d.map((day, i) => {
                    const leftPct = Math.round(((day.tempMinC - forecastBounds.min) / forecastBounds.span) * 100);
                    const widthPct = Math.max(
                      12,
                      Math.round(((day.tempMaxC - day.tempMinC) / forecastBounds.span) * 100),
                    );
                    return (
                      <div
                        key={`${day.dayLabel}-${i}`}
                        className="flex-1 min-h-[38px] flex items-center gap-2.5 py-1.5 px-3 rounded-xl bg-white/95 dark:bg-[#22252D]/80 weather-item-in"
                        style={{ animationDelay: `${90 + i * 35}ms` }}
                      >
                        <span className="w-16 sm:w-20 text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                          {day.dayLabel}
                        </span>
                        <span className="text-[var(--accent-color)] shrink-0">
                          {renderWeatherGlyph(day.weatherCode, true, 'w-3.5 h-3.5 sm:w-4 sm:h-4')}
                        </span>
                        <span className="hidden xl:inline w-24 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {describeWmoCode(day.weatherCode)}
                        </span>
                        <span className="w-8 sm:w-9 text-right font-mono-tabular text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 shrink-0">
                          {formatSignedTemp(day.tempMinC, tempUnit)}
                        </span>
                        <div className="flex-1 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 relative overflow-hidden">
                          <span
                            className="absolute top-0 bottom-0 rounded-full bg-gradient-to-r from-sky-400 via-amber-400 to-orange-500"
                            style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                          />
                        </div>
                        <span className="w-8 sm:w-9 text-right font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                          {formatSignedTemp(day.tempMaxC, tempUnit)}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="flex-1 min-h-[80px] flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Нет прогноза на 5 дней')}
                  </div>
                )}
              </div>
            </div>

            {/* Atmospheric & Road Conditions (under 5-day forecast) */}
            <div className="flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {t('Условия')}
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                  {weather ? (
                    <>
                      {weather.windKmh} {t('км/ч')} · {weather.humidityPct}%
                    </>
                  ) : (
                    '—'
                  )}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div
                  className="rounded-xl bg-white/95 dark:bg-[#22252D]/80 p-2.5 sm:p-3 space-y-0.5 weather-item-in"
                  style={{ animationDelay: '160ms' }}
                >
                  <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
                    <Wind className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">{t('Ветер / порывы')}</span>
                  </div>
                  <div className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {weather ? (
                      <>
                        {weather.windKmh}
                        {weather.windGustsKmh ? ` / ${weather.windGustsKmh}` : ''} {t('км/ч')}
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                </div>

                <div
                  className="rounded-xl bg-white/95 dark:bg-[#22252D]/80 p-2.5 sm:p-3 space-y-0.5 weather-item-in"
                  style={{ animationDelay: '185ms' }}
                >
                  <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
                    <Droplets className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">{t('Влажность / роса')}</span>
                  </div>
                  <div className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {weather
                      ? `${weather.humidityPct}%${
                          weather.dewPointC !== undefined
                            ? ` · ${formatSignedTemp(weather.dewPointC, tempUnit)}`
                            : ''
                        }`
                      : '—'}
                  </div>
                </div>

                <div
                  className="rounded-xl bg-white/95 dark:bg-[#22252D]/80 p-2.5 sm:p-3 space-y-0.5 weather-item-in"
                  style={{ animationDelay: '210ms' }}
                >
                  <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
                    <Gauge className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">{t('Давление')}</span>
                  </div>
                  <div className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {weather?.pressureHpa ? (
                      <>
                        {Math.round(weather.pressureHpa * 0.75006)} {t('мм рт.ст.')}
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                </div>

                <div
                  className="rounded-xl bg-white/95 dark:bg-[#22252D]/80 p-2.5 sm:p-3 space-y-0.5 weather-item-in"
                  style={{ animationDelay: '235ms' }}
                >
                  <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
                    <CloudRain className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">{t('Осадки сейчас')}</span>
                  </div>
                  <div className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {t('{} мм', weather?.precipitationMm ?? 0)}
                  </div>
                </div>

                <div
                  className="rounded-xl bg-white/95 dark:bg-[#22252D]/80 p-2.5 sm:p-3 space-y-0.5 weather-item-in"
                  style={{ animationDelay: '260ms' }}
                >
                  <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
                    <Sunrise className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-500 shrink-0" />
                    <span className="truncate">{t('Восход / Закат')}</span>
                  </div>
                  <div className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <span>{forecast5d[0]?.sunrise ?? '—'}</span>
                    <Sunset className="w-3 h-3 text-orange-500 shrink-0" />
                    <span>{forecast5d[0]?.sunset ?? '—'}</span>
                  </div>
                </div>

                <div
                  className="rounded-xl bg-white/95 dark:bg-[#22252D]/80 p-2.5 sm:p-3 space-y-0.5 weather-item-in"
                  style={{ animationDelay: '285ms' }}
                >
                  <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
                    <Compass className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">{t('Координаты')}</span>
                  </div>
                  <div className="font-mono-tabular text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                    {gps.available && gps.latitude !== null && gps.longitude !== null
                      ? `${gps.latitude.toFixed(2)}, ${gps.longitude.toFixed(2)}`
                      : t('По сети')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (isEmbeddedWidget) {
    return (
      <section className="md-card p-2.5 sm:p-3 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
        {innerBody}
      </section>
    );
  }

  return <div className={`vision-weather-screen ${containerClass}`}>{innerBody}</div>;
};
