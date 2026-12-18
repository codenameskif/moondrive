import type { AudioSettings, SpeedVolumeSourceMode } from '../types/launcher';

export const SPEED_VOLUME_DEFAULT_MIN_SPEED_KMH = 25;
export const SPEED_VOLUME_DEFAULT_MAX_BOOST = 15;
export const SPEED_VOLUME_FULL_SPEED_KMH = 130;
export const SPEED_VOLUME_NOISE_FLOOR_KMH = 2;
export const SPEED_VOLUME_SPEED_HYSTERESIS_KMH = 4;
export const SPEED_VOLUME_STEP_HYSTERESIS = 0.22;
export const SPEED_VOLUME_RISE_TAU_SEC = 1.6;
export const SPEED_VOLUME_FALL_TAU_SEC = 2.8;
export const SPEED_VOLUME_DROPOUT_TAU_SEC = 6.0;
export const SPEED_VOLUME_MAX_SLEW_UP_PER_SEC = 3.5;
export const SPEED_VOLUME_MAX_SLEW_DOWN_PER_SEC = 2.2;

export type ResolvedSpeedVolumeSource = 'OBD/CAN' | 'GPS' | null;

export interface SpeedVolumeSourceResolution {
  speedKmh: number | null;
  activeSource: ResolvedSpeedVolumeSource;
}

export interface SpeedVolumeStatus {
  effectiveVolume: number;
  boost: number;
  targetBoost: number;
  activeSource: ResolvedSpeedVolumeSource;
  speedKmh: number | null;
}

export interface SpeedVolumeState {
  smoothedSpeedKmh: number;
  targetBoost: number;
  smoothedBoost: number;
  appliedBoost: number;
  thresholdActive: boolean;
  lastStepAtMs: number | null;
}

export interface SpeedVolumeStepInput {
  enabled: boolean;
  baseVolume: number;
  rawSpeedKmh: number | null;
  minSpeedKmh?: number;
  maxBoost?: number;
  nowMs: number;
}

export interface SpeedVolumeStepResult {
  nextState: SpeedVolumeState;
  effectiveVolume: number;
  appliedBoost: number;
  targetBoost: number;
  settled: boolean;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function normalizeSpeedVolumeSettings(
  audioSettings?: Partial<
    Pick<
      AudioSettings,
      | 'speedVolumeComp'
      | 'speedVolumeMinSpeedKmh'
      | 'speedVolumeMaxBoost'
      | 'speedVolumeSource'
    >
  >,
): {
  enabled: boolean;
  minSpeedKmh: number;
  maxBoost: number;
  sourceMode: SpeedVolumeSourceMode;
} {
  const rawMin = audioSettings?.speedVolumeMinSpeedKmh;
  const rawMax = audioSettings?.speedVolumeMaxBoost;
  const rawSrc = audioSettings?.speedVolumeSource;
  return {
    enabled: Boolean(audioSettings?.speedVolumeComp ?? true),
    minSpeedKmh:
      typeof rawMin === 'number' && Number.isFinite(rawMin)
        ? Math.round(clamp(rawMin, 10, 60))
        : SPEED_VOLUME_DEFAULT_MIN_SPEED_KMH,
    maxBoost:
      typeof rawMax === 'number' && Number.isFinite(rawMax)
        ? Math.round(clamp(rawMax, 5, 30))
        : SPEED_VOLUME_DEFAULT_MAX_BOOST,
    sourceMode: rawSrc === 'obd' || rawSrc === 'gps' || rawSrc === 'auto' ? rawSrc : 'auto',
  };
}

function sanitizeSpeedReading(speedKmh: number | null | undefined): number | null {
  if (typeof speedKmh !== 'number' || !Number.isFinite(speedKmh) || speedKmh < 0) {
    return null;
  }
  return speedKmh <= SPEED_VOLUME_NOISE_FLOOR_KMH ? 0 : speedKmh;
}

export function resolveSpeedForVolume(input: {
  sourceMode?: SpeedVolumeSourceMode;
  obdSpeedKmh?: number | null;
  gpsSpeedKmh?: number | null;
}): SpeedVolumeSourceResolution {
  const mode: SpeedVolumeSourceMode =
    input.sourceMode === 'obd' || input.sourceMode === 'gps' ? input.sourceMode : 'auto';
  const obd = sanitizeSpeedReading(input.obdSpeedKmh);
  const gps = sanitizeSpeedReading(input.gpsSpeedKmh);

  if (mode === 'obd') {
    return obd !== null
      ? { speedKmh: obd, activeSource: 'OBD/CAN' }
      : { speedKmh: null, activeSource: null };
  }
  if (mode === 'gps') {
    return gps !== null
      ? { speedKmh: gps, activeSource: 'GPS' }
      : { speedKmh: null, activeSource: null };
  }
  if (obd !== null) {
    return { speedKmh: obd, activeSource: 'OBD/CAN' };
  }
  if (gps !== null) {
    return { speedKmh: gps, activeSource: 'GPS' };
  }
  return { speedKmh: null, activeSource: null };
}

/**
 * Smooth automotive speed-to-volume compensation curve (0..maxBoost):
 * - Zero boost at or below `minSpeedKmh` (avoids parking/traffic-jam jumps)
 * - Smoothstep S-curve up to 130 km/h (gentle in city, progressive on highway)
 */
export function computeSpeedVolumeCurveBoost(
  speedKmh: number | null,
  minSpeedKmh: number = SPEED_VOLUME_DEFAULT_MIN_SPEED_KMH,
  maxBoost: number = SPEED_VOLUME_DEFAULT_MAX_BOOST,
): number {
  const safeMin = clamp(minSpeedKmh, 10, 60);
  const safeMaxBoost = clamp(maxBoost, 5, 30);
  if (speedKmh === null || !Number.isFinite(speedKmh) || speedKmh <= safeMin) {
    return 0;
  }
  const span = Math.max(20, SPEED_VOLUME_FULL_SPEED_KMH - safeMin);
  const t = clamp((speedKmh - safeMin) / span, 0, 1);
  const smooth = t * t * (3 - 2 * t);
  return smooth * safeMaxBoost;
}

export function createInitialSpeedVolumeState(): SpeedVolumeState {
  return {
    smoothedSpeedKmh: 0,
    targetBoost: 0,
    smoothedBoost: 0,
    appliedBoost: 0,
    thresholdActive: false,
    lastStepAtMs: null,
  };
}

export function stepSpeedVolume(
  prev: SpeedVolumeState,
  input: SpeedVolumeStepInput,
): SpeedVolumeStepResult {
  const clampedBase = Math.round(clamp(input.baseVolume, 0, 100));
  const safeMinSpeed = clamp(
    input.minSpeedKmh ?? SPEED_VOLUME_DEFAULT_MIN_SPEED_KMH,
    10,
    60,
  );
  const safeMaxBoost = clamp(input.maxBoost ?? SPEED_VOLUME_DEFAULT_MAX_BOOST, 5, 30);

  if (!input.enabled || clampedBase <= 0) {
    const resetState: SpeedVolumeState = {
      smoothedSpeedKmh:
        input.rawSpeedKmh !== null && Number.isFinite(input.rawSpeedKmh)
          ? Math.max(0, input.rawSpeedKmh)
          : 0,
      targetBoost: 0,
      smoothedBoost: 0,
      appliedBoost: 0,
      thresholdActive: false,
      lastStepAtMs: input.nowMs,
    };
    return {
      nextState: resetState,
      effectiveVolume: clampedBase,
      appliedBoost: 0,
      targetBoost: 0,
      settled: true,
    };
  }

  const dtSec =
    prev.lastStepAtMs !== null && input.nowMs > prev.lastStepAtMs
      ? clamp((input.nowMs - prev.lastStepAtMs) / 1000, 0.02, 2.0)
      : 0;

  let nextSmoothedSpeed = prev.smoothedSpeedKmh;
  if (input.rawSpeedKmh !== null && Number.isFinite(input.rawSpeedKmh)) {
    const cleanRaw = Math.max(0, input.rawSpeedKmh);
    if (prev.lastStepAtMs === null) {
      nextSmoothedSpeed = cleanRaw;
    } else if (dtSec > 0) {
      const tau =
        cleanRaw >= prev.smoothedSpeedKmh
          ? SPEED_VOLUME_RISE_TAU_SEC
          : SPEED_VOLUME_FALL_TAU_SEC;
      const alpha = 1 - Math.exp(-dtSec / tau);
      nextSmoothedSpeed = prev.smoothedSpeedKmh + (cleanRaw - prev.smoothedSpeedKmh) * alpha;
      if (cleanRaw === 0 && nextSmoothedSpeed < 1.2) {
        nextSmoothedSpeed = 0;
      }
    }
  } else if (dtSec > 0 && prev.smoothedSpeedKmh > 0) {
    // Signal temporarily absent (e.g., tunnel GPS dropout): decay slowly to avoid abrupt volume drop
    const alpha = 1 - Math.exp(-dtSec / SPEED_VOLUME_DROPOUT_TAU_SEC);
    nextSmoothedSpeed = prev.smoothedSpeedKmh * (1 - alpha);
    if (nextSmoothedSpeed < 1.0) {
      nextSmoothedSpeed = 0;
    }
  }

  const exitSpeed = Math.max(0, safeMinSpeed - SPEED_VOLUME_SPEED_HYSTERESIS_KMH);
  const thresholdActive = prev.thresholdActive
    ? nextSmoothedSpeed >= exitSpeed
    : nextSmoothedSpeed >= safeMinSpeed;

  const targetBoost = thresholdActive
    ? computeSpeedVolumeCurveBoost(nextSmoothedSpeed, safeMinSpeed, safeMaxBoost)
    : 0;

  let nextSmoothedBoost = prev.smoothedBoost;
  if (prev.lastStepAtMs === null) {
    nextSmoothedBoost = targetBoost;
  } else if (dtSec > 0) {
    const maxDelta =
      dtSec *
      (targetBoost >= prev.smoothedBoost
        ? SPEED_VOLUME_MAX_SLEW_UP_PER_SEC
        : SPEED_VOLUME_MAX_SLEW_DOWN_PER_SEC);
    const diff = targetBoost - prev.smoothedBoost;
    if (Math.abs(diff) <= maxDelta) {
      nextSmoothedBoost = targetBoost;
    } else {
      nextSmoothedBoost = prev.smoothedBoost + Math.sign(diff) * maxDelta;
    }
  }
  nextSmoothedBoost = clamp(nextSmoothedBoost, 0, safeMaxBoost);

  let appliedBoost = Math.round(clamp(prev.appliedBoost, 0, safeMaxBoost));
  if (prev.lastStepAtMs === null) {
    appliedBoost = Math.round(nextSmoothedBoost);
  } else {
    while (
      appliedBoost < safeMaxBoost &&
      nextSmoothedBoost >= appliedBoost + 0.5 + SPEED_VOLUME_STEP_HYSTERESIS
    ) {
      appliedBoost += 1;
    }
    while (
      appliedBoost > 0 &&
      nextSmoothedBoost <= appliedBoost - 0.5 - SPEED_VOLUME_STEP_HYSTERESIS
    ) {
      appliedBoost -= 1;
    }
    if (targetBoost === 0 && nextSmoothedBoost < 0.15) {
      appliedBoost = 0;
    }
  }

  const effectiveVolume = Math.round(clamp(clampedBase + appliedBoost, 0, 100));
  const rawGoal =
    input.rawSpeedKmh !== null && Number.isFinite(input.rawSpeedKmh)
      ? Math.max(0, input.rawSpeedKmh)
      : 0;
  const settled =
    Math.abs(targetBoost - nextSmoothedBoost) < 0.01 &&
    Math.abs(nextSmoothedSpeed - rawGoal) < 0.25 &&
    Math.round(targetBoost) === appliedBoost;

  return {
    nextState: {
      smoothedSpeedKmh: nextSmoothedSpeed,
      targetBoost,
      smoothedBoost: nextSmoothedBoost,
      appliedBoost,
      thresholdActive,
      lastStepAtMs: input.nowMs,
    },
    effectiveVolume,
    appliedBoost,
    targetBoost: Math.round(targetBoost),
    settled,
  };
}
