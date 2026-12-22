import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import type {
 CalendarReminder,
 FirstAidSettings,
 HomeWidgetStyle,
 LanguageCode,
 MaintenanceSettings,
 WidgetSize,
} from '../../types/launcher';
import {
 addMonthsToYearMonth,
 buildCalendarMonthGrid,
 collectCalendarEventsForMonths,
 diffCalendarDays,
 formatRelativeDayLabel,
 getWeekdayLabels,
 type CalendarDayEvent,
 type CalendarEventTone,
} from '../../utils/calendar';
import { t, useLang } from '../../utils/i18n';
import { WidgetSizeButton } from './WidgetSizeButton';

const TONE_DOT_CLASS: Record<CalendarEventTone, string> = {
 sky: 'bg-sky-500',
 amber: 'bg-amber-500',
 emerald: 'bg-emerald-500',
 rose: 'bg-rose-500',
 violet: 'bg-violet-500',
};

interface CalendarWidgetProps {
 size: WidgetSize;
 widgetStyle?: HomeWidgetStyle;
 now: Date;
 language?: LanguageCode;
 maintenanceSettings?: MaintenanceSettings;
 firstAidSettings?: FirstAidSettings;
 calendarReminders?: CalendarReminder[];
 onOpenCalendar?: () => void;
 onCycleSize: () => void;
}

export const CalendarWidget = React.memo<CalendarWidgetProps>(({
 size,
 widgetStyle = 'compact',
 now,
 language = 'auto',
 maintenanceSettings,
 firstAidSettings,
 calendarReminders = [],
 onOpenCalendar,
 onCycleSize,
}) => {
 useLang();
 const isFull = size === 'full';
 const isColumn = size === 'column';
 const isExpandedStyle = widgetStyle === 'expanded';

 const [monthOffset, setMonthOffset] = useState(0);

 const todayYear = now.getFullYear();
 const todayMonth = now.getMonth();
 const todayDate = now.getDate();

 const anchorDate = useMemo(
 () => new Date(todayYear, todayMonth, todayDate),
 [todayYear, todayMonth, todayDate],
 );

 const month = useMemo(() => {
 const target = addMonthsToYearMonth(todayYear, todayMonth, monthOffset);
 return buildCalendarMonthGrid(target.year, target.monthIndex, anchorDate, language);
 }, [anchorDate, language, monthOffset, todayMonth, todayYear]);

 const weekdays = useMemo(() => getWeekdayLabels(language), [language]);

 const eventsByDate = useMemo(
 () =>
 collectCalendarEventsForMonths([month], {
 maintenanceSettings,
 firstAidSettings,
 calendarReminders,
 }),
 [calendarReminders, firstAidSettings, maintenanceSettings, month],
 );

 const monthEvents = useMemo<CalendarDayEvent[]>(() => {
 const all: CalendarDayEvent[] = [];
 for (const key of Object.keys(eventsByDate).sort()) {
 all.push(...(eventsByDate[key] ?? []));
 }
 return all;
 }, [eventsByDate]);

 const gridEl = (
 <div className="flex-1 min-h-0 flex flex-col gap-0.5">
 <div className="grid grid-cols-7 gap-0.5 shrink-0">
 {weekdays.map((wd, idx) => (
 <span
 key={wd}
 className={`text-center font-semibold uppercase tracking-wide ${
 isFull ? 'text-xs py-1' : 'text-[9px] leading-none py-0.5'
 } ${
 idx >= 5
 ? 'text-rose-500/80 dark:text-rose-400/80'
 : 'text-zinc-400 dark:text-zinc-500'
 }`}
 >
 {wd}
 </span>
 ))}
 </div>

 <div className="flex-1 min-h-0 grid grid-cols-7 auto-rows-fr gap-0.5">
 {month.cells.map((cell) => {
 if (!cell.dateIso || cell.day === null) {
 return <div key={cell.key} aria-hidden="true"/>;
 }
 const events = eventsByDate[cell.dateIso] ?? [];
 const hasEvents = events.length > 0;
 const uniqueTones = Array.from(new Set(events.map((ev) => ev.tone))).slice(0, 3);

 return (
 <button
 key={cell.key}
 type="button"
 data-widget-longpress-ignore="true"
 onClick={onOpenCalendar}
 disabled={!onOpenCalendar}
 aria-label={
 hasEvents
 ? `${cell.day} ${month.title}: ${events.map((e) => e.title).join(', ')}`
 : `${cell.day} ${month.title}`
 }
 className={`relative flex flex-col items-center justify-center rounded-lg font-mono-tabular leading-none car-transition ${
 onOpenCalendar ? 'cursor-pointer hover:bg-zinc-100 dark:hover:bg-white/[0.08]' : 'cursor-default'
 } ${
 cell.isToday
 ? 'font-bold shadow-xs'
 : cell.isPast
 ? 'text-zinc-400 dark:text-zinc-600'
 : cell.isWeekend
 ? 'text-rose-600/85 dark:text-rose-300/85 font-medium'
 : 'text-zinc-800 dark:text-zinc-100 font-medium'
 } ${isFull ? 'text-sm sm:text-base rounded-xl' : isColumn || isExpandedStyle ? 'text-[11px]' : 'text-[10px]'}`}
 style={
 cell.isToday
 ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
 : undefined
 }
 >
 <span>{cell.day}</span>
 {hasEvents && (
 <span
 aria-hidden="true"
 className={`absolute flex items-center justify-center gap-0.5 ${
 isFull ? 'bottom-1.5' : 'bottom-[2px]'
 }`}
 >
 {uniqueTones.map((tone) => (
 <span
 key={tone}
 className={`rounded-full ${isFull ? 'w-1.5 h-1.5' : 'w-1 h-1'} ${
 cell.isToday ? 'bg-white/90' : TONE_DOT_CLASS[tone]
 }`}
 />
 ))}
 </span>
 )}
 </button>
 );
 })}
 </div>
 </div>
 );

 const monthNav = (
 <div className="flex items-center justify-between gap-1.5 shrink-0 min-w-0">
 <button
 type="button"
 data-widget-longpress-ignore="true"
 onClick={onOpenCalendar}
 disabled={!onOpenCalendar}
 className={`flex items-center gap-1.5 min-w-0 text-left ${
 onOpenCalendar ? 'cursor-pointer hover:opacity-80' : 'cursor-default'
 }`}
 >
 {(isFull || isColumn) && (
 <CalendarIcon
 className={isFull ? 'w-5 h-5 text-[var(--accent-color)] shrink-0' : 'w-3.5 h-3.5 text-[var(--accent-color)] shrink-0'}
 />
 )}
 <span
 className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
 isFull ? 'text-base sm:text-lg' : isColumn || isExpandedStyle ? 'text-xs' : 'text-[11px]'
 }`}
 >
 {month.title}
 </span>
 <span
 className={`font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0 ${
 isFull ? 'text-sm' : 'text-[10px]'
 }`}
 >
 {month.yearLabel}
 </span>
 </button>

 <div className="flex items-center gap-0.5 shrink-0">
 <button
 type="button"
 data-widget-longpress-ignore="true"
 onClick={() => setMonthOffset((prev) => prev - 1)}
 aria-label={t('Предыдущий месяц')}
 className={`${isFull ? 'w-8 h-8 rounded-xl' : 'w-6 h-6 rounded-lg'} inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.08] cursor-pointer car-transition`}
 >
 <ChevronLeft className={isFull ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
 </button>
 {monthOffset !== 0 && isFull && (
 <button
 type="button"
 data-widget-longpress-ignore="true"
 onClick={() => setMonthOffset(0)}
 className="h-8 px-2.5 rounded-xl text-xs font-medium text-[var(--accent-color)] bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.11] cursor-pointer car-transition"
 >
 {t('Сегодня')}
 </button>
 )}
 <button
 type="button"
 data-widget-longpress-ignore="true"
 onClick={() => setMonthOffset((prev) => prev + 1)}
 aria-label={t('Следующий месяц')}
 className={`${isFull ? 'w-8 h-8 rounded-xl' : 'w-6 h-6 rounded-lg'} inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.08] cursor-pointer car-transition`}
 >
 <ChevronRight className={isFull ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
 </button>
 {(isFull || isColumn) && <WidgetSizeButton size={size} onCycle={onCycleSize} />}
 </div>
 </div>
 );

 if (isFull) {
 return (
 <section
 aria-label={t('Календарь')}
 className="h-full md-card overflow-hidden p-4 sm:p-5 flex flex-col gap-3 select-none"
 >
 {monthNav}
 <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-4 sm:gap-5">
 <div className="min-h-0 flex flex-col">{gridEl}</div>

 <div className="min-h-0 flex flex-col gap-2.5">
 <div className="flex items-center justify-between gap-2 shrink-0">
 <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
 {t('События месяца ({})', monthEvents.length)}
 </span>
 {onOpenCalendar && (
 <button
 type="button"
 data-widget-longpress-ignore="true"
 onClick={onOpenCalendar}
 className="text-xs font-semibold text-[var(--accent-color)] hover:opacity-80 cursor-pointer"
 >
 {t('Открыть календарь')}
 </button>
 )}
 </div>

 {monthEvents.length === 0 ? (
 <div className="flex-1 rounded-2xl bg-zinc-50 dark:bg-white/[0.04] p-4 flex flex-col items-center justify-center text-center gap-1.5">
 <CalendarIcon className="w-6 h-6 text-zinc-400 dark:text-zinc-500"/>
 <p className="text-xs text-zinc-500 dark:text-zinc-400">
 {t('В этом месяце нет запланированных событий')}
 </p>
 </div>
 ) : (
 <div className="flex-1 min-h-0 overflow-y-auto car-scroll flex flex-col gap-1.5">
 {monthEvents.map((ev) => {
 const days = diffCalendarDays(ev.dateIso, anchorDate);
 return (
 <button
 key={ev.id}
 type="button"
 data-widget-longpress-ignore="true"
 onClick={onOpenCalendar}
 disabled={!onOpenCalendar}
 className="w-full p-2.5 rounded-2xl bg-zinc-50 dark:bg-white/[0.05] hover:bg-zinc-100 dark:hover:bg-white/[0.09] flex items-start gap-2.5 text-left cursor-pointer car-transition"
 >
 <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${TONE_DOT_CLASS[ev.tone]}`} />
 <div className="flex-1 min-w-0">
 <div className="flex items-center justify-between gap-2">
 <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
 {ev.title}
 </span>
 {days !== null && (
 <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
 {formatRelativeDayLabel(days)}
 </span>
 )}
 </div>
 {ev.detail && (
 <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
 {ev.detail}
 </span>
 )}
 </div>
 </button>
 );
 })}
 </div>
 )}
 </div>
 </div>
 </section>
 );
 }

 return (
 <section
 aria-label={t('Календарь')}
 className={`h-full md-card overflow-hidden flex flex-col select-none ${
 isColumn
 ? 'p-3 gap-2'
 : isExpandedStyle
 ? 'min-h-[172px] md:min-h-0 px-3 pt-2.5 pb-2 gap-1.5'
 : 'min-h-[144px] md:min-h-0 px-2.5 pt-2 pb-1.5 gap-1'
 }`}
 >
 {monthNav}
 {gridEl}
 {isColumn && (
        <div className="shrink-0 flex flex-col gap-1 pt-1 border-t border-zinc-100 dark:border-white/[0.06]">
 {monthEvents.length === 0 ? (
 <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
 {t('В этом месяце нет запланированных событий')}
 </p>
 ) : (
 monthEvents.slice(0, 3).map((ev) => {
 const days = diffCalendarDays(ev.dateIso, anchorDate);
 return (
 <button
 key={ev.id}
 type="button"
 data-widget-longpress-ignore="true"
 onClick={onOpenCalendar}
 disabled={!onOpenCalendar}
 className="w-full flex items-center gap-2 text-left rounded-lg px-1.5 py-1 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer car-transition"
 >
 <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${TONE_DOT_CLASS[ev.tone]}`} />
 <span className="flex-1 min-w-0 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
 {ev.title}
 </span>
 {days !== null && (
 <span className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
 {formatRelativeDayLabel(days)}
 </span>
 )}
 </button>
 );
 })
 )}
 </div>
 )}
 </section>
 );
});
