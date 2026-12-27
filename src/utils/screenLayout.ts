import type { CSSProperties } from 'react';
import type { ResolutionPreset } from '../types/launcher';

export type ScreenFormFactor = 'standard' | 'ultrawide' | 'portrait';

export interface ResolutionPresetMeta {
  id: Exclude<ResolutionPreset, 'auto'>;
  width: number;
  height: number;
  formFactor: ScreenFormFactor;
  label: string;
  tag?: string;
}

export const RESOLUTION_PRESETS: readonly ResolutionPresetMeta[] = [
  { id: '800x480', width: 800, height: 480, formFactor: 'standard', label: '800 × 480' },
  { id: '1920x1080', width: 1920, height: 1080, formFactor: 'standard', label: '1920 × 1080', tag: 'Full HD' },
  { id: '1024x600', width: 1024, height: 600, formFactor: 'standard', label: '1024 × 600' },
  { id: '1280x720', width: 1280, height: 720, formFactor: 'standard', label: '1280 × 720', tag: 'HD' },
  { id: '2000x1200', width: 2000, height: 1200, formFactor: 'standard', label: '2000 × 1200', tag: '2K' },
  { id: '1280x480', width: 1280, height: 480, formFactor: 'ultrawide', label: '1280 × 480', tag: '8:3' },
  { id: '1920x720', width: 1920, height: 720, formFactor: 'ultrawide', label: '1920 × 720', tag: '8:3' },
  { id: '768x1024', width: 768, height: 1024, formFactor: 'portrait', label: '768 × 1024', tag: '3:4' },
  { id: '800x1280', width: 800, height: 1280, formFactor: 'portrait', label: '800 × 1280', tag: '10:16' },
  { id: '1080x1920', width: 1080, height: 1920, formFactor: 'portrait', label: '1080 × 1920', tag: '9:16' },
];

export const ULTRAWIDE_ASPECT_THRESHOLD = 2.15;
export const PORTRAIT_ASPECT_THRESHOLD = 0.9;

export function getResolutionPresetMeta(
  preset: ResolutionPreset,
): ResolutionPresetMeta | null {
  if (preset === 'auto') return null;
  return RESOLUTION_PRESETS.find((p) => p.id === preset) ?? null;
}

export function detectFormFactor(width: number, height: number): ScreenFormFactor {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'standard';
  }
  const aspect = width / height;
  if (aspect >= ULTRAWIDE_ASPECT_THRESHOLD) return 'ultrawide';
  if (aspect <= PORTRAIT_ASPECT_THRESHOLD) return 'portrait';
  return 'standard';
}

export function resolveFormFactor(
  preset: ResolutionPreset,
  viewportWidth: number,
  viewportHeight: number,
): ScreenFormFactor {
  const meta = getResolutionPresetMeta(preset);
  if (meta) return meta.formFactor;
  return detectFormFactor(viewportWidth, viewportHeight);
}

/**
 * Computes CSS frame dimensions preserving the exact aspect ratio of a selected
 * resolution preset while fitting cleanly inside the available viewport.
 */
export function computePresetFrameStyle(
  preset: ResolutionPreset,
  viewportWidth: number,
  viewportHeight: number,
): { style: CSSProperties | undefined; isConstrained: boolean } {
  const meta = getResolutionPresetMeta(preset);
  if (!meta) {
    return { style: undefined, isConstrained: false };
  }

  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return {
      style: {
        maxWidth: `${meta.width}px`,
        maxHeight: `${meta.height}px`,
      },
      isConstrained: true,
    };
  }

  const scale = Math.min(1, viewportWidth / meta.width, viewportHeight / meta.height);
  const width = Math.round(meta.width * scale);
  const height = Math.round(meta.height * scale);
  const isConstrained = width < viewportWidth - 2 || height < viewportHeight - 2;

  return {
    style: {
      width: `${width}px`,
      height: `${height}px`,
      maxWidth: `${meta.width}px`,
      maxHeight: `${meta.height}px`,
    },
    isConstrained,
  };
}
