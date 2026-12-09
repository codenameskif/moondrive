import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryWarning,
  CheckCircle2,
  CloudLightning,
  CloudOff,
  CloudRain,
  Fuel,
  Gauge,
  ListTodo,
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
  BoundedLruSet,
  type BriefingLevel,
  type BriefingSlide,
  buildGreetingSlide,
  buildRoadSituationSlide,
  buildSystemsCheckSlide,
  buildWarningsBannerSlide,
  collectDetectedProblems,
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
  startupDone?: boolean;
  onStartupDone?: () => void;
  warmupWidget?: React.ReactNode;
  onRefreshWeather?: () => void;
}

const STEP_DURATIONS_MS = [4000, 3600, 3800] as const;
const ONE_SHOT_ALERT_MS = 6000;

const MAX_SHOWN_ALERT_IDS = 100;
const shownOneShotAlertIds = new BoundedLruSet<string>(MAX_SHOWN_ALERT_IDS);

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
    case 'list-todo':
      return <ListTodo className={cls} style={style} strokeWidth={1.85} />;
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
  startupDone = false,
  onStartupDone,
  warmupWidget = null,
  onRefreshWeather,
}) => {
  // 0 = Приветствие, 1 = Проверка систем, 2 = Предупреждения, 3 = Прогрев / Дорожная ситуация
  const [stepIndex, setStepIndex] = useState<number>(() => (startupDone ? 3 : 0));
  const [oneShotAlert, setOneShotAlert] = useState<BriefingSlide | null>(null);

  useEffect(() => {
    if (startupDone && stepIndex < 3) {
      setStepIndex(3);
    }
  }, [startupDone, stepIndex]);

  const slides = useMemo<BriefingSlide[]>(() => {
    const systems = buildSystemsCheckSlide({
      telemetry,
      canStatus,
      obdState,
      maintenanceSettings,
      safetySettings,
    });
    const problems = collectDetectedProblems({
      telemetry,
      canStatus,
      obdState,
      obdEvents,
      maintenanceSettings,
      safetySettings,
      weather,
    });
    const warnings = buildWarningsBannerSlide(problems);
    const road = buildRoadSituationSlide(weather, weatherLoading, weatherError);
    const greeting = buildGreetingSlide({
      now,
      driverName,
      systems,
      road,
    });
    return [greeting, systems, warnings, road];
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

  // One-shot startup flow: Приветствие -> Проверка систем -> Предупреждения -> (EngineWarmupWidget ->) Дорожная ситуация
  useEffect(() => {
    if (startupDone || stepIndex >= 3) {
      onStartupDone?.();
      return;
    }

    const delay = STEP_DURATIONS_MS[stepIndex] ?? 3800;
    const timer = window.setTimeout(() => {
      setStepIndex((prev) => {
        const next = Math.min(prev + 1, 3);
        if (next >= 3) {
          onStartupDone?.();
        }
        return next;
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [startupDone, stepIndex, onStartupDone]);

  // After startup settles past step 2, announce any newly arrived OBD alert once
  useEffect(() => {
    if (stepIndex < 3) {
      if (stepIndex >= 2) {
        obdEvents.forEach((ev) => shownOneShotAlertIds.add(ev.id));
      }
      return;
    }

    const unseen = obdEvents.find((ev) => !shownOneShotAlertIds.has(ev.id));
    if (!unseen) return;

    shownOneShotAlertIds.add(unseen.id);
    setOneShotAlert({
      id: `alert-${unseen.id}` as unknown as BriefingSlide['id'],
      categoryLabel: 'Предупреждения',
      level: unseen.severity === 'crit' ? 'crit' : 'warn',
      icon: 'alert',
      title: unseen.title,
      subtitle: unseen.detail,
    });
  }, [stepIndex, obdEvents]);

  useEffect(() => {
    if (!oneShotAlert) return;
    const timer = window.setTimeout(() => {
      setOneShotAlert(null);
    }, ONE_SHOT_ALERT_MS);
    return () => window.clearTimeout(timer);
  }, [oneShotAlert]);

  if (!oneShotAlert && stepIndex >= 3 && warmupWidget) {
    return <>{warmupWidget}</>;
  }

  const current = oneShotAlert ?? slides[Math.min(stepIndex, slides.length - 1)];

  const handleBannerClick = () => {
    if (oneShotAlert) {
      setOneShotAlert(null);
      return;
    }
    if (stepIndex < 3) {
      const next = stepIndex + 1;
      setStepIndex(next);
      if (next >= 3) {
        onStartupDone?.();
      }
      return;
    }
    onRefreshWeather?.();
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
      aria-label={`${current.categoryLabel}: ${current.title}`}
      className="group inline-flex items-center gap-3.5 sm:gap-4 max-w-2xl cursor-pointer select-none focus:outline-none py-1 pr-2"
    >
      {/* Left accent/status bar */}
      <span
        className={`w-[3px] self-stretch min-h-[42px] rounded-full shrink-0 transition-colors duration-300 ${barColorClass(current.level)}`}
        style={current.level === 'info' ? { backgroundColor: 'var(--accent-color)' } : undefined}
      />

      {/* Status icon */}
      <div className="flex items-center justify-center shrink-0">
        {renderSlideIcon(current.icon, current.level)}
      </div>

      {/* 2 text lines */}
      <div
        key={current.slideKey ?? `${current.categoryLabel}:${current.title}`}
        className={`min-w-0 flex-1 ${reduceMotion ? '' : 'briefing-slide-in'}`}
      >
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
