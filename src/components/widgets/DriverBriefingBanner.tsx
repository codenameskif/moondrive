import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryWarning,
  CheckCircle2,
  CloudLightning,
  CloudOff,
  CloudRain,
  Gauge,
  Fuel,
  Moon,
  Snowflake,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { WeatherData } from '../../hooks/useWeather';
import type {
  CanBusStatus,
  CarTelemetry,
  MaintenanceSettings,
  ObdAlertEvent,
  ObdDiagnosticsState,
  SafetySettings,
} from '../../types/launcher';
import {
  type BriefingLevel,
  type BriefingSlide,
  buildGreetingSlide,
  buildRoadSituationSlide,
  buildSystemsCheckSlide,
  buildTrackedParamsSlide,
} from '../../utils/driverBriefing';

interface DriverBriefingBannerProps {
  now: Date;
  driverName: string;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents: ObdAlertEvent[];
  maintenanceSettings?: MaintenanceSettings;
  safetySettings?: SafetySettings;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  reduceMotion: boolean;
}

const STEP_DURATIONS_MS = [4200, 3800, 3800] as const;

// Runs startup sequence once per app launch so switching tabs does not replay it endlessly.
let startupSequenceFinished = false;

function renderSlideIcon(icon: BriefingSlide['icon'], level: BriefingLevel) {
  const colorClass =
    level === 'ok'
      ? 'text-emerald-500'
      : level === 'warn'
        ? 'text-amber-500'
        : level === 'crit'
          ? 'text-red-500'
          : '';
  const style = level === 'info' ? { color: 'var(--accent-color)' } : undefined;
  const cls = `w-8 h-8 sm:w-9 sm:h-9 shrink-0 ${colorClass}`;

  switch (icon) {
    case 'sun':
      return <Sun className={cls} style={style} strokeWidth={1.85} />;
    case 'moon':
      return <Moon className={cls} style={style} strokeWidth={1.85} />;
    case 'check':
      return <CheckCircle2 className={cls} style={style} strokeWidth={1.85} />;
    case 'alert':
      return <AlertTriangle className={cls} style={style} strokeWidth={1.85} />;
    case 'battery':
      return <BatteryWarning className={cls} style={style} strokeWidth={1.85} />;
    case 'thermometer':
      return <Thermometer className={cls} style={style} strokeWidth={1.85} />;
    case 'fuel':
      return <Fuel className={cls} style={style} strokeWidth={1.85} />;
    case 'gauge':
      return <Gauge className={cls} style={style} strokeWidth={1.85} />;
    case 'snowflake':
      return <Snowflake className={cls} style={style} strokeWidth={1.85} />;
    case 'rain':
      return <CloudRain className={cls} style={style} strokeWidth={1.85} />;
    case 'lightning':
      return <CloudLightning className={cls} style={style} strokeWidth={1.85} />;
    case 'wind':
      return <Wind className={cls} style={style} strokeWidth={1.85} />;
    case 'cloud-off':
      return <CloudOff className={cls} style={style} strokeWidth={1.85} />;
  }
}

function barColorClass(level: BriefingLevel): string {
  switch (level) {
    case 'ok':
      return 'bg-emerald-500';
    case 'warn':
      return 'bg-amber-500';
    case 'crit':
      return 'bg-red-500';
    default:
      return '';
  }
}

export const DriverBriefingBanner: React.FC<DriverBriefingBannerProps> = ({
  now,
  driverName,
  telemetry,
  canStatus,
  obdState,
  obdEvents,
  maintenanceSettings,
  safetySettings,
  weather,
  weatherLoading,
  weatherError,
  reduceMotion,
}) => {
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    startupSequenceFinished ? 3 : 0,
  );
  const [autoPlaying, setAutoPlaying] = useState<boolean>(() => !startupSequenceFinished);

  const slides = useMemo<BriefingSlide[]>(() => {
    const systems = buildSystemsCheckSlide({
      telemetry,
      canStatus,
      obdState,
      maintenanceSettings,
      safetySettings,
    });
    const params = buildTrackedParamsSlide({
      telemetry,
      canStatus,
      obdState,
      obdEvents,
      safetySettings,
    });
    const road = buildRoadSituationSlide(weather, weatherLoading, weatherError);
    const greeting = buildGreetingSlide({
      now,
      driverName,
      systems,
      road,
    });
    return [greeting, systems, params, road];
  }, [
    now,
    driverName,
    telemetry,
    canStatus,
    obdState,
    obdEvents,
    maintenanceSettings,
    safetySettings,
    weather,
    weatherLoading,
    weatherError,
  ]);

  useEffect(() => {
    if (!autoPlaying) return;
    if (activeIndex >= slides.length - 1) {
      startupSequenceFinished = true;
      setAutoPlaying(false);
      return;
    }

    const delay = STEP_DURATIONS_MS[activeIndex] ?? 3800;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => {
        const next = Math.min(prev + 1, slides.length - 1);
        if (next >= slides.length - 1) {
          startupSequenceFinished = true;
          setAutoPlaying(false);
        }
        return next;
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [autoPlaying, activeIndex, slides.length]);

  const safeIndex = Math.min(activeIndex, slides.length - 1);
  const current = slides[safeIndex];

  const handleBannerClick = () => {
    if (autoPlaying) {
      const next = Math.min(safeIndex + 1, slides.length - 1);
      setActiveIndex(next);
      if (next >= slides.length - 1) {
        startupSequenceFinished = true;
        setAutoPlaying(false);
      }
      return;
    }
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handleSelect = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    startupSequenceFinished = true;
    setAutoPlaying(false);
    setActiveIndex(idx);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleBannerClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleBannerClick();
        }
      }}
      aria-label={`${current.categoryLabel}: ${current.title}. Нажмите для переключения`}
      className="group inline-flex items-center gap-3.5 sm:gap-4 max-w-2xl cursor-pointer select-none focus:outline-none py-1 pr-2"
    >
      {/* Left accent/status bar matching the sketch */}
      <span
        className={`w-[3px] self-stretch min-h-[48px] rounded-full shrink-0 transition-colors duration-300 ${barColorClass(current.level)}`}
        style={current.level === 'info' ? { backgroundColor: 'var(--accent-color)' } : undefined}
      />

      {/* Status icon */}
      <div className="flex items-center justify-center shrink-0">
        {renderSlideIcon(current.icon, current.level)}
      </div>

      {/* Category + 2 text lines */}
      <div
        key={current.id}
        className={`min-w-0 flex-1 ${reduceMotion ? '' : 'briefing-slide-in'}`}
      >
        <div className="flex items-center gap-2.5 mb-0.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            {current.categoryLabel}
          </span>
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            {slides.map((s, idx) => {
              const isActive = idx === safeIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={(e) => handleSelect(idx, e)}
                  title={s.categoryLabel}
                  className={`h-1 rounded-full transition-all duration-200 ${
                    isActive
                      ? 'w-4 bg-zinc-700 dark:bg-zinc-200'
                      : 'w-1.5 bg-zinc-400/50 dark:bg-zinc-600 hover:bg-zinc-500 dark:hover:bg-zinc-400'
                  }`}
                />
              );
            })}
          </span>
        </div>

        <div className="text-base sm:text-[18px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50 truncate">
          {current.title}
        </div>
        <div className="text-xs sm:text-[13px] leading-snug text-zinc-600 dark:text-zinc-300 truncate mt-0.5">
          {current.subtitle}
        </div>
      </div>
    </div>
  );
};
