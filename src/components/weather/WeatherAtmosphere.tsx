import React, { useMemo } from 'react';
import type { WeatherData } from '../../hooks/useWeather';

export type PrecipitationKind = 'none' | 'rain' | 'snow' | 'sleet' | 'storm';
export type PrecipitationIntensity = 'light' | 'moderate' | 'heavy';

export interface PrecipitationProfile {
  kind: PrecipitationKind;
  intensity: PrecipitationIntensity;
  windTiltDeg: number;
  windDriftPx: number;
}

export function classifyPrecipitation(
  weather: Pick<WeatherData, 'weatherCode' | 'precipitationMm' | 'windKmh' | 'temperatureC'> | null | undefined,
): PrecipitationProfile {
  if (!weather) {
    return { kind: 'none', intensity: 'light', windTiltDeg: 10, windDriftPx: 10 };
  }

  const code = weather.weatherCode;
  const precipMm = weather.precipitationMm ?? 0;
  const windKmh = Math.max(0, weather.windKmh ?? 0);
  const windTiltDeg = Math.round(Math.max(8, Math.min(24, 8 + windKmh * 0.36)));
  const windDriftPx = Math.round(Math.max(8, Math.min(28, 8 + windKmh * 0.45)));

  let kind: PrecipitationKind = 'none';
  if (code >= 95 && code <= 99) {
    kind = 'storm';
  } else if (code === 56 || code === 57 || code === 66 || code === 67) {
    kind = 'sleet';
  } else if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    kind = 'snow';
  } else if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) {
    kind = 'rain';
  } else if (precipMm >= 0.2) {
    kind = weather.temperatureC <= 0.5 ? 'snow' : 'rain';
  }

  if (kind === 'none') {
    return { kind, intensity: 'light', windTiltDeg, windDriftPx };
  }

  let intensity: PrecipitationIntensity = 'moderate';
  if (
    kind === 'storm' ||
    code === 65 ||
    code === 75 ||
    code === 82 ||
    code === 86 ||
    code === 67 ||
    precipMm >= 3.5
  ) {
    intensity = 'heavy';
  } else if (
    code === 51 ||
    code === 56 ||
    code === 61 ||
    code === 71 ||
    code === 77 ||
    code === 80 ||
    code === 85 ||
    (precipMm > 0 && precipMm < 0.8)
  ) {
    intensity = 'light';
  }

  return { kind, intensity, windTiltDeg, windDriftPx };
}

interface RainDropSpec {
  leftPct: number;
  heightPx: number;
  delaySec: number;
  durationSec: number;
  opacity: number;
  widthPx: number;
}

interface SnowFlakeSpec {
  leftPct: number;
  sizePx: number;
  delaySec: number;
  durationSec: number;
  opacity: number;
  driftMul: number;
}

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function buildRainDrops(count: number, intensity: PrecipitationIntensity): RainDropSpec[] {
  const baseDur = intensity === 'heavy' ? 0.72 : intensity === 'moderate' ? 0.98 : 1.32;
  const baseHeight = intensity === 'heavy' ? 16 : intensity === 'moderate' ? 12 : 9;
  const baseOpacity = intensity === 'heavy' ? 0.82 : intensity === 'moderate' ? 0.65 : 0.48;

  return Array.from({ length: count }, (_, idx) => {
    const r1 = seededUnit(idx + 11);
    const r2 = seededUnit(idx + 47);
    const r3 = seededUnit(idx + 89);
    const leftPct = 2 + (idx / Math.max(1, count - 1)) * 96 + (r1 - 0.5) * 4;
    const depth = r2;
    return {
      leftPct: Math.max(1, Math.min(99, Math.round(leftPct * 10) / 10)),
      heightPx: Math.round(baseHeight + depth * 7),
      delaySec: Number((r3 * baseDur * 1.4).toFixed(2)),
      durationSec: Number((baseDur + (1 - depth) * 0.42).toFixed(2)),
      opacity: Number((baseOpacity * (0.55 + depth * 0.45)).toFixed(2)),
      widthPx: depth > 0.72 && intensity === 'heavy' ? 1.8 : 1.3,
    };
  });
}

function buildSnowFlakes(count: number, intensity: PrecipitationIntensity): SnowFlakeSpec[] {
  const baseDur = intensity === 'heavy' ? 3.2 : intensity === 'moderate' ? 4.4 : 5.6;
  const baseOpacity = intensity === 'heavy' ? 0.92 : intensity === 'moderate' ? 0.78 : 0.62;

  return Array.from({ length: count }, (_, idx) => {
    const r1 = seededUnit(idx + 131);
    const r2 = seededUnit(idx + 173);
    const r3 = seededUnit(idx + 227);
    const leftPct = 3 + (idx / Math.max(1, count - 1)) * 94 + (r1 - 0.5) * 5;
    const depth = r2;
    return {
      leftPct: Math.max(2, Math.min(98, Math.round(leftPct * 10) / 10)),
      sizePx: Number((2 + depth * (intensity === 'heavy' ? 3.4 : 2.6)).toFixed(1)),
      delaySec: Number((r3 * baseDur * 1.1).toFixed(2)),
      durationSec: Number((baseDur + (1 - depth) * 2.1).toFixed(2)),
      opacity: Number((baseOpacity * (0.48 + depth * 0.52)).toFixed(2)),
      driftMul: r1 > 0.5 ? 1 : -0.85,
    };
  });
}

interface WeatherAtmosphereProps {
  weather: WeatherData | null;
  reduceMotion?: boolean;
  /** Compact widget cards use fewer particles; column/tall cards can show slightly denser snowfall/rain */
  density?: 'compact' | 'column';
  /** Subtle ambient top tint matching rain/storm/snow */
  showWash?: boolean;
}

export const WeatherAtmosphere = React.memo<WeatherAtmosphereProps>(({
  weather,
  reduceMotion = false,
  density = 'compact',
  showWash = true,
}) => {
  const profile = useMemo(() => classifyPrecipitation(weather), [weather]);

  const { rainDrops, snowFlakes } = useMemo(() => {
    if (profile.kind === 'none') {
      return { rainDrops: [] as RainDropSpec[], snowFlakes: [] as SnowFlakeSpec[] };
    }
    const scale = density === 'column' ? 1.25 : 1;
    const rainBase =
      profile.intensity === 'heavy' ? 24 : profile.intensity === 'moderate' ? 17 : 11;
    const snowBase =
      profile.intensity === 'heavy' ? 22 : profile.intensity === 'moderate' ? 15 : 9;

    if (profile.kind === 'rain' || profile.kind === 'storm') {
      return {
        rainDrops: buildRainDrops(Math.round(rainBase * scale), profile.intensity),
        snowFlakes: [] as SnowFlakeSpec[],
      };
    }
    if (profile.kind === 'snow') {
      return {
        rainDrops: [] as RainDropSpec[],
        snowFlakes: buildSnowFlakes(Math.round(snowBase * scale), profile.intensity),
      };
    }
    // Sleet: crisp mix of rain streaks and snow flakes
    return {
      rainDrops: buildRainDrops(Math.round(rainBase * 0.55 * scale), profile.intensity),
      snowFlakes: buildSnowFlakes(Math.round(snowBase * 0.5 * scale), profile.intensity),
    };
  }, [profile.kind, profile.intensity, density]);

  if (profile.kind === 'none') {
    return null;
  }

  const washGradient =
    profile.kind === 'storm'
      ? 'radial-gradient(120% 75% at 50% -10%, rgba(124, 58, 237, 0.14) 0%, rgba(56, 189, 248, 0.08) 42%, transparent 78%)'
      : profile.kind === 'snow'
        ? 'radial-gradient(120% 75% at 50% -10%, rgba(186, 230, 253, 0.18) 0%, rgba(148, 163, 184, 0.07) 48%, transparent 78%)'
        : 'radial-gradient(120% 75% at 50% -10%, rgba(56, 189, 248, 0.14) 0%, rgba(14, 165, 233, 0.05) 46%, transparent 78%)';

  const cssVars = {
    '--rain-tilt': `${profile.windTiltDeg}deg`,
    '--rain-drift': `${Math.round(-profile.windTiltDeg * 2.2)}px`,
  } as React.CSSProperties;

  return (
    <div
      aria-hidden="true"
      data-weather-effect={profile.kind}
      data-weather-intensity={profile.intensity}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={cssVars}
    >
      {showWash && (
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{ background: washGradient }}
        />
      )}

      {profile.kind === 'storm' && !reduceMotion && (
        <div className="absolute inset-0 weather-storm-flash" />
      )}

      {rainDrops.map((drop, i) => (
        <span
          key={`r-${i}`}
          className={`weather-rain-streak ${reduceMotion ? 'weather-particle-static' : ''}`}
          style={{
            left: `${drop.leftPct}%`,
            top: reduceMotion ? `${12 + ((i * 19) % 72)}%` : `${-drop.heightPx - 6}px`,
            width: `${drop.widthPx}px`,
            height: `${drop.heightPx}px`,
            opacity: reduceMotion ? drop.opacity * 0.45 : drop.opacity,
            animationDelay: reduceMotion ? undefined : `${drop.delaySec}s`,
            animationDuration: reduceMotion ? undefined : `${drop.durationSec}s`,
          }}
        />
      ))}

      {snowFlakes.map((flake, i) => (
        <span
          key={`s-${i}`}
          className={`weather-snow-flake ${reduceMotion ? 'weather-particle-static' : ''}`}
          style={
            {
              left: `${flake.leftPct}%`,
              top: reduceMotion ? `${10 + ((i * 23) % 76)}%` : `${-flake.sizePx * 3}px`,
              width: `${flake.sizePx}px`,
              height: `${flake.sizePx}px`,
              opacity: reduceMotion ? flake.opacity * 0.5 : flake.opacity,
              animationDelay: reduceMotion ? undefined : `${flake.delaySec}s`,
              animationDuration: reduceMotion ? undefined : `${flake.durationSec}s`,
              '--snow-drift': `${Math.round(profile.windDriftPx * flake.driftMul)}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
});
