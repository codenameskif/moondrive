import type { DistanceUnitMode, LanguageCode, SpeedUnitMode } from '../types/launcher';
import { getAppLocale, t, tp } from './i18n';

export const KM_PER_MILE = 1.609344;

export function resolveSpeedUnit(
  mode: SpeedUnitMode | undefined,
  language?: LanguageCode,
): 'kmh' | 'mph' {
  if (mode === 'kmh' || mode === 'mph') return mode;
  if (language === 'ru' || language === 'kk' || language === 'uk') return 'kmh';
  if (typeof navigator !== 'undefined' && navigator.language) {
    if (/-(US|GB|LR|MM)\b/i.test(navigator.language)) {
      return 'mph';
    }
  }
  return 'kmh';
}

export function resolveDistanceUnit(
  distanceMode: DistanceUnitMode | undefined,
  speedMode: SpeedUnitMode | undefined,
  language?: LanguageCode,
): 'km' | 'mi' {
  if (distanceMode === 'km' || distanceMode === 'mi') return distanceMode;
  return resolveSpeedUnit(speedMode, language) === 'mph' ? 'mi' : 'km';
}

export function applyGpsSpeedCorrection(
  rawGpsKmh: number | null,
  offsetKmh: number,
): number | null {
  if (rawGpsKmh === null || !Number.isFinite(rawGpsKmh)) return null;
  if (rawGpsKmh <= 0) return 0;
  return Math.max(0, Math.round(rawGpsKmh + offsetKmh));
}

export function convertSpeedValue(
  kmh: number | null | undefined,
  speedMode: SpeedUnitMode | undefined,
  language?: LanguageCode,
): number | null {
  if (kmh === null || kmh === undefined || !Number.isFinite(kmh)) return null;
  const resolved = resolveSpeedUnit(speedMode, language);
  return resolved === 'mph' ? Math.round(kmh / KM_PER_MILE) : Math.round(kmh);
}

export function speedUnitLabel(
  speedMode: SpeedUnitMode | undefined,
  language?: LanguageCode,
): string {
  return resolveSpeedUnit(speedMode, language) === 'mph' ? 'mph' : t('км/ч');
}

export function convertDistanceValue(
  km: number | null | undefined,
  distanceMode: DistanceUnitMode | undefined,
  speedMode: SpeedUnitMode | undefined,
  language?: LanguageCode,
): number | null {
  if (km === null || km === undefined || !Number.isFinite(km)) return null;
  const resolved = resolveDistanceUnit(distanceMode, speedMode, language);
  return resolved === 'mi' ? km / KM_PER_MILE : km;
}

export function toCanonicalKm(
  displayValue: number,
  distanceMode: DistanceUnitMode | undefined,
  speedMode: SpeedUnitMode | undefined,
  language?: LanguageCode,
): number {
  const resolved = resolveDistanceUnit(distanceMode, speedMode, language);
  return resolved === 'mi' ? Math.round(displayValue * KM_PER_MILE) : Math.round(displayValue);
}

export function distanceUnitLabel(
  distanceMode: DistanceUnitMode | undefined,
  speedMode: SpeedUnitMode | undefined,
  language?: LanguageCode,
): string {
  return resolveDistanceUnit(distanceMode, speedMode, language) === 'mi' ? 'mi' : t('км');
}

export function formatDistanceValue(
  km: number,
  distanceMode: DistanceUnitMode | undefined,
  speedMode: SpeedUnitMode | undefined,
  language?: LanguageCode,
  decimals = 0,
): string {
  const converted = convertDistanceValue(km, distanceMode, speedMode, language) ?? 0;
  const label = distanceUnitLabel(distanceMode, speedMode, language);
  const formatted =
    decimals > 0
      ? converted.toFixed(decimals)
      : Math.round(converted).toLocaleString(getAppLocale(language));
  return `${formatted} ${label}`;
}

export const CARDINAL_DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type CardinalDirection = (typeof CARDINAL_DIRECTIONS)[number];

export function formatCardinalDirection(headingDeg: number): CardinalDirection {
  const normalized = ((headingDeg % 360) + 360) % 360;
  const index = Math.round(normalized / 45) % 8;
  return CARDINAL_DIRECTIONS[index];
}

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export function formatCodeCountRu(n: number): string {
  const count = Math.trunc(n);
  return tp(count, ['{} код', '{} кода', '{} кодов']);
}
