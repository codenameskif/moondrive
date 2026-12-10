import { TIRE_COUNTRY_RULES } from '../data/settingsCatalog';
import type {
  CalendarReminder,
  FirstAidSettings,
  LanguageCode,
  MaintenanceSettings,
} from '../types/launcher';
import { formatNumber, getAppLocale, resolveLanguage, t } from './i18n';

export interface CalendarDayCell {
  key: string;
  dateIso: string | null;
  day: number | null;
  isWeekend: boolean;
  isToday: boolean;
  isPast: boolean;
}

export interface CalendarMonthData {
  year: number;
  monthIndex: number; // 0-11
  title: string;
  yearLabel: number;
  isCurrentMonth: boolean;
  cells: CalendarDayCell[];
}

export type CalendarEventKind =
  | 'tire-winter'
  | 'tire-summer'
  | 'maint-due'
  | 'maint-log'
  | 'first-aid'
  | 'gear'
  | 'reminder';

export type CalendarEventTone = 'sky' | 'amber' | 'emerald' | 'rose' | 'violet';

export interface CalendarDayEvent {
  id: string;
  dateIso: string;
  kind: CalendarEventKind;
  tone: CalendarEventTone;
  title: string;
  detail: string;
  target?: 'maint' | 'kit';
  reminderId?: string;
  repeatYearly?: boolean;
}

const MS_PER_DAY = 86_400_000;

export function toDateIso(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateIsoLocal(raw: string | null | undefined): Date | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (ymdMatch) {
    // When full ISO timestamp with time/timezone is stored (e.g. from toISOString()),
    // parse into local Date if it includes 'T', otherwise treat pure YYYY-MM-DD as local calendar date.
    if (trimmed.includes('T')) {
      const ms = Date.parse(trimmed);
      if (Number.isFinite(ms)) {
        const d = new Date(ms);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
      }
    }
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const daysInMonth = new Date(year, month, 0).getDate();
      return new Date(year, month - 1, Math.min(day, daysInMonth));
    }
  }

  const ymMatch = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (ymMatch) {
    const year = Number(ymMatch[1]);
    const month = Number(ymMatch[2]);
    if (month >= 1 && month <= 12) {
      const daysInMonth = new Date(year, month, 0).getDate();
      return new Date(year, month - 1, daysInMonth);
    }
  }

  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  const parsed = new Date(ms);
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function diffCalendarDays(dateIso: string, now: Date): number | null {
  const target = parseDateIsoLocal(dateIso);
  if (!target) return null;
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target.getTime() - todayStart.getTime()) / MS_PER_DAY);
  return Object.is(diff, -0) ? 0 : diff;
}

export function formatRelativeDayLabel(daysDiff: number): string {
  if (daysDiff === 0) return t('Сегодня');
  if (daysDiff === 1) return t('Завтра');
  if (daysDiff === 2) return t('Послезавтра');
  if (daysDiff === -1) return t('Вчера');
  if (daysDiff > 0) return t('Через {} дн.', daysDiff);
  return t('{} дн. назад', Math.abs(daysDiff));
}

export function resolveCalendarLocale(language?: LanguageCode): string {
  if (language === 'kk') return 'kk-KZ';
  if (language === 'uk') return 'uk-UA';
  return getAppLocale(language);
}

export function getWeekdayLabels(language?: LanguageCode): string[] {
  if (language === 'kk') {
    return ['Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб', 'Жк'];
  }
  if (language === 'uk') {
    return ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  }
  if (resolveLanguage(language) === 'en') {
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  }
  return ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
}

export function addMonthsToYearMonth(
  baseYear: number,
  baseMonthIndex: number,
  offset: number,
): { year: number; monthIndex: number } {
  const totalMonths = baseYear * 12 + baseMonthIndex + offset;
  const year = Math.floor(totalMonths / 12);
  const monthIndex = ((totalMonths % 12) + 12) % 12;
  return { year, monthIndex };
}

export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number,
  today: Date,
  language?: LanguageCode,
): CalendarMonthData {
  const locale = resolveCalendarLocale(language);
  const firstDayDate = new Date(year, monthIndex, 1);
  const rawMonthName = firstDayDate.toLocaleDateString(locale, { month: 'long' });
  const title = rawMonthName ? rawMonthName[0].toUpperCase() + rawMonthName.slice(1) : '';

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const leadingEmpty = (firstDayDate.getDay() + 6) % 7;

  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const isCurrentMonth =
    year === today.getFullYear() && monthIndex === today.getMonth();

  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < leadingEmpty; i += 1) {
    cells.push({
      key: `${year}-${monthIndex}-empty-start-${i}`,
      dateIso: null,
      day: null,
      isWeekend: i >= 5,
      isToday: false,
      isPast: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const colIdx = (leadingEmpty + day - 1) % 7;
    const cellTime = new Date(year, monthIndex, day).getTime();
    const dateIso = toDateIso(year, monthIndex, day);
    cells.push({
      key: dateIso,
      dateIso,
      day,
      isWeekend: colIdx >= 5,
      isToday: cellTime === todayStart,
      isPast: cellTime < todayStart,
    });
  }

  const trailingRemainder = cells.length % 7;
  if (trailingRemainder !== 0) {
    const trailingCount = 7 - trailingRemainder;
    for (let i = 0; i < trailingCount; i += 1) {
      const colIdx = cells.length % 7;
      cells.push({
        key: `${year}-${monthIndex}-empty-end-${i}`,
        dateIso: null,
        day: null,
        isWeekend: colIdx >= 5,
        isToday: false,
        isPast: false,
      });
    }
  }

  return {
    year,
    monthIndex,
    title,
    yearLabel: year,
    isCurrentMonth,
    cells,
  };
}

export function buildThreeMonthWindow(
  today: Date,
  offset = 0,
  language?: LanguageCode,
): CalendarMonthData[] {
  const baseYear = today.getFullYear();
  const baseMonth = today.getMonth();

  return [0, 1, 2].map((delta) => {
    const { year, monthIndex } = addMonthsToYearMonth(baseYear, baseMonth, offset + delta);
    return buildCalendarMonthGrid(year, monthIndex, today, language);
  });
}

export function collectCalendarEventsForMonths(
  months: CalendarMonthData[],
  input: {
    maintenanceSettings?: MaintenanceSettings;
    firstAidSettings?: FirstAidSettings;
    calendarReminders?: CalendarReminder[];
  },
): Record<string, CalendarDayEvent[]> {
  const map: Record<string, CalendarDayEvent[]> = {};
  const visibleYears = Array.from(new Set(months.map((m) => m.year)));

  const pushEvent = (ev: CalendarDayEvent) => {
    if (!map[ev.dateIso]) {
      map[ev.dateIso] = [];
    }
    map[ev.dateIso].push(ev);
  };

  const maint = input.maintenanceSettings;
  if (maint) {
    // 1. Seasonal tire switch dates per visible year
    const rule =
      maint.tireRuleMode === 'country'
        ? TIRE_COUNTRY_RULES.find((r) => r.code === maint.tireCountry) ?? TIRE_COUNTRY_RULES[0]
        : null;

    const winterMonth = rule ? rule.winterStartMonth : maint.winterStartMonth;
    const winterDay = rule ? rule.winterStartDay : maint.winterStartDay;
    const summerMonth = rule ? rule.summerStartMonth : maint.summerStartMonth;
    const summerDay = rule ? rule.summerStartDay : maint.summerStartDay;
    const tireStateLabel =
      maint.tireType === 'winter'
        ? t('зимние', { ctx: 'tires_plural' })
        : t('летние', { ctx: 'tires_plural' });
    const tireDetail = rule
      ? t('Правило: {} · сейчас стоят {}', t(rule.name), tireStateLabel)
      : t('Пользовательский график · сейчас стоят {}', tireStateLabel);

    for (const y of visibleYears) {
      const wDays = new Date(y, winterMonth, 0).getDate();
      const wIso = toDateIso(y, winterMonth - 1, Math.min(Math.max(1, winterDay), wDays));
      pushEvent({
        id: `tire-winter-${wIso}`,
        dateIso: wIso,
        kind: 'tire-winter',
        tone: 'sky',
        title: t('Переход на зимнюю резину'),
        detail: tireDetail,
        target: 'maint',
      });

      const sDays = new Date(y, summerMonth, 0).getDate();
      const sIso = toDateIso(y, summerMonth - 1, Math.min(Math.max(1, summerDay), sDays));
      pushEvent({
        id: `tire-summer-${sIso}`,
        dateIso: sIso,
        kind: 'tire-summer',
        tone: 'amber',
        title: t('Переход на летнюю резину'),
        detail: tireDetail,
        target: 'maint',
      });
    }

    // 2. Scheduled maintenance custom items (by time interval)
    for (const item of maint.customItems) {
      if ((item.mode !== 'time' && item.mode !== 'both') || item.intervalDays <= 0) continue;
      const baseDate = parseDateIsoLocal(item.lastDateIso);
      if (!baseDate) continue;
      const dueDate = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate() + item.intervalDays,
      );
      const dueIso = toDateIso(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
      pushEvent({
        id: `maint-due-${item.id}-${dueIso}`,
        dateIso: dueIso,
        kind: 'maint-due',
        tone: 'emerald',
        title: t('ТО: {}', item.title),
        detail: t('Плановый интервал · каждые {} дн.', item.intervalDays),
        target: 'maint',
      });
    }

    // 3. Past maintenance log entries
    for (const entry of maint.log) {
      const d = parseDateIsoLocal(entry.dateIso);
      if (!d) continue;
      const iso = toDateIso(d.getFullYear(), d.getMonth(), d.getDate());
      const detailParts: string[] = [t('Запись журнала ТО')];
      if (entry.odoKm > 0) detailParts.push(t('{} км', formatNumber(entry.odoKm)));
      if (entry.note.trim()) detailParts.push(entry.note.trim());
      pushEvent({
        id: `maint-log-${entry.id}`,
        dateIso: iso,
        kind: 'maint-log',
        tone: 'emerald',
        title: entry.title,
        detail: detailParts.join(' · '),
        target: 'maint',
      });
    }
  }

  // 4. First aid kit & mandatory gear expiry dates
  const kit = input.firstAidSettings;
  if (kit) {
    for (const item of kit.kitItems) {
      const expDate = parseDateIsoLocal(item.exp);
      if (!expDate) continue;
      const iso = toDateIso(expDate.getFullYear(), expDate.getMonth(), expDate.getDate());
      pushEvent({
        id: `kit-${item.id}-${iso}`,
        dateIso: iso,
        kind: 'first-aid',
        tone: 'rose',
        title: t('Аптечка: {}', item.name),
        detail:
          item.qty > 1
            ? t('Истекает срок годности · {} шт.', item.qty)
            : t('Истекает срок годности'),
        target: 'kit',
      });
    }

    for (const gear of kit.gearItems) {
      if (!gear.tracksExpiry) continue;
      const expDate = parseDateIsoLocal(gear.exp);
      if (!expDate) continue;
      const iso = toDateIso(expDate.getFullYear(), expDate.getMonth(), expDate.getDate());
      pushEvent({
        id: `gear-${gear.id}-${iso}`,
        dateIso: iso,
        kind: 'gear',
        tone: 'rose',
        title: t('Оснащение: {}', t(gear.name)),
        detail:
          gear.category === 'extinguisher'
            ? t('Срок поверки огнетушителя')
            : t('Срок годности / поверки'),
        target: 'kit',
      });
    }
  }

  // 5. Personal calendar reminders (with optional yearly recurrence)
  for (const rem of input.calendarReminders ?? []) {
    const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rem.dateIso);
    if (!startMatch) continue;
    const startYear = Number(startMatch[1]);
    const month = Number(startMatch[2]);
    const day = Number(startMatch[3]);

    if (!rem.repeatYearly) {
      pushEvent({
        id: `rem-${rem.id}`,
        dateIso: rem.dateIso,
        kind: 'reminder',
        tone: 'violet',
        title: rem.title,
        detail: t('Личное напоминание'),
        reminderId: rem.id,
        repeatYearly: false,
      });
    } else {
      for (const y of visibleYears) {
        if (y < startYear) continue;
        const maxDay = new Date(y, month, 0).getDate();
        const iso = toDateIso(y, month - 1, Math.min(Math.max(1, day), maxDay));
        pushEvent({
          id: `rem-${rem.id}-${y}`,
          dateIso: iso,
          kind: 'reminder',
          tone: 'violet',
          title: rem.title,
          detail: t('Личное напоминание · ежегодно'),
          reminderId: rem.id,
          repeatYearly: true,
        });
      }
    }
  }

  return map;
}
