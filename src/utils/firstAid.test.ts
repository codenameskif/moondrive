import { describe, expect, it } from 'vitest';
import type { FirstAidSettings } from '../types/launcher';
import { DEFAULT_MANDATORY_GEAR_ITEMS } from '../data/firstAidCatalog';
import { EMPTY_TELEMETRY, INITIAL_CAN_STATUS } from '../data/defaults';
import { setLanguage } from './i18n';
import { buildSystemsCheckSlide, collectDetectedProblems } from './driverBriefing';
import {
  buildExpiryIso,
  computeExpiryFromMonths,
  evaluateDaysUntilExpiry,
  evaluateExpiryStatus,
  evaluateTourniquetTimer,
  formatExpiryDate,
  hasMatchingKitItem,
  sortKitItemsByUrgency,
  summarizeFirstAid,
} from './firstAid';

describe('firstAid expiry utilities', () => {
  const refNow = new Date(2026, 11, 9, 10, 0, 0); // 2026-12-09

  it('defaults mandatory safety gear items to absent (false)', () => {
    expect(DEFAULT_MANDATORY_GEAR_ITEMS.length).toBeGreaterThan(0);
    expect(DEFAULT_MANDATORY_GEAR_ITEMS.every((g) => g.present === false)).toBe(true);
  });

  it('evaluates month-only expiry against last day of month', () => {
    expect(evaluateDaysUntilExpiry('2026-12', refNow)).toBe(22); // Dec 31 - Dec 9 = 22
    expect(evaluateDaysUntilExpiry('2026-11', refNow)).toBe(-9); // Nov 30 - Dec 9 = -9
  });

  it('evaluates exact day expiry without -0 bug', () => {
    expect(evaluateDaysUntilExpiry('2026-12-09', refNow)).toBe(0);
    expect(evaluateDaysUntilExpiry('2026-12-08', refNow)).toBe(-1);
    expect(evaluateDaysUntilExpiry('2026-12-10', refNow)).toBe(1);
    expect(evaluateDaysUntilExpiry('', refNow)).toBeNull();
  });

  it('classifies expiry statuses accurately', () => {
    expect(evaluateExpiryStatus('2026-12-01', refNow).level).toBe('crit');
    expect(evaluateExpiryStatus('2026-12-09', refNow)).toMatchObject({
      level: 'warn',
      label: 'Истекает сегодня',
    });
    expect(evaluateExpiryStatus('2027-01-05', refNow).level).toBe('warn'); // <= 30d
    expect(evaluateExpiryStatus('2027-02-15', refNow).level).toBe('info'); // <= 90d
    expect(evaluateExpiryStatus('2028-06', refNow).level).toBe('ok');
    expect(evaluateExpiryStatus('', refNow).level).toBe('none');
  });

  it('formats dates and builds ISO strings safely', () => {
    expect(formatExpiryDate('2027-05')).toBe('05.2027');
    expect(formatExpiryDate('2027-05-14')).toBe('14.05.2027');
    expect(buildExpiryIso(2027, 2, 31)).toBe('2027-02-28');
    expect(buildExpiryIso(2027, 5, '')).toBe('2027-05');
    expect(buildExpiryIso('', '', '')).toBe('');
    expect(buildExpiryIso('', 5, '')).toBeNull();
    expect(computeExpiryFromMonths(12, refNow)).toBe('2027-12');
  });

  it('matches preset duplicates even with numbering prefixes', () => {
    const items = [
      { id: '1', name: 'Перекись водорода 3%', qty: 1, exp: '2027-05' },
    ];
    expect(hasMatchingKitItem(items, '1. Перекись водорода 3%')).toBe(true);
    expect(hasMatchingKitItem(items, 'Ножницы тупоконечные')).toBe(false);
  });

  it('sorts items by urgency (crit -> warn -> none -> info -> ok) and summarizes gear', () => {
    const settings: FirstAidSettings = {
      showOnHome: true,
      kitItems: [
        { id: 'ok', name: 'Ножницы', qty: 1, exp: '2029-01' },
        { id: 'warn', name: 'Бинт', qty: 1, exp: '2026-12-20' },
        { id: 'crit', name: 'Перекись', qty: 1, exp: '2026-11' },
        { id: 'none', name: 'Перчатки', qty: 1, exp: '' },
      ],
      gearItems: [
        {
          id: 'ext',
          name: 'Огнетушитель',
          category: 'extinguisher',
          present: true,
          tracksExpiry: true,
          exp: '2026-12-25',
        },
      ],
      tourniquetTimer: { running: false, startedAt: null, season: 'summer' },
    };

    const sorted = sortKitItemsByUrgency(settings.kitItems, refNow);
    expect(sorted.map((s) => s.item.id)).toEqual(['crit', 'warn', 'none', 'ok']);

    const summary = summarizeFirstAid(settings, refNow);
    expect(summary.kitCritCount).toBe(1);
    expect(summary.kitWarnCount).toBe(1);
    expect(summary.gearWarnCount).toBe(1);
    expect(summary.critCount).toBe(1);
    expect(summary.warnCount).toBe(2);
    expect(summary.badgeLevel).toBe('crit');
    expect(summary.worstItem?.id).toBe('crit');
  });

  it('surfaces expiry checks in briefing message and bell problems simultaneously', () => {
    const firstAidSettings: FirstAidSettings = {
      showOnHome: true,
      kitItems: [
        { id: 'crit', name: 'Перекись водорода 3%', qty: 1, exp: '2026-11' },
        { id: 'warn', name: 'Бинт стерильный', qty: 1, exp: '2026-12-20' },
      ],
      gearItems: DEFAULT_MANDATORY_GEAR_ITEMS,
      tourniquetTimer: { running: false, startedAt: null, season: 'summer' },
    };

    const sysCrit = buildSystemsCheckSlide({
      now: refNow,
      telemetry: EMPTY_TELEMETRY,
      canStatus: INITIAL_CAN_STATUS,
      firstAidSettings,
    });
    expect(sysCrit.level).toBe('crit');
    expect(sysCrit.icon).toBe('heart-pulse');

    const sysWarn = buildSystemsCheckSlide({
      now: refNow,
      telemetry: EMPTY_TELEMETRY,
      canStatus: INITIAL_CAN_STATUS,
      firstAidSettings: {
        ...firstAidSettings,
        kitItems: [{ id: 'warn', name: 'Бинт стерильный', qty: 1, exp: '2026-12-20' }],
      },
    });
    expect(sysWarn.level).toBe('warn');
    expect(sysWarn.title).toContain('Бинт стерильный');

    const problems = collectDetectedProblems({
      now: refNow,
      telemetry: EMPTY_TELEMETRY,
      canStatus: INITIAL_CAN_STATUS,
      firstAidSettings,
      weather: null,
    });
    expect(problems.map((p) => p.id)).toContain('kit-expired');
    expect(problems.map((p) => p.id)).toContain('kit-expiring');
  });

  it('computes tourniquet timer thresholds for summer and winter', () => {
    const t0 = 1_700_000_000_000;
    const winterOver = evaluateTourniquetTimer(
      { running: true, startedAt: t0, season: 'winter' },
      t0 + 31 * 60 * 1000,
    );
    expect(winterOver.limitMinutes).toBe(30);
    expect(winterOver.overLimit).toBe(true);

    const summerNear = evaluateTourniquetTimer(
      { running: true, startedAt: t0, season: 'summer' },
      t0 + 50 * 60 * 1000,
    );
    expect(summerNear.limitMinutes).toBe(60);
    expect(summerNear.nearLimit).toBe(true);
    expect(summerNear.overLimit).toBe(false);
  });

  it('localizes preset first aid kit and gear names in briefing and problem alerts', async () => {
    try {
      await setLanguage('en');
      const firstAidSettings: FirstAidSettings = {
        showOnHome: true,
        kitItems: [
          {
            id: 'k1',
            name: 'Бинт марлевый стерильный 5 м × 10 см',
            qty: 1,
            exp: '2026-11',
          },
        ],
        gearItems: DEFAULT_MANDATORY_GEAR_ITEMS,
        tourniquetTimer: { running: false, startedAt: null, season: 'summer' },
      };

      const slide = buildSystemsCheckSlide({
        now: refNow,
        telemetry: EMPTY_TELEMETRY,
        canStatus: INITIAL_CAN_STATUS,
        firstAidSettings,
      });
      expect(slide.title).toContain('Sterile gauze bandage 5 m × 10 cm');
      expect(slide.subtitle).toContain('Sterile gauze bandage 5 m × 10 cm');

      const problems = collectDetectedProblems({
        now: refNow,
        telemetry: EMPTY_TELEMETRY,
        canStatus: INITIAL_CAN_STATUS,
        firstAidSettings,
        weather: null,
      });
      const expired = problems.find((p) => p.id === 'kit-expired');
      expect(expired?.title).toContain('Sterile gauze bandage 5 m × 10 cm');
      expect(expired?.detail).toContain('First aid & SOS');
    } finally {
      await setLanguage('ru');
    }
  });
});
