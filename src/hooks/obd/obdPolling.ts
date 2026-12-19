export type ObdPollingTier = 'active' | 'idle' | 'parked';

export interface AdaptiveObdPollInput {
  speedKmh?: number | null;
  rpm?: number | null;
  throttlePct?: number | null;
  prevSpeedKmh?: number | null;
  prevRpm?: number | null;
  coolantTempC?: number | null;
  voltage12v?: number | null;
  stationaryDurationMs?: number;
  transport: 'ble' | 'serial' | 'demo';
  cycle?: number;
}

export interface AdaptiveObdPollPlan {
  tier: ObdPollingTier;
  nextDelayMs: number;
  fastPidKeys: string[];
  includeSlowPids: boolean;
  blePidKey: string;
}

export const OBD_POLL_THRESHOLDS = {
  SPEED_MOVING_KMH: 3,
  RPM_ACTIVE: 1350,
  RPM_RUNNING_MIN: 400,
  THROTTLE_ACTIVE_PCT: 18,
  RPM_JUMP_DELTA: 220,
  SPEED_JUMP_DELTA: 2,
  PARKED_IDLE_AFTER_MS: 20_000,
} as const;

const BLE_ACTIVE_CYCLE = ['spd', 'rpm', 'thr', 'spd', 'rpm', 'tmp', 'volt', 'maf', 'load', 'iat', 'fuel', 'out'] as const;
const BLE_IDLE_CYCLE = ['rpm', 'spd', 'volt', 'tmp'] as const;
const BLE_PARKED_CYCLE = ['rpm', 'spd', 'volt'] as const;

export function isObdVehicleStationary(
  speedKmh?: number | null,
  rpm?: number | null,
  throttlePct?: number | null,
): boolean {
  const moving = typeof speedKmh === 'number' && speedKmh >= OBD_POLL_THRESHOLDS.SPEED_MOVING_KMH;
  const revving = typeof rpm === 'number' && rpm >= OBD_POLL_THRESHOLDS.RPM_ACTIVE;
  const pedalPressed =
    typeof throttlePct === 'number' && throttlePct >= OBD_POLL_THRESHOLDS.THROTTLE_ACTIVE_PCT;
  return !moving && !revving && !pedalPressed;
}

export function classifyObdPollingTier(input: AdaptiveObdPollInput): ObdPollingTier {
  const moving =
    typeof input.speedKmh === 'number' && input.speedKmh >= OBD_POLL_THRESHOLDS.SPEED_MOVING_KMH;
  const highRpm =
    typeof input.rpm === 'number' && input.rpm >= OBD_POLL_THRESHOLDS.RPM_ACTIVE;
  const pedalPressed =
    typeof input.throttlePct === 'number' &&
    input.throttlePct >= OBD_POLL_THRESHOLDS.THROTTLE_ACTIVE_PCT;
  const rpmSpike =
    typeof input.rpm === 'number' &&
    typeof input.prevRpm === 'number' &&
    Math.abs(input.rpm - input.prevRpm) >= OBD_POLL_THRESHOLDS.RPM_JUMP_DELTA;
  const speedJump =
    typeof input.speedKmh === 'number' &&
    typeof input.prevSpeedKmh === 'number' &&
    Math.abs(input.speedKmh - input.prevSpeedKmh) >= OBD_POLL_THRESHOLDS.SPEED_JUMP_DELTA;

  if (moving || highRpm || pedalPressed || rpmSpike || speedJump) {
    return 'active';
  }

  const engineRunning =
    typeof input.rpm === 'number' && input.rpm >= OBD_POLL_THRESHOLDS.RPM_RUNNING_MIN;
  const stationaryMs = Math.max(0, input.stationaryDurationMs ?? 0);
  if (engineRunning && stationaryMs < OBD_POLL_THRESHOLDS.PARKED_IDLE_AFTER_MS) {
    return 'idle';
  }

  return 'parked';
}

export function computeAdaptiveObdPollPlan(input: AdaptiveObdPollInput): AdaptiveObdPollPlan {
  const tier = classifyObdPollingTier(input);
  const cycle = Math.max(0, Math.floor(input.cycle ?? 0));
  const coolantHot = typeof input.coolantTempC === 'number' && input.coolantTempC >= 96;
  const voltageLow = typeof input.voltage12v === 'number' && input.voltage12v <= 12.2;

  let nextDelayMs: number;
  if (tier === 'active') {
    nextDelayMs = input.transport === 'ble' ? 500 : input.transport === 'demo' ? 750 : 800;
  } else if (tier === 'idle') {
    nextDelayMs = input.transport === 'ble' ? 5_000 : input.transport === 'demo' ? 2_000 : 4_000;
  } else {
    nextDelayMs = input.transport === 'ble' ? 9_000 : input.transport === 'demo' ? 4_000 : 7_500;
  }

  const fastPidKeys: string[] = ['spd', 'rpm'];
  if (tier === 'active') {
    fastPidKeys.push('thr');
    if (cycle % 2 === 0) fastPidKeys.push('load');
    if (coolantHot || cycle % 2 === 0) fastPidKeys.push('tmp');
    if (voltageLow || cycle % 2 === 0) fastPidKeys.push('volt');
    if (cycle % 2 === 1 && typeof input.rpm === 'number' && input.rpm >= 1200) {
      fastPidKeys.push('oilp');
    }
  } else if (tier === 'idle') {
    fastPidKeys.push('volt');
    if (coolantHot || cycle % 2 === 0) fastPidKeys.push('tmp');
    if (cycle % 2 === 0) fastPidKeys.push('thr');
  } else {
    fastPidKeys.push('volt');
    if (coolantHot || cycle % 3 === 0) fastPidKeys.push('tmp');
  }

  const includeSlowPids =
    tier === 'active' ? cycle % 5 === 0 : cycle % 4 === 0;

  const blePidKey =
    tier === 'active'
      ? BLE_ACTIVE_CYCLE[cycle % BLE_ACTIVE_CYCLE.length]
      : tier === 'idle'
        ? BLE_IDLE_CYCLE[cycle % BLE_IDLE_CYCLE.length]
        : BLE_PARKED_CYCLE[cycle % BLE_PARKED_CYCLE.length];

  return {
    tier,
    nextDelayMs,
    fastPidKeys,
    includeSlowPids,
    blePidKey,
  };
}

export async function closeObdOnVisibilityPause(opts: {
  reason: 'hidden' | 'pagehide';
  hasActiveTransport: () => boolean;
  disconnectCan: () => Promise<void> | void;
  hasBleTpms: () => boolean;
  disconnectBleTpms: () => void;
  onPauseDemo?: () => void;
  isDemoActive?: () => boolean;
}): Promise<boolean> {
  let closedAny = false;
  if (opts.hasActiveTransport()) {
    await opts.disconnectCan();
    closedAny = true;
  } else if (opts.reason === 'pagehide' && opts.isDemoActive?.()) {
    await opts.disconnectCan();
    closedAny = true;
  } else if (opts.reason === 'hidden' && opts.isDemoActive?.()) {
    opts.onPauseDemo?.();
    closedAny = true;
  }
  if (opts.hasBleTpms()) {
    opts.disconnectBleTpms();
    closedAny = true;
  }
  return closedAny;
}
