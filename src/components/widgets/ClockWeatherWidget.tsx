import React from 'react';
import {
 Compass,
 Droplets,
 Maximize2,
 RefreshCw,
 TrendingDown,
 TrendingUp,
 Wind,
} from 'lucide-react';
import { MapPinSolid } from '../icons/SolidIcons';
import type { WeatherData } from '../../hooks/useWeather';
import { describeWmoCode } from '../../hooks/useWeather';
import type { GpsReading, HomeWidgetStyle, TempUnit, WidgetSize } from '../../types/launcher';
import { getAppLocale, t, useLang } from '../../utils/i18n';
import { tempUnitLabel } from '../../utils/obdDiagnostics';
import {
 classifyThermalShift,
 computeComparisonDelta,
 computeNextMeaningfulShift,
 formatSignedTemp,
 formatTempDelta,
} from '../../utils/weatherInsights';
import { WeatherView } from '../lazyScreens';
import { ThermalShiftBar } from '../weather/ThermalShiftBar';
import { WeatherAtmosphere } from '../weather/WeatherAtmosphere';
import { renderWeatherGlyph } from '../weather/WeatherIcon';
import { WidgetSizeButton } from './WidgetSizeButton';
import { useNow } from '../../hooks/useNow';

interface ClockWeatherWidgetProps {
 size: WidgetSize;
 widgetStyle?: HomeWidgetStyle;
 now: Date;
 gps: GpsReading;
 showMapTile: boolean;
 heroClock?: boolean;
 weather: WeatherData | null;
 weatherLoading: boolean;
 weatherError: string | null;
 tempUnit?: TempUnit;
 reduceMotion?: boolean;
 onRefreshWeather: () => void;
 onOpenFullWeather?: () => void;
 onOpenWeatherSettings?: () => void;
 onCycleSize: () => void;
}

export const ClockWeatherWidget = React.memo<ClockWeatherWidgetProps>(({
 size,
 widgetStyle = 'compact',
 now,
 gps,
 showMapTile,
 heroClock = false,
 weather,
 weatherLoading,
 weatherError,
 tempUnit = 'c',
 reduceMotion = false,
 onRefreshWeather,
 onOpenFullWeather,
 onOpenWeatherSettings,
 onCycleSize,
}) => {
 useLang();
 const clock = useNow(heroClock ? 60_000 : 1000);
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

 if (heroClock && size === 'compact') {
   const format = (n: number | undefined) => n === undefined || !Number.isFinite(n) ? '—°' : formatSignedTemp(n, tempUnit);
   const forecast = weather?.hourly3h ?? [];
   const currentCondition = weather ? describeWmoCode(weather.weatherCode) : weatherLoading ? t('Загрузка...') : t('Нет данных о погоде');
   const feelsText = t('Ощущ. {}', format(weather?.apparentTempC));
   const noForecast = weatherError || t('Нет данных о погоде');
   return (
     <section className="md-card vision-weather-card" aria-label={t('Погода')}>
       <div className="vision-widget-heading">
         <span>{renderWeatherGlyph(weather?.weatherCode, weather?.isDay ?? true, 'w-5 h-5')} {t('Погода')}</span>
         <div className="flex items-center gap-1">
           <button type="button" className="vision-icon-button" onClick={onRefreshWeather} aria-label={t('Обновить погоду')} disabled={weatherLoading}><RefreshCw size={17}/></button>
           <WidgetSizeButton size={size} onCycle={onCycleSize}/>
         </div>
       </div>
       <button type="button" className="vision-weather-main" onClick={onOpenFullWeather} disabled={!onOpenFullWeather}>
         <span className="vision-weather-temp">{format(weather?.temperatureC)}</span>
         <span className="vision-weather-glyph">{renderWeatherGlyph(weather?.weatherCode, weather?.isDay ?? true, 'w-12 h-12')}</span>
       </button>
       <div className="vision-weather-condition">{currentCondition}{weather && ` · ${feelsText}`}</div>
       {isExpandedStyle && !weather && <div className="vision-weather-condition">{feelsText}</div>}
       <div className="vision-weather-forecast">
         {forecast.length ? forecast.slice(0, 4).map((h, idx) => <div key={idx}><span>{h.timeLabel}</span>{renderWeatherGlyph(h.weatherCode,h.isDay,'w-5 h-5')}<strong>{format(h.temperatureC)}</strong></div>) : <span>{noForecast}</span>}
       </div>
     </section>
   );
 }

 const emptyTemp = `—${tempUnitLabel(tempUnit)}`;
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

 const comparison = weather
 ? computeComparisonDelta(weather, 'drive', 'same-time', 'yesterday', 0)
 : null;
 const shiftInfo = comparison
 ? classifyThermalShift(comparison.actualDeltaC)
 : classifyThermalShift(0);
 const nextShift = weather
 ? computeNextMeaningfulShift(weather, 'drive', 0, true)
 : null;

 const feelsDisplay = comparison
 ? formatSignedTemp(comparison.heroFeelsLikeC, tempUnit)
 : emptyTemp;
 const actualDisplay = comparison
 ? formatSignedTemp(comparison.heroActualC, tempUnit)
 : emptyTemp;
 const deltaDisplay = comparison?.hasComparison
 ? formatTempDelta(comparison.actualDeltaC, tempUnit)
 : '0°';

 const hourlySlots = weather?.hourly3h.length
 ? weather.hourly3h
 : [
 { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
 { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
 { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
 ];
 const weatherAnimKey = weather
 ? `${weather.locationLabel}-${weather.updatedAt}`
 : weatherLoading
 ? 'loading'
 : 'empty';
 const loadingFadeClass = weatherLoading ? 'opacity-65' : 'opacity-100';

 return (
 <section
 className={`md-card flex flex-col justify-between h-full min-h-0 relative overflow-hidden ${
 isExpandedStyle ? 'gap-2' : 'gap-1'
 } ${
 size === 'compact'
 ? isExpandedStyle
 ? 'p-3.5 lg:p-4'
 : 'p-3 lg:p-3.5'
 : isExpandedStyle
 ? 'p-4'
 : 'p-3.5 sm:p-4'
 }`}
 >
 {/* Animated precipitation overlay driven by live weather data */}
 <WeatherAtmosphere
 weather={weather}
 reduceMotion={reduceMotion}
 density={size === 'column' ? 'column' : 'compact'}
 />

 {/* Top Row: Clock + Refresh + Size Button */}
 <div className="relative z-10 flex items-start justify-between gap-2 shrink-0">
 <div className="min-w-0">
 <div className="flex items-baseline gap-1">
 <span
 className={`font-mono-tabular font-bold leading-none tracking-tight text-zinc-900 dark:text-zinc-100 ${
 size === 'column' ? 'text-4xl' : 'text-xl sm:text-2xl'
 }`}
 >
 {timeStr}
 </span>
 <span
 className={`font-mono-tabular font-semibold leading-none ${
 size === 'column' ? 'text-xl sm:text-2xl' : 'text-sm sm:text-base'
 }`}
 style={{ color: 'var(--accent-color)' }}
 >
 :{secStr}
 </span>
 </div>
 <p className="text-[11px] text-zinc-600 dark:text-zinc-400 capitalize truncate mt-0.5 leading-tight">
 {dateStr}
 </p>
 </div>

 <div className="flex items-center gap-1 shrink-0">
 <button
 type="button"
 onClick={(e) => {
 e.stopPropagation();
 onRefreshWeather();
 }}
 title={t('Обновить погоду')}
 aria-label={t('Обновить погоду')}
 className="w-8 h-8 md:w-9 md:h-9 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 car-transition cursor-pointer"
 >
 <RefreshCw className={`w-3.5 h-3.5 md:w-4 md:h-4 ${weatherLoading ? 'animate-spin' : ''}`} />
 </button>
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>
 </div>

 {/* COMPACT (1x1): CarPlay-inspired Thermal Shift Card */}
 {size === 'compact' && (
 <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-end gap-1.5">
 <button
 key={weatherAnimKey}
 type="button"
 onClick={onOpenFullWeather}
 disabled={!onOpenFullWeather}
 title={onOpenFullWeather ? t('Открыть подробный прогноз погоды') : undefined}
 className={`w-full text-left flex flex-col gap-1.5 rounded-xl py-0.5 transition-opacity duration-200 ${loadingFadeClass} ${
 onOpenFullWeather
 ? 'cursor-pointer hover:opacity-90'
 : 'cursor-default'
 }`}
 >
 <div className="flex items-end justify-between gap-2 min-w-0">
 {/* Left: Large Weather Icon + Condition + Location */}
 <div
 className="min-w-0 flex-1 flex items-center gap-2.5 weather-item-in"
 style={{ animationDelay: '20ms' }}
 >
 <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[color-mix(in_srgb,var(--accent-color)_12%,transparent)] text-[var(--accent-color)] flex items-center justify-center shrink-0">
 {renderWeatherGlyph(weather?.weatherCode, weather?.isDay ?? true, 'w-6 h-6 sm:w-7 sm:h-7')}
 </span>
 <div className="min-w-0 flex-1">
 <div className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
 {weather
 ? describeWmoCode(weather.weatherCode)
 : weatherLoading
 ? t('Обновление...')
 : weatherError || t('Нет данных')}
 </div>
 <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
 {weather ? (
 <>
 {t('К вчера')} · {weather.locationLabel}
 </>
 ) : (
 t('Город в настройках')
 )}
 </div>
 </div>
 </div>

 {/* Right: Big Actual Temp + Delta */}
 <div
 className="text-right shrink-0 weather-item-in"
 style={{ animationDelay: '60ms' }}
 >
 <div className="font-mono-tabular text-[3.1rem] sm:text-[3.75rem] lg:text-[4.25rem] font-bold tracking-tight text-zinc-900 dark:text-white leading-[0.88]">
 {actualDisplay}
 </div>
 {comparison?.hasComparison && (
 <div
 className="font-mono-tabular text-xs font-bold leading-none mt-1"
 style={{ color: shiftInfo.accentHex }}
 >
 {deltaDisplay}
 </div>
 )}
 </div>
 </div>

 {/* 5-Zone Thermal Shift Spectrum Bar */}
 <div className="weather-item-in" style={{ animationDelay: '100ms' }}>
 <ThermalShiftBar positionPct={shiftInfo.positionPct} compact />
 </div>
 </button>

 {isExpandedStyle && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-100/80 dark:bg-white/[0.05] text-[11px] font-mono-tabular text-zinc-700 dark:text-zinc-200 shrink-0 min-w-0">
 <span className="truncate">{t('Ощущ. {}', feelsDisplay)}</span>
 <span className="shrink-0 text-zinc-500 dark:text-zinc-400">
 {weather ? t('{} км/ч', weather.windKmh) : '—'} · {weather ? `${weather.humidityPct}%` : '—'}
 </span>
 </div>
 )}

 {showMapTile && (
 <div className="flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400 pt-0.5">
 <span className="inline-flex items-center gap-1.5 min-w-0">
 <Compass className="w-3 h-3 text-[var(--accent-color)] shrink-0"/>
 <span className="truncate">{gpsSummary}</span>
 </span>
 </div>
 )}
 </div>
 )}

 {/* COLUMN (1x2): Watch/CarPlay Thermal Hero + Next Shift Tile + 3h Forecast + Telemetry */}
 {size === 'column' && (
 <div
 key={weatherAnimKey}
 data-gesture-ignore="true"
 className={`clock-weather-column-body relative z-10 flex-1 min-h-0 flex flex-col justify-between gap-2 pt-1 transition-opacity duration-200 car-scroll ${loadingFadeClass}`}
 >
 {/* Hero Thermal Card (clickable to open Fullscreen Weather) */}
 <button
 type="button"
 onClick={onOpenFullWeather}
 disabled={!onOpenFullWeather}
 title={onOpenFullWeather ? t('Открыть подробный прогноз погоды') : undefined}
 className={`w-full text-left bg-zinc-100/85 dark:bg-white/[0.06] rounded-2xl p-3 flex flex-col gap-2 car-transition weather-item-in ${
 onOpenFullWeather
 ? 'cursor-pointer hover:bg-zinc-100/90 dark:hover:bg-white/[0.1]'
 : 'cursor-default'
 }`}
 >
 <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
 <span>{t('Сейчас')}</span>
 <span className="font-mono-tabular">{t('Ощущ. {}', feelsDisplay)}</span>
 </div>

 <div className="flex items-end justify-between gap-2 min-w-0">
 <div className="flex items-baseline gap-2 min-w-0">
 <span className="font-mono-tabular text-5xl sm:text-[3.5rem] font-bold tracking-tight text-zinc-900 dark:text-white leading-none">
 {actualDisplay}
 </span>
 <span
 className="font-mono-tabular text-lg font-bold leading-none"
 style={{ color: shiftInfo.accentHex }}
 >
 {comparison?.hasComparison ? deltaDisplay : ''}
 </span>
 </div>

 <div className="text-right min-w-0">
 <div
 className="font-display text-sm font-extrabold uppercase tracking-tight leading-tight truncate"
 style={{ color: shiftInfo.accentHex }}
 >
 {weather ? shiftInfo.label : t('Нет данных')}
 </div>
 <div className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate">
 {weather ? describeWmoCode(weather.weatherCode) : '—'}
 </div>
 </div>
 </div>

 <ThermalShiftBar positionPct={shiftInfo.positionPct} compact />

 <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
 <span className="inline-flex items-center gap-1 min-w-0">
 <MapPinSolid className="w-3 h-3 text-[var(--accent-color)] shrink-0"/>
 <span className="truncate">
 {weather ? weather.locationLabel : t('Город в настройках')}
 </span>
 </span>
 {onOpenFullWeather && (
 <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 shrink-0">
 <Maximize2 className="w-3 h-3"/>
 <span>{t('Подробнее')}</span>
 </span>
 )}
 </div>
 </button>

 {/* Next Meaningful Shift Card (inspired by Watch complications) */}
 <div
 className="bg-zinc-100/85 dark:bg-white/[0.06] rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 shrink-0 weather-item-in"
 style={{ animationDelay: '45ms' }}
 >
 <div className="min-w-0">
 <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
 {t('Ближайшая смена')}
 </div>
 {nextShift ? (
 <div className="flex items-center gap-1.5 mt-0.5">
 <span
 className="font-mono-tabular text-base font-bold leading-none"
 style={{ color: nextShift.isCooler ? '#38BDF8' : '#F59E0B' }}
 >
 {formatTempDelta(nextShift.deltaC, tempUnit)}
 </span>
 <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
 {nextShift.isCooler ? t('Похолодает') : t('Потеплеет')} · {nextShift.dayLabel} {nextShift.timeLabel}
 </span>
 </div>
 ) : (
 <div className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5 truncate">
 {weather ? t('Ровная погода · {}', describeWmoCode(weather.weatherCode)) : t('Ожидание прогноза')}
 </div>
 )}
 </div>
 {nextShift && (
 <div className="flex items-center gap-1 font-mono-tabular text-sm font-bold text-zinc-900 dark:text-white shrink-0">
 {nextShift.isCooler ? (
 <TrendingDown className="w-3.5 h-3.5 text-sky-400"/>
 ) : (
 <TrendingUp className="w-3.5 h-3.5 text-amber-400"/>
 )}
 <span>{formatSignedTemp(nextShift.targetTempC, tempUnit)}</span>
 </div>
 )}
 </div>

 {/* Compact 3-Hour Forecast Strip */}
 <div className="shrink-0 grid grid-cols-3 gap-1.5">
 {hourlySlots.map((h, idx) => (
 <div
 key={`${h.timeLabel}-${idx}`}
 className="bg-zinc-100/85 dark:bg-white/[0.06] rounded-xl py-1.5 px-1.5 flex flex-col items-center justify-center gap-0.5 min-w-0 weather-item-in"
 style={{ animationDelay: `${85 + idx * 35}ms` }}
 >
 <span className="font-mono-tabular text-[11px] text-zinc-600 dark:text-zinc-400">
 {h.timeLabel}
 </span>
 <span className="text-[var(--accent-color)]">
 {renderWeatherGlyph(h.weatherCode, h.isDay, 'w-4 h-4')}
 </span>
 <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">
 {h.temperatureC !== null ? formatSignedTemp(h.temperatureC, tempUnit) : '—°'}
 </span>
 </div>
 ))}
 </div>

 {/* Wind / Humidity + GPS */}
 <div className="space-y-1.5 shrink-0 weather-item-in" style={{ animationDelay: '185ms' }}>
 <div className="bg-zinc-100/85 dark:bg-white/[0.06] rounded-xl p-2 grid grid-cols-2 gap-2">
 <div className="flex items-center gap-1.5 min-w-0">
 <Wind className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0"/>
 <div className="min-w-0">
 <div className="text-[10px] text-zinc-600 dark:text-zinc-400 leading-tight">{t('Ветер')}</div>
 <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
 {weather ? t('{} км/ч', weather.windKmh) : '—'}
 </div>
 </div>
 </div>
 <div className="flex items-center gap-1.5 min-w-0">
 <Droplets className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" fill="currentColor"/>
 <div className="min-w-0">
 <div className="text-[10px] text-zinc-600 dark:text-zinc-400 leading-tight">{t('Влажность')}</div>
 <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
 {weather ? `${weather.humidityPct}%` : '—'}
 </div>
 </div>
 </div>
 </div>

 <div className="bg-zinc-100/85 dark:bg-white/[0.06] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0">
 <div className="flex items-center gap-1.5 min-w-0">
 <Compass className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0"/>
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
 </section>
 );
});
