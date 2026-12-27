import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Bluetooth, HardDrive, Music2, Radio, Usb } from 'lucide-react';
import type { MediaSource } from '../../../types/launcher';
import type { ActiveMediaAppInfo } from '../../../types/nativeBridge';
import { t } from '../../../utils/i18n';
import { getNativeBridge, parseBridgePayload } from '../../../utils/nativeBridge';

export type RgbTuple = [number, number, number];

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatCompactTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function getSourceLabel(src: MediaSource): string {
  switch (src) {
    case 'local':
      return t('Локально');
    case 'bluetooth':
      return 'BT Audio';
    case 'fm':
      return t('FM Радио');
    case 'usb':
      return 'USB';
  }
}

export const SOURCE_ICONS: Record<MediaSource, React.ComponentType<{ className?: string }>> = {
  local: HardDrive,
  bluetooth: Bluetooth,
  fm: Radio,
  usb: Usb,
};

export function getSourceAppInfo(
  src: MediaSource,
): { name: string; Icon: React.ComponentType<{ className?: string }> } {
  switch (src) {
    case 'local':
      return { name: t('MoonDrive Аудиоплеер'), Icon: Music2 };
    case 'bluetooth':
      return { name: 'Bluetooth Audio', Icon: Bluetooth };
    case 'fm':
      return { name: t('FM Радио ГУ'), Icon: Radio };
    case 'usb':
      return { name: t('USB Медиаплеер'), Icon: Usb };
  }
}

export function readNativeMediaApp(): ActiveMediaAppInfo | null {
  try {
    const bridge = getNativeBridge();
    const raw = bridge?.getActiveMediaApp?.();
    if (!raw) return null;
    if (typeof raw === 'string') {
      const parsed = parseBridgePayload<ActiveMediaAppInfo>(raw);
      if (parsed) {
        return parsed.name || parsed.packageName || parsed.iconDataUrl ? parsed : null;
      }
      return raw.trim() ? { name: raw.trim() } : null;
    }
    return raw.name || raw.packageName || raw.iconDataUrl ? raw : null;
  } catch {
    return null;
  }
}

const DEFAULT_MEDIA_TINT: RgbTuple = [40, 44, 54];
const DEFAULT_FM_TINT: RgbTuple = [46, 55, 70];
const coverColorCache = new Map<string, RgbTuple>();

function clampChannel(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function muteForCardBackdrop(r: number, g: number, b: number): RgbTuple {
  // Keep strong contrast for white foreground typography
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const maxLuma = 108;
  const scale = luma > maxLuma ? maxLuma / luma : luma < 42 && luma > 1 ? 48 / luma : 1;
  const sr = r * scale;
  const sg = g * scale;
  const sb = b * scale;
  const avg = (sr + sg + sb) / 3;
  const sat = 0.72;
  return [
    clampChannel((avg + (sr - avg) * sat) * 0.88 + 18),
    clampChannel((avg + (sg - avg) * sat) * 0.88 + 18),
    clampChannel((avg + (sb - avg) * sat) * 0.88 + 20),
  ];
}

function parseHexColor(hex?: string | null): RgbTuple | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return muteForCardBackdrop(r, g, b);
}

export function useCoverBackdropColor(
  artworkUrl: string | undefined,
  fallbackHex: string | undefined,
  isFm: boolean,
): RgbTuple {
  const fallback = useMemo<RgbTuple>(
    () => parseHexColor(fallbackHex) ?? (isFm ? DEFAULT_FM_TINT : DEFAULT_MEDIA_TINT),
    [fallbackHex, isFm],
  );
  const [rgb, setRgb] = useState<RgbTuple>(fallback);

  useEffect(() => {
    setRgb(fallback);
    if (!artworkUrl || typeof document === 'undefined' || typeof Image === 'undefined') return;
    const cached = coverColorCache.get(artworkUrl);
    if (cached) {
      setRgb(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 16;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const pr = data[i];
          const pg = data[i + 1];
          const pb = data[i + 2];
          const max = Math.max(pr, pg, pb);
          const min = Math.min(pr, pg, pb);
          const weight = 0.35 + (max - min) / 255;
          rSum += pr * weight;
          gSum += pg * weight;
          bSum += pb * weight;
          wSum += weight;
        }
        if (wSum > 0) {
          const muted = muteForCardBackdrop(rSum / wSum, gSum / wSum, bSum / wSum);
          coverColorCache.set(artworkUrl, muted);
          setRgb(muted);
        }
      } catch {
        // Ignore CORS-tainted canvas reads and keep fallback tint
      }
    };
    img.src = artworkUrl;
    return () => {
      cancelled = true;
    };
  }, [artworkUrl, fallback]);

  return rgb;
}
