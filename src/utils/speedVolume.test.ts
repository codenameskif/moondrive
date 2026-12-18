import { describe, expect, it } from 'vitest';
import {
  computeSpeedVolumeCurveBoost,
  createInitialSpeedVolumeState,
  normalizeSpeedVolumeSettings,
  resolveSpeedForVolume,
  stepSpeedVolume,
} from './speedVolume';

describe('speedVolume engine', () => {
  it('resolves OBD/CAN and GPS sources according to priority and noise floor', () => {
    expect(
      resolveSpeedForVolume({ sourceMode: 'auto', obdSpeedKmh: 72, gpsSpeedKmh: 68 }),
    ).toEqual({ speedKmh: 72, activeSource: 'OBD/CAN' });

    expect(
      resolveSpeedForVolume({ sourceMode: 'auto', obdSpeedKmh: null, gpsSpeedKmh: 64 }),
    ).toEqual({ speedKmh: 64, activeSource: 'GPS' });

    expect(
      resolveSpeedForVolume({ sourceMode: 'gps', obdSpeedKmh: 72, gpsSpeedKmh: 64 }),
    ).toEqual({ speedKmh: 64, activeSource: 'GPS' });

    expect(
      resolveSpeedForVolume({ sourceMode: 'obd', obdSpeedKmh: null, gpsSpeedKmh: 64 }),
    ).toEqual({ speedKmh: null, activeSource: null });

    // Suppresses stationary GPS drift (<= 2 km/h)
    expect(
      resolveSpeedForVolume({ sourceMode: 'auto', obdSpeedKmh: null, gpsSpeedKmh: 1.8 }),
    ).toEqual({ speedKmh: 0, activeSource: 'GPS' });
  });

  it('keeps zero boost below threshold and rises smoothly along S-curve up to maxBoost', () => {
    expect(computeSpeedVolumeCurveBoost(0, 25, 15)).toBe(0);
    expect(computeSpeedVolumeCurveBoost(25, 25, 15)).toBe(0);

    const city = computeSpeedVolumeCurveBoost(60, 25, 15);
    const cruise = computeSpeedVolumeCurveBoost(100, 25, 15);
    const highway = computeSpeedVolumeCurveBoost(135, 25, 15);

    expect(city).toBeGreaterThan(2);
    expect(city).toBeLessThan(6);
    expect(cruise).toBeGreaterThan(city);
    expect(cruise).toBeLessThan(14);
    expect(highway).toBe(15);
  });

  it('ramps volume smoothly without abrupt jumps on acceleration and gently on deceleration', () => {
    let state = createInitialSpeedVolumeState();
    let t = 1000;

    // Initialize at rest
    let res = stepSpeedVolume(state, {
      enabled: true,
      baseVolume: 40,
      rawSpeedKmh: 0,
      minSpeedKmh: 25,
      maxBoost: 15,
      nowMs: t,
    });
    state = res.nextState;
    expect(res.appliedBoost).toBe(0);
    expect(res.effectiveVolume).toBe(40);

    // Sudden jump to 110 km/h: first 250ms tick should not jump straight to +13%
    t += 250;
    res = stepSpeedVolume(state, {
      enabled: true,
      baseVolume: 40,
      rawSpeedKmh: 110,
      minSpeedKmh: 25,
      maxBoost: 15,
      nowMs: t,
    });
    state = res.nextState;
    expect(res.appliedBoost).toBeLessThanOrEqual(2);

    // After ~8 seconds of cruising at 110 km/h, boost settles near highway target (+13..+14%)
    for (let i = 0; i < 32; i++) {
      t += 250;
      res = stepSpeedVolume(state, {
        enabled: true,
        baseVolume: 40,
        rawSpeedKmh: 110,
        minSpeedKmh: 25,
        maxBoost: 15,
        nowMs: t,
      });
      state = res.nextState;
    }
    expect(res.appliedBoost).toBeGreaterThanOrEqual(12);
    expect(res.appliedBoost).toBeLessThanOrEqual(15);
    expect(res.effectiveVolume).toBe(40 + res.appliedBoost);

    // Stop at traffic light: takes multiple seconds to decay cleanly back to 0
    t += 250;
    const rightAfterStop = stepSpeedVolume(state, {
      enabled: true,
      baseVolume: 40,
      rawSpeedKmh: 0,
      minSpeedKmh: 25,
      maxBoost: 15,
      nowMs: t,
    });
    state = rightAfterStop.nextState;
    expect(rightAfterStop.appliedBoost).toBeGreaterThan(8);

    for (let i = 0; i < 45; i++) {
      t += 250;
      res = stepSpeedVolume(state, {
        enabled: true,
        baseVolume: 40,
        rawSpeedKmh: 0,
        minSpeedKmh: 25,
        maxBoost: 15,
        nowMs: t,
      });
      state = res.nextState;
    }
    expect(res.appliedBoost).toBe(0);
    expect(res.effectiveVolume).toBe(40);
  });

  it('prevents threshold ping-pong via hysteresis and resets when muted or disabled', () => {
    let state = createInitialSpeedVolumeState();
    let t = 5000;

    // Cross above 25 km/h -> settle around 35 km/h
    for (let i = 0; i < 20; i++) {
      t += 250;
      const res = stepSpeedVolume(state, {
        enabled: true,
        baseVolume: 40,
        rawSpeedKmh: 35,
        minSpeedKmh: 25,
        maxBoost: 20,
        nowMs: t,
      });
      state = res.nextState;
    }
    expect(state.thresholdActive).toBe(true);

    // Wobble around 23-24 km/h (inside hysteresis band 21..25): threshold stays active
    for (let i = 0; i < 10; i++) {
      t += 250;
      const res = stepSpeedVolume(state, {
        enabled: true,
        baseVolume: 40,
        rawSpeedKmh: 23.5,
        minSpeedKmh: 25,
        maxBoost: 20,
        nowMs: t,
      });
      state = res.nextState;
    }
    expect(state.thresholdActive).toBe(true);

    // Disabled -> immediately drops boost to 0
    t += 250;
    const disabledRes = stepSpeedVolume(state, {
      enabled: false,
      baseVolume: 40,
      rawSpeedKmh: 100,
      minSpeedKmh: 25,
      maxBoost: 20,
      nowMs: t,
    });
    expect(disabledRes.appliedBoost).toBe(0);
    expect(disabledRes.effectiveVolume).toBe(40);
  });

  it('normalizes out-of-range SpeedVolume settings safely', () => {
    expect(
      normalizeSpeedVolumeSettings({
        speedVolumeComp: true,
        speedVolumeMinSpeedKmh: 999,
        speedVolumeMaxBoost: -5,
        speedVolumeSource: 'gps',
      }),
    ).toEqual({
      enabled: true,
      minSpeedKmh: 60,
      maxBoost: 5,
      sourceMode: 'gps',
    });
  });
});
