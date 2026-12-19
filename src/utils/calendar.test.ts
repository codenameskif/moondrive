import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, EMPTY_TELEMETRY } from '../data/defaults';
import { setLanguage } from './i18n';
import { computeNearestMaintenanceItem } from './maintenance';
import {
  addMonthsToYearMonth,
  buildCalendarMonthGrid,
  buildThreeMonthWindow,
  collectCalendarEventsForMonths,
  diffCalendarDays,
  formatRelativeDayLabel,
} from './calendar';

describe('calendar utilities', () => {
  it('rolls over year boundary accurately when adding months', () => {
    expect(addMonthsToYearMonth(2026, 11, 0)).toEqual({ year: 2026, monthIndex: 11 });
    expect(addMonthsToYearMonth(2026, 11, 1)).toEqual({ year: 2027, monthIndex: 0 });
    expect(addMonthsToYearMonth(2026, 11, 2)).toEqual({ year: 2027, monthIndex: 1 });
    expect(addMonthsToYearMonth(2026, 0, -1)).toEqual({ year: 2025, monthIndex: 11 });
  });

  it('builds a 3-month window starting with current month and 2 ahead', () => {
    const today = new Date(2026, 11, 10); // Dec 10, 2026
    const months = buildThreeMonthWindow(today, 0, 'ru');

    expect(months).toHaveLength(3);
    expect(months[0].year).toBe(2026);
    expect(months[0].monthIndex).toBe(11);
    expect(months[0].isCurrentMonth).toBe(true);

    expect(months[1].year).toBe(2027);
    expect(months[1].monthIndex).toBe(0);
    expect(months[1].isCurrentMonth).toBe(false);

    expect(months[2].year).toBe(2027);
    expect(months[2].monthIndex).toBe(1);
    expect(months[2].isCurrentMonth).toBe(false);
  });

  it('marks today, weekends, and Monday-first offsets accurately', () => {
    const today = new Date(2026, 11, 10);
    const dec = buildCalendarMonthGrid(2026, 11, today, 'ru');

    expect(dec.cells.length % 7).toBe(0);
    expect(dec.cells[0].day).toBeNull();
    expect(dec.cells[1].day).toBe(1);

    const day10 = dec.cells.find((c) => c.day === 10);
    expect(day10?.isToday).toBe(true);
    expect(day10?.isPast).toBe(false);

    const day5 = dec.cells.find((c) => c.day === 5);
    expect(day5?.isWeekend).toBe(true);
    expect(day5?.isPast).toBe(true);

    const feb2028 = buildCalendarMonthGrid(2028, 1, today, 'ru');
    const days = feb2028.cells.filter((c) => c.day !== null);
    expect(days).toHaveLength(29);
  });

  it('computes relative day labels accurately', () => {
    const today = new Date(2026, 11, 10);
    expect(diffCalendarDays('2026-12-10', today)).toBe(0);
    expect(diffCalendarDays('2026-12-11', today)).toBe(1);
    expect(diffCalendarDays('2026-12-24', today)).toBe(14);
    expect(diffCalendarDays('2026-12-08', today)).toBe(-2);

    expect(formatRelativeDayLabel(0)).toBe('Сегодня');
    expect(formatRelativeDayLabel(1)).toBe('Завтра');
    expect(formatRelativeDayLabel(14)).toBe('Через 14 дн.');
    expect(formatRelativeDayLabel(-2)).toBe('2 дн. назад');
  });

  it('collects tire switch dates, maintenance due/log, kit/gear expiry, and yearly reminders', () => {
    const today = new Date(2026, 11, 10); // Dec 2026, Jan 2027, Feb 2027
    const months = buildThreeMonthWindow(today, 0, 'ru');

    const events = collectCalendarEventsForMonths(months, {
      maintenanceSettings: {
        ...DEFAULT_SETTINGS.maintenanceSettings,
        tireRuleMode: 'country',
        tireCountry: 'kz', // winter Dec 1, summer Mar 1
        customItems: [
          {
            id: 'c1',
            title: 'Техосмотр',
            mode: 'time',
            intervalKm: 0,
            lastOdoKm: 0,
            intervalDays: 30,
            lastDateIso: '2026-12-15',
          },
        ],
        log: [
          {
            id: 'l1',
            title: 'Замена масла',
            note: '5W-30',
            odoKm: 82000,
            dateIso: '2026-12-05',
          },
        ],
      },
      firstAidSettings: {
        ...DEFAULT_SETTINGS.firstAidSettings,
        kitItems: [
          {
            id: 'k1',
            name: 'Перекись водорода',
            qty: 1,
            exp: '2027-01', // last day of Jan -> 2027-01-31
          },
        ],
        gearItems: [
          {
            id: 'g1',
            name: 'Огнетушитель',
            category: 'extinguisher',
            present: true,
            tracksExpiry: true,
            exp: '2027-02-15',
          },
        ],
      },
      calendarReminders: [
        {
          id: 'r1',
          dateIso: '2025-01-20',
          title: 'Страховка',
          repeatYearly: true,
          createdAt: 1,
        },
        {
          id: 'r2',
          dateIso: '2026-12-22',
          title: 'Мойка',
          repeatYearly: false,
          createdAt: 2,
        },
      ],
    });

    expect(events['2026-12-01']?.some((e) => e.kind === 'tire-winter')).toBe(true);
    expect(events['2026-12-05']?.some((e) => e.kind === 'maint-log')).toBe(true);
    expect(events['2027-01-14']?.some((e) => e.kind === 'maint-due')).toBe(true);
    expect(events['2027-01-31']?.some((e) => e.kind === 'first-aid')).toBe(true);
    expect(events['2027-02-15']?.some((e) => e.kind === 'gear')).toBe(true);
    expect(events['2027-01-20']?.some((e) => e.kind === 'reminder' && e.title === 'Страховка')).toBe(true);
    expect(events['2026-12-22']?.some((e) => e.kind === 'reminder' && e.title === 'Мойка')).toBe(true);
  });

  it('localizes calendar first-aid titles and custom maintenance preset titles in English', async () => {
    try {
      await setLanguage('en');
      const today = new Date(2026, 11, 10);
      const months = buildThreeMonthWindow(today, 0, 'en');
      const events = collectCalendarEventsForMonths(months, {
        maintenanceSettings: DEFAULT_SETTINGS.maintenanceSettings,
        firstAidSettings: {
          ...DEFAULT_SETTINGS.firstAidSettings,
          kitItems: [
            {
              id: 'k1',
              name: 'Бинт марлевый стерильный 5 м × 10 см',
              qty: 1,
              exp: '2027-01',
            },
          ],
          gearItems: [],
        },
        calendarReminders: [],
      });
      const aidEvent = events['2027-01-31']?.find((e) => e.kind === 'first-aid');
      expect(aidEvent?.title).toBe('First aid: Sterile gauze bandage 5 m × 10 cm');

      const nearest = computeNearestMaintenanceItem({
        now: today,
        telemetry: { ...EMPTY_TELEMETRY, odometerKm: 50000 },
        distanceUnit: 'km',
        speedUnit: 'auto',
        language: 'en',
        maintenanceSettings: {
          ...DEFAULT_SETTINGS.maintenanceSettings,
          showOnHome: true,
          autoSyncOdometer: true,
          oilLastOdoKm: 50000,
          oilIntervalKm: 10000,
          serviceLastOdoKm: 50000,
          serviceIntervalKm: 15000,
          customItems: [
            {
              id: 'm1',
              title: 'Замена масла ДВС',
              mode: 'mileage',
              intervalKm: 8000,
              lastOdoKm: 40000,
              intervalDays: 0,
              lastDateIso: '',
            },
          ],
        },
      });
      expect(nearest?.title).toBe('Engine oil change');
    } finally {
      await setLanguage('ru');
    }
  });
});
