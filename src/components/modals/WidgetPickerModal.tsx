import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
 Activity,
 Armchair,
 ArrowLeft,
 ArrowLeftRight,
 ArrowRight,
 Car,
 CheckCircle2,
 Clock,
 Cloud,
 CloudSun,
 Compass,
 Disc3,
 Fuel,
 LayoutGrid,
 Leaf,
 MapPinned,
 Maximize2,
 Music2,
 Navigation,
 Phone,
 Play,
 PlusCircle,
 RefreshCw,
 Settings,
 SkipBack,
 SkipForward,
 User,
 Users,
 X,
} from 'lucide-react';
import { WIDGET_CATALOG } from '../../data/defaults';
import type { WidgetId } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { getWeekdayLabels } from '../../utils/calendar';
import { useLauncherOverlay } from '../LauncherOverlayContext';

const PICKABLE_WIDGETS: readonly WidgetId[] = [
 'media',
 'clock_weather',
 'map',
 'speed_trip',
 'apps',
 'clock',
 'weather',
 'vehicle_tpms',
 'vehicle_metrics',
 'calendar',
 'engine_warmup',
 'maintenance',
 'vehicle_health',
 'contacts',
 'eco',
];

interface WidgetPickerModalProps {
 open: boolean;
 targetWidgetId: WidgetId | null;
 activeWidgets?: readonly WidgetId[];
 onMoveWidget?: (targetWidgetId: WidgetId, direction: -1 | 1) => void;
 onClose: () => void;
 onSelectWidget: (nextWidgetId: WidgetId) => void;
}

export const WidgetPickerModal: React.FC<WidgetPickerModalProps> = ({
 open,
 targetWidgetId,
 activeWidgets = [],
 onMoveWidget,
 onClose,
 onSelectWidget,
}) => {
 useLang();
 const { modalHostEl } = useLauncherOverlay();

 useEffect(() => {
 if (!open) return;
 const onKeyDown = (e: KeyboardEvent) => {
 if (e.key === 'Escape') {
 onClose();
 }
 };
 window.addEventListener('keydown', onKeyDown);
 return () => window.removeEventListener('keydown', onKeyDown);
 }, [open, onClose]);

 if (!open || !targetWidgetId) return null;

 const targetMeta = WIDGET_CATALOG[targetWidgetId];
 const targetSlotIdx = activeWidgets.indexOf(targetWidgetId);
 const canMovePrev = Boolean(onMoveWidget && targetSlotIdx > 0);
 const canMoveNext = Boolean(
  onMoveWidget && targetSlotIdx !== -1 && targetSlotIdx < activeWidgets.length - 1,
 );

 const renderPreview = (widgetId: WidgetId) => {
 if (widgetId === 'media') {
 return (
 <div
 aria-hidden="true"
 className="relative rounded-xl bg-white dark:bg-[#22252D] p-2.5 h-[96px] overflow-hidden flex flex-col justify-between"
 >
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-1.5 min-w-0">
 <span className="w-5 h-5 rounded-full bg-zinc-200 dark:bg-zinc-300/85 text-zinc-900 flex items-center justify-center shrink-0">
 <Music2 className="w-2.5 h-2.5"/>
 </span>
 <span className="text-[10px] font-semibold text-zinc-800 dark:text-zinc-200 truncate">
 {t('Локально')}
 </span>
 </div>
 <Maximize2 className="w-2.5 h-2.5 text-zinc-400 dark:text-zinc-500 shrink-0"/>
 </div>
 <div className="flex items-center justify-between gap-2 min-w-0">
 <div className="min-w-0 flex flex-col gap-1.5">
 <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 leading-none truncate">
 {t('Треки не выбраны')}
 </span>
 <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
 <SkipBack className="w-3 h-3 fill-current"/>
 <Play className="w-3.5 h-3.5 fill-current"/>
 <SkipForward className="w-3 h-3 fill-current"/>
 </div>
 </div>
 <div className="relative shrink-0 flex items-center justify-center">
 <Disc3 className="w-10 h-10 text-zinc-300 dark:text-zinc-600/80"/>
 <PlusCircle className="w-3 h-3 text-zinc-400 dark:text-zinc-400 absolute -bottom-0.5 -right-0.5 bg-white dark:bg-[#22252D] rounded-full"/>
 </div>
 </div>
 <div className="h-1 w-full rounded-full bg-zinc-200 dark:bg-zinc-700/80 shrink-0"/>
 </div>
 );
 }

 if (widgetId === 'clock_weather') {
 return (
 <div
 aria-hidden="true"
 className="relative rounded-xl bg-white dark:bg-[#22252D] p-2.5 h-[96px] overflow-hidden flex flex-col justify-between"
 >
 <div className="flex items-start justify-between gap-2">
 <div className="leading-none">
 <div className="font-mono-tabular font-bold text-lg text-zinc-900 dark:text-zinc-100 tracking-tight leading-none">
 19:47
 <span
 className="text-[10px] font-semibold ml-0.5"
 style={{ color: 'var(--accent-color)' }}
 >
 :06
 </span>
 </div>
 <div className="text-[8.5px] font-mono-tabular text-zinc-500 dark:text-zinc-400 mt-1 leading-none">
 21.12
 </div>
 </div>
 <div className="flex items-center gap-1.5 text-zinc-400 dark:text-zinc-500 shrink-0">
 <RefreshCw className="w-2.5 h-2.5"/>
 <Maximize2 className="w-2.5 h-2.5"/>
 </div>
 </div>
 <div className="flex items-end justify-between gap-2 min-w-0">
 <div className="flex items-center gap-1.5 min-w-0">
 <Cloud
 className="w-4 h-4 shrink-0"
 style={{ color: 'var(--accent-color)' }}
 />
 <div className="min-w-0 leading-tight">
 <div className="text-[10px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
 {t('Пасмурно')}
 </div>
 <div className="text-[8px] uppercase text-zinc-500 dark:text-zinc-400 truncate">
 {t('К вчера')}
 </div>
 </div>
 </div>
 <div className="text-right leading-none shrink-0">
 <span className="font-mono-tabular font-bold text-2xl tracking-tight text-zinc-900 dark:text-zinc-100">
 -10°
 </span>
 </div>
 </div>
 <div className="relative h-1 w-full rounded-full weather-spectrum-bar shrink-0">
 <span
 className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-white ring-1 ring-zinc-900/80 dark:ring-[#11151d]"
 style={{ left: '16%' }}
 />
 </div>
 </div>
 );
 }

 if (widgetId === 'speed_trip') {
 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-white dark:bg-[#22252D] p-2.5 h-[96px] flex flex-col justify-between"
 >
 <div className="flex-1 min-h-0 flex items-center justify-between gap-2">
 <div className="flex items-end gap-1">
 <span className="font-mono-tabular font-bold text-4xl leading-[0.86] tracking-tighter text-zinc-900 dark:text-zinc-100">
 64
 </span>
 <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 pb-0.5">
 {t('км/ч')}
 </span>
 </div>
 <div className="text-right leading-tight">
 <div className="text-[9px] text-zinc-500 dark:text-zinc-400">{t('Обороты')}</div>
 <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
 1850 <span className="text-[9px] font-normal text-zinc-500 dark:text-zinc-400">rpm</span>
 </div>
 </div>
 </div>
          <div className="grid grid-cols-3 gap-1.5 border-t border-zinc-100 dark:border-zinc-700/80 pt-1.5 shrink-0">
 <div className="min-w-0">
 <div className="text-[8px] text-zinc-500 dark:text-zinc-400 leading-none truncate">
 {t('Топливо')}
 </div>
 <div className="font-mono-tabular text-[10px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight mt-0.5">
 68%
 </div>
 </div>
 <div className="min-w-0 text-center">
 <div className="text-[8px] text-zinc-500 dark:text-zinc-400 leading-none truncate">
 {t('Проехал')}
 </div>
 <div className="font-mono-tabular text-[10px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight mt-0.5">
 12.3
 </div>
 </div>
 <div className="min-w-0 text-right">
 <div className="text-[8px] text-zinc-500 dark:text-zinc-400 leading-none truncate">
 {t('Потрачено')}
 </div>
 <div className="font-mono-tabular text-[10px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight mt-0.5">
 240
 </div>
 </div>
 </div>
 </div>
 );
 }

 if (widgetId === 'clock') {
 return (
 <div
 aria-hidden="true"
 className="relative rounded-xl bg-white dark:bg-[#22252D] px-2.5 h-[96px] overflow-hidden flex items-center justify-center"
 >
 <div className="absolute top-2 left-2.5 flex items-center gap-1 text-[9px] font-semibold text-zinc-500 dark:text-zinc-400">
 <Clock className="w-2.5 h-2.5 text-[var(--accent-color)]"/>
 <span>{t('Часы')}</span>
 </div>
 <div className="flex items-center justify-center gap-1 font-mono-tabular leading-none">
 <span className="font-bold text-3xl text-zinc-900 dark:text-zinc-100 tracking-tight">
 12:
 </span>
 <div className="clock-minute-mask h-[86px] flex flex-col items-center justify-center overflow-hidden">
 <span className="text-xl font-bold text-zinc-400/55 dark:text-zinc-500/55 leading-none">
 44
 </span>
 <span className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 leading-none my-0.5">
 45
 </span>
 <span className="text-xl font-bold text-zinc-400/55 dark:text-zinc-500/55 leading-none">
 46
 </span>
 </div>
 <span
 className="font-semibold text-xs leading-none self-center translate-y-2"
 style={{ color: 'var(--accent-color)' }}
 >
 :08
 </span>
 </div>
 </div>
 );
 }

 if (widgetId === 'weather') {
 return (
 <div
 aria-hidden="true"
 className="relative rounded-xl bg-white dark:bg-[#22252D] p-2.5 h-[96px] overflow-hidden flex flex-col justify-between"
 >
 <div
 className="pointer-events-none absolute inset-0"
 style={{
 background:
 'radial-gradient(90% 105% at 18% 48%, rgba(56,189,248,0.22) 0%, transparent 66%), radial-gradient(65% 75% at 92% 8%, rgba(14,165,233,0.14) 0%, transparent 68%)',
 }}
 />
 <div className="relative z-10 text-[10px] font-semibold text-zinc-900 dark:text-slate-100 leading-none">
 {t('Облачно')}
 </div>
 <div className="relative z-10 flex items-center gap-2.5 min-w-0">
 <span className="font-mono-tabular font-bold text-3xl leading-none tracking-tight text-zinc-900 dark:text-white shrink-0">
 +18°
 </span>
 <div className="min-w-0 flex flex-col gap-0.5 text-[9px] text-zinc-600 dark:text-slate-300/90 leading-tight">
 <span className="truncate">{t('Ощущается как {}', '+16°')}</span>
 <span className="truncate">{t('Влажность {}%', 65)}</span>
 </div>
 </div>
 <div className="relative z-10 flex items-center gap-1.5 min-w-0">
 <span className="text-[9px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
 {t('Мин: {}', '+14°')}
 </span>
 <div className="relative flex-1 h-1 rounded-full weather-spectrum-bar min-w-[28px]">
 <span
 className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-white ring-1 ring-zinc-900/80 dark:ring-[#11151d]"
 style={{ left: '62%' }}
 />
 </div>
 <span className="text-[9px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
 {t('Макс: {}', '+20°')}
 </span>
 </div>
 </div>
 );
 }

 if (widgetId === 'eco') {
 return (
 <div
 aria-hidden="true"
 className="relative rounded-xl bg-white dark:bg-[#22252D] p-2.5 h-[96px] overflow-hidden flex flex-col justify-between"
 >
 <div
 className="pointer-events-none absolute inset-0"
 style={{
 background:
 'radial-gradient(90% 105% at 18% 48%, rgba(34,197,94,0.24) 0%, transparent 66%), radial-gradient(65% 75% at 92% 8%, rgba(16,185,129,0.12) 0%, transparent 68%)',
 }}
 />
 <div className="relative z-10 flex items-center justify-between gap-2 text-[10px] leading-tight">
 <span className="font-semibold text-zinc-900 dark:text-slate-100 truncate">
 {t('Эко-рейтинг')}
 </span>
 <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
 {t('Плавно')}
 </span>
 </div>
 <div className="relative z-10 flex items-center gap-3 min-w-0">
 <div className="flex items-center gap-1 shrink-0">
 <Leaf className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"/>
 <span className="font-mono-tabular font-bold text-3xl leading-none tracking-tight text-zinc-900 dark:text-white">
 84
 </span>
 </div>
 <div className="min-w-0 flex-1 flex flex-col gap-0.5 text-[9.5px] leading-tight text-zinc-600 dark:text-slate-300/90">
 <div className="flex items-center justify-between gap-2">
 <span className="truncate">{t('Разгон')}</span>
 <span className="font-mono-tabular font-semibold shrink-0">88%</span>
 </div>
 <div className="flex items-center justify-between gap-2">
 <span className="truncate">{t('Торможение')}</span>
 <span className="font-mono-tabular font-semibold shrink-0">82%</span>
 </div>
 </div>
 </div>
 <div className="relative z-10 flex items-center gap-1.5 min-w-0">
 <span className="text-[9px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
 0
 </span>
 <div className="relative flex-1 h-1 rounded-full eco-spectrum-bar min-w-[28px]">
 <span
 className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-white ring-1 ring-zinc-900/80 dark:ring-[#11151d]"
 style={{ left: '84%' }}
 />
 </div>
 <span className="text-[9px] font-mono-tabular text-zinc-600 dark:text-slate-300/90 whitespace-nowrap shrink-0">
 100
 </span>
 </div>
 </div>
 );
 }

 if (widgetId === 'vehicle_metrics') {
 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-white dark:bg-[#22252D] p-2 h-[98px] grid grid-cols-2 grid-rows-2 gap-1.5"
 >
 <div className="rounded-lg bg-blue-500/[0.12] dark:bg-sky-400/[0.14] px-2 py-1 flex flex-col justify-between">
 <div className="flex items-center gap-1">
 <Car className="w-2.5 h-2.5 text-blue-600 dark:text-sky-400 shrink-0"/>
 <span className="text-[8px] uppercase font-semibold tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
 {t('Запас хода')}
 </span>
 </div>
 <div className="flex items-baseline gap-0.5 leading-none">
 <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">540</span>
 <span className="text-[8px] text-zinc-500 dark:text-zinc-400">{t('км')}</span>
 </div>
 </div>

 <div className="rounded-lg bg-amber-500/[0.12] dark:bg-orange-400/[0.14] px-2 py-1 flex flex-col justify-between">
 <div className="flex items-center gap-1">
 <Fuel className="w-2.5 h-2.5 text-amber-600 dark:text-orange-400 shrink-0"/>
 <span className="text-[8px] uppercase font-semibold tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
 {t('Топливо')}
 </span>
 </div>
 <div className="flex items-baseline gap-0.5 leading-none">
 <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">46</span>
 <span className="text-[8px] text-zinc-500 dark:text-zinc-400">{t('л')}</span>
 </div>
 </div>

 <div className="rounded-lg bg-cyan-500/[0.12] dark:bg-cyan-400/[0.14] px-2 py-1 flex flex-col justify-between">
 <div className="flex items-center gap-1">
 <Armchair className="w-2.5 h-2.5 text-cyan-600 dark:text-cyan-300 shrink-0"/>
 <span className="text-[8px] uppercase font-semibold tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
 {t('Салон')}
 </span>
 </div>
 <div className="flex items-baseline gap-0.5 leading-none">
 <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">22</span>
 <span className="text-[8px] text-zinc-500 dark:text-zinc-400">°C</span>
 </div>
 </div>

 <div className="rounded-lg bg-emerald-500/[0.12] dark:bg-emerald-400/[0.14] px-2 py-1 flex flex-col justify-between">
 <div className="flex items-center gap-1">
 <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0"/>
 <span className="text-[8px] uppercase font-semibold tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
 {t('АКБ 12В')}
 </span>
 </div>
 <div className="flex items-baseline gap-0.5 leading-none">
 <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">14.2</span>
 <span className="text-[8px] text-zinc-500 dark:text-zinc-400">{t('В')}</span>
 </div>
 </div>
 </div>
 );
 }

 if (widgetId === 'calendar') {
 const sampleDays = Array.from({ length: 14 }, (_, i) => i + 1);
 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-white dark:bg-[#22252D] p-2 h-[98px] flex flex-col justify-between"
 >
 <div className="flex items-center justify-between text-[9px] font-semibold text-zinc-800 dark:text-zinc-200">
 <span>{t('Декабрь')} 2026</span>
 <span className="text-zinc-400">‹ ›</span>
 </div>
 <div className="grid grid-cols-7 gap-0.5 text-[7px] font-semibold text-zinc-400 text-center">
 {getWeekdayLabels().map((label, idx) => (
 <span key={label} className={idx >= 5 ? 'text-rose-400' : undefined}>
 {label}
 </span>
 ))}
 </div>
 <div className="grid grid-cols-7 gap-0.5 text-[8px] font-mono-tabular text-center">
 {sampleDays.map((d) => (
 <span
 key={d}
 className={`relative h-5 rounded flex items-center justify-center ${
 d === 8
 ? 'font-bold text-white'
 : d === 6 || d === 7 || d === 13 || d === 14
 ? 'text-rose-400'
 : 'text-zinc-700 dark:text-zinc-200'
 }`}
 style={d === 8 ? { backgroundColor: 'var(--accent-color)' } : undefined}
 >
 {d}
 {d === 10 && (
 <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-amber-500"/>
 )}
 {d === 12 && (
 <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-sky-500"/>
 )}
 </span>
 ))}
 </div>
 </div>
 );
 }

 if (widgetId === 'engine_warmup') {
 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-zinc-100/80 dark:bg-white/[0.06] p-2.5 h-[98px] flex flex-col justify-between"
 >
 <div className="flex items-center justify-between gap-2">
 <span className="text-[9px] font-semibold text-zinc-700 dark:text-zinc-200 truncate">
 {t('Прогрев двигателя')}
 </span>
 <span className="text-[8px] font-semibold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
 {t('Прогрев')}
 </span>
 </div>
 <div className="flex items-baseline justify-between">
 <div className="flex items-baseline gap-0.5 font-mono-tabular">
 <span className="text-xl font-bold text-zinc-900 dark:text-zinc-100 leading-none">52</span>
 <span className="text-[9px] text-zinc-500 dark:text-zinc-400">°C / 70°C</span>
 </div>
 <span className="text-[10px] font-mono-tabular font-bold text-amber-600 dark:text-amber-400">
 68%
 </span>
 </div>
 <div className="relative h-2 rounded-full bg-zinc-200/90 dark:bg-white/[0.1] overflow-hidden">
 <div className="h-full w-[68%] rounded-full bg-orange-500"/>
 </div>
 </div>
 );
 }

 if (widgetId === 'maintenance') {
 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-zinc-100/80 dark:bg-white/[0.06] p-2.5 h-[98px] flex flex-col justify-between"
 >
 <div className="flex items-center gap-1.5">
 <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"/>
 <span className="text-[9px] font-semibold text-zinc-700 dark:text-zinc-200 truncate">
 {t('Ближайшее ТО')}
 </span>
 </div>
 <div className="rounded-lg bg-amber-500/[0.12] dark:bg-amber-400/[0.14] px-2.5 py-2 flex flex-col gap-0.5">
 <span className="text-[10px] font-bold text-zinc-900 dark:text-zinc-100 truncate">
 {t('Замена масла')}
 </span>
 <span className="text-[9px] font-mono-tabular font-semibold text-amber-600 dark:text-amber-400 truncate">
 1 250 {t('км')}
 </span>
 </div>
 </div>
 );
 }

 if (widgetId === 'vehicle_health') {
 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-zinc-100/80 dark:bg-white/[0.06] p-2.5 h-[98px] flex flex-col justify-between"
 >
 <div className="flex items-center gap-1.5">
 <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"/>
 <span className="text-[9px] font-semibold text-zinc-700 dark:text-zinc-200 truncate">
 {t('Здоровье авто')}
 </span>
 </div>
 <div className="flex items-center gap-2.5">
 <div className="w-11 h-11 rounded-full border-[4px] border-emerald-500/85 flex items-center justify-center shrink-0">
 <span className="text-[11px] font-mono-tabular font-bold text-zinc-900 dark:text-zinc-100">94</span>
 </div>
 <div className="min-w-0 space-y-0.5">
 <div className="text-[9px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
 {t('Отлично')}
 </div>
 <div className="text-[9px] font-semibold text-zinc-800 dark:text-zinc-200 truncate">
 {t('Все системы в норме')}
 </div>
 </div>
 </div>
 </div>
 );
 }

 if (widgetId === 'map') {
 return (
 <div
 aria-hidden="true"
 className="relative rounded-xl bg-[#111621] p-2 h-[98px] overflow-hidden flex flex-col justify-between"
 >
 <svg
 viewBox="0 0 220 98"
 preserveAspectRatio="xMidYMid slice"
 className="absolute inset-0 w-full h-full pointer-events-none"
 >
 <defs>
 <linearGradient id="wp-map-track" x1="0" y1="1" x2="1" y2="0">
 <stop offset="0%" stopColor="#38bdf8" />
 <stop offset="50%" stopColor="#34d399" />
 <stop offset="100%" stopColor="#f59e0b" />
 </linearGradient>
 </defs>
 <g stroke="#1e2738" strokeWidth="1.5" fill="none">
 <path d="M0 24 L220 18" />
 <path d="M0 60 L220 70" />
 <path d="M48 0 L38 98" />
 <path d="M126 0 L142 98" />
 <path d="M188 0 L176 98" />
 </g>
 <path
 d="M-8 78 Q58 58 106 50 T228 16"
 stroke="#2c3a54"
 strokeWidth="7"
 fill="none"
 strokeLinecap="round"
 />
 <path
 d="M18 76 Q66 56 108 49 T174 28"
 stroke="url(#wp-map-track)"
 strokeWidth="3.5"
 fill="none"
 strokeLinecap="round"
 />
 </svg>
 <div className="relative z-10 flex items-center justify-between gap-1">
 <span className="inline-flex items-center gap-1 text-[9px] font-bold text-white drop-shadow-xs">
 <MapPinned className="w-3 h-3 text-[var(--accent-color)]" />
 {t('Карта')}
 </span>
 <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/45 text-[8px] font-mono-tabular font-semibold text-zinc-100">
 <Compass className="w-2.5 h-2.5 text-[var(--accent-color)]" />
 {t('СВ', { ctx: 'compass' })}
 </span>
 </div>
 <div className="relative z-10 self-center w-5 h-5 rounded-full bg-[var(--accent-color)] border border-white grid place-items-center shadow-md">
 <Navigation className="w-2.5 h-2.5 text-white fill-current rotate-45" />
 </div>
 <div className="relative z-10 flex items-end justify-between gap-1">
 <span className="text-[8px] font-semibold text-zinc-200 truncate">
 {t('пр. Мангилик Ел')}
 </span>
 <span className="w-4 h-4 rounded-full bg-white text-zinc-950 border-[1.5px] border-red-500 grid place-items-center text-[7px] font-mono-tabular font-bold shrink-0">
 60
 </span>
 </div>
 </div>
 );
 }

 if (widgetId === 'vehicle_tpms') {
 return (
 <div
 aria-hidden="true"
 className="relative rounded-xl bg-white dark:bg-[#22252D] p-2 h-[98px] overflow-hidden flex items-center justify-center"
 >
 <svg
 viewBox="0 0 220 96"
 className="w-full h-full pointer-events-none"
 preserveAspectRatio="xMidYMid meet"
 >
 <defs>
 <linearGradient id="wp-tpms-beam" x1="1" y1="0.5" x2="0" y2="0.5">
 <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.34"/>
 <stop offset="100%" stopColor="#94a3b8" stopOpacity="0"/>
 </linearGradient>
 <radialGradient id="wp-tpms-tail" cx="12%" cy="50%" r="88%">
 <stop offset="0%" stopColor="#ff222c" stopOpacity="0.55"/>
 <stop offset="100%" stopColor="#dc2626" stopOpacity="0"/>
 </radialGradient>
 <linearGradient id="wp-tpms-body" x1="0" y1="0" x2="0" y2="1">
 <stop offset="0%" stopColor="#2e3139"/>
 <stop offset="50%" stopColor="#07080a"/>
 <stop offset="100%" stopColor="#2a2d35"/>
 </linearGradient>
 </defs>
 <polygon points="58,31 8,16 8,40 54,40" fill="url(#wp-tpms-beam)"/>
 <polygon points="58,65 8,80 8,56 54,56" fill="url(#wp-tpms-beam)"/>
 <ellipse cx="170" cy="48" rx="40" ry="26" fill="url(#wp-tpms-tail)"/>
 <path
 d="M52 48 C52 36, 58 29, 68 27 C86 24, 128 26, 146 25 C158 24, 168 27, 174 32 C178 36, 180 42, 180 48 C180 54, 178 60, 174 64 C168 69, 158 72, 146 71 C128 70, 86 72, 68 69 C58 67, 52 60, 52 48 Z"
 fill="url(#wp-tpms-body)"
 stroke="#ffffff"
 strokeOpacity="0.2"
 strokeWidth="0.8"
 />
 <path
 d="M90 31 C83 40, 83 56, 90 65 L108 61 C103 54, 103 42, 108 35 Z"
 fill="#64748b"
 fillOpacity="0.32"
 />
 <path
 d="M169 29 C174 31.5, 178.5 36.5, 179.5 42"
 fill="none"
 stroke="#ff2a33"
 strokeWidth="2"
 strokeLinecap="round"
 />
 <path
 d="M169 67 C174 64.5, 178.5 59.5, 179.5 54"
 fill="none"
 stroke="#ff2a33"
 strokeWidth="2"
 strokeLinecap="round"
 />
 </svg>
 <div className="absolute inset-0 p-2 grid grid-cols-2 grid-rows-2 text-[9px] font-mono-tabular leading-none">
 <div className="flex flex-col items-start justify-start gap-0.5">
 <span className="font-semibold text-zinc-900 dark:text-white">2.40</span>
 <span className="w-6 h-px bg-zinc-900/20 dark:bg-white/25"/>
 <span className="text-zinc-500 dark:text-zinc-300">34°</span>
 </div>
 <div className="flex flex-col items-end justify-start gap-0.5">
 <span className="font-semibold text-zinc-900 dark:text-white">2.40</span>
 <span className="w-6 h-px bg-zinc-900/20 dark:bg-white/25"/>
 <span className="text-zinc-500 dark:text-zinc-300">36°</span>
 </div>
 <div className="flex flex-col items-start justify-end gap-0.5">
 <span className="font-semibold text-zinc-900 dark:text-white">2.30</span>
 <span className="w-6 h-px bg-zinc-900/20 dark:bg-white/25"/>
 <span className="text-zinc-500 dark:text-zinc-300">40°</span>
 </div>
 <div className="flex flex-col items-end justify-end gap-0.5">
 <span className="font-semibold text-zinc-900 dark:text-white">2.30</span>
 <span className="w-6 h-px bg-zinc-900/20 dark:bg-white/25"/>
 <span className="text-zinc-500 dark:text-zinc-300">41°</span>
 </div>
 </div>
 </div>
 );
 }

 if (widgetId === 'contacts') {
 const previewTones = [
 'bg-rose-500/15 text-rose-600 dark:text-rose-300 ring-rose-500/30',
 'bg-sky-500/15 text-sky-600 dark:text-sky-300 ring-sky-500/30',
 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 ring-emerald-500/30',
 ];
 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-white dark:bg-[#22252D] p-2 h-[96px] flex flex-col gap-1.5"
 >
 <div className="flex items-center justify-between text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 px-0.5 leading-none">
 <span className="inline-flex items-center gap-1">
 <Users className="w-2.5 h-2.5 text-[var(--accent-color)]"/>
 <span>{t('Контакты')}</span>
 </span>
 <span className="font-mono-tabular">3/3</span>
 </div>
 <div className="flex-1 min-h-0 grid grid-cols-3 gap-1.5">
 {previewTones.map((tone, idx) => (
 <div
 key={idx}
 className="rounded-lg bg-zinc-100/80 dark:bg-white/[0.05] px-1 py-1 flex flex-col items-center justify-center gap-1"
 >
 <div
 className={`w-6 h-6 rounded-full ring-1 flex items-center justify-center ${tone}`}
 >
 <User className="w-3 h-3"/>
 </div>
 <span className="w-8 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600"/>
 <span className="w-4 h-4 rounded-full bg-zinc-200/80 dark:bg-white/[0.08] flex items-center justify-center text-zinc-900 dark:text-white">
 <Phone className="w-2 h-2 fill-current"/>
 </span>
 </div>
 ))}
 </div>
 </div>
 );
 }

 return (
 <div
 aria-hidden="true"
 className="rounded-xl bg-white dark:bg-[#22252D] p-2 h-[96px] flex flex-col gap-1.5"
 >
 <div className="flex-1 min-h-0 grid grid-cols-3 grid-rows-2 gap-1">
 {[MapPinned, Music2, Phone, Activity, CloudSun, Settings].map((Icon, idx) => (
 <div
 key={idx}
 className="rounded-lg bg-zinc-100/80 dark:bg-white/[0.06] flex items-center justify-center text-zinc-700 dark:text-zinc-100"
 >
 <Icon className="w-4 h-4"/>
 </div>
 ))}
 </div>
 <div className="flex items-center justify-center gap-1 shrink-0">
 <span className="h-1 w-3 rounded-full bg-[var(--accent-color)]"/>
 <span className="h-1 w-1 rounded-full bg-zinc-300 dark:bg-zinc-600"/>
 </div>
 </div>
 );
 };

 const modalContent = (
 <div
 className={`${
 modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
 } inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4`}
 onClick={onClose}
 role="dialog"
 aria-modal="true"
 aria-label={t('Выбор виджета')}
 >
 <div
 className="w-full max-w-4xl rounded-3xl bg-white dark:bg-[#1B1E24] p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 flex flex-col gap-4 max-h-full overflow-y-auto car-scroll"
 onClick={(e) => e.stopPropagation()}
 >
 <div className="flex items-start justify-between gap-3">
 <div className="min-w-0">
 <h2 className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-2">
 <LayoutGrid className="w-5 h-5 text-[var(--accent-color)] shrink-0"/>
 {t('Выбор виджета')}
 </h2>
 <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-2 min-w-0">
 <span className="truncate">{t('Замена: {}', t(targetMeta.title))}</span>
 {targetSlotIdx !== -1 && activeWidgets.length > 1 && (
  <span className="font-mono-tabular text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300 shrink-0">
   {targetSlotIdx + 1}/{activeWidgets.length}
  </span>
 )}
 </p>
 </div>
 <div className="flex items-center gap-1.5 shrink-0">
 <button
 type="button"
 onClick={onClose}
 aria-label={t('Закрыть')}
 title={t('Закрыть')}
 className="min-w-[40px] min-h-[40px] rounded-xl grid place-items-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer car-transition shrink-0"
 >
 <X className="w-5 h-5"/>
 </button>
 </div>
 </div>

 {onMoveWidget && targetSlotIdx !== -1 && activeWidgets.length > 1 && (
  <div className="rounded-2xl bg-zinc-100/80 dark:bg-[#14161B] p-2.5 flex items-center gap-2">
   <button
    type="button"
    disabled={!canMovePrev}
    onClick={() => onMoveWidget(targetWidgetId, -1)}
    aria-label={t('Переместить назад')}
    title={t('Переместить назад')}
    className="w-9 h-9 rounded-xl grid place-items-center text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#2A2D36] hover:bg-zinc-50 dark:hover:bg-[#333742] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer car-transition shrink-0 shadow-xs"
   >
    <ArrowLeft className="w-4 h-4"/>
   </button>

   <div
    className={`flex-1 min-w-0 grid gap-1.5 ${
     activeWidgets.length <= 2
      ? 'grid-cols-2'
      : activeWidgets.length === 4
       ? 'grid-cols-2 sm:grid-cols-4'
       : 'grid-cols-3'
    }`}
   >
    {activeWidgets.map((slotId, idx) => {
     const slotMeta = WIDGET_CATALOG[slotId];
     const isActiveSlot = slotId === targetWidgetId;
     return (
      <div
       key={slotId}
       aria-current={isActiveSlot ? 'true' : undefined}
       className={`px-2.5 py-2 rounded-xl flex items-center gap-1.5 min-w-0 car-transition ${
        isActiveSlot
         ? 'bg-zinc-200/90 dark:bg-white/[0.12] text-zinc-900 dark:text-white'
         : 'bg-white/75 dark:bg-white/[0.04] text-zinc-500 dark:text-zinc-400'
       }`}
      >
       <span
        className={`font-mono-tabular text-[10px] font-bold w-4 h-4 rounded-md grid place-items-center shrink-0 ${
         isActiveSlot
          ? 'bg-[var(--accent-color)] text-[var(--accent-contrast)]'
          : 'bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300'
        }`}
       >
        {idx + 1}
       </span>
       <span className="text-[11px] font-semibold truncate">{t(slotMeta.title)}</span>
      </div>
     );
    })}
   </div>

   <button
    type="button"
    disabled={!canMoveNext}
    onClick={() => onMoveWidget(targetWidgetId, 1)}
    aria-label={t('Переместить вперёд')}
    title={t('Переместить вперёд')}
    className="w-9 h-9 rounded-xl grid place-items-center text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#2A2D36] hover:bg-zinc-50 dark:hover:bg-[#333742] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer car-transition shrink-0 shadow-xs"
   >
    <ArrowRight className="w-4 h-4"/>
   </button>
  </div>
 )}

 <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
 {PICKABLE_WIDGETS.map((widgetId) => {
 const meta = WIDGET_CATALOG[widgetId];
 const isCurrent = targetWidgetId === widgetId;
 const isOnScreen = !isCurrent && activeWidgets.includes(widgetId);

 return (
 <button
 key={widgetId}
 type="button"
 onClick={() => onSelectWidget(widgetId)}
 aria-current={isCurrent ? 'true' : undefined}
 className={`w-full p-3 rounded-2xl text-left flex flex-col justify-between gap-2.5 cursor-pointer car-transition ${
 isCurrent
 ? 'bg-emerald-500/[0.12] dark:bg-emerald-400/[0.12]'
 : isOnScreen
 ? 'bg-zinc-100/90 dark:bg-white/[0.06] hover:bg-zinc-200/80 dark:hover:bg-white/[0.1]'
 : 'bg-zinc-50 dark:bg-white/[0.04] hover:bg-zinc-100 dark:hover:bg-white/[0.08]'
 }`}
 >
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
 {t(meta.title)}
 </div>
 <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
 {t(meta.subtitle)}
 </div>
 </div>
 {isCurrent ? (
 <span
 title={t('Выбран')}
 aria-label={t('Выбран')}
 className="inline-flex items-center justify-center text-emerald-500 dark:text-emerald-400 shrink-0"
 >
 <CheckCircle2 className="w-5 h-5"/>
 </span>
 ) : isOnScreen ? (
 <span
 title={t('Поменять местами')}
 aria-label={t('Поменять местами')}
 className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-[color-mix(in_srgb,var(--accent-color)_14%,transparent)] text-[10px] font-semibold text-[var(--accent-color)] shrink-0"
 >
 <ArrowLeftRight className="w-3 h-3"/>
 </span>
 ) : null}
 </div>

 {renderPreview(widgetId)}
 </button>
 );
 })}
 </div>
 </div>
 </div>
 );

 if (typeof document === 'undefined') return modalContent;
 return createPortal(modalContent, modalHostEl ?? document.body);
};
