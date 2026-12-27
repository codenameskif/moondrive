export type ScreenFormFactor = 'standard' | 'ultrawide' | 'portrait';

export const ULTRAWIDE_ASPECT_THRESHOLD = 2.15;
export const PORTRAIT_ASPECT_THRESHOLD = 0.9;

export function detectFormFactor(width: number, height: number): ScreenFormFactor {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'standard';
  }
  const aspect = width / height;
  if (aspect >= ULTRAWIDE_ASPECT_THRESHOLD) return 'ultrawide';
  if (aspect <= PORTRAIT_ASPECT_THRESHOLD) return 'portrait';
  return 'standard';
}

