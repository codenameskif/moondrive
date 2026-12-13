import type {
  EcoScoreSummary,
  EcoStyleLabel,
  FatigueIntervalMinutes,
  FatigueStatus,
  SafetySettings,
} from '../types/launcher';
import { t } from './i18n';

export const FATIGUE_REST_CONFIRM_MS = 15 * 60 * 1000;
export const FATIGUE_APP_GAP_RESET_MS = 20 * 60 * 1000;
export const FATIGUE_SNOOZE_MS = 15 * 60 * 1000;

export interface EcoTrackerState {
  score: number;
  harshAccelCount: number;
  harshBrakeCount: number;
  highRpmCount: number;
  overspeedCount: number;
  accelSmoothPct: number;
  brakeSmoothPct: number;
  currentAccelMs2: number | null;
  peakAccelMs2: number;
  peakBrakeMs2: number;
  scoreHistory: number[];
  sampleCount: number;
  movingMs: number;
  sawObd: boolean;
  lastSampleAtMs: number | null;
  lastSpeedKmh: number | null;
  lastAccelPenaltyAtMs: number;
  lastBrakePenaltyAtMs: number;
  lastRpmPenaltyAtMs: number;
  lastSpeedPenaltyAtMs: number;
}

export interface EcoSampleInput {
  nowMs: number;
  speedKmh: number | null;
  rpm: number | null;
  hasObd: boolean;
  speedLimitKmh: number | null;
  rpmWarn?: number;
  speedToleranceKmh?: number;
}

export interface FatigueTrackerState {
  drivingMs: number;
  stationarySinceMs: number | null;
  lastTickAtMs: number | null;
  snoozedUntilMs: number | null;
}

export interface FatigueTickInput {
  nowMs: number;
  speedKmh: number | null;
}

export function createInitialEcoState(): EcoTrackerState {
  return {
    score: 100,
    harshAccelCount: 0,
    harshBrakeCount: 0,
    highRpmCount: 0,
    overspeedCount: 0,
    accelSmoothPct: 100,
    brakeSmoothPct: 100,
    currentAccelMs2: null,
    peakAccelMs2: 0,
    peakBrakeMs2: 0,
    scoreHistory: [100],
    sampleCount: 0,
    movingMs: 0,
    sawObd: false,
    lastSampleAtMs: null,
    lastSpeedKmh: null,
    lastAccelPenaltyAtMs: 0,
    lastBrakePenaltyAtMs: 0,
    lastRpmPenaltyAtMs: 0,
    lastSpeedPenaltyAtMs: 0,
  };
}

export function updateEcoTracker(
  prev: EcoTrackerState,
  input: EcoSampleInput,
): EcoTrackerState {
  const { nowMs, speedKmh, rpm, hasObd, speedLimitKmh, rpmWarn = 5200, speedToleranceKmh = 10 } = input;

  if (speedKmh === null || !Number.isFinite(speedKmh)) {
    return {
      ...prev,
      sawObd: prev.sawObd || hasObd || (rpm !== null && Number.isFinite(rpm)),
      currentAccelMs2: null,
      lastSampleAtMs: null,
      lastSpeedKmh: null,
    };
  }

  const speed = Math.max(0, speedKmh);
  let score = prev.score;
  let harshAccelCount = prev.harshAccelCount;
  let harshBrakeCount = prev.harshBrakeCount;
  let highRpmCount = prev.highRpmCount;
  let overspeedCount = prev.overspeedCount;
  let accelSmoothPct = prev.accelSmoothPct ?? 100;
  let brakeSmoothPct = prev.brakeSmoothPct ?? 100;
  let currentAccelMs2 = prev.currentAccelMs2 ?? null;
  let peakAccelMs2 = prev.peakAccelMs2 ?? 0;
  let peakBrakeMs2 = prev.peakBrakeMs2 ?? 0;
  const prevHistory = Array.isArray(prev.scoreHistory) && prev.scoreHistory.length > 0 ? prev.scoreHistory : [Math.round(score)];
  let sampleCount = prev.sampleCount;
  let movingMs = prev.movingMs;
  let lastAccelPenaltyAtMs = prev.lastAccelPenaltyAtMs;
  let lastBrakePenaltyAtMs = prev.lastBrakePenaltyAtMs;
  let lastRpmPenaltyAtMs = prev.lastRpmPenaltyAtMs;
  let lastSpeedPenaltyAtMs = prev.lastSpeedPenaltyAtMs;
  let penalized = false;

  const sawObd = prev.sawObd || hasObd || (rpm !== null && Number.isFinite(rpm));

  if (prev.lastSampleAtMs !== null && prev.lastSpeedKmh !== null) {
    const dtSec = (nowMs - prev.lastSampleAtMs) / 1000;
    if (dtSec >= 0.35 && dtSec <= 6) {
      const dvMs = (speed - prev.lastSpeedKmh) / 3.6;
      const accelMs2 = dvMs / dtSec;
      const isMoving = speed >= 4 || prev.lastSpeedKmh >= 4;

      if (Math.abs(accelMs2) <= 10) {
        currentAccelMs2 = isMoving ? Math.round(accelMs2 * 10) / 10 : 0;
      }

      if (isMoving && Math.abs(accelMs2) <= 10) {
        movingMs += dtSec * 1000;

        if (accelMs2 > peakAccelMs2) {
          peakAccelMs2 = Math.round(accelMs2 * 10) / 10;
        }
        if (accelMs2 < peakBrakeMs2) {
          peakBrakeMs2 = Math.round(accelMs2 * 10) / 10;
        }

        if (accelMs2 >= 2.6 && nowMs - lastAccelPenaltyAtMs >= 4000) {
          harshAccelCount += 1;
          score -= 5;
          accelSmoothPct = Math.max(0, accelSmoothPct - Math.min(20, Math.round(6 + (accelMs2 - 2.6) * 4)));
          lastAccelPenaltyAtMs = nowMs;
          penalized = true;
        } else if (accelMs2 > 1.7) {
          accelSmoothPct = Math.max(0, accelSmoothPct - 1.5);
        } else if (accelMs2 >= -0.3) {
          accelSmoothPct = Math.min(100, accelSmoothPct + dtSec * 0.45);
        }

        if (accelMs2 <= -3.0 && nowMs - lastBrakePenaltyAtMs >= 4000) {
          harshBrakeCount += 1;
          score -= 6;
          brakeSmoothPct = Math.max(0, brakeSmoothPct - Math.min(22, Math.round(7 + (Math.abs(accelMs2) - 3.0) * 4)));
          lastBrakePenaltyAtMs = nowMs;
          penalized = true;
        } else if (accelMs2 < -2.0) {
          brakeSmoothPct = Math.max(0, brakeSmoothPct - 1.5);
        } else if (accelMs2 <= 0.3) {
          brakeSmoothPct = Math.min(100, brakeSmoothPct + dtSec * 0.45);
        }
      }

      if (speed >= 3) {
        sampleCount += 1;
        if (!penalized) {
          score = Math.min(100, score + (dtSec / 60) * 0.45);
        }
      }
    }
  } else if (speed >= 3) {
    sampleCount += 1;
    currentAccelMs2 = 0;
  } else {
    currentAccelMs2 = 0;
  }

  if (rpm !== null && Number.isFinite(rpm) && speed >= 3) {
    const highRpmThreshold = Math.max(3200, Math.min(4600, Math.round(rpmWarn * 0.73)));
    if (rpm >= highRpmThreshold && nowMs - lastRpmPenaltyAtMs >= 6000) {
      highRpmCount += 1;
      score -= 3;
      lastRpmPenaltyAtMs = nowMs;
    }
  }

  if (speedLimitKmh !== null && Number.isFinite(speedLimitKmh) && speedLimitKmh > 0) {
    if (speed > speedLimitKmh + speedToleranceKmh + 5 && nowMs - lastSpeedPenaltyAtMs >= 10_000) {
      overspeedCount += 1;
      score -= 4;
      lastSpeedPenaltyAtMs = nowMs;
    }
  }

  score = Math.max(0, Math.min(100, score));
  const roundedScore = Math.round(score);
  const scoreHistory =
    sampleCount > prev.sampleCount || roundedScore !== prevHistory[prevHistory.length - 1]
      ? [...prevHistory, roundedScore].slice(-18)
      : prevHistory;

  return {
    score,
    harshAccelCount,
    harshBrakeCount,
    highRpmCount,
    overspeedCount,
    accelSmoothPct: Math.max(0, Math.min(100, accelSmoothPct)),
    brakeSmoothPct: Math.max(0, Math.min(100, brakeSmoothPct)),
    currentAccelMs2,
    peakAccelMs2,
    peakBrakeMs2,
    scoreHistory,
    sampleCount,
    movingMs,
    sawObd,
    lastSampleAtMs: nowMs,
    lastSpeedKmh: speed,
    lastAccelPenaltyAtMs,
    lastBrakePenaltyAtMs,
    lastRpmPenaltyAtMs,
    lastSpeedPenaltyAtMs,
  };
}

export function getEcoStyleLabel(style: EcoStyleLabel): string {
  switch (style) {
    case 'smooth':
      return t('Плавно');
    case 'moderate':
      return t('Умеренно');
    case 'aggressive':
      return t('Резко');
  }
}

export function summarizeEcoScore(state: EcoTrackerState): EcoScoreSummary {
  const score = Math.round(Math.max(0, Math.min(100, state.score)));
  const style: EcoStyleLabel =
    score >= 80 ? 'smooth' : score >= 55 ? 'moderate' : 'aggressive';
  const mode: EcoScoreSummary['mode'] =
    state.sampleCount === 0 ? 'idle' : state.sawObd ? 'obd' : 'gps';

  let tip: string;
  if (state.sampleCount === 0) {
    tip = t('Начните движение — оценка плавности рассчитывается автоматически');
  } else if (
    state.harshBrakeCount >= state.harshAccelCount &&
    state.harshBrakeCount >= state.highRpmCount &&
    state.harshBrakeCount > 0
  ) {
    tip = t('Держите дистанцию и тормозите двигателем заранее — снизится износ колодок и расход');
  } else if (state.harshAccelCount > 0 && state.harshAccelCount >= state.highRpmCount) {
    tip = t('Более плавный разгон со старта помогает экономить до 10–12% топлива');
  } else if (state.highRpmCount > 0) {
    tip = t('Переключайтесь раньше или снизьте нагрузку на высоких оборотах');
  } else if (state.overspeedCount > 0) {
    tip = t('Равномерная скорость в пределах знаков делает дальнюю дорогу спокойнее и экономичнее');
  } else {
    tip = t('Отличный плавный темп — минимальный расход и нагрузка на узлы');
  }

  return {
    score,
    style,
    harshAccelCount: state.harshAccelCount,
    harshBrakeCount: state.harshBrakeCount,
    highRpmCount: state.highRpmCount,
    overspeedCount: state.overspeedCount,
    accelSmoothPct: Math.round(Math.max(0, Math.min(100, state.accelSmoothPct ?? 100))),
    brakeSmoothPct: Math.round(Math.max(0, Math.min(100, state.brakeSmoothPct ?? 100))),
    currentAccelMs2: state.currentAccelMs2 ?? null,
    peakAccelMs2: Math.round((state.peakAccelMs2 ?? 0) * 10) / 10,
    peakBrakeMs2: Math.round((state.peakBrakeMs2 ?? 0) * 10) / 10,
    scoreHistory:
      Array.isArray(state.scoreHistory) && state.scoreHistory.length > 0
        ? state.scoreHistory
        : [score],
    sampleCount: state.sampleCount,
    mode,
    tip,
  };
}

export function createInitialFatigueState(): FatigueTrackerState {
  return {
    drivingMs: 0,
    stationarySinceMs: null,
    lastTickAtMs: null,
    snoozedUntilMs: null,
  };
}

export function resolveEffectiveFatigueLimitMinutes(
  baseMinutes: FatigueIntervalMinutes,
  isNightMode: boolean,
  shortenAtNight: boolean,
): number {
  if (!shortenAtNight || !isNightMode) return baseMinutes;
  if (baseMinutes === 90) return 75;
  if (baseMinutes === 120) return 90;
  return 120;
}

export function updateFatigueTracker(
  prev: FatigueTrackerState,
  input: FatigueTickInput,
): FatigueTrackerState {
  const { nowMs, speedKmh } = input;
  if (prev.lastTickAtMs === null) {
    return {
      ...prev,
      lastTickAtMs: nowMs,
    };
  }

  const rawDt = Math.max(0, nowMs - prev.lastTickAtMs);
  if (rawDt >= FATIGUE_APP_GAP_RESET_MS) {
    return {
      drivingMs: 0,
      stationarySinceMs: null,
      lastTickAtMs: nowMs,
      snoozedUntilMs: null,
    };
  }

  const dt = Math.min(rawDt, 60_000);
  const moving = speedKmh !== null && Number.isFinite(speedKmh) && speedKmh >= 5;

  if (moving) {
    return {
      drivingMs: prev.drivingMs + dt,
      stationarySinceMs: null,
      lastTickAtMs: nowMs,
      snoozedUntilMs: prev.snoozedUntilMs,
    };
  }

  if (prev.drivingMs <= 0) {
    return {
      ...prev,
      stationarySinceMs: null,
      lastTickAtMs: nowMs,
    };
  }

  const stationarySinceMs = prev.stationarySinceMs ?? nowMs;
  const stationaryElapsed = Math.max(0, nowMs - stationarySinceMs);

  if (stationaryElapsed >= FATIGUE_REST_CONFIRM_MS) {
    return {
      drivingMs: 0,
      stationarySinceMs: null,
      lastTickAtMs: nowMs,
      snoozedUntilMs: null,
    };
  }

  // Short traffic stops (< 90s) keep counting continuous trip effort; longer stops pause without resetting
  const addedDriving = stationaryElapsed < 90_000 ? dt : 0;

  return {
    drivingMs: prev.drivingMs + addedDriving,
    stationarySinceMs,
    lastTickAtMs: nowMs,
    snoozedUntilMs: prev.snoozedUntilMs,
  };
}

export function snoozeFatigueTracker(
  prev: FatigueTrackerState,
  nowMs: number = Date.now(),
  durationMs: number = FATIGUE_SNOOZE_MS,
): FatigueTrackerState {
  return {
    ...prev,
    snoozedUntilMs: nowMs + durationMs,
  };
}

export function resetFatigueTracker(nowMs: number = Date.now()): FatigueTrackerState {
  return {
    drivingMs: 0,
    stationarySinceMs: null,
    lastTickAtMs: nowMs,
    snoozedUntilMs: null,
  };
}

export function evaluateFatigueStatus(
  state: FatigueTrackerState,
  safetySettings: SafetySettings | undefined,
  isDarkTheme: boolean,
  nowMs: number = Date.now(),
): FatigueStatus {
  const enabled = safetySettings?.fatigueAlertEnabled ?? true;
  const baseMinutes: FatigueIntervalMinutes = safetySettings?.fatigueIntervalMinutes ?? 120;
  const shortenAtNight = safetySettings?.fatigueNightShorten ?? true;
  const hour = new Date(nowMs).getHours();
  const isNightMode = isDarkTheme || hour >= 23 || hour < 5;
  const limitMinutes = resolveEffectiveFatigueLimitMinutes(
    baseMinutes,
    isNightMode,
    shortenAtNight,
  );

  const drivingMinutes = Math.floor(Math.max(0, state.drivingMs) / 60_000);
  const remainingMinutes = Math.max(0, limitMinutes - drivingMinutes);
  const restingMinutes =
    state.stationarySinceMs !== null
      ? Math.floor(Math.max(0, nowMs - state.stationarySinceMs) / 60_000)
      : 0;
  const isResting = state.drivingMs > 0 && state.stationarySinceMs !== null && restingMinutes >= 2;
  const snoozed = state.snoozedUntilMs !== null && nowMs < state.snoozedUntilMs;
  const due = enabled && drivingMinutes >= limitMinutes && !snoozed;

  return {
    enabled,
    drivingMinutes,
    limitMinutes,
    remainingMinutes,
    isNightMode,
    restingMinutes,
    isResting,
    due,
    snoozedUntilMs: snoozed ? state.snoozedUntilMs : null,
  };
}

export function formatDriveDurationShort(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return t('{} м', m);
  if (m === 0) return t('{} ч', h);
  return t('{} ч {} м', h, m);
}
