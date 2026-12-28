import React from 'react';
import { Check, CheckCircle2, Thermometer } from 'lucide-react';
import type { TempUnit } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';

export type EngineWarmupPhase = 'heating' | 'ready';

export interface EngineWarmupWidgetProps {
 phase: EngineWarmupPhase;
 coolantTempC: number;
 progressPct: number;
 targetTempC?: number;
 tempUnit?: TempUnit;
 reduceMotion?: boolean;
 onDismiss?: () => void;
 variant?: 'default' | 'pill';
}

const SEGMENT_DIVIDERS = [20, 40, 60, 80] as const;

function getThermalTintClasses(pct: number): { bar: string; icon: string; badge: string } {
 if (pct < 50) {
 return {
 bar: 'bg-amber-500',
 icon: 'text-amber-500',
 badge: 'bg-amber-500 text-white',
 };
 }
 return {
 bar: 'bg-orange-500',
 icon: 'text-orange-500',
 badge: 'bg-orange-500 text-white',
 };
}

export const EngineWarmupWidget = React.memo<EngineWarmupWidgetProps>(({
 phase,
 coolantTempC,
 progressPct,
 targetTempC = 70,
 tempUnit = 'c',
 reduceMotion = false,
 onDismiss,
 variant = 'default',
}) => {
 const isPill = variant === 'pill';
 useLang();
 const isReady = phase === 'ready';
 const clampedPct = isReady ? 100 : Math.max(0, Math.min(100, Math.round(progressPct)));
 const thermalClasses = getThermalTintClasses(clampedPct);
 const displayTemp = Math.round(convTemp(coolantTempC, tempUnit));
 const displayTarget = Math.round(convTemp(targetTempC, tempUnit));
 const unit = tempUnitLabel(tempUnit);

 return (
 <div
 role="button"
 tabIndex={0}
 onClick={onDismiss}
 onKeyDown={(e) => {
 if (e.key === 'Enter' || e.key === ' ') {
 e.preventDefault();
 onDismiss?.();
 }
 }}
 aria-label={
 isReady
 ? t('Прогрев двигателя: Можно ехать ({}{})', displayTemp, unit)
 : t('Прогрев двигателя: {}{}, {}%', displayTemp, unit, clampedPct)
 }
 className={
 isPill
 ? 'group md-topbar-pill h-[44px] rounded-full pl-[6px] pr-4 inline-flex items-center gap-3 max-w-full min-w-0 overflow-hidden cursor-pointer select-none focus:outline-none car-transition active:opacity-85'
 : 'group inline-flex items-center gap-3.5 sm:gap-4 max-w-2xl cursor-pointer select-none focus:outline-none py-1 pr-2'
 }
 >
 {/* Left accent / ready bar (classic mode only) */}
 {!isPill && (
 <span
 className={`w-[3px] self-stretch min-h-[42px] rounded-full shrink-0 transition-colors duration-300 ${
 isReady ? 'bg-[#4E8A6D] dark:bg-[#497B63]' : thermalClasses.bar
 }`}
 />
 )}

 {/* Status icon */}
 <div className="flex items-center justify-center shrink-0">
 {isPill ? (
 <span
 className={`md-topbar-pill-badge rounded-full shadow-[0_3px_10px_-3px_rgba(0,0,0,0.3)] flex items-center justify-center shrink-0 transition-colors duration-500 ${
 isReady ? 'bg-[#4E8A6D] dark:bg-[#497B63] text-[#F2F7F4]' : thermalClasses.badge
 }`}
 >
 {isReady ? (
 <Check className="w-[18px] h-[18px] shrink-0" strokeWidth={2.75} />
 ) : (
 <Thermometer className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
 )}
 </span>
 ) : isReady ? (
 <CheckCircle2
 className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 text-emerald-500"
 strokeWidth={1.85}
 />
 ) : (
 <Thermometer
 className={`w-8 h-8 sm:w-9 sm:h-9 shrink-0 transition-colors duration-500 ${thermalClasses.icon}`}
 strokeWidth={1.85}
 />
 )}
 </div>

 {/* Technological readout & segmented subtle thermal micro-bar */}
 <div
 key={isReady ? 'warmup:ready' : 'warmup:heating'}
 className={`min-w-0 flex-1 ${reduceMotion ? '' : 'briefing-slide-in'}`}
 >
 {isReady ? (
 <>
 <div className="flex items-baseline justify-between gap-2.5">
 <span
 className={
 isPill
 ? 'text-[12px] font-semibold leading-[14px] text-zinc-900 dark:text-zinc-50 truncate'
 : 'text-base sm:text-[18px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50 truncate'
 }
 >
 {t('Можно ехать')}
 </span>
 <span
 className={
 isPill
 ? 'font-mono-tabular text-[11px] font-bold leading-none text-emerald-600 dark:text-emerald-400 shrink-0'
 : 'font-mono-tabular text-sm sm:text-[15px] font-bold leading-none text-emerald-600 dark:text-emerald-400 shrink-0'
 }
 >
 100%
 </span>
 </div>
 <div
 className={
 isPill
 ? 'text-[11px] leading-[13px] text-zinc-600 dark:text-zinc-400 truncate mt-[1px] font-mono-tabular'
 : 'text-xs sm:text-[13px] leading-snug text-zinc-600 dark:text-zinc-300 truncate mt-0.5 font-mono-tabular'
 }
 >
 {t('Двигатель прогрет · {}{}', displayTemp, unit)}
 </div>
 </>
 ) : (
 <>
 <div className="flex items-baseline justify-between gap-2.5">
 <div className="flex items-baseline gap-1.5 min-w-0">
 <span
 className={
 isPill
 ? 'text-[12px] font-semibold leading-[14px] text-zinc-900 dark:text-zinc-50 truncate'
 : 'text-base sm:text-[18px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50 truncate'
 }
 >
 {t('Прогрев двигателя')}
 </span>
 <span
 className={
 isPill
 ? 'font-mono-tabular text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 shrink-0'
 : 'font-mono-tabular text-sm sm:text-[15px] font-semibold text-zinc-600 dark:text-zinc-300 shrink-0'
 }
 >
 {displayTemp}{unit} / {displayTarget}{unit}
 </span>
 </div>
 <span
 className={
 isPill
 ? 'font-mono-tabular text-[11px] font-bold leading-none text-zinc-900 dark:text-zinc-100 shrink-0'
 : 'font-mono-tabular text-sm sm:text-[15px] font-bold leading-none text-zinc-900 dark:text-zinc-100 shrink-0'
 }
 >
 {clampedPct}%
 </span>
 </div>

 <div
 role="progressbar"
 aria-valuenow={clampedPct}
 aria-valuemin={0}
 aria-valuemax={100}
 className={`relative ${
 isPill
 ? 'mt-1.5 h-[3px] min-w-[140px] sm:min-w-[200px]'
 : 'mt-2 h-[4px] min-w-[200px] sm:min-w-[270px]'
 } w-full rounded-full bg-zinc-300/80 dark:bg-zinc-700/80 overflow-hidden`}
 >
 <div
 className={`absolute inset-0 rounded-full ${
 reduceMotion ? '' : 'transition-[clip-path] duration-300 ease-out'
 }`}
 style={{
 background:
 'linear-gradient(90deg, #FBBF24 0%, #F59E0B 38%, #F97316 74%, #EF4444 100%)',
 clipPath: `inset(0 ${100 - clampedPct}% 0 0)`,
 }}
 />
 {SEGMENT_DIVIDERS.map((mark) => (
 <span
 key={mark}
 aria-hidden="true"
 style={{ left: `${mark}%` }}
 className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] -translate-x-1/2 bg-[#F6F6F6]/85 dark:bg-[#121212]/85"
 />
 ))}
 </div>
 </>
 )}
 </div>
 </div>
 );
});
