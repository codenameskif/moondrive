import React, { useMemo } from 'react';
import { CheckCircle2, ChevronRight, Wrench } from 'lucide-react';
import type { WeatherData } from '../../hooks/useWeather';
import type {
 CarTelemetry,
 DistanceUnitMode,
 FirstAidSettings,
 HomeWidgetStyle,
 LanguageCode,
 MaintenanceSettings,
 SpeedUnitMode,
 WidgetSize,
} from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import {
 computeNearestMaintenanceItem,
 evaluateMaintenanceMileageReminders,
 type MaintenanceUrgencyLevel,
 type NearestMaintenanceItem,
} from '../../utils/maintenance';
import type { MaintenanceModalTarget } from '../modals/NearestMaintenanceModal';
import { WidgetSizeButton } from './WidgetSizeButton';

export interface MaintenanceCardWidgetProps {
 size: WidgetSize;
 widgetStyle?: HomeWidgetStyle;
 now: Date;
 telemetry: CarTelemetry;
 maintenanceSettings?: MaintenanceSettings;
 firstAidSettings?: FirstAidSettings;
 weather: WeatherData | null;
 distanceUnit?: DistanceUnitMode;
 speedUnit?: SpeedUnitMode;
 language?: LanguageCode;
 onOpenMaintenance?: () => void;
 onOpenTarget?: (target: MaintenanceModalTarget) => void;
 onCycleSize: () => void;
}

function toModalTarget(item: NearestMaintenanceItem): MaintenanceModalTarget {
 if (item.kind === 'tire-winter' || item.kind === 'tire-summer') {
 return { kind: 'tires' };
 }
 if (item.kind === 'oil') return { kind: 'oil' };
 if (item.kind === 'service') return { kind: 'service' };
 if (item.kind === 'kit') return { kind: 'kit' };
 return { kind: 'custom', customItemId: item.customItemId ?? '' };
}

function urgencyClasses(level: MaintenanceUrgencyLevel): {
 chip: string;
 accent: string;
 tile: string;
} {
 switch (level) {
 case 'crit':
 return {
 chip: 'bg-rose-500/[0.14] text-rose-600 dark:text-rose-400',
 accent: 'text-rose-600 dark:text-rose-400',
 tile: 'bg-rose-500/[0.1] dark:bg-rose-400/[0.11]',
 };
 case 'warn':
 case 'info':
 return {
 chip: 'bg-amber-500/[0.14] text-amber-600 dark:text-amber-400',
 accent: 'text-amber-600 dark:text-amber-400',
 tile: 'bg-amber-500/[0.1] dark:bg-amber-400/[0.11]',
 };
 default:
 return {
 chip: 'bg-emerald-500/[0.14] text-emerald-600 dark:text-emerald-400',
 accent: 'text-emerald-600 dark:text-emerald-400',
 tile: 'bg-zinc-100/80 dark:bg-white/[0.05]',
 };
 }
}

export const MaintenanceCardWidget = React.memo<MaintenanceCardWidgetProps>(({
 size,
 widgetStyle = 'compact',
 now,
 telemetry,
 maintenanceSettings,
 firstAidSettings,
 weather,
 distanceUnit,
 speedUnit,
 language,
 onOpenMaintenance,
 onOpenTarget,
 onCycleSize,
}) => {
 const activeLang = useLang();
 const isFull = size === 'full';
 const isColumn = size === 'column';
 const isExpandedStyle = !isFull && !isColumn && widgetStyle === 'expanded';

 const nearest = useMemo(
 () =>
 computeNearestMaintenanceItem({
 now,
 telemetry,
 maintenanceSettings,
 firstAidSettings,
 weather,
 distanceUnit,
 speedUnit,
 language,
 }),
 [now, telemetry, maintenanceSettings, firstAidSettings, weather, distanceUnit, speedUnit, language, activeLang],
 );

 const mileageReminders = useMemo(
 () =>
 maintenanceSettings && typeof telemetry.odometerKm === 'number'
 ? evaluateMaintenanceMileageReminders({
 odoKm: telemetry.odometerKm,
 maintenanceSettings,
 distanceUnit,
 speedUnit,
 language,
 })
 : [],
 [maintenanceSettings, telemetry.odometerKm, distanceUnit, speedUnit, language, activeLang],
 );

 const tone = urgencyClasses(nearest?.level ?? 'ok');
 const openDetails = () => {
 if (nearest && onOpenTarget) {
 onOpenTarget(toModalTarget(nearest));
 } else {
 onOpenMaintenance?.();
 }
 };

 return (
 <section
 aria-label={t('Ближайшее ТО')}
 className={`h-full md-card overflow-hidden flex flex-col select-none min-h-[144px] md:min-h-0 ${
 isFull
 ? 'p-5 sm:p-6 gap-4'
 : isColumn
 ? 'p-3.5 sm:p-4 gap-3'
 : isExpandedStyle
 ? 'p-3.5 gap-2.5'
 : 'p-3 gap-2'
 }`}
 >
 {/* Header */}
 <div className="flex items-center justify-between gap-2 shrink-0">
 <div className="flex items-center gap-2 min-w-0">
 <span
 className={`shrink-0 flex items-center justify-center rounded-xl ${tone.chip} ${
 isFull ? 'w-10 h-10' : 'w-8 h-8'
 }`}
 >
 {nearest?.level === 'ok' ? (
 <CheckCircle2 className={isFull ? 'w-5 h-5' : 'w-4 h-4'} />
 ) : (
 <Wrench className={isFull ? 'w-5 h-5' : 'w-4 h-4'} />
 )}
 </span>
 <span
 className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
 isFull ? 'text-lg sm:text-xl' : 'text-xs sm:text-sm'
 }`}
 >
 {t('Ближайшее ТО')}
 </span>
 </div>
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>

 {/* Nearest card */}
 <button
 type="button"
 data-widget-longpress-ignore="true"
 onClick={openDetails}
 className={`w-full text-left rounded-2xl car-transition cursor-pointer active:scale-[0.98] flex items-center justify-between gap-2 ${tone.tile} ${
 isFull ? 'p-4' : isColumn ? 'p-3' : 'flex-1 min-h-0 p-2.5'
 }`}
 >
 <div className="min-w-0 flex-1">
 <div
 className={`font-bold text-zinc-900 dark:text-zinc-100 truncate ${
 isFull ? 'text-xl sm:text-2xl' : isColumn || isExpandedStyle ? 'text-base' : 'text-sm'
 }`}
 >
 {nearest ? nearest.title : t('Всё в норме')}
 </div>
 <div
 className={`font-mono-tabular truncate mt-0.5 ${tone.accent} ${
 isFull ? 'text-base font-semibold' : 'text-xs font-medium'
 }`}
 >
 {nearest ? nearest.detail : t('Срочных работ не требуется')}
 </div>
 </div>
 <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0"/>
 </button>

 {/* Upcoming list in column / full */}
 {(isColumn || isFull) && (
 <div className="flex-1 min-h-0 overflow-y-auto car-scroll flex flex-col gap-1.5">
 {mileageReminders.slice(0, isFull ? 8 : 4).map((rem) => {
 const remTone =
 rem.level === 'crit'
 ? 'bg-rose-500/[0.1] text-rose-600 dark:text-rose-400'
 : rem.level === 'warn'
 ? 'bg-amber-500/[0.1] text-amber-600 dark:text-amber-400'
 : 'bg-zinc-100/80 dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-300';
 return (
 <button
 key={rem.id}
 type="button"
 data-widget-longpress-ignore="true"
 onClick={() => onOpenMaintenance?.()}
 className={`w-full text-left rounded-xl px-3 py-2 flex items-center justify-between gap-2 cursor-pointer car-transition hover:opacity-90 ${remTone}`}
 >
 <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
 {rem.title}
 </span>
 <span className="text-[11px] font-mono-tabular shrink-0">{rem.detail}</span>
 </button>
 );
 })}
 {mileageReminders.length === 0 && (
 <div className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
 {t('Интервалы обслуживания настроены без срочных напоминаний')}
 </div>
 )}
 </div>
 )}
 </section>
 );
});
