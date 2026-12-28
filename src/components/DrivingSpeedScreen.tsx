import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudSnow,
  CloudSun,
  Disc3,
  LockKeyholeOpen,
  Moon,
  Navigation,
  Radio,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CloudRainSolid } from './icons/SolidIcons';
import { useNow } from '../hooks/useNow';
import type { WeatherData } from '../hooks/useWeather';
import { describeWmoCode } from '../hooks/useWeather';
import type {
  BackgroundStyle,
  DistanceUnitMode,
  EcoScoreSummary,
  FatigueStatus,
  LanguageCode,
  MediaSource,
  MediaTrack,
  OsmHazardAlert,
  SpeedUnitMode,
  TempUnit,
  TimeFormatMode,
} from '../types/launcher';
import type { ExternalMediaSessionState } from '../types/nativeBridge';
import { formatDriveDurationShort } from '../utils/longTripAssistant';
import { convTemp, tempUnitLabel } from '../utils/obdDiagnostics';
import { playSpeedLimitBeep, primeAlertAudio } from '../utils/soundAlert';
import { convertSpeedValue, formatDistanceValue, speedUnitLabel } from '../utils/units';
import { formatNumber, getAppLocale, t, useLang } from '../utils/i18n';
import { LauncherBackground } from './LauncherBackground';

interface DrivingSpeedScreenProps {
  open: boolean;
  isTestMode: boolean;
  timeFormat: TimeFormatMode;
  showSeconds: boolean;
  weather: WeatherData | null;
  tempUnit?: TempUnit;
  speedKmh: number | null;
  speedSource?: 'OBD' | 'GPS' | null;
  speedUnit?: SpeedUnitMode;
  distanceUnit?: DistanceUnitMode;
  tripKm?: number | null;
  avgSpeedKmh?: number | null;
  driveMinutes?: number | null;
  language?: LanguageCode;
  speedLimitAlert: boolean;
  speedLimitKmh: number;
  manualSpeedLimitKmh?: number;
  roadAssistEnabled?: boolean;
  roadSpeedLimitKmh?: number | null;
  lastKnownRoadLimitKmh?: number | null;
  streetName?: string | null;
  upcomingHazard?: OsmHazardAlert | null;
  inTunnel?: boolean;
  obdConnected?: boolean;
  rpm?: number | null;
  rpmWarn?: number;
  rpmCrit?: number;
  backgroundStyle?: BackgroundStyle;
  reduceMotion: boolean;
  volume: number;
  isPlaying: boolean;
  currentTrack: MediaTrack | null;
  activeSource?: MediaSource;
  fmFrequency?: string;
  externalMedia?: ExternalMediaSessionState | null;
  usingExternalMedia?: boolean;
  ecoScoreEnabled?: boolean;
  ecoSummary?: EcoScoreSummary;
  fatigueStatus?: FatigueStatus;
  onMarkRested?: () => void;
  onSnoozeFatigue?: () => void;
  onFindRestStop?: () => void;
  onToggleMute: () => void;
  onExitTest: () => void;
  onUnlock: () => void;
}

const UNLOCK_HOLD_MS = 1500;

function renderWeatherIcon(code: number | undefined, isDay: boolean, className: string) {
  if (code === undefined) return <Cloud className={className} fill="currentColor" />;
  if (code === 0) return isDay ? <Sun className={className} fill="currentColor" /> : <Moon className={className} fill="currentColor" />;
  if (code === 1 || code === 2) return <CloudSun className={className} />;
  if (code === 45 || code === 48) return <CloudFog className={className} />;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return <CloudRainSolid className={className} />;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return <CloudSnow className={className} />;
  if (code >= 95 && code <= 99) return <CloudLightning className={className} />;
  return <Cloud className={className} fill="currentColor" />;
}

export const DrivingSpeedScreen: React.FC<DrivingSpeedScreenProps> = ({
  open,
  isTestMode,
  timeFormat,
  showSeconds,
  weather,
  tempUnit = 'c',
  speedKmh,
  speedSource = null,
  speedUnit = 'auto',
  distanceUnit = 'same',
  tripKm = null,
  avgSpeedKmh = null,
  driveMinutes = null,
  language = 'auto',
  speedLimitAlert,
  speedLimitKmh,
  manualSpeedLimitKmh,
  roadAssistEnabled = true,
  roadSpeedLimitKmh = null,
  lastKnownRoadLimitKmh = null,
  streetName = null,
  upcomingHazard = null,
  inTunnel = false,
  obdConnected = false,
  rpm = null,
  rpmWarn = 5200,
  rpmCrit = 6000,
  backgroundStyle = 'orbit',
  reduceMotion,
  volume,
  isPlaying,
  currentTrack,
  activeSource = 'local',
  fmFrequency = '101.2',
  externalMedia = null,
  usingExternalMedia = false,
  ecoScoreEnabled = true,
  ecoSummary,
  fatigueStatus,
  onMarkRested,
  onSnoozeFatigue,
  onFindRestStop,
  onToggleMute,
  onExitTest,
  onUnlock,
}) => {
  useLang();
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const [artworkError, setArtworkError] = useState<boolean>(false);
  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const unlockedFiredRef = useRef<boolean>(false);
  const lastBeepAtRef = useRef<number>(0);
  const wasOverLimitRef = useRef<boolean>(false);

  const rawSpeedKmh = speedKmh !== null && Number.isFinite(speedKmh) && speedKmh >= 0 ? Math.round(speedKmh) : null;
  const displaySpeed =
    rawSpeedKmh !== null ? (convertSpeedValue(rawSpeedKmh, speedUnit, language) ?? '—') : '—';
  const manualFallbackLimit = speedLimitAlert
    ? (manualSpeedLimitKmh ?? speedLimitKmh)
    : null;
  const limitSource: 'osm' | 'last' | 'manual' | null =
    roadAssistEnabled && roadSpeedLimitKmh !== null
      ? 'osm'
      : roadAssistEnabled && lastKnownRoadLimitKmh !== null
        ? 'last'
        : manualFallbackLimit !== null
          ? 'manual'
          : null;
  const resolvedLimitKmh =
    limitSource === 'osm'
      ? roadSpeedLimitKmh
      : limitSource === 'last'
        ? lastKnownRoadLimitKmh
        : manualFallbackLimit;
  const displayRoadLimit =
    resolvedLimitKmh !== null
      ? convertSpeedValue(resolvedLimitKmh, speedUnit, language)
      : null;
  const roadLimitTitle =
    displayRoadLimit === null
      ? undefined
      : limitSource === 'osm'
        ? t('Ограничение скорости: {}', displayRoadLimit)
        : limitSource === 'last'
          ? t('Последний известный лимит: {}', displayRoadLimit)
          : t('Заданный вручную лимит: {}', displayRoadLimit);
  const roadLimitRingClass =
    limitSource === 'osm'
      ? 'border-red-600 bg-white text-zinc-900'
      : limitSource === 'last'
        ? 'border-red-500/75 bg-white/95 text-zinc-800'
        : 'border-red-500/60 border-dashed bg-white/90 text-zinc-700';
  const speedUnitText = speedUnitLabel(speedUnit, language);
  const isOverspeed = open && speedLimitAlert && rawSpeedKmh !== null && rawSpeedKmh > speedLimitKmh;
  const overspeedDeltaDisplay =
    isOverspeed && rawSpeedKmh !== null
      ? Math.max(
          1,
          convertSpeedValue(rawSpeedKmh - speedLimitKmh, speedUnit, language) ??
            Math.round(rawSpeedKmh - speedLimitKmh),
        )
      : null;
  const effectiveLimitDisplay = convertSpeedValue(speedLimitKmh, speedUnit, language) ?? speedLimitKmh;
  const hasTripDist = tripKm !== null && Number.isFinite(tripKm);
  const hasAvgSpeed = avgSpeedKmh !== null && Number.isFinite(avgSpeedKmh);
  const hasDriveTime = driveMinutes !== null && Number.isFinite(driveMinutes);
  const hasTripStats = hasTripDist || hasAvgSpeed || hasDriveTime;
  const isMuted = volume <= 0;

  const hasLiveRpm = obdConnected && rpm !== null && Number.isFinite(rpm);
  const safeRpm = hasLiveRpm ? Math.max(0, Math.round(rpm)) : 0;
  const safeWarnRpm = Math.max(2500, rpmWarn);
  const safeCritRpm = Math.max(safeWarnRpm + 400, rpmCrit);
  const maxGaugeRpm = Math.max(7000, Math.ceil((safeCritRpm + 800) / 500) * 500);
  const rpmRatio = Math.max(0, Math.min(1, safeRpm / maxGaugeRpm));
  const rpmZone: 'normal' | 'warn' | 'crit' =
    safeRpm >= safeCritRpm
      ? 'crit'
      : safeRpm >= Math.round(safeWarnRpm * 0.82)
        ? 'warn'
        : 'normal';
  const rpmStrokeColor =
    rpmZone === 'crit' ? '#EF4444' : rpmZone === 'warn' ? '#F59E0B' : '#38BDF8';

  const gaugeRadius = 184;
  const gaugeCirc = 2 * Math.PI * gaugeRadius;
  const gaugeArcSpan = (240 / 360) * gaugeCirc;
  const activeArcLength = rpmRatio * gaugeArcSpan;
  const redStartRatio = Math.max(0, Math.min(1, safeCritRpm / maxGaugeRpm));
  const redArcLength = (1 - redStartRatio) * gaugeArcSpan;
  const thousandsSteps = Math.floor(maxGaugeRpm / 1000);

  const isFm = activeSource === 'fm' && !usingExternalMedia;
  const artworkUrl =
    currentTrack?.coverArtUrl || (usingExternalMedia ? externalMedia?.artworkDataUrl : undefined);

  useEffect(() => {
    setArtworkError(false);
  }, [artworkUrl]);

  const clock = useNow(showSeconds ? 1000 : 60_000);
  const timeStr = clock.toLocaleTimeString(getAppLocale(language), {
    hour: '2-digit',
    minute: '2-digit',
    ...(showSeconds ? { second: '2-digit' } : {}),
    ...(timeFormat === '12' ? { hour12: true } : timeFormat === '24' ? { hour12: false } : {}),
  });

  const displayTemp = weather ? Math.round(convTemp(weather.temperatureC, tempUnit)) : null;
  const tempText =
    displayTemp !== null
      ? `${displayTemp > 0 ? `+${displayTemp}` : displayTemp}${tempUnitLabel(tempUnit)}`
      : null;

  // Audible speed warning beep while in Driving Mode when speed exceeds configured limit
  useEffect(() => {
    if (!open || !speedLimitAlert || isMuted || rawSpeedKmh === null) {
      wasOverLimitRef.current = false;
      return;
    }
    if (!isOverspeed) {
      if (rawSpeedKmh <= speedLimitKmh - 2) {
        wasOverLimitRef.current = false;
      }
      return;
    }
    const nowTs = Date.now();
    const minCooldownMs = 4500;
    if (!wasOverLimitRef.current && nowTs - lastBeepAtRef.current >= minCooldownMs) {
      wasOverLimitRef.current = true;
      lastBeepAtRef.current = nowTs;
      playSpeedLimitBeep();
    } else {
      wasOverLimitRef.current = true;
    }
    const id = window.setInterval(() => {
      const ts = Date.now();
      if (ts - lastBeepAtRef.current >= minCooldownMs) {
        lastBeepAtRef.current = ts;
        playSpeedLimitBeep();
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [open, speedLimitAlert, isMuted, isOverspeed, rawSpeedKmh, speedLimitKmh]);

  const cancelHold = useCallback(() => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdStartRef.current = null;
    unlockedFiredRef.current = false;
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  useEffect(() => {
    if (!open) {
      cancelHold();
      wasOverLimitRef.current = false;
    } else {
      primeAlertAudio();
    }
  }, [open, cancelHold]);

  useEffect(() => {
    return () => {
      if (holdRafRef.current !== null) {
        window.cancelAnimationFrame(holdRafRef.current);
      }
    };
  }, []);

  const startHold = useCallback(() => {
    if (holdStartRef.current !== null) return;
    holdStartRef.current = performance.now();
    unlockedFiredRef.current = false;
    setIsHolding(true);
    setHoldProgress(0);

    const tick = (ts: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = ts - holdStartRef.current;
      const ratio = Math.min(1, elapsed / UNLOCK_HOLD_MS);
      setHoldProgress(ratio);

      if (ratio >= 1 && !unlockedFiredRef.current) {
        unlockedFiredRef.current = true;
        cancelHold();
        onUnlock();
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(tick);
    };

    holdRafRef.current = window.requestAnimationFrame(tick);
  }, [cancelHold, onUnlock]);

  if (!open) return null;

  const trackTitle = isFm
    ? t('FM {} МГц', fmFrequency)
    : currentTrack?.title || (activeSource === 'bluetooth' ? 'Bluetooth Audio' : t('Нет активного трека'));
  const trackSubtitle = isFm
    ? t('FM Радио ГУ')
    : currentTrack?.artist || externalMedia?.appName || t('Воспроизведение не активно');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Экран режима вождения')}
      data-gesture-surface="true"
      data-vision-drive="true"
      className={`dark absolute inset-0 z-[65] flex flex-col justify-between bg-[#101010] text-white select-none overflow-hidden ${
        reduceMotion ? '' : 'md-driving-spring-in'
      }`}
    >
      {/* Darkened Automotive Ambient Backdrop + Center HUD Vignette */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden text-white">
        <div className="w-full h-full opacity-50">
          <LauncherBackground style={backgroundStyle} variant="driving" />
        </div>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(13,15,18,0.82)_0%,rgba(13,15,18,0.56)_46%,rgba(13,15,18,0.88)_100%)]" />
      </div>

      {/* Top Row: Time + Weather on left, Exit test + Hold-to-unlock on right */}
      <header className="relative z-10 shrink-0 flex items-start justify-between gap-4 px-5 sm:px-7 pt-3.5 sm:pt-5">
        <div className="inline-flex flex-col items-start min-w-0 max-w-[260px] sm:max-w-[360px]">
          <div className="font-mono-tabular text-xl sm:text-2xl font-bold tracking-tight text-white leading-none">
            {timeStr}
          </div>
          <div aria-hidden="true" className="w-full h-px bg-white/20 my-1.5" />
          <div className="flex items-center gap-1.5 text-xs sm:text-sm text-zinc-300 min-w-0 w-full">
            {weather && tempText ? (
              <>
                {renderWeatherIcon(
                  weather.weatherCode,
                  weather.isDay,
                  'w-4 h-4 shrink-0 text-[var(--accent-color)]',
                )}
                <span className="font-mono-tabular font-semibold text-white shrink-0">
                  {tempText}
                </span>
                <span aria-hidden="true" className="text-zinc-500 shrink-0">
                  ·
                </span>
                <span className="truncate text-zinc-300">
                  {describeWmoCode(weather.weatherCode)}
                </span>
              </>
            ) : (
              <>
                <Cloud className="w-4 h-4 shrink-0 text-zinc-400" />
                <span className="text-zinc-400 truncate">{t('Нет данных о погоде')}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {isTestMode && (
            <button
              type="button"
              data-gesture-ignore="true"
              onClick={onExitTest}
              className="min-h-[48px] px-4 sm:px-5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-sm font-semibold text-white inline-flex items-center gap-2.5 car-transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-4 h-4 text-zinc-300 shrink-0" />
              <span>{t('Завершить тест')}</span>
            </button>
          )}

          <button
            type="button"
            data-gesture-ignore="true"
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onPointerCancel={cancelHold}
            onKeyDown={(e) => {
              if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                e.preventDefault();
                startHold();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                cancelHold();
              }
            }}
            title={t('Удерживайте 1.5 секунды для снятия блокировки')}
            aria-label={t('Снять блок, удерживайте полторы секунды')}
            className={`relative w-[50px] h-[50px] sm:w-[54px] sm:h-[54px] rounded-full flex items-center justify-center car-transition cursor-pointer shrink-0 touch-none ${
              isHolding
                ? 'bg-white/[0.14] text-white'
                : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200'
            }`}
          >
            {isHolding && (
              <svg
                aria-hidden="true"
                viewBox="0 0 54 54"
                className="pointer-events-none absolute inset-0 w-full h-full"
              >
                <circle
                  cx="27"
                  cy="27"
                  r="25"
                  fill="none"
                  stroke="var(--accent-color)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={157.08}
                  strokeDashoffset={157.08 * (1 - holdProgress)}
                  transform="rotate(-90 27 27)"
                />
              </svg>
            )}
            <LockKeyholeOpen className="relative z-10 w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Center: Left Alerts Wing + Central Speedometer Gauge + Right Trip Stats Wing */}
      <div className="vision-drive-body relative z-10 flex-1 min-h-0 flex items-center justify-center px-4 sm:px-6 text-center overflow-hidden">
        <div data-vision-drive-detail={Boolean((isOverspeed && overspeedDeltaDisplay !== null) || upcomingHazard || inTunnel || fatigueStatus?.due || hasTripStats)} className="vision-drive-grid w-full max-w-5xl grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-5 lg:gap-7">
          {/* Left Wing: Overspeed / Hazard / Fatigue alerts */}
          <div className="vision-drive-alerts min-w-0 flex flex-col items-center sm:items-end justify-center gap-3 order-1">
            {isOverspeed && overspeedDeltaDisplay !== null && (
              <div
                role="status"
                aria-live="polite"
                className={`w-full sm:w-auto sm:min-w-[176px] sm:max-w-[265px] sm:border-r sm:border-red-400/50 divide-y divide-red-400/35 text-center sm:text-right ${
                  reduceMotion ? '' : 'animate-pulse'
                }`}
              >
                <div className="pb-1.5 sm:pr-4 flex items-center justify-center sm:justify-end gap-1.5 text-red-200 text-xs sm:text-sm font-semibold leading-snug whitespace-nowrap">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{t('Превышение лимита {}', effectiveLimitDisplay)}</span>
                </div>
                <div className="pt-1.5 sm:pr-4 font-mono-tabular text-sm sm:text-base font-bold text-red-300 leading-none">
                  +{overspeedDeltaDisplay} {speedUnitText}
                </div>
              </div>
            )}

            {(upcomingHazard || inTunnel) && (
              <div className="w-full sm:w-auto sm:min-w-[176px] sm:max-w-[265px] sm:border-r sm:border-amber-400/45 py-0.5 sm:pr-4 text-amber-300 text-xs sm:text-sm font-semibold flex items-center justify-center sm:justify-end gap-1.5 text-center sm:text-right">
                {upcomingHazard?.kind === 'camera' ? (
                  <Camera className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {upcomingHazard
                    ? upcomingHazard.kind === 'camera'
                      ? upcomingHazard.maxspeed
                        ? t('Камера {} · {}', upcomingHazard.maxspeed, t('{} м', upcomingHazard.distanceM))
                        : t('Камера · {}', t('{} м', upcomingHazard.distanceM))
                      : upcomingHazard.kind === 'crossing'
                        ? t('Ж/д переезд · {}', t('{} м', upcomingHazard.distanceM))
                        : t('Тоннель · {}', t('{} м', upcomingHazard.distanceM))
                    : t('В тоннеле')}
                </span>
              </div>
            )}

            {fatigueStatus?.due && (
              <div className="w-full sm:w-auto sm:max-w-[265px] sm:border-r sm:border-amber-400/45 divide-y divide-amber-400/30 text-amber-200 text-center sm:text-right">
                <div className="pb-1.5 sm:pr-4 inline-flex items-center justify-center sm:justify-end gap-1.5 text-xs font-semibold w-full">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
                  <span>
                    {t('Пора отдохнуть · за рулём {}', formatDriveDurationShort(fatigueStatus.drivingMinutes))}
                  </span>
                </div>
                <div className="pt-2 sm:pr-4 flex flex-wrap items-center justify-center sm:justify-end gap-1.5">
                  {onFindRestStop && (
                    <button
                      type="button"
                      onClick={onFindRestStop}
                      className="min-h-[32px] px-2.5 rounded-lg bg-amber-400 text-zinc-950 hover:bg-amber-300 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                    >
                      {t('Найти отдых')}
                    </button>
                  )}
                  {onSnoozeFatigue && (
                    <button
                      type="button"
                      onClick={onSnoozeFatigue}
                      className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                    >
                      {t('Отложить 15м')}
                    </button>
                  )}
                  {onMarkRested && (
                    <button
                      type="button"
                      onClick={onMarkRested}
                      className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                    >
                      {t('Отдохнул')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Center Column: Speedometer Gauge + Road Limit */}
          <div className="vision-drive-gauge flex flex-col items-center justify-center justify-self-center order-2 shrink-0">
            <div
              className={`relative flex flex-col items-center justify-center shrink-0 ${
                hasLiveRpm
                  ? 'w-[min(390px,60vh,86vw)] h-[min(390px,60vh,86vw)]'
                  : ''
              }`}
            >
              {hasLiveRpm && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 400 400"
                  className="pointer-events-none absolute inset-0 w-full h-full"
                >
                  {/* Base tachometer arc track */}
                  <circle
                    cx="200"
                    cy="200"
                    r={gaugeRadius}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.14)"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={`${gaugeArcSpan} ${gaugeCirc}`}
                    transform="rotate(150 200 200)"
                  />

                  {/* Redline warning zone marker */}
                  <circle
                    cx="200"
                    cy="200"
                    r={gaugeRadius}
                    fill="none"
                    stroke="#EF4444"
                    strokeOpacity="0.34"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={`${redArcLength} ${gaugeCirc}`}
                    transform={`rotate(${150 + redStartRatio * 240} 200 200)`}
                  />

                  {/* Minimal 1000 RPM radial ticks */}
                  {Array.from({ length: thousandsSteps + 1 }, (_, k) => {
                    const tickRpm = k * 1000;
                    const angleRad = ((150 + (tickRpm / maxGaugeRpm) * 240) * Math.PI) / 180;
                    const x1 = 200 + Math.cos(angleRad) * 170;
                    const y1 = 200 + Math.sin(angleRad) * 170;
                    const x2 = 200 + Math.cos(angleRad) * 176;
                    const y2 = 200 + Math.sin(angleRad) * 176;
                    const isRedTick = tickRpm >= safeCritRpm;
                    return (
                      <line
                        key={k}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={isRedTick ? 'rgba(239, 68, 68, 0.65)' : 'rgba(255, 255, 255, 0.24)'}
                        strokeWidth={k === 0 || isRedTick ? '1.75' : '1.25'}
                        strokeLinecap="round"
                      />
                    );
                  })}

                  {/* Active live RPM arc */}
                  {safeRpm > 0 && (
                    <circle
                      cx="200"
                      cy="200"
                      r={gaugeRadius}
                      fill="none"
                      stroke={rpmStrokeColor}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={`${activeArcLength} ${gaugeCirc}`}
                      transform="rotate(150 200 200)"
                      style={{
                        transition: reduceMotion
                          ? undefined
                          : 'stroke-dasharray 220ms ease-out, stroke 240ms ease',
                      }}
                    />
                  )}
                </svg>
              )}

              <div
                className={`relative z-10 flex flex-col items-center justify-center ${
                  hasLiveRpm ? '-translate-y-3' : ''
                }`}
              >
                <div
                  className={`font-mono-tabular font-bold leading-none tracking-tight car-transition ${
                    hasLiveRpm
                      ? 'text-[clamp(3.5rem,13vh,6.25rem)]'
                      : 'text-[clamp(4.75rem,21vh,10rem)]'
                  } ${isOverspeed ? 'text-red-400' : 'text-white'}`}
                >
                  {displaySpeed}
                </div>
                <div className="mt-2 inline-flex items-baseline justify-center gap-2 leading-none text-sm sm:text-base font-normal tracking-wide text-zinc-300">
                  {speedSource && rawSpeedKmh !== null && (
                    <>
                      <span className="text-xs sm:text-sm font-semibold tracking-wider text-zinc-400 leading-none">
                        {speedSource}
                      </span>
                      <span aria-hidden="true" className="self-center w-px h-3 sm:h-3.5 bg-zinc-600 shrink-0" />
                    </>
                  )}
                  <span className="leading-none">{rawSpeedKmh === null ? t('Нет данных скорости') : speedUnitText}</span>
                  {ecoScoreEnabled && ecoSummary && ecoSummary.sampleCount > 0 && (
                    <>
                      <span aria-hidden="true" className="self-center w-px h-3 sm:h-3.5 bg-zinc-600 shrink-0" />
                      <span
                        className={`font-mono-tabular text-xs sm:text-sm font-semibold leading-none ${
                          ecoSummary.style === 'smooth'
                            ? 'text-emerald-400'
                            : ecoSummary.style === 'moderate'
                              ? 'text-amber-300'
                              : 'text-red-400'
                        }`}
                      >
                        {t('Eco {}', ecoSummary.score)}
                      </span>
                    </>
                  )}
                </div>
                {hasLiveRpm && (
                  <div
                    className={`mt-1.5 font-mono-tabular text-xs sm:text-sm font-semibold tracking-wide transition-colors duration-200 ${
                      rpmZone === 'crit'
                        ? 'text-red-400'
                        : rpmZone === 'warn'
                          ? 'text-amber-400'
                          : 'text-zinc-400'
                    }`}
                  >
                    {t('{} об/мин', formatNumber(safeRpm, undefined, language))}
                  </div>
                )}
              </div>

              {hasLiveRpm && (displayRoadLimit !== null || streetName) && (
                <div className="absolute bottom-[4%] left-1/2 -translate-x-1/2 z-10 w-[82%] flex items-center justify-center gap-2">
                  {displayRoadLimit !== null && (
                    <span
                      title={roadLimitTitle}
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-[3px] font-mono-tabular text-xs sm:text-sm font-bold flex items-center justify-center leading-none shrink-0 ${roadLimitRingClass}`}
                    >
                      {displayRoadLimit}
                    </span>
                  )}
                  {streetName && (
                    <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-zinc-300 min-w-0">
                      <Navigation className="w-3.5 h-3.5 shrink-0 text-zinc-400" fill="currentColor" />
                      <span className="truncate">{streetName}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {!hasLiveRpm && (displayRoadLimit !== null || streetName) && (
              <div className="mt-3 shrink-0 flex items-center justify-center gap-2.5 max-w-[90vw]">
                {displayRoadLimit !== null && (
                  <span
                    title={roadLimitTitle}
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border-[3.5px] font-mono-tabular text-sm sm:text-base font-bold flex items-center justify-center leading-none shrink-0 ${roadLimitRingClass}`}
                  >
                    {displayRoadLimit}
                  </span>
                )}
                {streetName && (
                  <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-zinc-300 min-w-0 max-w-[260px] sm:max-w-[380px]">
                    <Navigation className="w-3.5 h-3.5 shrink-0 text-zinc-400" fill="currentColor" />
                    <span className="truncate">{streetName}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right Wing: Stacked Trip Stats */}
          <div className="vision-drive-trip min-w-0 flex flex-col items-center sm:items-start justify-center order-3">
            {hasTripStats && (
              <div
                role="region"
                aria-label={t('Статистика поездки')}
                className="w-full sm:w-auto sm:min-w-[176px] sm:max-w-[240px] sm:border-l sm:border-white/25 text-xs sm:text-sm text-zinc-300 font-mono-tabular divide-y divide-white/[0.16]"
              >
                {hasTripDist && tripKm !== null && (
                  <div className="flex items-center justify-between gap-5 py-2 sm:pl-4">
                    <span className="text-zinc-400 font-sans text-[11px] sm:text-xs">{t('Путь')}</span>
                    <span className="font-semibold text-white">
                      {formatDistanceValue(tripKm, distanceUnit, speedUnit, language, 1)}
                    </span>
                  </div>
                )}
                {hasDriveTime && driveMinutes !== null && (
                  <div className="flex items-center justify-between gap-5 py-2 sm:pl-4">
                    <span className="text-zinc-400 font-sans text-[11px] sm:text-xs">{t('В пути')}</span>
                    <span className="font-semibold text-white">
                      {formatDriveDurationShort(driveMinutes)}
                    </span>
                  </div>
                )}
                {hasAvgSpeed && avgSpeedKmh !== null && (
                  <div className="flex items-center justify-between gap-5 py-2 sm:pl-4">
                    <span className="text-zinc-400 font-sans text-[11px] sm:text-xs">{t('Средняя')}</span>
                    <span className="font-semibold text-white">
                      {convertSpeedValue(avgSpeedKmh, speedUnit, language) ?? 0} {speedUnitText}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Mute on left, Mini-player centered, Right spacer */}
      <footer className="vision-drive-media relative z-10 shrink-0 flex items-center justify-between gap-3 sm:gap-4 px-5 sm:px-7 pb-3.5 sm:pb-5">
        <button
          type="button"
          onClick={() => {
            if (isPlaying) onToggleMute();
          }}
          disabled={!isPlaying}
          aria-pressed={isMuted}
          aria-label={
            !isPlaying
              ? t('Звук недоступен, музыка не играет')
              : isMuted
                ? t('Включить звук')
                : t('Выключить звук')
          }
          title={
            !isPlaying
              ? t('Кнопка неактивна, пока не играет музыка')
              : isMuted
                ? t('Включить звук')
                : t('Выключить звук')
          }
          className={`w-[50px] h-[50px] sm:w-[54px] sm:h-[54px] rounded-full flex items-center justify-center car-transition shrink-0 disabled:opacity-35 disabled:cursor-not-allowed disabled:pointer-events-none ${
            isMuted && isPlaying
              ? 'bg-red-500/25 text-red-300 cursor-pointer'
              : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 cursor-pointer'
          }`}
        >
          {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>

        {/* Mini Player (artwork + title + artist, no background/border/controls) */}
        <div className="min-w-0 max-w-[320px] sm:max-w-[440px] flex items-center gap-3">
          {/* Square Rounded Artwork */}
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
            {artworkUrl && !artworkError ? (
              <img
                src={artworkUrl}
                alt={trackTitle}
                referrerPolicy="no-referrer"
                onError={() => setArtworkError(true)}
                className="w-full h-full object-cover"
              />
            ) : isFm ? (
              <Radio className="w-5 h-5 text-zinc-300" />
            ) : (
              <Disc3
                className={`w-6 h-6 text-zinc-300 ${
                  isPlaying && !reduceMotion ? 'vinyl-spinning' : ''
                }`}
              />
            )}
          </div>

          {/* Track Title & Artist */}
          <div className="min-w-0 flex-1 text-left">
            <div className="text-sm sm:text-[15px] font-semibold text-white truncate leading-tight">
              {trackTitle}
            </div>
            <div className="text-xs text-zinc-400 truncate mt-0.5 leading-tight">
              {trackSubtitle}
            </div>
          </div>
        </div>

        {/* Right spacer to keep mini-player centered on wide screens */}
        <div className="hidden sm:block w-[54px] shrink-0" aria-hidden="true" />
      </footer>
    </div>
  );
};
