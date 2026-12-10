import type {
  FirstAidKitItem,
  FirstAidSettings,
  MandatoryGearItem,
  TourniquetTimerState,
} from '../types/launcher';
import { getAppLocale, t } from './i18n';

export type ExpiryLevel = 'crit' | 'warn' | 'info' | 'ok' | 'none';

export interface ExpiryEvaluation {
  level: ExpiryLevel;
  daysLeft: number | null;
  label: string;
  shortLabel: string;
}

export interface FirstAidSummary {
  kitCritCount: number;
  kitWarnCount: number;
  kitInfoCount: number;
  kitOkCount: number;
  kitNoDateCount: number;
  kitTotalCount: number;
  gearCritCount: number;
  gearWarnCount: number;
  gearMissingCount: number;
  gearTotalCount: number;
  critCount: number;
  warnCount: number;
  urgentCount: number;
  badgeLevel: ExpiryLevel;
  badgeText: string;
  worstItem:
    | {
        source: 'kit' | 'gear';
        id: string;
        name: string;
        exp: string;
        eval: ExpiryEvaluation;
      }
    | null;
}

const MS_PER_DAY = 86_400_000;

/**
 * Parses `YYYY-MM` or `YYYY-MM-DD` and returns difference in calendar days relative to `now`.
 * When day is omitted (`YYYY-MM`), the item stays valid through the last day of that month.
 */
export function evaluateDaysUntilExpiry(exp: string, now: Date = new Date()): number | null {
  const trimmed = typeof exp === 'string' ? exp.trim() : '';
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const rawDay = match[3] ? Number(match[3]) : null;
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }

  const daysInMonth = new Date(year, month, 0).getDate();
  const day = rawDay === null ? daysInMonth : Math.min(Math.max(1, rawDay), daysInMonth);

  const expDate = new Date(year, month - 1, day);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((expDate.getTime() - todayStart.getTime()) / MS_PER_DAY);
  return Object.is(diff, -0) ? 0 : diff;
}

export function evaluateExpiryStatus(exp: string, now: Date = new Date()): ExpiryEvaluation {
  const daysLeft = evaluateDaysUntilExpiry(exp, now);
  if (daysLeft === null) {
    return {
      level: 'none',
      daysLeft: null,
      label: t('Срок не указан'),
      shortLabel: t('Нет срока'),
    };
  }
  if (daysLeft < 0) {
    const absDays = Math.abs(daysLeft);
    return {
      level: 'crit',
      daysLeft,
      label: t('Просрочено {} дн. назад', absDays),
      shortLabel: t('−{} дн.', absDays),
    };
  }
  if (daysLeft === 0) {
    return {
      level: 'warn',
      daysLeft: 0,
      label: t('Истекает сегодня'),
      shortLabel: t('Сегодня'),
    };
  }
  if (daysLeft <= 30) {
    return {
      level: 'warn',
      daysLeft,
      label: t('Осталось {} дн.', daysLeft),
      shortLabel: t('{} дн.', daysLeft),
    };
  }
  if (daysLeft <= 90) {
    return {
      level: 'info',
      daysLeft,
      label: t('Осталось {} дн.', daysLeft),
      shortLabel: t('{} дн.', daysLeft),
    };
  }
  const months = Math.round(daysLeft / 30.4);
  const yearsStr = (months / 12).toFixed(1).replace('.0', '');
  const label =
    months >= 12
      ? t('Годно ещё ~{} г.', yearsStr)
      : t('Годно ещё ~{} мес.', months);
  return {
    level: 'ok',
    daysLeft,
    label,
    shortLabel: months >= 12 ? t('~{} г.', yearsStr) : t('~{} мес.', months),
  };
}

export function formatExpiryDate(exp: string): string {
  const trimmed = typeof exp === 'string' ? exp.trim() : '';
  if (!trimmed) return '';
  const parts = trimmed.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  if (parts.length === 2) {
    return `${parts[1]}.${parts[0]}`;
  }
  return '';
}

export function buildExpiryIso(
  year: number | '',
  month: number | '',
  day: number | '' = '',
): string | null {
  if (!year && !month && !day) return '';
  if (!year || !month) return null;
  const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
  const safeMonth = String(month).padStart(2, '0');
  if (!day) {
    return `${year}-${safeMonth}`;
  }
  const clampedDay = Math.min(Math.max(1, Number(day)), daysInMonth);
  return `${year}-${safeMonth}-${String(clampedDay).padStart(2, '0')}`;
}

export function computeExpiryFromMonths(monthsFromNow: number, now: Date = new Date()): string {
  const target = new Date(now.getFullYear(), now.getMonth() + monthsFromNow, 1);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function normalizeKitItemName(raw: string): string {
  return raw.trim().toLowerCase().replace(/^\d+\.\s*/, '');
}

export function hasMatchingKitItem(items: FirstAidKitItem[], presetName: string): boolean {
  const normalizedTarget = normalizeKitItemName(presetName);
  return items.some((item) => {
    const normalizedExisting = normalizeKitItemName(item.name);
    return (
      normalizedExisting === normalizedTarget ||
      normalizedExisting.includes(normalizedTarget) ||
      normalizedTarget.includes(normalizedExisting)
    );
  });
}

export function sortKitItemsByUrgency(
  items: FirstAidKitItem[],
  now: Date = new Date(),
): Array<{ item: FirstAidKitItem; eval: ExpiryEvaluation }> {
  const rank = (level: ExpiryLevel): number => {
    switch (level) {
      case 'crit':
        return 0;
      case 'warn':
        return 1;
      case 'none':
        return 2;
      case 'info':
        return 3;
      case 'ok':
        return 4;
    }
  };

  return items
    .map((item) => ({ item, eval: evaluateExpiryStatus(item.exp, now) }))
    .sort((a, b) => {
      const rDiff = rank(a.eval.level) - rank(b.eval.level);
      if (rDiff !== 0) return rDiff;
      if (a.eval.daysLeft !== null && b.eval.daysLeft !== null) {
        return a.eval.daysLeft - b.eval.daysLeft;
      }
      return a.item.name.localeCompare(b.item.name, getAppLocale());
    });
}

export function summarizeFirstAid(
  settings: FirstAidSettings | undefined,
  now: Date = new Date(),
): FirstAidSummary {
  const kitItems = settings?.kitItems ?? [];
  const gearItems = settings?.gearItems ?? [];

  let kitCritCount = 0;
  let kitWarnCount = 0;
  let kitInfoCount = 0;
  let kitOkCount = 0;
  let kitNoDateCount = 0;

  let gearCritCount = 0;
  let gearWarnCount = 0;
  let gearMissingCount = 0;

  const datedCandidates: Array<{
    source: 'kit' | 'gear';
    id: string;
    name: string;
    exp: string;
    eval: ExpiryEvaluation;
  }> = [];

  for (const item of kitItems) {
    const ev = evaluateExpiryStatus(item.exp, now);
    if (ev.level === 'crit') kitCritCount += 1;
    else if (ev.level === 'warn') kitWarnCount += 1;
    else if (ev.level === 'info') kitInfoCount += 1;
    else if (ev.level === 'ok') kitOkCount += 1;
    else kitNoDateCount += 1;

    if (ev.daysLeft !== null) {
      datedCandidates.push({
        source: 'kit',
        id: item.id,
        name: item.name,
        exp: item.exp,
        eval: ev,
      });
    }
  }

  for (const gear of gearItems) {
    if (!gear.present) {
      gearMissingCount += 1;
      continue;
    }
    if (!gear.tracksExpiry) continue;
    const ev = evaluateExpiryStatus(gear.exp, now);
    if (ev.level === 'crit') gearCritCount += 1;
    else if (ev.level === 'warn') gearWarnCount += 1;
    if (ev.daysLeft !== null) {
      datedCandidates.push({
        source: 'gear',
        id: gear.id,
        name: gear.name,
        exp: gear.exp,
        eval: ev,
      });
    }
  }

  datedCandidates.sort(
    (a, b) => (a.eval.daysLeft ?? 999_999) - (b.eval.daysLeft ?? 999_999),
  );
  const worstItem = datedCandidates[0] ?? null;

  const critCount = kitCritCount + gearCritCount;
  const warnCount = kitWarnCount + gearWarnCount;
  const urgentCount = critCount + warnCount;

  let badgeLevel: ExpiryLevel = 'none';
  let badgeText = t('Не заполнена');

  if (critCount > 0) {
    badgeLevel = 'crit';
    badgeText = t('Просрочено: {}', critCount);
  } else if (warnCount > 0) {
    badgeLevel = 'warn';
    badgeText = t('До 30 дн.: {}', warnCount);
  } else if (gearMissingCount > 0) {
    badgeLevel = 'warn';
    badgeText = t('Не хватает: {}', gearMissingCount);
  } else if (kitItems.length === 0) {
    badgeLevel = 'none';
    badgeText = t('Список пуст');
  } else if (kitNoDateCount === kitItems.length && !worstItem) {
    badgeLevel = 'info';
    badgeText = t('Без срока: {}', kitNoDateCount);
  } else if (kitInfoCount > 0) {
    badgeLevel = 'info';
    badgeText = t('До 90 дн.: {}', kitInfoCount);
  } else {
    badgeLevel = 'ok';
    badgeText = t('Всё годно');
  }

  return {
    kitCritCount,
    kitWarnCount,
    kitInfoCount,
    kitOkCount,
    kitNoDateCount,
    kitTotalCount: kitItems.length,
    gearCritCount,
    gearWarnCount,
    gearMissingCount,
    gearTotalCount: gearItems.length,
    critCount,
    warnCount,
    urgentCount,
    badgeLevel,
    badgeText,
    worstItem,
  };
}

export function evaluateTourniquetTimer(
  timer: TourniquetTimerState | undefined,
  nowMs: number = Date.now(),
): {
  running: boolean;
  limitMinutes: number;
  elapsedSec: number;
  remainingSec: number;
  overLimit: boolean;
  nearLimit: boolean;
  progressPct: number;
} {
  const season = timer?.season === 'winter' ? 'winter' : 'summer';
  const limitMinutes = season === 'winter' ? 30 : 60;
  const limitSec = limitMinutes * 60;
  if (!timer?.running || !timer.startedAt || !Number.isFinite(timer.startedAt)) {
    return {
      running: false,
      limitMinutes,
      elapsedSec: 0,
      remainingSec: limitSec,
      overLimit: false,
      nearLimit: false,
      progressPct: 0,
    };
  }
  const elapsedSec = Math.max(0, Math.floor((nowMs - timer.startedAt) / 1000));
  const remainingSec = limitSec - elapsedSec;
  const overLimit = elapsedSec >= limitSec;
  const nearLimit = !overLimit && elapsedSec >= limitSec * 0.75;
  const progressPct = Math.min(100, Math.round((elapsedSec / limitSec) * 100));
  return {
    running: true,
    limitMinutes,
    elapsedSec,
    remainingSec,
    overLimit,
    nearLimit,
    progressPct,
  };
}

export function formatTourniquetDuration(totalSec: number): string {
  const abs = Math.abs(Math.floor(totalSec));
  const hrs = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const p2 = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${p2(mins)}:${p2(secs)}` : `${p2(mins)}:${p2(secs)}`;
}
