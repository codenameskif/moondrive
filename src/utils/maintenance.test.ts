import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, EMPTY_TELEMETRY } from '../data/defaults';
import {
  evaluateMaintenanceMileageReminders,
  evaluateTireStatus,
  isTireLogTitle,
  markMaintenanceMileageDone,
} from './maintenance';

describe('maintenance utils', () => {
  it('detects tire log titles across RU and EN', () => {
    expect(isTireLogTitle('Смена резины на зимнюю')).toBe(true);
    expect(isTireLogTitle('Замена шин')).toBe(true);
    expect(isTireLogTitle('Winter tire swap')).toBe(true);
    expect(isTireLogTitle('Замена масла')).toBe(false);
  });

  it('sorts mileage reminders by remaining km and flags crit/warn/ok levels', () => {
    const maint = {
      ...DEFAULT_SETTINGS.maintenanceSettings,
      oilIntervalKm: 10000,
      oilLastOdoKm: 50000,
      serviceIntervalKm: 15000,
      serviceLastOdoKm: 50000,
      customItems: [],
    };
    const items = evaluateMaintenanceMileageReminders({
      odoKm: 60500, // oil overdue by 500 km, service 4500 km left
      maintenanceSettings: maint,
      language: 'ru',
    });

    expect(items[0].id).toBe('oil');
    expect(items[0].level).toBe('crit');
    expect(items[0].remainingKm).toBe(-500);

    expect(items[1].id).toBe('service');
    expect(items[1].level).toBe('ok');
    expect(items[1].remainingKm).toBe(4500);
  });

  it('marks oil maintenance done, bumps odo, and prepends a service log entry', () => {
    const fixedDate = new Date('2026-06-15T10:00:00Z');
    const next = markMaintenanceMileageDone(
      { ...DEFAULT_SETTINGS.maintenanceSettings, currentOdoKm: 100000, log: [] },
      { kind: 'oil' },
      102500,
      fixedDate,
    );

    expect(next.currentOdoKm).toBe(102500);
    expect(next.oilLastOdoKm).toBe(102500);
    expect(next.log).toHaveLength(1);
    expect(next.log[0].odoKm).toBe(102500);
    expect(next.log[0].dateIso).toBe('2026-06-15');
  });

  it('flags winter/summer tire mismatch during winter season', () => {
    const evalRes = evaluateTireStatus({
      now: new Date(2026, 0, 15), // January
      telemetry: { ...EMPTY_TELEMETRY, outsideTempC: -8 },
      maintenanceSettings: {
        ...DEFAULT_SETTINGS.maintenanceSettings,
        tireRuleMode: 'custom',
        tireType: 'summer',
        winterStartMonth: 11,
        winterStartDay: 1,
        summerStartMonth: 4,
        summerStartDay: 1,
      },
      language: 'ru',
    });

    expect(evalRes.isWinterSeason).toBe(true);
    expect(evalRes.mismatch).toBe(true);
    expect(evalRes.level).toBe('crit');
  });
});
