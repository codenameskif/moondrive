import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, BarChart3, Grip, Maximize2 } from 'lucide-react';
import type { MediaSource } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import {
  BACKUP_RESTORED_EVENT,
  notifyExtraStoreDirty,
  sanitizeVisualizerMode,
} from '../../utils/backup';
import { safeLocalStorageSet } from '../../utils/errorLog';
import { SegmentedSwitch } from '../SegmentedSwitch';

export type VisualizerMode = 'bars' | 'matrix' | 'wave';

const VISUALIZER_MODE_KEY = 'moondrive_visualizer_mode_v1';

export function loadVisualizerMode(): VisualizerMode {
  try {
    return sanitizeVisualizerMode(localStorage.getItem(VISUALIZER_MODE_KEY));
  } catch {
    return 'bars';
  }
}

export function saveVisualizerMode(mode: VisualizerMode): void {
  safeLocalStorageSet(VISUALIZER_MODE_KEY, mode, 'VISUALIZER_MODE_SAVE_ERROR');
  notifyExtraStoreDirty();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rTop: number,
  rBottom = 1,
) {
  const rt = Math.min(rTop, w / 2, h / 2);
  const rb = Math.min(rBottom, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rt, y);
  ctx.lineTo(x + w - rt, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rt);
  ctx.lineTo(x + w, y + h - rb);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rb, y + h);
  ctx.lineTo(x + rb, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rb);
  ctx.lineTo(x, y + rt);
  ctx.quadraticCurveTo(x, y, x + rt, y);
  ctx.closePath();
}

function sampleLogBands(
  bins: Uint8Array,
  bandCount: number,
  outTargets: Float32Array,
  maxBin = 92,
) {
  const usableBins = Math.min(bins.length, maxBin);
  for (let i = 0; i < bandCount; i++) {
    const t0 = i / bandCount;
    const t1 = (i + 1) / bandCount;
    const start = Math.floor(Math.pow(t0, 1.8) * usableBins);
    const end = Math.max(start + 1, Math.floor(Math.pow(t1, 1.8) * usableBins));
    let peak = 0;
    let sum = 0;
    let count = 0;
    for (let b = start; b < end && b < bins.length; b++) {
      const val = bins[b] / 255;
      if (val > peak) peak = val;
      sum += val;
      count++;
    }
    const avg = count > 0 ? sum / count : 0;
    const blended = peak * 0.65 + avg * 0.35;
    const tilt = 0.92 + (i / Math.max(1, bandCount - 1)) * 0.24;
    outTargets[i] = Math.min(1, blended * tilt);
  }
}

function sampleExternalStreamBands(
  timeSec: number,
  bandCount: number,
  outTargets: Float32Array,
  isFm: boolean,
) {
  const speed = isFm ? 2.4 : 3.4;
  for (let i = 0; i < bandCount; i++) {
    const pos = i / Math.max(1, bandCount - 1);
    const bassWeight = 1 - pos * 0.48;
    const w1 = Math.sin(timeSec * speed + i * 0.42);
    const w2 = Math.cos(timeSec * (speed * 1.63) - i * 0.71);
    const w3 = Math.sin(timeSec * (speed * 0.57) + i * 1.15);
    const energy = 0.32 + (w1 * 0.24 + w2 * 0.18 + w3 * 0.14);
    outTargets[i] = Math.max(0.06, Math.min(0.88, energy * bassWeight));
  }
}

interface ThemeTokens {
  accent: string;
  isDark: boolean;
}

function readThemeTokens(): ThemeTokens {
  const root = document.documentElement;
  const accent = getComputedStyle(root).getPropertyValue('--accent-color').trim() || '#D71921';
  const isDark = root.classList.contains('dark');
  return { accent, isDark };
}

export interface MediaSpectrumCanvasProps {
  variant: 'strip' | 'radial' | 'panel';
  isPlaying: boolean;
  reduceMotion: boolean;
  readSpectrum?: (target: Uint8Array<ArrayBuffer>) => boolean;
  readWaveform?: (target: Uint8Array<ArrayBuffer>) => boolean;
  activeSource: MediaSource;
  usingExternalMedia?: boolean;
  hasTrack: boolean;
  fmFrequency: string;
  mode?: VisualizerMode;
  onModeChange?: (mode: VisualizerMode) => void;
  isFullscreen?: boolean;
  hideToolbar?: boolean;
  onCanvasClick?: () => void;
  className?: string;
}

export const MediaSpectrumCanvas: React.FC<MediaSpectrumCanvasProps> = ({
  variant,
  isPlaying,
  reduceMotion,
  readSpectrum,
  readWaveform,
  activeSource,
  usingExternalMedia = false,
  hasTrack,
  fmFrequency,
  mode,
  onModeChange,
  isFullscreen = false,
  hideToolbar = false,
  onCanvasClick,
  className = '',
}) => {
  const lang = useLang();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [internalMode, setInternalMode] = useState<VisualizerMode>(() => loadVisualizerMode());

  useEffect(() => {
    const onBackupRestored = () => {
      setInternalMode(loadVisualizerMode());
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
  }, []);

  const panelMode = mode ?? internalMode;
  const bandCount = variant === 'panel' ? (isFullscreen ? 48 : 36) : variant === 'radial' ? 48 : 28;
  const levelsRef = useRef<Float32Array>(new Float32Array(48));
  const peaksRef = useRef<Float32Array>(new Float32Array(48));
  const targetsRef = useRef<Float32Array>(new Float32Array(48));
  const themeRef = useRef<ThemeTokens>({ accent: '#D71921', isDark: false });

  const renderStateRef = useRef({
    panelMode,
    isPlaying,
    reduceMotion,
    readSpectrum,
    readWaveform,
    activeSource,
    usingExternalMedia,
    hasTrack,
    isFullscreen,
    lang,
  });
  renderStateRef.current = {
    panelMode,
    isPlaying,
    reduceMotion,
    readSpectrum,
    readWaveform,
    activeSource,
    usingExternalMedia,
    hasTrack,
    isFullscreen,
    lang,
  };

  const scheduleDrawRef = useRef<(() => void) | null>(null);
  const invalidateBgCacheRef = useRef<(() => void) | null>(null);

  const handleModeChange = (nextMode: VisualizerMode) => {
    if (onModeChange) {
      onModeChange(nextMode);
    } else {
      setInternalMode(nextMode);
      saveVisualizerMode(nextMode);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const rawCtx = canvas.getContext('2d');
    if (!rawCtx) return;
    const ctx: CanvasRenderingContext2D = rawCtx;

    const freqBins = new Uint8Array(new ArrayBuffer(128));
    const waveBins = new Uint8Array(new ArrayBuffer(128));
    const maxDpr = variant === 'panel' ? 1.5 : 1.25;
    const minFrameMs = 31; // ~30 fps keeps visualizer smooth with minimal GPU/Skia pressure

    let rafId = 0;
    let width = container.clientWidth;
    let height = container.clientHeight;
    let dpr = 1;
    let lastDrawAt = 0;
    let cachedBarsGrad: CanvasGradient | null = null;
    let bgCacheCanvas: HTMLCanvasElement | null = null;
    let bgCacheKey = '';

    const invalidateBarsGradient = () => {
      cachedBarsGrad = null;
    };

    const invalidateBgCache = () => {
      bgCacheKey = '';
    };
    invalidateBgCacheRef.current = invalidateBgCache;

    const getBarsGradient = (padTop: number, usableH: number): CanvasGradient => {
      if (!cachedBarsGrad) {
        const { accent, isDark } = themeRef.current;
        const grad = ctx.createLinearGradient(0, padTop, 0, padTop + usableH);
        grad.addColorStop(0, accent);
        grad.addColorStop(1, isDark ? 'rgba(255,255,255,0.22)' : 'rgba(24,24,27,0.18)');
        cachedBarsGrad = grad;
      }
      return cachedBarsGrad;
    };

    const ensurePanelBackground = (
      padX: number,
      padTop: number,
      usableW: number,
      usableH: number,
      fullscreenNow: boolean,
      langNow: string,
    ): HTMLCanvasElement | null => {
      const { isDark } = themeRef.current;
      const nextKey = `${width}x${height}@${dpr}|${isDark ? 1 : 0}|${fullscreenNow ? 1 : 0}|${langNow}`;
      if (bgCacheCanvas && bgCacheKey === nextKey) {
        return bgCacheCanvas;
      }
      if (typeof document === 'undefined') return null;
      if (!bgCacheCanvas) {
        bgCacheCanvas = document.createElement('canvas');
      }
      bgCacheCanvas.width = Math.max(1, Math.floor(width * dpr));
      bgCacheCanvas.height = Math.max(1, Math.floor(height * dpr));
      const bctx = bgCacheCanvas.getContext('2d');
      if (!bctx) return null;

      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, width, height);

      const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.06)';
      const labelColor = isDark ? 'rgba(255,255,255,0.42)' : 'rgba(24,24,27,0.46)';

      bctx.fillStyle = gridColor;
      const gridSteps = fullscreenNow ? 4 : 3;
      for (let g = 0; g <= gridSteps; g++) {
        const gy = padTop + (usableH * g) / gridSteps;
        bctx.fillRect(padX, Math.round(gy), usableW, 1);
      }

      const freqMarks = [
        { label: t('60 Гц'), pos: 0.04 },
        { label: t('250 Гц'), pos: 0.25 },
        { label: t('1 кГц'), pos: 0.5 },
        { label: t('4 кГц'), pos: 0.75 },
        { label: t('14 кГц'), pos: 0.96 },
      ];
      bctx.fillStyle = labelColor;
      bctx.font = fullscreenNow
        ? '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'
        : '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'bottom';
      for (const mark of freqMarks) {
        const mx = padX + mark.pos * usableW;
        bctx.fillText(mark.label, mx, height - 4);
      }

      bgCacheKey = nextKey;
      return bgCacheCanvas;
    };

    const scheduleDraw = (immediate = false) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (immediate) {
        lastDrawAt = 0;
      }
      if (!rafId) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };
    scheduleDrawRef.current = () => scheduleDraw(true);

    const syncTheme = () => {
      themeRef.current = readThemeTokens();
      invalidateBarsGradient();
      invalidateBgCache();
      scheduleDraw(true);
    };
    syncTheme();

    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-accent'],
    });

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      width = container.clientWidth;
      height = container.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      invalidateBarsGradient();
      invalidateBgCache();
      scheduleDraw(true);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        scheduleDraw(true);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function drawFrame(nowMs: number) {
      rafId = 0;
      if (width <= 0 || height <= 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;

      const st = renderStateRef.current;
      if (lastDrawAt !== 0 && nowMs - lastDrawAt < minFrameMs) {
        if ((st.isPlaying || st.reduceMotion === false) && (st.isPlaying || levelsRef.current.some((v) => v > 0.003) || peaksRef.current.some((v) => v > 0.003))) {
          rafId = window.requestAnimationFrame(drawFrame);
        }
        return;
      }
      lastDrawAt = nowMs;

      const { accent, isDark } = themeRef.current;
      const levels = levelsRef.current;
      const peaks = peaksRef.current;
      const targets = targetsRef.current;

      const isExternalFlow =
        st.usingExternalMedia || st.activeSource === 'fm' || st.activeSource === 'bluetooth';
      let hasWaveData = false;

      if (st.isPlaying && !st.reduceMotion) {
        if (!isExternalFlow && st.readSpectrum && st.readSpectrum(freqBins)) {
          sampleLogBands(freqBins, bandCount, targets);
          if (variant === 'panel' && st.panelMode === 'wave' && st.readWaveform) {
            hasWaveData = st.readWaveform(waveBins);
          }
        } else if (isExternalFlow || st.hasTrack) {
          sampleExternalStreamBands(nowMs * 0.001, bandCount, targets, st.activeSource === 'fm');
        } else {
          targets.fill(0);
        }
      } else if (st.isPlaying && st.reduceMotion) {
        for (let i = 0; i < bandCount; i++) {
          targets[i] = 0.2 + 0.16 * Math.sin(i * 0.55);
          levels[i] = targets[i];
          peaks[i] = targets[i];
        }
      } else {
        targets.fill(0);
      }

      let stillSettling = false;
      if (!st.reduceMotion) {
        for (let i = 0; i < bandCount; i++) {
          const target = targets[i] ?? 0;
          const cur = levels[i] ?? 0;
          const alpha = target > cur ? 0.52 : 0.24;
          const next = cur + (target - cur) * alpha;
          levels[i] = next < 0.004 ? 0 : next;

          const prevPeak = peaks[i] ?? 0;
          const nextPeak =
            next > prevPeak ? next : Math.max(0, prevPeak - (st.isPlaying ? 0.016 : 0.032));
          peaks[i] = nextPeak < 0.004 ? 0 : nextPeak;

          if (levels[i] > 0.004 || peaks[i] > 0.004) {
            stillSettling = true;
          }
        }
      }

      ctx.clearRect(0, 0, width, height);

      if (variant === 'radial') {
        const cx = width / 2;
        const cy = height / 2;
        const minSide = Math.min(width, height);
        const innerR = minSide * 0.375;
        const maxBarLen = Math.max(8, minSide * 0.115);
        const tickColorIdle = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(24,24,27,0.14)';

        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,27,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, innerR - 2, 0, Math.PI * 2);
        ctx.stroke();

        ctx.lineCap = 'round';
        const half = bandCount / 2;

        // Bucket 0: idle ticks
        ctx.beginPath();
        for (let i = 0; i < bandCount; i++) {
          const symIdx = i < half ? i : bandCount - 1 - i;
          const bandIdx = Math.floor((symIdx / half) * (bandCount - 1));
          const val = levels[bandIdx] ?? 0;
          if (val > 0.04) continue;
          const angle = -Math.PI / 2 + (i / bandCount) * Math.PI * 2;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const len = 3 + val * maxBarLen;
          ctx.moveTo(cx + cos * innerR, cy + sin * innerR);
          ctx.lineTo(cx + cos * (innerR + len), cy + sin * (innerR + len));
        }
        ctx.strokeStyle = tickColorIdle;
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Active ticks batched into 3 intensity buckets
        const buckets = [
          { min: 0.04, max: 0.3, alpha: 0.52, lineWidth: 2.0 },
          { min: 0.3, max: 0.6, alpha: 0.76, lineWidth: 2.3 },
          { min: 0.6, max: 2.0, alpha: 0.96, lineWidth: 2.6 },
        ];
        ctx.strokeStyle = accent;
        for (const b of buckets) {
          ctx.beginPath();
          let hasAny = false;
          for (let i = 0; i < bandCount; i++) {
            const symIdx = i < half ? i : bandCount - 1 - i;
            const bandIdx = Math.floor((symIdx / half) * (bandCount - 1));
            const val = levels[bandIdx] ?? 0;
            if (val <= b.min || val > b.max) continue;
            const angle = -Math.PI / 2 + (i / bandCount) * Math.PI * 2;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const len = 3 + val * maxBarLen;
            ctx.moveTo(cx + cos * innerR, cy + sin * innerR);
            ctx.lineTo(cx + cos * (innerR + len), cy + sin * (innerR + len));
            hasAny = true;
          }
          if (hasAny) {
            ctx.globalAlpha = b.alpha;
            ctx.lineWidth = b.lineWidth;
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      } else if (variant === 'strip') {
        const padX = 4;
        const padY = 4;
        const usableW = Math.max(24, width - padX * 2);
        const usableH = Math.max(12, height - padY * 2);
        const slotW = usableW / bandCount;
        const barW = Math.max(2, Math.floor(slotW * 0.58));
        const idleColor = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(24,24,27,0.13)';

        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(24,24,27,0.07)';
        ctx.fillRect(padX, height - padY, usableW, 1);

        // Batch idle bars
        ctx.fillStyle = idleColor;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        let hasIdle = false;
        for (let i = 0; i < bandCount; i++) {
          const val = levels[i] ?? 0;
          if (val > 0.025) continue;
          const barH = Math.max(3, val * (usableH - 3));
          const x = padX + i * slotW + (slotW - barW) / 2;
          const y = height - padY - barH;
          ctx.rect(x, y, barW, barH);
          hasIdle = true;
        }
        if (hasIdle) ctx.fill();

        // Active bars
        ctx.fillStyle = accent;
        for (let i = 0; i < bandCount; i++) {
          const val = levels[i] ?? 0;
          if (val <= 0.025) continue;
          const barH = Math.max(3, val * (usableH - 3));
          const x = padX + i * slotW + (slotW - barW) / 2;
          const y = height - padY - barH;
          ctx.globalAlpha = 0.35 + val * 0.65;
          drawRoundedRect(ctx, x, y, barW, barH, Math.min(3, barW / 2), 1);
          ctx.fill();
        }

        // Batch peak caps
        ctx.beginPath();
        let hasPeak = false;
        for (let i = 0; i < bandCount; i++) {
          const peak = peaks[i] ?? 0;
          if (peak <= 0.08) continue;
          const x = padX + i * slotW + (slotW - barW) / 2;
          const py = Math.max(padY, height - padY - peak * (usableH - 3) - 3);
          ctx.rect(x, py, barW, 1.5);
          hasPeak = true;
        }
        if (hasPeak) {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = accent;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else {
        const padX = st.isFullscreen ? 24 : 12;
        const padTop = st.isFullscreen ? 24 : 14;
        const padBottom = st.isFullscreen ? 30 : 24;
        const usableW = Math.max(40, width - padX * 2);
        const usableH = Math.max(36, height - padTop - padBottom);
        const idleColor = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(24,24,27,0.12)';

        const bgCanvas = ensurePanelBackground(
          padX,
          padTop,
          usableW,
          usableH,
          st.isFullscreen,
          st.lang,
        );
        if (bgCanvas) {
          ctx.drawImage(bgCanvas, 0, 0, width, height);
        }

        if (st.panelMode === 'matrix') {
          const cols = st.isFullscreen ? 40 : 28;
          const rows = st.isFullscreen
            ? Math.max(10, Math.min(20, Math.floor(usableH / 16)))
            : Math.max(8, Math.min(14, Math.floor(usableH / 13)));
          const cellW = usableW / cols;
          const cellH = usableH / rows;
          const dotR = Math.max(2, Math.min(cellW, cellH) * 0.31);

          // Batch all matrix dots into 5 draw calls (idle, 3 lit tiers, peaks) instead of ~968 calls
          const appendDot = (cx: number, cy: number) => {
            ctx.moveTo(cx + dotR, cy);
            ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
          };

          // 1. Idle dots
          ctx.beginPath();
          let hasIdle = false;
          for (let c = 0; c < cols; c++) {
            const bandIdx = Math.min(bandCount - 1, Math.floor((c / cols) * bandCount));
            const val = levels[bandIdx] ?? 0;
            const peak = peaks[bandIdx] ?? 0;
            const litRows = Math.round(val * rows);
            const peakRow = peak > 0.06 ? Math.min(rows - 1, Math.floor(peak * rows)) : -1;
            const cx = padX + c * cellW + cellW / 2;
            for (let r = 0; r < rows; r++) {
              if (r < litRows || r === peakRow) continue;
              const cy = padTop + usableH - (r + 0.5) * cellH;
              appendDot(cx, cy);
              hasIdle = true;
            }
          }
          if (hasIdle) {
            ctx.fillStyle = idleColor;
            ctx.globalAlpha = 0.55;
            ctx.fill();
          }

          // 2. Lit dots in 3 vertical intensity bands
          const tiers = [
            { rStart: 0, rEnd: Math.ceil(rows * 0.34), alpha: 0.38 },
            { rStart: Math.ceil(rows * 0.34), rEnd: Math.ceil(rows * 0.68), alpha: 0.62 },
            { rStart: Math.ceil(rows * 0.68), rEnd: rows, alpha: 0.88 },
          ];
          ctx.fillStyle = accent;
          for (const tier of tiers) {
            ctx.beginPath();
            let hasTier = false;
            for (let c = 0; c < cols; c++) {
              const bandIdx = Math.min(bandCount - 1, Math.floor((c / cols) * bandCount));
              const val = levels[bandIdx] ?? 0;
              const peak = peaks[bandIdx] ?? 0;
              const litRows = Math.round(val * rows);
              const peakRow = peak > 0.06 ? Math.min(rows - 1, Math.floor(peak * rows)) : -1;
              const cx = padX + c * cellW + cellW / 2;
              const upper = Math.min(litRows, tier.rEnd);
              for (let r = tier.rStart; r < upper; r++) {
                if (r === peakRow) continue;
                const cy = padTop + usableH - (r + 0.5) * cellH;
                appendDot(cx, cy);
                hasTier = true;
              }
            }
            if (hasTier) {
              ctx.globalAlpha = tier.alpha;
              ctx.fill();
            }
          }

          // 3. Peak dots
          ctx.beginPath();
          let hasPeak = false;
          for (let c = 0; c < cols; c++) {
            const bandIdx = Math.min(bandCount - 1, Math.floor((c / cols) * bandCount));
            const peak = peaks[bandIdx] ?? 0;
            if (peak <= 0.06) continue;
            const peakRow = Math.min(rows - 1, Math.floor(peak * rows));
            const cx = padX + c * cellW + cellW / 2;
            const cy = padTop + usableH - (peakRow + 0.5) * cellH;
            appendDot(cx, cy);
            hasPeak = true;
          }
          if (hasPeak) {
            ctx.globalAlpha = 0.96;
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else if (st.panelMode === 'wave') {
          const midY = padTop + usableH / 2;
          const halfH = usableH * 0.44;
          const slotW = usableW / bandCount;
          const barW = Math.max(2, Math.floor(slotW * 0.52));

          // Idle background wave bars batched
          ctx.fillStyle = idleColor;
          ctx.globalAlpha = 0.7;
          ctx.beginPath();
          let hasIdleWave = false;
          for (let i = 0; i < bandCount; i++) {
            const val = levels[i] ?? 0;
            if (val > 0.03) continue;
            const amp = Math.max(2, val * halfH);
            const x = padX + i * slotW + (slotW - barW) / 2;
            ctx.rect(x, midY - amp, barW, amp * 2);
            hasIdleWave = true;
          }
          if (hasIdleWave) ctx.fill();

          ctx.fillStyle = accent;
          for (let i = 0; i < bandCount; i++) {
            const val = levels[i] ?? 0;
            if (val <= 0.03) continue;
            const amp = Math.max(2, val * halfH);
            const x = padX + i * slotW + (slotW - barW) / 2;
            ctx.globalAlpha = 0.18 + val * 0.34;
            drawRoundedRect(
              ctx,
              x,
              midY - amp,
              barW,
              amp * 2,
              Math.min(3, barW / 2),
              Math.min(3, barW / 2),
            );
            ctx.fill();
          }

          ctx.globalAlpha = st.isPlaying ? 0.95 : 0.35;
          ctx.strokeStyle = accent;
          ctx.lineWidth = st.isFullscreen ? 2.5 : 2;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          const points = hasWaveData ? waveBins.length : bandCount;
          for (let i = 0; i < points; i++) {
            const px = padX + (i / Math.max(1, points - 1)) * usableW;
            let normSample = 0;
            if (hasWaveData && st.isPlaying) {
              normSample = (waveBins[i] - 128) / 128;
            } else if (st.isPlaying) {
              const bandVal = levels[Math.min(bandCount - 1, i)] ?? 0;
              normSample = Math.sin(nowMs * 0.008 + i * 0.65) * bandVal * 0.85;
            }
            const py = midY + normSample * halfH * 0.95;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else {
          const slotW = usableW / bandCount;
          const barW = Math.max(3, Math.floor(slotW * 0.62));
          const radius = Math.min(4, barW / 2);
          const activeGrad = getBarsGradient(padTop, usableH);

          // Batch idle bars
          ctx.fillStyle = idleColor;
          ctx.globalAlpha = 1;
          ctx.beginPath();
          let hasIdle = false;
          for (let i = 0; i < bandCount; i++) {
            const val = levels[i] ?? 0;
            if (val > 0.02) continue;
            const barH = Math.max(4, val * usableH);
            const x = padX + i * slotW + (slotW - barW) / 2;
            const y = padTop + usableH - barH;
            ctx.rect(x, y, barW, barH);
            hasIdle = true;
          }
          if (hasIdle) ctx.fill();

          ctx.fillStyle = activeGrad;
          for (let i = 0; i < bandCount; i++) {
            const val = levels[i] ?? 0;
            if (val <= 0.02) continue;
            const barH = Math.max(4, val * usableH);
            const x = padX + i * slotW + (slotW - barW) / 2;
            const y = padTop + usableH - barH;
            ctx.globalAlpha = 0.45 + val * 0.55;
            drawRoundedRect(ctx, x, y, barW, barH, radius, 1);
            ctx.fill();
          }

          // Batch peak caps
          ctx.beginPath();
          let hasPeak = false;
          for (let i = 0; i < bandCount; i++) {
            const peak = peaks[i] ?? 0;
            if (peak <= 0.05) continue;
            const x = padX + i * slotW + (slotW - barW) / 2;
            const peakY = Math.max(padTop - 2, padTop + usableH - peak * usableH - 4);
            ctx.rect(x, peakY, barW, 2);
            hasPeak = true;
          }
          if (hasPeak) {
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = accent;
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }

      if ((st.isPlaying || stillSettling) && !st.reduceMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    }

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      themeObserver.disconnect();
      ro.disconnect();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (rafId) window.cancelAnimationFrame(rafId);
      scheduleDrawRef.current = null;
      invalidateBgCacheRef.current = null;
    };
  }, [variant, bandCount]);

  useEffect(() => {
    invalidateBgCacheRef.current?.();
    scheduleDrawRef.current?.();
  }, [
    panelMode,
    isPlaying,
    reduceMotion,
    readSpectrum,
    readWaveform,
    activeSource,
    usingExternalMedia,
    hasTrack,
    isFullscreen,
    lang,
  ]);

  if (variant === 'radial') {
    return (
      <div
        ref={containerRef}
        aria-hidden="true"
        className={`pointer-events-none ${className}`}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    );
  }

  if (variant === 'strip') {
    if (onCanvasClick) {
      return (
        <button
          type="button"
          onClick={onCanvasClick}
          aria-label={t('Открыть визуализатор спектра на весь экран')}
          title={t('Нажмите для полноэкранного визуализатора')}
          className={`w-full overflow-hidden rounded-lg hover:bg-zinc-100/70 dark:hover:bg-zinc-700/40 car-transition cursor-pointer block ${className}`}
        >
          <div ref={containerRef} className="w-full h-full">
            <canvas ref={canvasRef} className="w-full h-full block" />
          </div>
        </button>
      );
    }
    return (
      <div
        ref={containerRef}
        aria-hidden="true"
        className={`w-full overflow-hidden ${className}`}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    );
  }

  const isExternalFlow = usingExternalMedia || activeSource === 'bluetooth';
  const statusText =
    activeSource === 'fm'
      ? t('FM {} МГц · Реактивный спектр тюнера', fmFrequency)
      : isExternalFlow
        ? isPlaying
          ? t('Реактивная визуализация внешнего потока')
          : t('Ожидание BT / внешнего аудиопотока')
        : !hasTrack
          ? t('Выберите треки для живого спектра Web Audio')
          : isPlaying
            ? t('Живой спектр Web Audio FFT (256)')
            : t('Пауза — нажмите Play');

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onCanvasClick) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onCanvasClick();
    }
  };

  return (
    <div className={`flex-1 min-h-0 flex flex-col justify-between gap-2 ${className}`}>
      {!hideToolbar && (
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            {statusText}
          </span>
          <SegmentedSwitch<VisualizerMode>
            value={panelMode}
            options={[
              { value: 'bars', label: t('Столбцы'), icon: <BarChart3 className="w-3.5 h-3.5" /> },
              { value: 'matrix', label: t('Матрица'), icon: <Grip className="w-3.5 h-3.5" /> },
              { value: 'wave', label: t('Волна'), icon: <AudioLines className="w-3.5 h-3.5" /> },
            ]}
            onChange={handleModeChange}
            size="xs"
            className="shrink-0"
            ariaLabel={t('Режим визуализации спектра')}
          />
        </div>
      )}

      <div
        ref={containerRef}
        role={onCanvasClick ? 'button' : undefined}
        tabIndex={onCanvasClick ? 0 : undefined}
        onClick={onCanvasClick}
        onKeyDown={handleCanvasKeyDown}
        aria-label={
          onCanvasClick
            ? isFullscreen
              ? t('Свернуть полноэкранный визуализатор')
              : t('Открыть визуализатор спектра на весь экран')
            : undefined
        }
        title={
          onCanvasClick
            ? isFullscreen
              ? t('Нажмите, чтобы свернуть')
              : t('Нажмите для полноэкранного режима')
            : undefined
        }
        className={`flex-1 min-h-[120px] w-full overflow-hidden relative rounded-xl bg-zinc-50/70 dark:bg-[#333742]/50 border border-zinc-200/70 dark:border-zinc-700/80 ${
          onCanvasClick
            ? 'cursor-pointer group focus-visible:outline-2 focus-visible:outline-[var(--accent-color)]'
            : ''
        }`}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
        {onCanvasClick && !isFullscreen && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 flex items-center justify-center p-1.5 rounded-lg bg-white/80 dark:bg-[#22252D]/75 border border-zinc-200/80 dark:border-zinc-700/80 text-zinc-600 dark:text-zinc-300 opacity-75 group-hover:opacity-100 car-transition">
            <Maximize2 className="w-3.5 h-3.5" />
          </div>
        )}
      </div>
    </div>
  );
};
