import {useContext as useBodyContext} from 'react';
import {BodyAlerts} from '../../hooks/useBody';
import React, { useEffect, useMemo, useState } from 'react';
import {
 AlertTriangle,
 BatteryWarning,
 Check,
 CheckCircle2,
 CloudLightning,
 CloudOff,
 CloudRain,
 Fuel,
 Gauge,
 HeartPulse,
 ListTodo,
 Moon,
 Snowflake,
 Sun,
 Thermometer,
 Wind,
} from 'lucide-react';
import type { WeatherData } from '../../hooks/useWeather';
import { CloudRainSolid, FuelSolid } from '../icons/SolidIcons';
import type {
 CanBusStatus,
 CarBrandLogoId,
 CarTelemetry,
 FatigueStatus,
 FirstAidSettings,
 MaintenanceSettings,
 ObdAlertEvent,
 ObdDiagnosticsState,
 SafetySettings,
} from '../../types/launcher';
import { CarBrandLogo } from '../CarBrandLogo';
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

import { t, useLang } from '../../utils/i18n';
import {
 evaluateTourniquetTimer,
 formatTourniquetDuration,
 summarizeFirstAid,
} from '../../utils/firstAid';

interface DriverBriefingBannerProps {
 now: Date;
 driverName: string;
 carBrandLogo?: CarBrandLogoId;
 telemetry: CarTelemetry;
 canStatus: CanBusStatus;
 obdState?: ObdDiagnosticsState;
 obdEvents: ObdAlertEvent[];
 maintenanceSettings?: MaintenanceSettings;
 firstAidSettings?: FirstAidSettings;
 safetySettings?: SafetySettings;
 fatigueStatus?: FatigueStatus;
 weather: WeatherData | null;
 weatherLoading: boolean;
 weatherError: string | null;
 reduceMotion: boolean;
 startupDone?: boolean;
 onStartupDone?: () => void;
 warmupWidget?: React.ReactNode;
 onRefreshWeather?: () => void;
 onOpenWarnings?: () => void;
 variant?: 'default' | 'pill';
}

const STEP_DURATIONS_MS = [4000, 3600, 3800] as const;
const ONE_SHOT_ALERT_MS = 6000;
const STEADY_ROAD_MS = 12000;
const STEADY_WARN_MS = 6000;

const MAX_SHOWN_ALERT_IDS = 100;
const shownOneShotAlertIds = new BoundedLruSet<string>(MAX_SHOWN_ALERT_IDS);

function renderSlideIcon(
 icon: BriefingSlide['icon'],
 level: BriefingLevel,
 variant: 'default' | 'pill' = 'default',
) {
 const isPill = variant === 'pill';
 const colorClass =
 level === 'ok'
 ? 'text-emerald-500'
 : level === 'warn'
 ? 'text-amber-500'
 : level === 'crit'
 ? 'text-red-500'
 : '';
 const style = level === 'info' ? { color: 'var(--accent-color)' } : undefined;
 const cls = isPill
 ? 'w-[19px] h-[19px] shrink-0'
 : `w-8 h-8 sm:w-9 sm:h-9 shrink-0 ${colorClass}`;
 const strokeWidth = isPill ? (icon === 'check' ? 2.75 : 2.2) : 1.85;

 const iconEl = (() => {
 switch (icon) {
 case 'sun':
 return (
 <Sun
 className={cls}
 style={isPill ? undefined : style}
 fill={isPill ? 'currentColor' : 'none'}
 strokeWidth={isPill ? 1.8 : strokeWidth}
 />
 );
 case 'moon':
 return (
 <Moon
 className={cls}
 style={isPill ? undefined : style}
 fill={isPill ? 'currentColor' : 'none'}
 strokeWidth={isPill ? 0.5 : strokeWidth}
 />
 );
 case 'check':
 return isPill ? (
 <Check className={cls} strokeWidth={strokeWidth} />
 ) : (
 <CheckCircle2 className={cls} style={style} strokeWidth={strokeWidth} />
 );
 case 'list-todo':
 return <ListTodo className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'alert':
 return <AlertTriangle className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'battery':
 return <BatteryWarning className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'thermometer':
 return <Thermometer className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'fuel':
 return isPill ? (
 <FuelSolid className={cls} />
 ) : (
 <Fuel className={cls} style={style} strokeWidth={strokeWidth} />
 );
 case 'gauge':
 return <Gauge className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'snowflake':
 return <Snowflake className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'rain':
 return isPill ? (
 <CloudRainSolid className={cls} />
 ) : (
 <CloudRain className={cls} style={style} strokeWidth={strokeWidth} />
 );
 case 'lightning':
 return <CloudLightning className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'wind':
 return <Wind className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'cloud-off':
 return <CloudOff className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 case 'heart-pulse':
 return <HeartPulse className={cls} style={isPill ? undefined : style} strokeWidth={strokeWidth} />;
 }
 })();

 if (!isPill) {
 return iconEl;
 }

 const badgeClass =
 level === 'ok'
 ? 'bg-[#4E8A6D] dark:bg-[#497B63] text-[#F2F7F4]'
 : level === 'warn'
 ? 'bg-amber-500 text-white'
 : level === 'crit'
 ? 'bg-red-500 text-white'
 : '';
 const badgeStyle =
 level === 'info'
 ? {
 backgroundColor: 'var(--accent-color)',
 color: 'var(--accent-contrast)',
 }
 : undefined;

 return (
 <span
 className={`md-topbar-pill-badge rounded-full shadow-[0_3px_10px_-3px_rgba(0,0,0,0.3)] flex items-center justify-center shrink-0 transition-colors duration-300 ${badgeClass}`}
 style={badgeStyle}
 >
 {iconEl}
 </span>
 );
}

function barColorClass(level: BriefingLevel): string {
 switch (level) {
 case 'ok':
 return 'bg-[#4E8A6D] dark:bg-[#497B63]';
 case 'warn':
 return 'bg-amber-500';
 case 'crit':
 return 'bg-red-500';
 default:
 return '';
 }
}

export const DriverBriefingBanner = React.memo<DriverBriefingBannerProps>(({
 now,
 driverName,
 carBrandLogo = 'none',
 telemetry,
 canStatus,
 obdState,
 obdEvents,
 maintenanceSettings,
 firstAidSettings,
 safetySettings,
 fatigueStatus,
 weather,
 weatherLoading,
 weatherError,
 reduceMotion,
 startupDone = false,
 onStartupDone,
 warmupWidget = null,
 onRefreshWeather,
 onOpenWarnings,
 variant = 'default',
}) => {
 const isPill = variant === 'pill';
 // 0 = Приветствие, 1 = Проверка систем, 2 = Предупреждения, 3 = Прогрев / Дорожная ситуация
 const lang = useLang();
 const [stepIndex, setStepIndex] = useState<number>(() => (startupDone ? 3 : 0));
 const [oneShotAlert, setOneShotAlert] = useState<BriefingSlide | null>(null);
 const [steadyView, setSteadyView] = useState<'road' | 'warnings'>('road');

 useEffect(() => {
 if (startupDone && stepIndex < 3) {
 setStepIndex(3);
 }
 }, [startupDone, stepIndex]);

 const bodyProblems = useBodyContext(BodyAlerts);
 const { slides, hasVehicleWarnings, kitOneShotCandidate } = useMemo(() => {
 const systems = buildSystemsCheckSlide({
 now,
 telemetry,
 canStatus,
 obdState,
 maintenanceSettings,
 firstAidSettings,
 safetySettings,
 fatigueStatus,
 });
 const problems = [...bodyProblems, ...collectDetectedProblems({
 now,
 telemetry,
 canStatus,
 obdState,
 obdEvents,
 maintenanceSettings,
 firstAidSettings,
 safetySettings,
 fatigueStatus,
 weather,
 })];
 const warnings = buildWarningsBannerSlide(problems);
 const road = buildRoadSituationSlide(weather, weatherLoading, weatherError);
 const greeting = buildGreetingSlide({
 now,
 driverName,
 systems,
 road,
 });
 const hasWarn = problems.some((p) => p.id !== 'road-hazard');

 let kitCandidate: { key: string; slide: BriefingSlide } | null = null;
 if (firstAidSettings) {
 const tEval = evaluateTourniquetTimer(firstAidSettings.tourniquetTimer, now.getTime());
 const kitSummary = summarizeFirstAid(firstAidSettings, now);
 if (tEval.running && tEval.overLimit) {
 kitCandidate = {
 key: `kit-tourniquet:${firstAidSettings.tourniquetTimer.startedAt ?? 0}`,
 slide: {
 id: 'params',
 categoryLabel: t('Предупреждения'),
 level: 'crit',
 icon: 'heart-pulse',
 title: t('Превышено время наложения жгута ({})', formatTourniquetDuration(tEval.elapsedSec)),
 subtitle: t('Лимит {} мин — проверьте раздел «Аптечка и ЧС»', tEval.limitMinutes),
 slideKey: `one-shot-tourniquet:${firstAidSettings.tourniquetTimer.startedAt ?? 0}`,
 },
 };
 } else if (kitSummary.critCount > 0) {
 const worst = kitSummary.worstItem;
 const key = `kit-crit:${kitSummary.critCount}:${worst?.id ?? ''}:${worst?.exp ?? ''}`;
 kitCandidate = {
 key,
 slide: {
 id: 'params',
 categoryLabel: t('Предупреждения'),
 level: 'crit',
 icon: 'heart-pulse',
 title:
 kitSummary.critCount === 1 && worst
 ? t('Просрочено в аптечке: {}', t(worst.name))
 : t('Аптечка и ЧС: просрочено {}', kitSummary.critCount),
 subtitle: worst
 ? `${t(worst.name)} · ${worst.eval.label}`
 : t('Откройте раздел «Аптечка и ЧС» для замены'),
 slideKey: key,
 },
 };
 } else if (kitSummary.warnCount > 0) {
 const worst = kitSummary.worstItem;
 const key = `kit-warn:${kitSummary.warnCount}:${worst?.id ?? ''}:${worst?.exp ?? ''}`;
 kitCandidate = {
 key,
 slide: {
 id: 'params',
 categoryLabel: t('Предупреждения'),
 level: 'warn',
 icon: 'heart-pulse',
 title:
 kitSummary.warnCount === 1 && worst
 ? t('Истекает срок в аптечке: {}', t(worst.name))
 : t('Аптечка и ЧС: скоро истекает ({})', kitSummary.warnCount),
 subtitle: worst
 ? `${t(worst.name)} · ${worst.eval.label}`
 : t('Запланируйте обновление в разделе «Аптечка и ЧС»'),
 slideKey: key,
 },
 };
 }
 }

 return {
 slides: [greeting, systems, warnings, road] as BriefingSlide[],
 hasVehicleWarnings: hasWarn,
 kitOneShotCandidate: kitCandidate,
 };
 }, [
 bodyProblems,
 now,
 driverName,
 telemetry,
 canStatus,
 obdState,
 obdEvents,
 maintenanceSettings,
 firstAidSettings,
 safetySettings,
 fatigueStatus,
 weather,
 weatherLoading,
 weatherError,
 lang,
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

 // After startup settles past step 2, announce any newly arrived OBD alert or kit expiry once
 useEffect(() => {
 if (stepIndex < 3) {
 if (stepIndex >= 2) {
 obdEvents.forEach((ev) => shownOneShotAlertIds.add(ev.id));
 if (kitOneShotCandidate) {
 shownOneShotAlertIds.add(kitOneShotCandidate.key);
 }
 }
 return;
 }

 const unseenObd = obdEvents.find((ev) => !shownOneShotAlertIds.has(ev.id));
 if (unseenObd) {
 shownOneShotAlertIds.add(unseenObd.id);
 setOneShotAlert({
 id: `alert-${unseenObd.id}` as unknown as BriefingSlide['id'],
 categoryLabel: t('Предупреждения'),
 level: unseenObd.severity === 'crit' ? 'crit' : 'warn',
 icon: 'alert',
 title: unseenObd.title,
 subtitle: unseenObd.detail,
 });
 return;
 }

 if (kitOneShotCandidate && !shownOneShotAlertIds.has(kitOneShotCandidate.key)) {
 shownOneShotAlertIds.add(kitOneShotCandidate.key);
 setOneShotAlert(kitOneShotCandidate.slide);
 }
 }, [stepIndex, obdEvents, kitOneShotCandidate]);

 useEffect(() => {
 if (!oneShotAlert) return;
 const timer = window.setTimeout(() => {
 setOneShotAlert(null);
 }, ONE_SHOT_ALERT_MS);
 return () => window.clearTimeout(timer);
 }, [oneShotAlert]);

 // In steady state, periodically alternate between road situation and active vehicle/kit warnings
 useEffect(() => {
 if (stepIndex < 3 || !hasVehicleWarnings || oneShotAlert || warmupWidget) {
 setSteadyView('road');
 return;
 }
 const delay = steadyView === 'road' ? STEADY_ROAD_MS : STEADY_WARN_MS;
 const timer = window.setTimeout(() => {
 setSteadyView((prev) => (prev === 'road' ? 'warnings' : 'road'));
 }, delay);
 return () => window.clearTimeout(timer);
 }, [stepIndex, hasVehicleWarnings, steadyView, oneShotAlert, warmupWidget]);

 if (!oneShotAlert && stepIndex >= 3 && warmupWidget) {
 return <>{warmupWidget}</>;
 }

 const steadySlide =
 stepIndex >= 3 && hasVehicleWarnings && steadyView === 'warnings'
 ? slides[2]
 : slides[Math.min(stepIndex, slides.length - 1)];

 const current = oneShotAlert ?? steadySlide;


 const handleBannerClick = () => {
 const systemWarning = current.id === 'systems' && (current.level === 'warn' || current.level === 'crit');
 if ((current === slides[2] || systemWarning) && hasVehicleWarnings && onOpenWarnings) {
 onOpenWarnings();
 return;
 }
 if (oneShotAlert) {
 if (onOpenWarnings) {
 onOpenWarnings();
 }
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

 const pillText =
 current.id === 'greeting' ||
 ((current.level === 'warn' || current.level === 'crit') && Boolean(current.title))
 ? current.title
 : current.subtitle || current.title;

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
 data-briefing-pill={isPill ? "true" : undefined}
 aria-label={`${current.categoryLabel}: ${current.title}`}
 title={isPill && current.subtitle ? `${current.title} — ${current.subtitle}` : undefined}
 className={
 isPill
 ? 'group md-topbar-pill h-[44px] rounded-full pl-[6px] pr-4 inline-flex items-center gap-3 max-w-full min-w-0 overflow-hidden cursor-pointer select-none focus:outline-none car-transition active:opacity-85'
 : 'group inline-flex items-center gap-3.5 sm:gap-4 max-w-4xl cursor-pointer select-none focus:outline-none bg-transparent py-1 pr-2'
 }
 >
 {/* Left accent/status bar (classic mode only; pill keeps clean rounded ends) */}
 {!isPill && (
 <span
 className={`w-[3px] self-stretch min-h-[38px] rounded-full shrink-0 transition-colors duration-300 ${barColorClass(current.level)}`}
 style={current.level === 'info' ? { backgroundColor: 'var(--accent-color)' } : undefined}
 />
 )}

 {/* Status icon / startup brand emblem */}
 <div className="flex items-center justify-center shrink-0">
 {current.id === 'greeting' && carBrandLogo !== 'none' ? (
 isPill ? (
 <span
 className={`md-topbar-pill-badge rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-[0_3px_10px_-3px_rgba(0,0,0,0.3)] flex items-center justify-center shrink-0 ${
 reduceMotion ? '' : 'briefing-slide-in'
 }`}
 >
 <CarBrandLogo
 brand={carBrandLogo}
 className="w-[20px] h-[20px]"
 />
 </span>
 ) : (
 <CarBrandLogo
 brand={carBrandLogo}
 className={`w-10 h-10 sm:w-11 sm:h-11 text-zinc-900 dark:text-zinc-50 ${
 reduceMotion ? '' : 'briefing-slide-in'
 }`}
 />
 )
 ) : (
 renderSlideIcon(current.icon, current.level, variant)
 )}
 </div>

 {/* Text content: single larger line in pill mode, 2 lines in default mode */}
 <div
 key={current.slideKey ?? `${current.categoryLabel}:${current.title}`}
 className={`min-w-0 flex-1 ${reduceMotion ? '' : 'briefing-slide-in'}`}
 >
 {isPill ? (
 <div data-briefing-text="true" className="text-[14px] sm:text-[15px] font-medium leading-none text-zinc-800 dark:text-zinc-100 truncate">
 {pillText}
 </div>
 ) : (
 <>
 <div className="text-sm sm:text-base font-semibold leading-snug text-zinc-900 dark:text-zinc-50 line-clamp-2">
 {current.title}
 </div>
 <div className="text-xs sm:text-[13px] leading-snug text-zinc-700 dark:text-zinc-300 truncate mt-0.5">
 {current.subtitle}
 </div>
 </>
 )}
 </div>
 </div>
 );
});
