import { beforeEach, describe, expect, it } from 'vitest';
import {
  appendGpsTrackPoint,
  buildGpsTrackGeoJson,
  buildGpsTrackLineGradient,
  clearGpsTrack,
  headingToCardinal,
  loadGpsTrack,
  normalizeBearingDeg,
  saveGpsTrack,
  speedToTrackColor,
  type GpsTrackPoint,
} from './gpsTrack';
import { setLanguage } from './i18n';

describe('gpsTrack utilities', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('normalizes bearings into [0, 360)', () => {
    expect(normalizeBearingDeg(0)).toBe(0);
    expect(normalizeBearingDeg(360)).toBe(0);
    expect(normalizeBearingDeg(-90)).toBe(270);
    expect(normalizeBearingDeg(450)).toBe(90);
    expect(normalizeBearingDeg(Number.NaN)).toBe(0);
  });

  it('maps headings to localized 8-point cardinal labels without colliding East with Volts', async () => {
    expect(headingToCardinal(0)).toBe('С');
    expect(headingToCardinal(45)).toBe('СВ');
    expect(headingToCardinal(90)).toBe('В');
    expect(headingToCardinal(135)).toBe('ЮВ');
    expect(headingToCardinal(180)).toBe('Ю');
    expect(headingToCardinal(225)).toBe('ЮЗ');
    expect(headingToCardinal(270)).toBe('З');
    expect(headingToCardinal(315)).toBe('СЗ');

    await setLanguage('en');
    expect(headingToCardinal(90)).toBe('E');
    expect(headingToCardinal(0)).toBe('N');
  });

  it('interpolates speed colors smoothly across speed bands', () => {
    const slowDark = speedToTrackColor(0, true);
    const midDark = speedToTrackColor(60, true);
    const fastDark = speedToTrackColor(140, true);
    expect(slowDark).toBe('#38bdf8');
    expect(midDark).toBe('#a3e635');
    expect(fastDark).toBe('#ef4444');
    expect(speedToTrackColor(0, false)).toBe('#0284c7');
    expect(speedToTrackColor(-15, true)).toBe(slowDark);
  });

  it('skips GPS jitter, caps track length, and resets on teleport jumps', () => {
    const p0: GpsTrackPoint = { lat: 55.75, lng: 37.61, speedKmh: 20, timestamp: 1 };
    let track = appendGpsTrackPoint([], p0);
    expect(track).toHaveLength(1);

    // ~1.1m north -> ignored (same reference)
    const jitter = appendGpsTrackPoint(track, {
      lat: 55.75001,
      lng: 37.61,
      speedKmh: 22,
      timestamp: 2,
    });
    expect(jitter).toBe(track);

    // ~22m north -> appended
    track = appendGpsTrackPoint(track, {
      lat: 55.7502,
      lng: 37.61,
      speedKmh: 45,
      timestamp: 3,
    });
    expect(track).toHaveLength(2);

    // Cap enforcement
    let capped = track;
    for (let i = 1; i <= 5; i += 1) {
      capped = appendGpsTrackPoint(
        capped,
        { lat: 55.7502 + i * 0.0002, lng: 37.61, speedKmh: 50 + i * 10, timestamp: 3 + i },
        { maxPoints: 4 },
      );
    }
    expect(capped).toHaveLength(4);

    // Large teleport jump (> 2.5km) -> resets
    const jumped = appendGpsTrackPoint(capped, {
      lat: 56.0,
      lng: 37.61,
      speedKmh: 80,
      timestamp: 99,
    });
    expect(jumped).toHaveLength(1);
    expect(jumped[0].lat).toBe(56.0);
  });

  it('builds GeoJSON LineString and strictly ascending MapLibre line-gradient stops', () => {
    const track: GpsTrackPoint[] = [
      { lat: 55.75, lng: 37.61, speedKmh: 0, timestamp: 1 },
      { lat: 55.75, lng: 37.61, speedKmh: 0, timestamp: 2 }, // duplicate filtered
      { lat: 55.7505, lng: 37.61, speedKmh: 60, timestamp: 3 },
      { lat: 55.7515, lng: 37.61, speedKmh: 120, timestamp: 4 },
    ];

    const feature = buildGpsTrackGeoJson(track);
    expect(feature.geometry.coordinates).toHaveLength(3);

    const gradient = buildGpsTrackLineGradient(track, true);
    expect(gradient.slice(0, 3)).toEqual(['interpolate', ['linear'], ['line-progress']]);

    const stops: number[] = [];
    for (let i = 3; i < gradient.length; i += 2) {
      stops.push(gradient[i] as number);
    }
    expect(stops[0]).toBe(0);
    expect(stops[stops.length - 1]).toBe(1);
    for (let i = 1; i < stops.length; i += 1) {
      expect(stops[i]).toBeGreaterThan(stops[i - 1]);
    }
    expect(gradient[4]).toBe('#38bdf8');
    expect(gradient[gradient.length - 1]).toBe('#ef4444');
  });

  it('returns safe fallback gradient for single-point track', () => {
    const gradient = buildGpsTrackLineGradient(
      [{ lat: 55.75, lng: 37.61, speedKmh: 90, timestamp: 1 }],
      true,
    );
    expect(gradient).toEqual([
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      '#f59e0b',
      1,
      '#f59e0b',
    ]);
  });

  it('persists GPS track and expires tracks older than 6 hours', () => {
    const now = 1_700_000_000_000;
    const pts: GpsTrackPoint[] = [
      { lat: 55.75, lng: 37.61, speedKmh: 40, timestamp: now - 10_000 },
      { lat: 55.7505, lng: 37.61, speedKmh: 65, timestamp: now - 5_000 },
    ];
    const store = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
    });
    try {
      saveGpsTrack(pts);
      expect(loadGpsTrack(now)).toEqual(pts);
      expect(loadGpsTrack(now + 7 * 60 * 60 * 1000)).toEqual([]);
      saveGpsTrack(pts);
      clearGpsTrack();
      expect(loadGpsTrack(now)).toEqual([]);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });
});
