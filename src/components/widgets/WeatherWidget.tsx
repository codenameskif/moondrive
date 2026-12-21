import React, { useMemo } from 'react';
import { Droplets, RefreshCw, Wind } from 'lucide-react';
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

type WeatherMood = 'sunny' | 'night' | 'rain' | 'snow' | 'storm' | 'cloudy';

function getWeatherMood(code: number | undefined, isDay: boolean): WeatherMood {
  if (code === undefined) return 'cloudy';
  if (code >= 95 && code <= 99) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 0 || code === 1) return isDay ? 'sunny' : 'night';
  return 'cloudy';
}

const MOOD_STYLES: Record<
  WeatherMood,
  {
    badgeBg: string;
    iconColor: string;
  }
> = {
  sunny: {
    badgeBg: 'bg-amber-500/15 dark:bg-amber-500/18 ring-1 ring-amber-500/15',
    iconColor: 'text-amber-500 dark:text-orange-400',
  },
  night: {
    badgeBg: 'bg-indigo-500/12 dark:bg-indigo-400/15 ring-1 ring-indigo-400/15',
    iconColor: 'text-indigo-500 dark:text-indigo-300',
  },
  rain: {
    badgeBg: 'bg-sky-500/14 dark:bg-sky-400/14 ring-1 ring-sky-400/15',
    iconColor: 'text-sky-600 dark:text-sky-400',
  },
  snow: {
    badgeBg: 'bg-cyan-500/14 dark:bg-sky-300/15 ring-1 ring-cyan-400/18',
    iconColor: 'text-cyan-600 dark:text-sky-200',
  },
  storm: {
    badgeBg: 'bg-violet-500/14 dark:bg-violet-400/16 ring-1 ring-violet-400/18',
    iconColor: 'text-violet-600 dark:text-violet-300',
  },
  cloudy: {
    badgeBg: 'bg-zinc-500/12 dark:bg-slate-400/14 ring-1 ring-zinc-400/15',
    iconColor: 'text-zinc-600 dark:text-slate-300',
  },
};

const RAIN_DROPS = [
  { left: '8%', height: 12, delay: '0s', duration: '1.15s' },
  { left: '16%', height: 9, delay: '0.55s', duration: '1.32s' },
  { left: '24%', height: 14, delay: '0.2s', duration: '1.08s' },
  { left: '33%', height: 10, delay: '0.82s', duration: '1.26s' },
  { left: '42%', height: 13, delay: '0.35s', duration: '1.18s' },
  { left: '51%', height: 11, delay: '0.96s', duration: '1.24s' },
  { left: '61%', height: 14, delay: '0.12s', duration: '1.12s' },
  { left: '70%', height: 9, delay: '0.68s', duration: '1.36s' },
  { left: '79%', height: 12, delay: '0.42s', duration: '1.2s' },
  { left: '88%', height: 10, delay: '0.78s', duration: '1.28s' },
  { left: '95%', height: 13, delay: '0.26s', duration: '1.16s' },
  { left: '29%', height: 8, delay: '1.05s', duration: '1.4s' },
];

const SNOW_FLAKES = [
  { left: '10%', size: 3, delay: '0s', duration: '4.6s' },
  { left: '22%', size: 2.5, delay: '1.4s', duration: '5.2s' },
  { left: '36%', size: 3.5, delay: '0.7s', duration: '4.8s' },
  { left: '50%', size: 2.5, delay: '2.1s', duration: '5.6s' },
  { left: '64%', size: 3, delay: '0.4s', duration: '4.9s' },
  { left: '78%', size: 2, delay: '1.9s', duration: '5.4s' },
  { left: '90%', size: 3, delay: '1.1s', duration: '4.7s' },
];

function getTempGlowColors(tempC: number | null | undefined): {
  primary: string;
  secondary: string;
} {
  if (tempC === null || tempC === undefined || !Number.isFinite(tempC)) {
    return {
      primary: 'rgba(148, 163, 184, 0.14)',
      secondary: 'rgba(148, 163, 184, 0.06)',
    };
  }
  if (tempC <= -15) {
    return {
      primary: 'rgba(59, 130, 246, 0.28)',
      secondary: 'rgba(99, 102, 241, 0.12)',
    };
  }
  if (tempC < 0) {
    return {
      primary: 'rgba(14, 165, 233, 0.24)',
      secondary: 'rgba(56, 189, 248, 0.1)',
    };
  }
  if (tempC < 10) {
    return {
      primary: 'rgba(6, 182, 212, 0.22)',
      secondary: 'rgba(56, 189, 248, 0.09)',
    };
  }
  if (tempC < 19) {
    return {
      primary: 'rgba(34, 197, 94, 0.2)',
      secondary: 'rgba(16, 185, 129, 0.08)',
    };
  }
  if (tempC < 27) {
    return {
      primary: 'rgba(245, 158, 11, 0.24)',
      secondary: 'rgba(251, 146, 60, 0.1)',
    };
  }
  return {
    primary: 'rgba(239, 68, 68, 0.24)',
    secondary: 'rgba(249, 115, 22, 0.11)',
  };
}

function formatUpdatedClock(updatedAt: number | undefined): string | null {
  if (!updatedAt || !Number.isFinite(updatedAt)) return null;
  const d = new Date(updatedAt);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const WeatherWidget = React.memo<WeatherWidgetProps>(({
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

  const { minTempC, maxTempC, markerPct } = useMemo(() => {
    if (!weather) {
      return { minTempC: null, maxTempC: null, markerPct: 50 };
    }
    const todayDaily = weather.daily7d?.[0] ?? weather.daily5d?.[0];
    let rawMin: number;
    let rawMax: number;

    if (todayDaily) {
      rawMin = todayDaily.tempMinC;
      rawMax = todayDaily.tempMaxC;
    } else if (weather.todayHours && weather.todayHours.length > 0) {
      const temps = weather.todayHours.map((h) => h.temperatureC);
      rawMin = Math.min(...temps);
      rawMax = Math.max(...temps);
    } else if (weather.hourly3h && weather.hourly3h.length > 0) {
      const temps = weather.hourly3h.map((h) => h.temperatureC);
      rawMin = Math.min(weather.temperatureC, ...temps);
      rawMax = Math.max(weather.temperatureC, ...temps);
    } else {
      rawMin = weather.temperatureC;
      rawMax = weather.temperatureC;
    }

    const lo = Math.round(Math.min(rawMin, weather.temperatureC));
    const hi = Math.round(Math.max(rawMax, weather.temperatureC));
    const span = hi - lo;
    const rawPct = span <= 0 ? 50 : ((weather.temperatureC - lo) / span) * 100;
    const clampedPct = Math.max(5, Math.min(95, rawPct));
    return { minTempC: lo, maxTempC: hi, markerPct: clampedPct };
  }, [weather]);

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
  const updatedTime = formatUpdatedClock(weather?.updatedAt);

  const mood = getWeatherMood(weather?.weatherCode, weather?.isDay ?? true);
  const moodStyle = MOOD_STYLES[mood];

  const hourlySlots = (weather?.hourly3h ?? []).slice(0, 3);
  const displaySlots =
    hourlySlots.length > 0
      ? hourlySlots
      : [
          { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
          { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
          { timeLabel: '—:—', temperatureC: null, weatherCode: undefined, isDay: true },
        ];

  const minDisplay = minTempC !== null ? formatSignedTemp(minTempC, tempUnit) : emptyTemp;
  const maxDisplay = maxTempC !== null ? formatSignedTemp(maxTempC, tempUnit) : emptyTemp;
  const tempGlow = getTempGlowColors(weather?.temperatureC);

  return (
    <section
      aria-label={t('Погода')}
      className={`h-full md-card overflow-hidden flex flex-col relative ${
        isColumn
          ? isExpandedStyle
            ? 'p-4 gap-3'
            : 'p-3.5 gap-2.5'
          : isExpandedStyle
            ? 'px-4 pt-3 pb-3.5 gap-2'
            : 'px-3.5 pt-2.5 pb-2.5 gap-1.5'
      }`}
    >
      {/* Soft internal ambient glow colored by current temperature */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(90% 105% at 18% 48%, ${tempGlow.primary} 0%, transparent 66%), radial-gradient(65% 75% at 92% 8%, ${tempGlow.secondary} 0%, transparent 68%)`,
        }}
      />

      {/* Subtle atmospheric precipitation overlay */}
      {(mood === 'rain' || mood === 'storm') && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {RAIN_DROPS.map((drop, i) => (
            <span
              key={i}
              className="weather-rain-streak"
              style={{
                left: drop.left,
                top: -drop.height,
                height: `${drop.height}px`,
                animationDelay: drop.delay,
                animationDuration: drop.duration,
              }}
            />
          ))}
        </div>
      )}
      {mood === 'snow' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {SNOW_FLAKES.map((flake, i) => (
            <span
              key={i}
              className="weather-snow-flake"
              style={{
                left: flake.left,
                top: -flake.size * 2,
                width: `${flake.size}px`,
                height: `${flake.size}px`,
                animationDelay: flake.delay,
                animationDuration: flake.duration,
              }}
            />
          ))}
        </div>
      )}

      {/* Header: Condition | Updated time + Refresh + Size */}
      <div className="relative z-10 flex items-center justify-between gap-2 shrink-0 min-h-[22px]">
        <span className="text-xs font-semibold text-zinc-900 dark:text-slate-100 truncate min-w-0">
          {conditionText}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {updatedTime && (
            <span className="text-[10px] font-mono-tabular text-zinc-500 dark:text-slate-400/90 whitespace-nowrap mr-0.5">
              {t('Обновлено в {}', updatedTime)}
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRefreshWeather();
            }}
            title={t('Обновить погоду')}
            aria-label={t('Обновить погоду')}
            className="w-6 h-6 rounded-lg flex items-center justify-center text-zinc-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-white car-transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
          </button>
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
        </div>
      </div>

      {/* Main clickable body */}
      <button
        type="button"
        onClick={onOpenFullWeather}
        disabled={!onOpenFullWeather}
        title={onOpenFullWeather ? t('Открыть подробный прогноз погоды') : undefined}
        className={`relative z-10 flex-1 min-h-0 w-full flex flex-col justify-between text-left ${
          onOpenFullWeather ? 'cursor-pointer hover:opacity-95' : 'cursor-default'
        } transition-opacity duration-200 ${weatherLoading ? 'opacity-70' : 'opacity-100'} ${
          isColumn ? 'gap-3' : 'gap-1.5'
        }`}
      >
        {/* Hero row: Big temp + Feels/Humidity + Circular tinted badge */}
        <div
          className={`flex items-center justify-between gap-2 min-w-0 ${
            isColumn ? 'flex-1 flex-col justify-center text-center gap-3' : 'flex-1'
          }`}
        >
          {isColumn ? (
            <>
              <div
                className={`w-16 h-16 rounded-full flex items-center justify-center shrink-0 ${moodStyle.badgeBg} ${moodStyle.iconColor}`}
              >
                {renderWeatherGlyph(weather?.weatherCode, weather?.isDay ?? true, 'w-8 h-8')}
              </div>
              <div className="font-mono-tabular font-bold text-7xl leading-none tracking-tight text-zinc-900 dark:text-white">
                {tempDisplay}
              </div>
              <div className="space-y-0.5 text-xs text-zinc-600 dark:text-slate-300/90 font-mono-tabular">
                <div>{t('Ощущается как {}', feelsDisplay)}</div>
                <div>
                  {weather ? t('Влажность {}%', weather.humidityPct) : t('Влажность {}%', '—')}
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`font-mono-tabular font-bold leading-none tracking-tight text-zinc-900 dark:text-white shrink-0 ${
                  isExpandedStyle ? 'text-6xl' : 'text-[54px]'
                }`}
              >
                {tempDisplay}
              </div>
              <div className="min-w-0 flex flex-col justify-center gap-0.5">
                <div className="text-[11px] leading-tight text-zinc-600 dark:text-slate-300/90 truncate">
                  {t('Ощущается как {}', feelsDisplay)}
                </div>
                <div className="text-[11px] leading-tight text-zinc-600 dark:text-slate-300/90 truncate">
                  {weather ? t('Влажность {}%', weather.humidityPct) : t('Влажность {}%', '—')}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Column-only wind/humidity pills & 3-slot vertical forecast */}
        {isColumn && (
          <>
            <div className="grid grid-cols-2 gap-2 shrink-0">
              <div className="rounded-xl bg-black/5 dark:bg-white/5 px-2.5 py-2 flex items-center gap-2 min-w-0">
                <Wind className="w-3.5 h-3.5 text-zinc-500 dark:text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400 leading-none">
                    {t('Ветер')}
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-zinc-900 dark:text-slate-100 truncate mt-0.5">
                    {weather ? t('{} км/ч', weather.windKmh) : '—'}
                  </div>
                </div>
              </div>
              <div className="rounded-xl bg-black/5 dark:bg-white/5 px-2.5 py-2 flex items-center gap-2 min-w-0">
                <Droplets className="w-3.5 h-3.5 text-zinc-500 dark:text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400 leading-none">
                    {t('Влажность')}
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-zinc-900 dark:text-slate-100 truncate mt-0.5">
                    {weather ? `${weather.humidityPct}%` : '—'}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 shrink-0">
              {displaySlots.map((slot, idx) => (
                <div
                  key={`${slot.timeLabel}-${idx}`}
                  className="rounded-xl bg-black/5 dark:bg-white/5 py-2 px-1 flex flex-col items-center justify-center gap-1 min-w-0"
                >
                  <span className="text-[10px] font-mono-tabular text-zinc-500 dark:text-slate-400 leading-none whitespace-nowrap">
                    {slot.timeLabel}
                  </span>
                  <span className="text-zinc-700 dark:text-slate-200">
                    {renderWeatherGlyph(slot.weatherCode, slot.isDay, 'w-4 h-4')}
                  </span>
                  <span className="text-xs font-mono-tabular font-semibold text-zinc-900 dark:text-white leading-none whitespace-nowrap">
                    {slot.temperatureC !== null
                      ? formatSignedTemp(slot.temperatureC, tempUnit)
                      : '—°'}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Min — Rainbow spectrum bar — Max */}
        <div className="flex items-center gap-2 shrink-0 min-w-0 pb-0.5">
          <span className="text-[11px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
            {t('Мин: {}', minDisplay)}
          </span>
          <div className="relative flex-1 h-1.5 rounded-full weather-spectrum-bar min-w-[40px]">
            <span
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white ring-2 ring-zinc-900/80 dark:ring-[#11151d] shadow-sm transition-all duration-300"
              style={{ left: `${markerPct}%` }}
            />
          </div>
          <span className="text-[11px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
            {t('Макс: {}', maxDisplay)}
          </span>
        </div>
      </button>
    </section>
  );
});
