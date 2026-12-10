import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, BarChart3, Grip, Maximize2 } from 'lucide-react';
import type { MediaSource } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { SegmentedSwitch } from '../SegmentedSwitch';

export type VisualizerMode = 'bars' | 'matrix' | 'wave';

const VISUALIZER_MODE_KEY = 'moondrive_visualizer_mode_v1';

export function loadVisualizerMode(): VisualizerMode {
  try {
    const saved = localStorage.getItem(VISUALIZER_MODE_KEY);
    if (saved === 'bars' || saved === 'matrix' || saved === 'wave') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'bars';
}

export function saveVisualizerMode(mode: VisualizerMode): void {
  try {
    localStorage.setItem(VISUALIZER_MODE_KEY, mode);
  } catch {
    // ignore
  }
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

  const panelMode = mode ?? internalMode;
  const bandCount = variant === 'panel' ? (isFullscreen ? 48 : 36) : variant === 'radial' ? 48 : 28;
  const levelsRef = useRef<Float32Array>(new Float32Array(48));
  const peaksRef = useRef<Float32Array>(new Float32Array(48));
  const targetsRef = useRef<Float32Array>(new Float32Array(48));
  const themeRef = useRef<ThemeTokens>({ accent: '#D71921', isDark: false });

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
    let rafId = 0;
    let width = container.clientWidth;
    let height = container.clientHeight;
    let needsRedraw = true;
    let cachedBarsGrad: CanvasGradient | null = null;

    const invalidateBarsGradient = () => {
      cachedBarsGrad = null;
    };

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

    const scheduleDraw = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const syncTheme = () => {
      themeRef.current = readThemeTokens();
      invalidateBarsGradient();
      needsRedraw = true;
      scheduleDraw();
    };
    syncTheme();

    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-accent'],
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = container.clientWidth;
      height = container.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      invalidateBarsGradient();
      needsRedraw = true;
      scheduleDraw();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    function drawFrame(nowMs: number) {
      rafId = 0;
      if (width <= 0 || height <= 0) return;

      const { accent, isDark } = themeRef.current;
      const levels = levelsRef.current;
      const peaks = peaksRef.current;
      const targets = targetsRef.current;

      const isExternalFlow = usingExternalMedia || activeSource === 'fm' || activeSource === 'bluetooth';
      let hasWaveData = false;

      if (isPlaying && !reduceMotion) {
        if (!isExternalFlow && readSpectrum && readSpectrum(freqBins)) {
          sampleLogBands(freqBins, bandCount, targets);
          if (variant === 'panel' && panelMode === 'wave' && readWaveform) {
            hasWaveData = readWaveform(waveBins);
          }
        } else if (isExternalFlow || hasTrack) {
          sampleExternalStreamBands(nowMs * 0.001, bandCount, targets, activeSource === 'fm');
        } else {
          targets.fill(0);
        }
      } else if (isPlaying && reduceMotion) {
        for (let i = 0; i < bandCount; i++) {
          targets[i] = 0.2 + 0.16 * Math.sin(i * 0.55);
          levels[i] = targets[i];
          peaks[i] = targets[i];
        }
      } else {
        targets.fill(0);
      }

      let stillSettling = false;
      if (!reduceMotion) {
        for (let i = 0; i < bandCount; i++) {
          const target = targets[i] ?? 0;
          const cur = levels[i] ?? 0;
          const alpha = target > cur ? 0.44 : 0.18;
          const next = cur + (target - cur) * alpha;
          levels[i] = next < 0.003 ? 0 : next;

          const prevPeak = peaks[i] ?? 0;
          const nextPeak =
            next > prevPeak ? next : Math.max(0, prevPeak - (isPlaying ? 0.011 : 0.022));
          peaks[i] = nextPeak < 0.003 ? 0 : nextPeak;

          if (levels[i] > 0.003 || peaks[i] > 0.003) {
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
        for (let i = 0; i < bandCount; i++) {
          const half = bandCount / 2;
          const symIdx = i < half ? i : bandCount - 1 - i;
          const bandIdx = Math.floor((symIdx / half) * (bandCount - 1));
          const val = levels[bandIdx] ?? 0;
          const angle = -Math.PI / 2 + (i / bandCount) * Math.PI * 2;
          const len = 3 + val * maxBarLen;

          const x1 = cx + Math.cos(angle) * innerR;
          const y1 = cy + Math.sin(angle) * innerR;
          const x2 = cx + Math.cos(angle) * (innerR + len);
          const y2 = cy + Math.sin(angle) * (innerR + len);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          if (val > 0.04) {
            ctx.strokeStyle = accent;
            ctx.globalAlpha = 0.4 + val * 0.6;
            ctx.lineWidth = val > 0.55 ? 2.6 : 2.1;
          } else {
            ctx.strokeStyle = tickColorIdle;
            ctx.globalAlpha = 1;
            ctx.lineWidth = 1.6;
          }
          ctx.stroke();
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

        for (let i = 0; i < bandCount; i++) {
          const val = levels[i] ?? 0;
          const peak = peaks[i] ?? 0;
          const barH = Math.max(3, val * (usableH - 3));
          const x = padX + i * slotW + (slotW - barW) / 2;
          const y = height - padY - barH;

          if (val > 0.025) {
            ctx.fillStyle = accent;
            ctx.globalAlpha = 0.35 + val * 0.65;
          } else {
            ctx.fillStyle = idleColor;
            ctx.globalAlpha = 1;
          }
          drawRoundedRect(ctx, x, y, barW, barH, Math.min(3, barW / 2), 1);
          ctx.fill();

          if (peak > 0.08) {
            const py = Math.max(padY, height - padY - peak * (usableH - 3) - 3);
            ctx.globalAlpha = 0.85;
            ctx.fillStyle = accent;
            ctx.fillRect(x, py, barW, 1.5);
          }
        }
        ctx.globalAlpha = 1;
      } else {
        const padX = isFullscreen ? 24 : 12;
        const padTop = isFullscreen ? 24 : 14;
        const padBottom = isFullscreen ? 30 : 24;
        const usableW = Math.max(40, width - padX * 2);
        const usableH = Math.max(36, height - padTop - padBottom);
        const idleColor = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(24,24,27,0.12)';
        const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.06)';
        const labelColor = isDark ? 'rgba(255,255,255,0.42)' : 'rgba(24,24,27,0.46)';

        ctx.fillStyle = gridColor;
        const gridSteps = isFullscreen ? 4 : 3;
        for (let g = 0; g <= gridSteps; g++) {
          const gy = padTop + (usableH * g) / gridSteps;
          ctx.fillRect(padX, Math.round(gy), usableW, 1);
        }

        if (panelMode === 'matrix') {
          const cols = isFullscreen ? 44 : 30;
          const rows = isFullscreen
            ? Math.max(10, Math.min(22, Math.floor(usableH / 16)))
            : Math.max(8, Math.min(16, Math.floor(usableH / 12)));
          const cellW = usableW / cols;
          const cellH = usableH / rows;
          const dotR = Math.max(2, Math.min(cellW, cellH) * 0.31);

          for (let c = 0; c < cols; c++) {
            const bandIdx = Math.min(bandCount - 1, Math.floor((c / cols) * bandCount));
            const val = levels[bandIdx] ?? 0;
            const peak = peaks[bandIdx] ?? 0;
            const litRows = Math.round(val * rows);
            const peakRow = Math.min(rows - 1, Math.floor(peak * rows));
            const cx = padX + c * cellW + cellW / 2;

            for (let r = 0; r < rows; r++) {
              const cy = padTop + usableH - (r + 0.5) * cellH;
              const isLit = r < litRows;
              const isPeak = peak > 0.06 && r === peakRow;

              ctx.beginPath();
              ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
              if (isPeak) {
                ctx.fillStyle = accent;
                ctx.globalAlpha = 0.95;
              } else if (isLit) {
                ctx.fillStyle = accent;
                ctx.globalAlpha = 0.28 + (r / rows) * 0.68;
              } else {
                ctx.fillStyle = idleColor;
                ctx.globalAlpha = 0.55;
              }
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        } else if (panelMode === 'wave') {
          const midY = padTop + usableH / 2;
          const halfH = usableH * 0.44;
          const slotW = usableW / bandCount;
          const barW = Math.max(2, Math.floor(slotW * 0.52));

          for (let i = 0; i < bandCount; i++) {
            const val = levels[i] ?? 0;
            const amp = Math.max(2, val * halfH);
            const x = padX + i * slotW + (slotW - barW) / 2;

            ctx.fillStyle = val > 0.03 ? accent : idleColor;
            ctx.globalAlpha = val > 0.03 ? 0.18 + val * 0.34 : 0.7;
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

          ctx.globalAlpha = isPlaying ? 0.95 : 0.35;
          ctx.strokeStyle = accent;
          ctx.lineWidth = isFullscreen ? 2.5 : 2;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          const points = hasWaveData ? waveBins.length : bandCount;
          for (let i = 0; i < points; i++) {
            const px = padX + (i / Math.max(1, points - 1)) * usableW;
            let normSample = 0;
            if (hasWaveData && isPlaying) {
              normSample = (waveBins[i] - 128) / 128;
            } else if (isPlaying) {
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

          for (let i = 0; i < bandCount; i++) {
            const val = levels[i] ?? 0;
            const peak = peaks[i] ?? 0;
            const barH = Math.max(4, val * usableH);
            const x = padX + i * slotW + (slotW - barW) / 2;
            const y = padTop + usableH - barH;

            if (val > 0.02) {
              ctx.fillStyle = activeGrad;
              ctx.globalAlpha = 0.45 + val * 0.55;
            } else {
              ctx.fillStyle = idleColor;
              ctx.globalAlpha = 1;
            }

            drawRoundedRect(ctx, x, y, barW, barH, radius, 1);
            ctx.fill();

            if (peak > 0.05) {
              const peakY = Math.max(padTop - 2, padTop + usableH - peak * usableH - 4);
              ctx.globalAlpha = 0.9;
              ctx.fillStyle = accent;
              ctx.fillRect(x, peakY, barW, 2);
            }
          }
          ctx.globalAlpha = 1;
        }

        const freqMarks = [
          { label: t('60 Гц'), pos: 0.04 },
          { label: t('250 Гц'), pos: 0.25 },
          { label: t('1 кГц'), pos: 0.5 },
          { label: t('4 кГц'), pos: 0.75 },
          { label: t('14 кГц'), pos: 0.96 },
        ];
        ctx.fillStyle = labelColor;
        ctx.font = isFullscreen
          ? '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'
          : '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (const mark of freqMarks) {
          const mx = padX + mark.pos * usableW;
          ctx.fillText(mark.label, mx, height - 4);
        }
      }

      if ((isPlaying || stillSettling) && !reduceMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      } else if (needsRedraw) {
        needsRedraw = false;
      }
    }

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      themeObserver.disconnect();
      ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    variant,
    panelMode,
    bandCount,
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
