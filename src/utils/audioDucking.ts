import type { AudioSettings } from '../types/launcher';

export type DuckingReason = 'nav' | 'reverse' | null;

export interface DuckingState {
  active: boolean;
  reason: DuckingReason;
  factor: number;
  baseVolume: number;
  outputVolume: number;
}

export const NAV_PROMPT_EVENT_NAME = 'moondrive:nav-prompt';

export function emitNavPromptEvent(active: boolean, autoClearMs = 3500): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ active: boolean; autoClearMs?: number }>(NAV_PROMPT_EVENT_NAME, {
      detail: { active, autoClearMs },
    }),
  );
}

export function clampDuckingLevelPct(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 25;
  return Math.min(70, Math.max(0, Math.round(value)));
}

export function computeAudioDucking(
  baseEffectiveVolume: number,
  audioSettings: Pick<
    AudioSettings,
    'duckingEnabled' | 'duckingLevelPct' | 'duckingOnNav' | 'duckingOnReverse'
  >,
  signals: {
    navPromptActive: boolean;
    reverseGear: boolean;
  },
): DuckingState {
  const safeBase = Math.min(100, Math.max(0, Math.round(baseEffectiveVolume)));
  const enabled = audioSettings.duckingEnabled !== false;
  const onNav = audioSettings.duckingOnNav !== false;
  const onReverse = audioSettings.duckingOnReverse !== false;
  const levelPct = clampDuckingLevelPct(audioSettings.duckingLevelPct);

  let reason: DuckingReason = null;
  if (enabled) {
    if (onReverse && signals.reverseGear) {
      reason = 'reverse';
    } else if (onNav && signals.navPromptActive) {
      reason = 'nav';
    }
  }

  if (!reason) {
    return {
      active: false,
      reason: null,
      factor: 1,
      baseVolume: safeBase,
      outputVolume: safeBase,
    };
  }

  const factor = levelPct / 100;
  const outputVolume = Math.min(safeBase, Math.max(0, Math.round(safeBase * factor)));
  return {
    active: true,
    reason,
    factor,
    baseVolume: safeBase,
    outputVolume,
  };
}

export function computeChannelVolumeScale(volumePct: number | undefined, fallback = 100): number {
  if (typeof volumePct !== 'number' || !Number.isFinite(volumePct)) {
    return Math.min(1, Math.max(0, fallback / 100));
  }
  return Math.min(1, Math.max(0, volumePct / 100));
}
