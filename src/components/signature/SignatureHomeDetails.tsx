import React, { useEffect, useState } from 'react';
import { Cloud, CloudSun, CloudRain, CloudSnow, CloudLightning, CloudFog, Moon, Sun, ParkingSquare } from 'lucide-react';
import type { BackgroundStyle, InterfaceTheme, LanguageCode, SpeedUnitMode, TempUnit } from '../../types/launcher';
import type { WeatherData } from '../../hooks/useWeather';
import { describeWmoCode } from '../../hooks/useWeather';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { convertSpeedValue, speedUnitLabel } from '../../utils/units';
import { t, useLang } from '../../utils/i18n';
import { computeParkingTimerStatus, formatParkingDuration, loadParkingSpot, PARKING_CHANGED_EVENT } from '../../utils/parking';
import { LauncherBackground } from '../LauncherBackground';
import { signatureWallpaperUrl } from '../../utils/signatureWallpaper';

/** The original wallpaper is loaded directly; no image replacement or filters. */
export const SignatureWallpaper = React.memo(function SignatureWallpaper({ style, isDark }: { style: BackgroundStyle; isDark: boolean }) {
  const image = signatureWallpaperUrl(style, isDark);
  return (
    <div className="signature-wallpaper" data-signature-wallpaper={style} aria-hidden="true">
      {image ? <img src={image} alt="" draggable={false} /> : <LauncherBackground style={style} variant="home" idPrefix="signature-wall" />}
      <div className="signature-wallpaper-scrim" />
    </div>
  );
});

const speedTicks = Array.from({ length: 31 }, (_, index) => {
  const angle = (135 + index * 9) * Math.PI / 180;
  const radius = index % 5 === 0 ? 45 : 49;
  return {
    x1: 60 + Math.cos(angle) * radius, y1: 60 + Math.sin(angle) * radius,
    x2: 60 + Math.cos(angle) * 54, y2: 60 + Math.sin(angle) * 54,
  };
});

export function SignatureSpeedReadout({ theme, speedKmh, source, speedUnit, language, overLimit, onOpen }: {
  theme: InterfaceTheme;
  speedKmh: number | null;
  source: 'OBD' | 'GPS' | null;
  speedUnit: SpeedUnitMode;
  language: LanguageCode;
  overLimit: boolean;
  onOpen: () => void;
}) {
  useLang();
  const value = speedKmh !== null && Number.isFinite(speedKmh) && speedKmh >= 0 ? convertSpeedValue(speedKmh, speedUnit, language) : null;
  const max = convertSpeedValue(240, speedUnit, language) ?? 240;
  const progress = value === null ? 0 : Math.max(0, Math.min(1, value / max));
  const showArc = theme === 'obsidian';
  return (
    <button type="button" className="signature-speed" data-signature-speed={theme} data-over-limit={overLimit ? 'true' : undefined}
      data-speed-available={value !== null} onClick={onOpen} aria-label={t('Поездка и скорость')}>
      {showArc && <svg aria-hidden="true" viewBox="0 0 120 120" className="signature-speed-dial">
        {speedTicks.map((tick, i) => <line key={i} {...tick} strokeWidth={i % 5 === 0 ? 2.1 : 1.4}
          className={value !== null && i / 30 <= progress && progress > 0 ? 'signature-tick-on' : 'signature-tick-off'} strokeLinecap="round" />)}
      </svg>}
      <span className="signature-speed-reading">
        <strong className="signature-speed-value font-mono-tabular">{value ?? '—'}</strong>
        <span className="signature-speed-unit">{speedUnitLabel(speedUnit, language)}</span>
        {source && value !== null && <small>{source}</small>}
      </span>
      {showArc && <span className="signature-speed-scale" aria-hidden="true"><span>0</span><span>{max}</span></span>}
    </button>
  );
}

export function SignatureWeatherReadout({ weather, tempUnit, onOpen }: { weather: WeatherData | null; tempUnit: TempUnit; onOpen?: () => void }) {
  useLang();
  const code = weather?.weatherCode;
  const Glyph = code === 0 ? (weather?.isDay ? Sun : Moon)
    : code === 1 || code === 2 ? CloudSun
    : code === 45 || code === 48 ? CloudFog
    : code !== undefined && ((code >= 71 && code <= 77) || code === 85 || code === 86) ? CloudSnow
    : code !== undefined && code >= 95 ? CloudLightning
    : code !== undefined && code >= 51 ? CloudRain : Cloud;
  const c = weather && Number.isFinite(weather.temperatureC) ? Math.round(convTemp(weather.temperatureC, tempUnit)) : null;
  return <button type="button" className="signature-weather" onClick={onOpen} disabled={!onOpen} aria-label={t('Погода')}>
    <Glyph size={23} aria-hidden="true" />
    <strong className="font-mono-tabular">{c === null ? '—' : `${c > 0 ? '+' : ''}${c}${tempUnitLabel(tempUnit)}`}</strong>
    {weather && <span>{describeWmoCode(weather.weatherCode)}</span>}
  </button>;
}

/** Read-only shortcut to the existing parking module. It neither starts nor
 * resets a timer accidentally and observes changes from other screens. */
export function SignatureParkingShortcut({ onOpen }: { onOpen: () => void }) {
  useLang();
  const [spot, setSpot] = useState(loadParkingSpot);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const sync = () => { setSpot(loadParkingSpot()); setNow(Date.now()); };
    window.addEventListener(PARKING_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PARKING_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  useEffect(() => {
    if (!spot) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [spot]);
  const timer = spot ? computeParkingTimerStatus(spot, now) : null;
  const display = timer ? (timer.isExpired ? '+' : '') + formatParkingDuration(timer.remainingMs ?? timer.elapsedMs) : '—';
  return <button type="button" className="vision-hero-action signature-parking" onClick={onOpen} aria-label={t('Парковка')}
    data-parking-state={timer?.isExpired ? 'expired' : timer?.isWarning ? 'warning' : timer ? 'active' : 'idle'}>
    <ParkingSquare size={23} aria-hidden="true" /><span><strong>{t('Парковка')}</strong><small className="font-mono-tabular" data-signature-parking-value>{display}</small></span>
  </button>;
}
