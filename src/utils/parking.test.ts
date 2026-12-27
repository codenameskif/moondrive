// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from './i18n';
import {
  clearParkingSpot,
  computeParkingTimerStatus,
  formatParkingDistanceToSpot,
  formatParkingDuration,
  formatParkingPresetLabel,
  getParkingExpiryKey,
  loadParkingSpot,
  PARKING_CHANGED_EVENT,
  PARKING_DURATION_PRESETS_MIN,
  PARKING_STORAGE_KEY,
  sanitizeParkingSpot,
  saveParkingSpot,
} from './parking';

describe('parking utilities', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  it('sanitizes, saves, loads, and clears parking spots safely', () => {
    expect(sanitizeParkingSpot(null)).toBeNull();
    expect(sanitizeParkingSpot({ parkedAt: -5 })).toBeNull();
    expect(
      sanitizeParkingSpot({ parkedAt: 1000, lat: 43.2, lng: null, note: 'B1', paidMinutes: 2 }),
    ).toEqual({
      parkedAt: 1000,
      note: 'B1',
      paidMinutes: null,
      lat: null,
      lng: null,
      streetLabel: null,
    });

    const spot = {
      parkedAt: 1_700_000_000_000,
      note: 'B2 · C-14',
      paidMinutes: 60,
      lat: 43.238949,
      lng: 76.889709,
      streetLabel: 'пр. Абая',
    };
    let events = 0;
    const onChanged = () => {
      events += 1;
    };
    window.addEventListener(PARKING_CHANGED_EVENT, onChanged);

    saveParkingSpot(spot);
    expect(localStorage.getItem(PARKING_STORAGE_KEY)).toBeTruthy();
    expect(loadParkingSpot()).toEqual(spot);
    expect(getParkingExpiryKey(spot)).toBe(`${spot.parkedAt}:60`);
    expect(getParkingExpiryKey({ ...spot, paidMinutes: null })).toBeNull();
    expect(events).toBe(1);

    clearParkingSpot();
    expect(loadParkingSpot()).toBeNull();
    expect(events).toBe(2);
    window.removeEventListener(PARKING_CHANGED_EVENT, onChanged);
  });

  it('computes elapsed, warning, and expired paid parking timers', () => {
    const start = 1_000_000;
    const freeSpot = {
      parkedAt: start,
      note: '',
      paidMinutes: null,
      lat: null,
      lng: null,
      streetLabel: null,
    };
    expect(computeParkingTimerStatus(freeSpot, start + 95_000)).toEqual({
      elapsedMs: 95_000,
      remainingMs: null,
      totalMs: null,
      progressPct: null,
      isWarning: false,
      isExpired: false,
    });

    const paidSpot = { ...freeSpot, paidMinutes: 30 };
    const warnStatus = computeParkingTimerStatus(paidSpot, start + 25 * 60_000);
    expect(warnStatus.isWarning).toBe(true);
    expect(warnStatus.isExpired).toBe(false);
    expect(warnStatus.remainingMs).toBe(5 * 60_000);

    const expiredStatus = computeParkingTimerStatus(paidSpot, start + 35 * 60_000);
    expect(expiredStatus.isWarning).toBe(false);
    expect(expiredStatus.isExpired).toBe(true);
    expect(expiredStatus.remainingMs).toBe(-5 * 60_000);
    expect(expiredStatus.progressPct).toBe(100);
  });

  it('formats durations, presets, and GPS distance cleanly', () => {
    expect(formatParkingDuration(95_000)).toBe('01:35');
    expect(formatParkingDuration(3_725_000)).toBe('1:02:05');
    expect(PARKING_DURATION_PRESETS_MIN).toEqual([15, 30, 60, 120, 180]);
    expect(formatParkingPresetLabel(15)).toBe('15 мин');
    expect(formatParkingPresetLabel(30)).toBe('30 мин');
    expect(formatParkingPresetLabel(120)).toBe('2 ч');

    const spot = {
      parkedAt: 1000,
      note: '',
      paidMinutes: null,
      lat: 43.238949,
      lng: 76.889709,
      streetLabel: null,
    };
    expect(formatParkingDistanceToSpot(spot, 43.239949, 76.889709)).toMatch(/м$/);
    expect(formatParkingDistanceToSpot(spot, 43.268949, 76.889709)).toMatch(/км$/);
    expect(formatParkingDistanceToSpot(spot, null, null)).toBeNull();
  });
});
