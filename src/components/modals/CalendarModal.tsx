import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  HeartPulse,
  Plus,
  Repeat,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type {
  CalendarReminder,
  FirstAidSettings,
  LanguageCode,
  MaintenanceSettings,
} from '../../types/launcher';
import {
  buildThreeMonthWindow,
  collectCalendarEventsForMonths,
  diffCalendarDays,
  formatRelativeDayLabel,
  getWeekdayLabels,
  parseDateIsoLocal,
  resolveCalendarLocale,
  type CalendarDayEvent,
  type CalendarEventTone,
} from '../../utils/calendar';
import { t, useLang } from '../../utils/i18n';

interface CalendarModalProps {
  open: boolean;
  now: Date;
  language?: LanguageCode;
  maintenanceSettings: MaintenanceSettings;
  firstAidSettings: FirstAidSettings;
  calendarReminders: CalendarReminder[];
  onAddReminder: (input: { dateIso: string; title: string; repeatYearly: boolean }) => void;
  onRemoveReminder: (id: string) => void;
  onOpenMaintenance: () => void;
  onOpenKit: () => void;
  onClose: () => void;
}

const TONE_DOT_CLASS: Record<CalendarEventTone, string> = {
  sky: 'bg-sky-500',
  amber: 'bg-amber-500',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
  violet: 'bg-violet-500',
};

const TONE_BADGE_CLASS: Record<CalendarEventTone, string> = {
  sky: 'bg-sky-500/12 border-sky-500/30',
  amber: 'bg-amber-500/12 border-amber-500/30',
  emerald: 'bg-emerald-500/10 border-emerald-500/25',
  rose: 'bg-rose-500/10 border-rose-500/25',
  violet: 'bg-violet-500/10 border-violet-500/25',
};

export const CalendarModal: React.FC<CalendarModalProps> = ({
  open,
  now,
  language = 'auto',
  maintenanceSettings,
  firstAidSettings,
  calendarReminders,
  onAddReminder,
  onRemoveReminder,
  onOpenMaintenance,
  onOpenKit,
  onClose,
}) => {
  useLang();
  const [monthOffset, setMonthOffset] = useState<number>(0);
  const [selectedDateIso, setSelectedDateIso] = useState<string | null>(null);
  const [reminderTitle, setReminderTitle] = useState<string>('');
  const [repeatYearly, setRepeatYearly] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const backdropPressRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setMonthOffset(0);
    setSelectedDateIso(null);
    setReminderTitle('');
    setRepeatYearly(false);
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth();
  const todayDate = now.getDate();
  const anchorDate = useMemo(
    () => new Date(todayYear, todayMonth, todayDate),
    [todayYear, todayMonth, todayDate],
  );

  const months = useMemo(
    () => buildThreeMonthWindow(anchorDate, monthOffset, language),
    [anchorDate, monthOffset, language],
  );
  const weekdays = useMemo(() => getWeekdayLabels(language), [language]);
  const locale = resolveCalendarLocale(language);

  const eventsByDate = useMemo(
    () =>
      collectCalendarEventsForMonths(months, {
        maintenanceSettings,
        firstAidSettings,
        calendarReminders,
      }),
    [months, maintenanceSettings, firstAidSettings, calendarReminders],
  );

  const todayFullLabel = useMemo(() => {
    const raw = anchorDate.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return raw ? raw[0].toUpperCase() + raw.slice(1) : '';
  }, [anchorDate, locale]);

  const selectedDateLabel = useMemo(() => {
    if (!selectedDateIso) return '';
    const d = parseDateIsoLocal(selectedDateIso);
    if (!d) return selectedDateIso;
    const raw = d.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return raw ? raw[0].toUpperCase() + raw.slice(1) : selectedDateIso;
  }, [selectedDateIso, locale]);

  const selectedDaysDiff = useMemo(
    () => (selectedDateIso ? diffCalendarDays(selectedDateIso, anchorDate) : null),
    [selectedDateIso, anchorDate],
  );

  const selectedEvents: CalendarDayEvent[] = useMemo(
    () => (selectedDateIso ? eventsByDate[selectedDateIso] ?? [] : []),
    [selectedDateIso, eventsByDate],
  );

  const handleSelectDate = (dateIso: string) => {
    setSelectedDateIso((prev) => {
      const next = prev === dateIso ? null : dateIso;
      setReminderTitle('');
      setRepeatYearly(false);
      return next;
    });
  };

  const handleSubmitReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDateIso) return;
    const trimmed = reminderTitle.trim();
    if (!trimmed) return;
    onAddReminder({
      dateIso: selectedDateIso,
      title: trimmed,
      repeatYearly,
    });
    setReminderTitle('');
    setRepeatYearly(false);
  };

  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-50 flex items-stretch justify-center bg-black/70 p-2 sm:p-3"
      onPointerDown={(e) => {
        backdropPressRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPressRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropPressRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-modal-title"
    >
      <div
        className="w-full max-w-5xl h-full flex flex-col rounded-2xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 p-3.5 sm:p-4 shadow-2xl text-zinc-900 dark:text-zinc-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-200/80 dark:border-zinc-700/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-contrast)',
              }}
            >
              <CalendarIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="calendar-modal-title"
                className="font-display text-sm sm:text-base font-bold tracking-tight truncate"
              >
                {todayFullLabel}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {monthOffset !== 0 && (
              <button
                type="button"
                onClick={() => setMonthOffset(0)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 car-transition cursor-pointer"
              >
                {t('Сегодня')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMonthOffset((prev) => prev - 1)}
              aria-label={t('Предыдущие месяцы')}
              title={t('Назад')}
              className="min-w-[38px] min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center car-transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMonthOffset((prev) => prev + 1)}
              aria-label={t('Следующие месяцы')}
              title={t('Вперёд')}
              className="min-w-[38px] min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center car-transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Закрыть календарь')}
              title={t('Закрыть')}
              className="min-w-[38px] min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center car-transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body: 3-Month Grid + Legend + Selected Day Card */}
        <div
          ref={scrollBodyRef}
          className="mt-2.5 flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain car-scroll pr-0.5"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3 md:flex-1 md:min-h-[276px]">
            {months.map((month) => (
              <div
                key={`${month.year}-${month.monthIndex}`}
                className={`rounded-xl border p-2.5 sm:p-3 flex flex-col ${
                  month.isCurrentMonth
                    ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-300 dark:border-zinc-600'
                    : 'bg-zinc-50/70 dark:bg-[#22252D]/80 border-zinc-200/80 dark:border-zinc-700/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5 px-1 shrink-0">
                  <span className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {month.title} {month.yearLabel}
                  </span>
                  {month.isCurrentMonth && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      {t('Текущий')}
                    </span>
                  )}
                </div>

                {/* Weekday Headers */}
                <div className="grid grid-cols-7 gap-1 mb-1 shrink-0">
                  {weekdays.map((wd, idx) => (
                    <div
                      key={wd}
                      className={`text-center text-[10px] font-semibold uppercase tracking-wider py-0.5 ${
                        idx >= 5
                          ? 'text-rose-500/80 dark:text-rose-400/80'
                          : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                {/* Days Grid */}
                <div className="grid grid-cols-7 gap-1 md:flex-1 md:auto-rows-fr">
                  {month.cells.map((cell) => {
                    if (cell.day === null || !cell.dateIso) {
                      return <div key={cell.key} className="min-h-[32px] sm:min-h-[36px] md:h-full" aria-hidden="true" />;
                    }

                    const dayEvents = eventsByDate[cell.dateIso] ?? [];
                    const hasWinterTire = dayEvents.some((ev) => ev.kind === 'tire-winter');
                    const hasSummerTire = dayEvents.some((ev) => ev.kind === 'tire-summer');
                    const uniqueTones = Array.from(new Set(dayEvents.map((ev) => ev.tone))).slice(0, 4);
                    const isSelected = selectedDateIso === cell.dateIso;

                    const tireHighlightClass =
                      cell.isToday || isSelected
                        ? ''
                        : hasWinterTire
                          ? 'bg-sky-500/14 border border-sky-500/45'
                          : hasSummerTire
                            ? 'bg-amber-500/14 border border-amber-500/45'
                            : 'hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70';

                    const textClass =
                      cell.isToday
                        ? ''
                        : isSelected
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-bold'
                          : cell.isWeekend
                            ? cell.isPast
                              ? 'text-rose-500/45 dark:text-rose-400/45'
                              : 'text-rose-600 dark:text-rose-400'
                            : cell.isPast
                              ? 'text-zinc-400 dark:text-zinc-500'
                              : 'text-zinc-800 dark:text-zinc-200';

                    return (
                      <button
                        key={cell.key}
                        type="button"
                        onClick={() => handleSelectDate(cell.dateIso!)}
                        aria-current={cell.isToday ? 'date' : undefined}
                        aria-pressed={isSelected}
                        className={`min-h-[32px] sm:min-h-[36px] md:h-full rounded-lg flex flex-col items-center justify-center relative cursor-pointer car-transition ${tireHighlightClass} ${textClass} ${
                          cell.isToday && isSelected
                            ? 'ring-2 ring-zinc-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-[#333742]'
                            : ''
                        }`}
                        style={
                          cell.isToday
                            ? {
                                backgroundColor: 'var(--accent-color)',
                                color: 'var(--accent-contrast)',
                              }
                            : undefined
                        }
                      >
                        <span className="font-mono-tabular text-xs leading-none font-semibold">
                          {cell.day}
                        </span>
                        {uniqueTones.length > 0 && (
                          <span className="flex items-center justify-center gap-0.5 mt-1">
                            {uniqueTones.map((tone) => (
                              <span
                                key={tone}
                                className={`w-1.5 h-1.5 rounded-full ${TONE_DOT_CLASS[tone]} ${
                                  cell.isToday || isSelected
                                    ? 'ring-1 ring-white/90 dark:ring-zinc-900/90'
                                    : ''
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
            ))}
          </div>

          {/* Compact Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-500" />
                {t('Зимние шины')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                {t('Летние шины')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {t('ТО и журнал')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                {t('Аптечка и ЧС')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-violet-500" />
                {t('Напоминания')}
              </span>
            </div>
            {!selectedDateIso && (
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                {t('Нажмите на дату для деталей и заметок')}
              </span>
            )}
          </div>

          {/* Selected Date Compact Drawer Card */}
          {selectedDateIso && (
            <div className="rounded-xl bg-zinc-50 dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 p-3 sm:p-3.5 space-y-2.5 shrink-0">
              {/* Day Header + Quick Section Links */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {selectedDateLabel}
                  </span>
                  {selectedDaysDiff !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold ${
                        selectedDaysDiff === 0
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : selectedDaysDiff > 0
                            ? 'bg-zinc-200/80 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200'
                            : 'bg-zinc-200/60 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {formatRelativeDayLabel(selectedDaysDiff)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onOpenMaintenance}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    {t('Обслуживание')}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenKit}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
                  >
                    <HeartPulse className="w-3.5 h-3.5" />
                    {t('Аптечка')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDateIso(null)}
                    aria-label={t('Скрыть карточку даты')}
                    className="min-w-[32px] min-h-[32px] rounded-lg bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Events for selected date */}
              {selectedEvents.length > 0 ? (
                <div className="space-y-1.5">
                  {selectedEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2.5 ${TONE_BADGE_CLASS[ev.tone]}`}
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <span
                          className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${TONE_DOT_CLASS[ev.tone]}`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {ev.title}
                          </div>
                          {ev.detail && (
                            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                              {ev.detail}
                            </div>
                          )}
                        </div>
                      </div>

                      {ev.target === 'maint' && (
                        <button
                          type="button"
                          onClick={onOpenMaintenance}
                          className="min-h-[30px] px-2.5 rounded-lg bg-white/80 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-600 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 shrink-0 cursor-pointer"
                        >
                          {t('Открыть')}
                        </button>
                      )}
                      {ev.target === 'kit' && (
                        <button
                          type="button"
                          onClick={onOpenKit}
                          className="min-h-[30px] px-2.5 rounded-lg bg-white/80 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-600 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 shrink-0 cursor-pointer"
                        >
                          {t('Открыть')}
                        </button>
                      )}
                      {ev.kind === 'reminder' && ev.reminderId && (
                        <button
                          type="button"
                          onClick={() => onRemoveReminder(ev.reminderId!)}
                          aria-label={t('Удалить напоминание {}', ev.title)}
                          title={t('Удалить напоминание')}
                          className="min-w-[30px] min-h-[30px] rounded-lg bg-white/80 dark:bg-[#333742] border border-zinc-200/80 dark:border-zinc-600 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-zinc-500 dark:text-zinc-400 px-0.5">
                  {t('На эту дату автособытий пока нет.')}
                </div>
              )}

              {/* Add Reminder Form */}
              <div className="pt-1.5 border-t border-zinc-200/80 dark:border-zinc-700/80 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mr-0.5">
                    {t('Быстро:')}
                  </span>
                  {[
                    { label: t('Страховка'), yearly: true },
                    { label: t('Техосмотр'), yearly: true },
                    { label: t('Запись в сервис'), yearly: false },
                    { label: t('Продление парковки'), yearly: false },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setReminderTitle(preset.label);
                        if (preset.yearly) {
                          setRepeatYearly(true);
                        }
                        inputRef.current?.focus();
                      }}
                      className="min-h-[28px] px-2.5 rounded-lg bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-[var(--accent-color)] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer car-transition"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleSubmitReminder} className="flex flex-wrap items-center gap-2">
                  <input
                    ref={inputRef}
                    type="text"
                    maxLength={80}
                    value={reminderTitle}
                    onChange={(e) => setReminderTitle(e.target.value)}
                    placeholder={t('Добавить напоминание на эту дату...')}
                    className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[var(--accent-color)]"
                  />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={repeatYearly}
                    onClick={() => setRepeatYearly((prev) => !prev)}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer car-transition shrink-0 ${
                      repeatYearly
                        ? 'border-transparent'
                        : 'bg-white dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                    }`}
                    style={
                      repeatYearly
                        ? {
                            backgroundColor: 'var(--accent-color)',
                            color: 'var(--accent-contrast)',
                          }
                        : undefined
                    }
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    {t('Ежегодно')}
                  </button>
                  <button
                    type="submit"
                    disabled={!reminderTitle.trim()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('Добавить')}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
