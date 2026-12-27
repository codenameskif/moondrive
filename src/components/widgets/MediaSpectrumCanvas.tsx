import { useAdaptive } from '../../contexts/AdaptiveContext';
import React, { useEffect, useRef, useState } from 'react';
import { Activity, Grip, Layers, Maximize2 } from 'lucide-react';
import type { MediaSource } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { BACKUP_RESTORED_EVENT } from '../../utils/backup';
import {
 type VisualizerMode,
 loadVisualizerMode,
 saveVisualizerMode,
} from '../../utils/visualizerMode';
import { SegmentedSwitch } from '../SegmentedSwitch';

export type { VisualizerMode };
export { loadVisualizerMode, saveVisualizerMode };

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

function colorWithAlpha(color: string, alpha: number): string {
 const a = Math.max(0, Math.min(1, alpha));
 const trimmed = color.trim();
 if (trimmed.startsWith('#')) {
 const hex = trimmed.slice(1);
 if (hex.length === 3) {
 const r = parseInt(hex[0] + hex[0], 16);
 const g = parseInt(hex[1] + hex[1], 16);
 const b = parseInt(hex[2] + hex[2], 16);
 return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
 }
 if (hex.length >= 6) {
 const r = parseInt(hex.slice(0, 2), 16);
 const g = parseInt(hex.slice(2, 4), 16);
 const b = parseInt(hex.slice(4, 6), 16);
 return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
 }
 }
 const rgbMatch = trimmed.match(/rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
 if (rgbMatch) {
 return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${a.toFixed(3)})`;
 }
 return `rgba(215, 25, 33, ${a.toFixed(3)})`;
}

function computeBandSummary(levels: Float32Array, bandCount: number) {
 const bassEnd = Math.max(1, Math.floor(bandCount * 0.2));
 const midEnd = Math.max(bassEnd + 1, Math.floor(bandCount * 0.62));
 let bassSum = 0;
 let midSum = 0;
 let highSum = 0;
 for (let i = 0; i < bandCount; i++) {
 const val = levels[i] ?? 0;
 if (i < bassEnd) bassSum += val;
 else if (i < midEnd) midSum += val;
 else highSum += val;
 }
 const bass = bassSum / bassEnd;
 const mid = midSum / Math.max(1, midEnd - bassEnd);
 const high = highSum / Math.max(1, bandCount - midEnd);
 return { bass, mid, high };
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

function traceSmoothCurve(
 ctx: CanvasRenderingContext2D,
 xs: Float32Array,
 ys: Float32Array,
 count: number,
) {
 if (count < 2) return;
 ctx.moveTo(xs[0], ys[0]);
 for (let i = 0; i < count - 1; i++) {
 const midX = (xs[i] + xs[i + 1]) * 0.5;
 const midY = (ys[i] + ys[i + 1]) * 0.5;
 ctx.quadraticCurveTo(xs[i], ys[i], midX, midY);
 }
 ctx.lineTo(xs[count - 1], ys[count - 1]);
}

const SPECTRUM_STOPS: ReadonlyArray<readonly [number, number, number, number]> = [
 [0.0, 244, 63, 94],
 [0.18, 249, 115, 22],
 [0.36, 132, 204, 22],
 [0.54, 6, 182, 212],
 [0.78, 99, 102, 241],
 [1.0, 192, 132, 252],
];

function sampleSpectrumRgb(u: number, alpha: number, brighten = 0): string {
 const t = Math.max(0, Math.min(1, u));
 let a = SPECTRUM_STOPS[0];
 let b = SPECTRUM_STOPS[SPECTRUM_STOPS.length - 1];
 for (let i = 0; i < SPECTRUM_STOPS.length - 1; i++) {
 if (t >= SPECTRUM_STOPS[i][0] && t <= SPECTRUM_STOPS[i + 1][0]) {
 a = SPECTRUM_STOPS[i];
 b = SPECTRUM_STOPS[i + 1];
 break;
 }
 }
 const span = Math.max(0.0001, b[0] - a[0]);
 const f = (t - a[0]) / span;
 const r = Math.round(a[1] + (b[1] - a[1]) * f + (255 - (a[1] + (b[1] - a[1]) * f)) * brighten);
 const g = Math.round(a[2] + (b[2] - a[2]) * f + (255 - (a[2] + (b[2] - a[2]) * f)) * brighten);
 const bl = Math.round(a[3] + (b[3] - a[3]) * f + (255 - (a[3] + (b[3] - a[3]) * f)) * brighten);
 return `rgba(${r}, ${g}, ${bl}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function addSpectrumGradientStops(
 grad: CanvasGradient,
 alpha: number,
 brighten = 0,
) {
 for (const [stop] of SPECTRUM_STOPS) {
 grad.addColorStop(stop, sampleSpectrumRgb(stop, alpha, brighten));
 }
}

interface ThemeTokens {
 accent: string;
 isDark: boolean;
}

function readThemeTokens(): ThemeTokens {
 const root = document.documentElement;
 const accent = getComputedStyle(root).getPropertyValue('--accent-color').trim() || '#E8613D';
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
 overlayHeader?: React.ReactNode;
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
 overlayHeader,
 onCanvasClick,
 className = '',
}) => {
 const lang = useLang();
 const adaptive=useAdaptive();
 const runtimeHz=adaptive?.visualizerHz??30;
 const runtimeDpr=adaptive?.visualizerDpr??1.5;
 const runtimeForeground=adaptive?.foreground??true;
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
 const curveXRef = useRef<Float32Array>(new Float32Array(48));
 const curveYRef = useRef<Float32Array>(new Float32Array(48));
 const echoYRef = useRef<Float32Array>(new Float32Array(48));
 const peakYRef = useRef<Float32Array>(new Float32Array(48));
 const themeRef = useRef<ThemeTokens>({ accent: '#E8613D', isDark: false });

 const renderStateRef = useRef({
 panelMode,
 isPlaying,
 reduceMotion: reduceMotion || runtimeHz===0,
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
 reduceMotion: reduceMotion || runtimeHz===0,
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
 if (!container || !canvas || !runtimeForeground) return;

 const rawCtx = canvas.getContext('2d');
 if (!rawCtx) return;
 const ctx: CanvasRenderingContext2D = rawCtx;

 const freqBins = new Uint8Array(new ArrayBuffer(128));
 const maxDpr = Math.min(runtimeDpr,variant === 'panel' ? 1.5 : 1.25);
 const minFrameMs = 1000/Math.max(1,runtimeHz); // ~30 fps keeps visualizer smooth with minimal GPU/Skia pressure

 let rafId = 0;
 let width = container.clientWidth;
 let height = container.clientHeight;
 let dpr = 1;
 let lastDrawAt = 0;
 let prevTickAt = 0;
 let horizonPhase = 0;
 let orbitPhaseA = 0;
 let orbitPhaseB = 0;
 let bgCacheCanvas: HTMLCanvasElement | null = null;
 let bgCacheKey = '';

 const invalidateBgCache = () => {
 bgCacheKey = '';
 };
 invalidateBgCacheRef.current = invalidateBgCache;

 const ensurePanelBackground = (
 padX: number,
 padTop: number,
 usableW: number,
 usableH: number,
 fullscreenNow: boolean,
 modeNow: VisualizerMode,
 langNow: string,
 ): HTMLCanvasElement | null => {
 const { isDark } = themeRef.current;
 const nextKey = `${width}x${height}@${dpr}|${isDark ? 1 : 0}|${fullscreenNow ? 1 : 0}|${modeNow}|${langNow}`;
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

 if (modeNow === 'orbit') {
 const edgePos = fullscreenNow && padX === 0 ? 0.06 : 0.04;
 const freqMarks = [
 { label: t('60 Гц'), pos: edgePos },
 { label: t('250 Гц'), pos: 0.25 },
 { label: t('1 кГц'), pos: 0.5 },
 { label: t('4 кГц'), pos: 0.75 },
 { label: t('14 кГц'), pos: 1 - edgePos },
 ];
 bctx.fillStyle = labelColor;
 bctx.font = fullscreenNow
 ? '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'
 : '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
 bctx.textAlign = 'center';
 bctx.textBaseline = 'bottom';
 for (const mark of freqMarks) {
 const mx = padX + mark.pos * usableW;
 bctx.fillText(mark.label, mx, height - (fullscreenNow ? 8 : 4));
 }
 } else {
 if (modeNow === 'matrix') {
 bctx.fillStyle = gridColor;
 const gridSteps = fullscreenNow ? 4 : 3;
 for (let g = 0; g <= gridSteps; g++) {
 const gy = padTop + (usableH * g) / gridSteps;
 bctx.fillRect(padX, Math.round(gy), usableW, 1);
 }
 } else {
 // Subtle sky coordinate hairlines for TRON Horizon mode
 bctx.fillStyle = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(24,24,27,0.045)';
 const horizonRatio = fullscreenNow ? 0.58 : 0.56;
 for (const pos of [0.25, 0.5, 0.75]) {
 bctx.fillRect(
 Math.round(padX + usableW * pos),
 padTop,
 1,
 Math.round(usableH * horizonRatio),
 );
 }
 }

 const edgePos = fullscreenNow && padX === 0 ? 0.06 : 0.04;
 const freqMarks = [
 { label: t('60 Гц'), pos: edgePos },
 { label: t('250 Гц'), pos: 0.25 },
 { label: t('1 кГц'), pos: 0.5 },
 { label: t('4 кГц'), pos: 0.75 },
 { label: t('14 кГц'), pos: 1 - edgePos },
 ];
 bctx.fillStyle = labelColor;
 bctx.font = fullscreenNow
 ? '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'
 : '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
 bctx.textAlign = 'center';
 bctx.textBaseline = 'bottom';
 for (const mark of freqMarks) {
 const mx = padX + mark.pos * usableW;
 bctx.fillText(mark.label, mx, height - (fullscreenNow ? 8 : 4));
 }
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
 invalidateBgCache();
 scheduleDraw(true);
 };

 resize();
 const ro = typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;
 ro?.observe(container);
 if(!ro)window.addEventListener('resize',resize);

 const onVisibilityChange = () => {
 if (document.hidden) {
 if (rafId) {
 window.cancelAnimationFrame(rafId);
 rafId = 0;
 }
 } else {
 prevTickAt = 0;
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
 if (
 (st.isPlaying || st.reduceMotion === false) &&
 (st.isPlaying ||
 levelsRef.current.some((v) => v > 0.003) ||
 peaksRef.current.some((v) => v > 0.003))
 ) {
 rafId = window.requestAnimationFrame(drawFrame);
 }
 return;
 }
 const dtSec = prevTickAt > 0 ? Math.min(0.1, Math.max(0.001, (nowMs - prevTickAt) / 1000)) : 0.032;
 prevTickAt = nowMs;
 lastDrawAt = nowMs;

 const { accent, isDark } = themeRef.current;
 const levels = levelsRef.current;
 const peaks = peaksRef.current;
 const targets = targetsRef.current;

 const isExternalFlow =
 st.usingExternalMedia || st.activeSource === 'fm' || st.activeSource === 'bluetooth';

 if (st.isPlaying && !st.reduceMotion) {
 if (!isExternalFlow && st.readSpectrum && st.readSpectrum(freqBins)) {
 sampleLogBands(freqBins, bandCount, targets);
 } else if (isExternalFlow || st.hasTrack) {
 sampleExternalStreamBands(nowMs * 0.001, bandCount, targets, st.activeSource === 'fm');
 } else {
 targets.fill(0);
 }
 } else if (st.isPlaying && st.reduceMotion) {
 for (let i = 0; i < bandCount; i++) {
 targets[i] = 0.24 + 0.16 * Math.sin(i * 0.55);
 levels[i] = targets[i];
 peaks[i] = targets[i] + 0.05;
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
 next > prevPeak ? next : Math.max(0, prevPeak - (st.isPlaying ? 0.014 : 0.03));
 peaks[i] = nextPeak < 0.004 ? 0 : nextPeak;

 if (levels[i] > 0.004 || peaks[i] > 0.004) {
 stillSettling = true;
 }
 }
 }

 const { bass, mid } = computeBandSummary(levels, bandCount);
 if (st.isPlaying && !st.reduceMotion) {
 horizonPhase = (horizonPhase + dtSec * (0.48 + bass * 1.65)) % 1;
 orbitPhaseA = (orbitPhaseA + dtSec * (0.34 + bass * 1.05)) % (Math.PI * 2);
 orbitPhaseB = (orbitPhaseB - dtSec * (0.46 + mid * 1.15)) % (Math.PI * 2);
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
 const isFullBleed = st.isFullscreen && st.panelMode !== 'matrix';
 const padX = isFullBleed ? 0 : 12;
 const padTop = isFullBleed ? 0 : st.isFullscreen ? 14 : 12;
 const padBottom = isFullBleed ? 0 : st.isFullscreen ? 28 : 22;
 const usableW = Math.max(40, width - padX * 2);
 const usableH = Math.max(36, height - padTop - padBottom);
 const idleColor = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(24,24,27,0.12)';

 const bgCanvas = ensurePanelBackground(
 padX,
 padTop,
 usableW,
 usableH,
 st.isFullscreen,
 st.panelMode,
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

 const appendDot = (cx: number, cy: number) => {
 ctx.moveTo(cx + dotR, cy);
 ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
 };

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
 } else if (st.panelMode === 'orbit') {
 // Rainbow Filled Spectrum ('Спектр') with vertical peak-hold stems, floating dots & reflection
 const baseY = padTop + usableH * (st.isFullscreen ? 0.88 : 0.86);
 const bottomY = padTop + usableH;
 const reflH = Math.max(8, bottomY - baseY);
 const maxCurveH = Math.max(24, (baseY - padTop) * 0.86);
 const xs = curveXRef.current;
 const ys = curveYRef.current;
 const eys = echoYRef.current; // stores smoothed normalized curve values [0..1]
 const pys = peakYRef.current; // stores smoothed normalized peak values [0..1]
 const sampleCount = Math.min(xs.length, Math.max(28, bandCount));

 for (let i = 0; i < sampleCount; i++) {
 const u = i / Math.max(1, sampleCount - 1);
 xs[i] = padX + u * usableW;
 const bIdx = Math.min(bandCount - 1, Math.round(u * (bandCount - 1)));
 const bPrev = Math.max(0, bIdx - 1);
 const bNext = Math.min(bandCount - 1, bIdx + 1);
 const rawSmooth =
 (levels[bPrev] ?? 0) * 0.22 +
 (levels[bIdx] ?? 0) * 0.56 +
 (levels[bNext] ?? 0) * 0.22;
 const peakSmooth =
 (peaks[bPrev] ?? 0) * 0.2 +
 (peaks[bIdx] ?? 0) * 0.6 +
 (peaks[bNext] ?? 0) * 0.2;

 let curveNorm: number;
 let peakNorm: number;
 if (st.isPlaying || rawSmooth > 0.02) {
 const slopeLift = (1 - u * 0.32) * 0.06;
 curveNorm = Math.min(0.95, Math.max(0.08, rawSmooth * 0.88 + slopeLift));
 peakNorm = Math.min(1.0, Math.max(curveNorm + 0.04, peakSmooth * 0.94 + slopeLift + 0.05));
 } else {
 // Tasteful low resting contour so the spectrum looks alive even when paused
 const restingWave =
 0.22 +
 0.045 * Math.sin(u * Math.PI * 5.6 + 0.5) +
 0.025 * Math.cos(u * Math.PI * 10.2);
 const trebleTaper = 1 - u * 0.48;
 curveNorm = Math.max(0.08, restingWave * trebleTaper);
 peakNorm = Math.min(0.96, curveNorm + 0.095 + 0.02 * Math.sin(u * Math.PI * 7.0));
 }

 eys[i] = curveNorm;
 pys[i] = peakNorm;
 ys[i] = baseY - curveNorm * maxCurveH;
 }

 // 1. Vertical peak-hold stems + floating dots evenly spaced along the curve
 const stemCount = st.isFullscreen ? 26 : 19;
 const dotR = st.isFullscreen ? 2.5 : 2.0;
 ctx.lineCap = 'round';
 for (let s = 0; s < stemCount; s++) {
 const u = (s + 0.5) / stemCount;
 const fIdx = u * (sampleCount - 1);
 const i0 = Math.floor(fIdx);
 const i1 = Math.min(sampleCount - 1, i0 + 1);
 const frac = fIdx - i0;
 const sx = padX + u * usableW;
 const curveY = ys[i0] + (ys[i1] - ys[i0]) * frac;
 const curveNorm = eys[i0] + (eys[i1] - eys[i0]) * frac;
 const peakNorm = pys[i0] + (pys[i1] - pys[i0]) * frac;

 const stemTopY = Math.max(padTop + 2, baseY - Math.min(1.0, peakNorm + 0.075) * maxCurveH);
 const dotY = Math.max(padTop + 4, baseY - Math.min(0.98, Math.max(curveNorm + 0.03, peakNorm)) * maxCurveH);

 if (stemTopY < curveY - 1) {
 ctx.strokeStyle = sampleSpectrumRgb(u, st.isPlaying ? 0.62 : 0.42, 0.28);
 ctx.lineWidth = st.isFullscreen ? 1.3 : 1.05;
 ctx.beginPath();
 ctx.moveTo(sx, curveY);
 ctx.lineTo(sx, stemTopY);
 ctx.stroke();

 ctx.fillStyle = sampleSpectrumRgb(u, st.isPlaying ? 0.94 : 0.72, 0.52);
 ctx.beginPath();
 ctx.arc(sx, dotY, dotR, 0, Math.PI * 2);
 ctx.fill();
 }
 }

 // 2. Main smooth filled rainbow mountain
 ctx.beginPath();
 ctx.moveTo(xs[0], baseY);
 ctx.lineTo(xs[0], ys[0]);
 for (let i = 0; i < sampleCount - 1; i++) {
 const mx = (xs[i] + xs[i + 1]) * 0.5;
 const my = (ys[i] + ys[i + 1]) * 0.5;
 ctx.quadraticCurveTo(xs[i], ys[i], mx, my);
 }
 ctx.lineTo(xs[sampleCount - 1], ys[sampleCount - 1]);
 ctx.lineTo(xs[sampleCount - 1], baseY);
 ctx.closePath();

 const fillGrad = ctx.createLinearGradient(padX, 0, padX + usableW, 0);
 addSpectrumGradientStops(fillGrad, isDark ? 0.66 : 0.52);
 ctx.fillStyle = fillGrad;
 ctx.globalAlpha = 1;
 ctx.fill();

 // Subtle vertical shading so the bottom settles smoothly toward the baseline
 const shadeGrad = ctx.createLinearGradient(0, padTop, 0, baseY);
 if (isDark) {
 shadeGrad.addColorStop(0, 'rgba(15, 23, 42, 0.0)');
 shadeGrad.addColorStop(1, 'rgba(15, 23, 42, 0.34)');
 } else {
 shadeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
 shadeGrad.addColorStop(1, 'rgba(255, 255, 255, 0.36)');
 }
 ctx.fillStyle = shadeGrad;
 ctx.fill();

 // 3. Mirror reflection band beneath baseline
 ctx.save();
 ctx.beginPath();
 ctx.rect(padX, baseY, usableW, reflH);
 ctx.clip();

 const reflGrad = ctx.createLinearGradient(padX, 0, padX + usableW, 0);
 addSpectrumGradientStops(reflGrad, isDark ? 0.24 : 0.18);
 ctx.fillStyle = reflGrad;
 ctx.fillRect(padX, baseY, usableW, reflH);

 const reflFade = ctx.createLinearGradient(0, baseY, 0, bottomY);
 if (isDark) {
 reflFade.addColorStop(0, 'rgba(15, 23, 42, 0.12)');
 reflFade.addColorStop(1, 'rgba(15, 23, 42, 0.62)');
 } else {
 reflFade.addColorStop(0, 'rgba(255, 255, 255, 0.15)');
 reflFade.addColorStop(1, 'rgba(255, 255, 255, 0.72)');
 }
 ctx.fillStyle = reflFade;
 ctx.fillRect(padX, baseY, usableW, reflH);
 ctx.restore();

 // 4. Glowing bright top crest stroke (soft halo + crisp line)
 const crestGlow = ctx.createLinearGradient(padX, 0, padX + usableW, 0);
 addSpectrumGradientStops(crestGlow, st.isPlaying ? 0.3 : 0.16, 0.18);
 ctx.beginPath();
 traceSmoothCurve(ctx, xs, ys, sampleCount);
 ctx.strokeStyle = crestGlow;
 ctx.lineWidth = st.isFullscreen ? 6 : 4.5;
 ctx.lineCap = 'round';
 ctx.lineJoin = 'round';
 ctx.stroke();

 const crestLine = ctx.createLinearGradient(padX, 0, padX + usableW, 0);
 addSpectrumGradientStops(crestLine, st.isPlaying ? 0.98 : 0.76, 0.32);
 ctx.beginPath();
 traceSmoothCurve(ctx, xs, ys, sampleCount);
 ctx.strokeStyle = crestLine;
 ctx.lineWidth = st.isFullscreen ? 2.5 : 2.0;
 ctx.stroke();

 // 5. Crisp baseline divider
 const baseGrad = ctx.createLinearGradient(padX, 0, padX + usableW, 0);
 addSpectrumGradientStops(baseGrad, isDark ? 0.42 : 0.35, 0.25);
 ctx.beginPath();
 ctx.moveTo(padX, Math.round(baseY) + 0.5);
 ctx.lineTo(padX + usableW, Math.round(baseY) + 0.5);
 ctx.strokeStyle = baseGrad;
 ctx.lineWidth = 1.25;
 ctx.stroke();

 ctx.globalAlpha = 1;
 } else {
 // TRON Cyber Horizon & 3D Light Grid ('horizon' default)
 const horizonY = padTop + usableH * (st.isFullscreen ? 0.58 : 0.56);
 const gridBottom = padTop + usableH;
 const gridH = Math.max(16, gridBottom - horizonY);
 const skyH = Math.max(18, horizonY - padTop);
 const cx = padX + usableW / 2;

 // 1. Cyber Sun / Reactor Semicircle behind horizon ridge
 const sunR = Math.min(usableW * 0.17, skyH * 0.72) * (0.94 + bass * 0.14);
 if (sunR >= 10) {
 ctx.save();
 ctx.beginPath();
 ctx.rect(padX, padTop, usableW, skyH);
 ctx.clip();

 const sunGrad = ctx.createLinearGradient(0, horizonY - sunR, 0, horizonY);
 sunGrad.addColorStop(0, colorWithAlpha(accent, st.isPlaying ? 0.34 + bass * 0.16 : 0.16));
 sunGrad.addColorStop(1, colorWithAlpha(accent, 0.04));
 ctx.fillStyle = sunGrad;
 ctx.beginPath();
 ctx.arc(cx, horizonY, sunR, Math.PI, 0);
 ctx.closePath();
 ctx.fill();

 // Thin cyber sun ring border
 ctx.strokeStyle = colorWithAlpha(accent, st.isPlaying ? 0.42 : 0.2);
 ctx.lineWidth = 1.2;
 ctx.beginPath();
 ctx.arc(cx, horizonY, sunR, Math.PI, 0);
 ctx.stroke();

 // Horizontal TRON scanline cutouts near bottom of sun
 ctx.fillStyle = isDark ? 'rgba(34,37,45,0.65)' : 'rgba(248,250,252,0.75)';
 for (let s = 1; s <= 3; s++) {
 const sy = horizonY - sunR * (s * 0.18);
 ctx.fillRect(cx - sunR - 2, sy, sunR * 2 + 4, s * 0.8 + 0.6);
 }
 ctx.restore();
 }

 // 2. Horizon Atmospheric Bloom
 const horizonGlow = ctx.createRadialGradient(
 cx,
 horizonY,
 4,
 cx,
 horizonY,
 usableW * 0.55,
 );
 horizonGlow.addColorStop(0, colorWithAlpha(accent, st.isPlaying ? 0.2 + bass * 0.18 : 0.08));
 horizonGlow.addColorStop(1, colorWithAlpha(accent, 0));
 ctx.fillStyle = horizonGlow;
 ctx.fillRect(padX, padTop, usableW, usableH);

 // 3. Scrolling 3D Perspective Grid Floor (clipped below horizonY)
 ctx.save();
 ctx.beginPath();
 ctx.rect(padX, horizonY, usableW, gridH);
 ctx.clip();

 const floorGrad = ctx.createLinearGradient(0, horizonY, 0, gridBottom);
 floorGrad.addColorStop(0, colorWithAlpha(accent, isDark ? 0.14 : 0.1));
 floorGrad.addColorStop(1, colorWithAlpha(accent, 0.01));
 ctx.fillStyle = floorGrad;
 ctx.fillRect(padX, horizonY, usableW, gridH);

 // Perspective radial rays
 const vanishY = horizonY - skyH * 0.34;
 const rayCount = st.isFullscreen ? 18 : 14;
 ctx.strokeStyle = colorWithAlpha(accent, isDark ? 0.28 : 0.24);
 ctx.lineWidth = 1;
 ctx.beginPath();
 for (let i = -rayCount / 2; i <= rayCount / 2; i++) {
 const norm = i / (rayCount / 2);
 const bottomX = cx + norm * usableW * 1.18;
 const tH = (horizonY - vanishY) / Math.max(1, gridBottom - vanishY);
 const topX = cx + (bottomX - cx) * tH;
 ctx.moveTo(topX, horizonY);
 ctx.lineTo(bottomX, gridBottom);
 }
 ctx.stroke();

 // Scrolling quadratic depth lines
 const depthRows = st.isFullscreen ? 8 : 6;
 ctx.strokeStyle = colorWithAlpha(accent, isDark ? 0.34 : 0.28);
 ctx.beginPath();
 for (let r = 0; r < depthRows; r++) {
 const z = (r + horizonPhase) / depthRows;
 const y = horizonY + z * z * gridH;
 ctx.moveTo(padX, y);
 ctx.lineTo(padX + usableW, y);
 }
 ctx.stroke();
 ctx.restore();

 // 4. Mirrored Reactive Spectrum Ridge (TRON Cyber Skyline)
 const xs = curveXRef.current;
 const ys = curveYRef.current;
 const eys = echoYRef.current;
 const pys = peakYRef.current;
 const maxRidgeH = skyH * (st.isFullscreen ? 0.8 : 0.88);

 for (let i = 0; i < bandCount; i++) {
 const tNorm = i / Math.max(1, bandCount - 1);
 const val = levels[i] ?? 0;
 const peak = peaks[i] ?? 0;
 const neighbor = levels[Math.min(bandCount - 1, i + 2)] ?? val;
 xs[i] = padX + tNorm * usableW;
 ys[i] = horizonY - Math.max(2, val * maxRidgeH);
 eys[i] = horizonY - Math.max(1.5, (val * 0.56 + neighbor * 0.22) * maxRidgeH);
 pys[i] = horizonY - Math.max(3, peak * maxRidgeH + 3);
 }

 // Back harmonic echo ridge
 ctx.beginPath();
 traceSmoothCurve(ctx, xs, eys, bandCount);
 ctx.strokeStyle = colorWithAlpha(accent, st.isPlaying ? 0.38 : 0.16);
 ctx.lineWidth = 1.1;
 ctx.stroke();

 // Primary ridge filled silhouette
 ctx.beginPath();
 ctx.moveTo(xs[0], horizonY);
 ctx.lineTo(xs[0], ys[0]);
 for (let i = 0; i < bandCount - 1; i++) {
 const midX = (xs[i] + xs[i + 1]) * 0.5;
 const midY = (ys[i] + ys[i + 1]) * 0.5;
 ctx.quadraticCurveTo(xs[i], ys[i], midX, midY);
 }
 ctx.lineTo(xs[bandCount - 1], ys[bandCount - 1]);
 ctx.lineTo(xs[bandCount - 1], horizonY);
 ctx.closePath();

 const ridgeGrad = ctx.createLinearGradient(0, horizonY - maxRidgeH, 0, horizonY);
 ridgeGrad.addColorStop(0, colorWithAlpha(accent, st.isPlaying ? 0.44 : 0.18));
 ridgeGrad.addColorStop(1, colorWithAlpha(accent, 0.04));
 ctx.fillStyle = ridgeGrad;
 ctx.fill();

 // Wet-floor reflection beneath horizonY
 ctx.beginPath();
 ctx.moveTo(xs[0], horizonY);
 for (let i = 0; i < bandCount; i++) {
 const reflY = horizonY + (horizonY - ys[i]) * 0.24;
 if (i === 0) ctx.lineTo(xs[0], reflY);
 else {
 const prevReflY = horizonY + (horizonY - ys[i - 1]) * 0.24;
 ctx.quadraticCurveTo(xs[i - 1], prevReflY, (xs[i - 1] + xs[i]) * 0.5, (prevReflY + reflY) * 0.5);
 }
 }
 ctx.lineTo(xs[bandCount - 1], horizonY);
 ctx.closePath();
 ctx.fillStyle = colorWithAlpha(accent, st.isPlaying ? 0.16 : 0.06);
 ctx.fill();

 // Vertical laser telemetry ribs on active peaks
 ctx.beginPath();
 let hasRibs = false;
 for (let i = 0; i < bandCount; i += 3) {
 if ((levels[i] ?? 0) <= 0.14) continue;
 ctx.moveTo(xs[i], ys[i]);
 ctx.lineTo(xs[i], horizonY);
 hasRibs = true;
 }
 if (hasRibs) {
 ctx.strokeStyle = colorWithAlpha(accent, 0.24);
 ctx.lineWidth = 1;
 ctx.stroke();
 }

 // Primary 2-pass glowing neon crest line
 for (let pass = 0; pass < 2; pass++) {
 ctx.beginPath();
 traceSmoothCurve(ctx, xs, ys, bandCount);
 ctx.strokeStyle = accent;
 ctx.globalAlpha = pass === 0 ? 0.22 : st.isPlaying ? 0.96 : 0.45;
 ctx.lineWidth = pass === 0 ? (st.isFullscreen ? 5 : 4) : st.isFullscreen ? 2.1 : 1.7;
 ctx.stroke();
 }

 // Floating peak tracer line
 ctx.beginPath();
 traceSmoothCurve(ctx, xs, pys, bandCount);
 ctx.strokeStyle = accent;
 ctx.globalAlpha = st.isPlaying ? 0.62 : 0.22;
 ctx.lineWidth = 1;
 ctx.stroke();

 // Crisp Glowing Horizon Baseline
 ctx.beginPath();
 ctx.moveTo(padX, horizonY);
 ctx.lineTo(padX + usableW, horizonY);
 ctx.strokeStyle = accent;
 ctx.globalAlpha = st.isPlaying ? 0.82 : 0.42;
 ctx.lineWidth = 1.4;
 ctx.stroke();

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
 ro?.disconnect();
 if(!ro)window.removeEventListener('resize',resize);
 if (typeof document !== 'undefined') {
 document.removeEventListener('visibilitychange', onVisibilityChange);
 }
 if (rafId) window.cancelAnimationFrame(rafId);
 scheduleDrawRef.current = null;
 invalidateBgCacheRef.current = null;
 };
 }, [variant, bandCount,runtimeHz,runtimeDpr,runtimeForeground]);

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
 <canvas ref={canvasRef} className="w-full h-full block"/>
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
          className={`w-full overflow-hidden rounded-lg hover:bg-white/10 car-transition cursor-pointer block ${className}`}
 >
 <div ref={containerRef} className="w-full h-full">
 <canvas ref={canvasRef} className="w-full h-full block"/>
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
 <canvas ref={canvasRef} className="w-full h-full block"/>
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
 { value: 'horizon', label: t('Горизонт'), icon: <Layers className="w-3.5 h-3.5"/> },
 { value: 'matrix', label: t('Матрица'), icon: <Grip className="w-3.5 h-3.5"/> },
 { value: 'orbit', label: t('Спектр'), icon: <Activity className="w-3.5 h-3.5"/> },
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
        className={`flex-1 min-h-[120px] w-full overflow-hidden relative ${
          isFullscreen
            ? 'rounded-2xl bg-white/85 dark:bg-[#2A2D36]/65'
            : 'rounded-xl bg-zinc-100/80 dark:bg-[#333742]/55'
        } ${
 onCanvasClick
 ? 'cursor-pointer group focus-visible:outline-2 focus-visible:outline-[var(--accent-color)]'
 : ''
 }`}
 >
 <canvas ref={canvasRef} className="w-full h-full block"/>
 {overlayHeader && (
 <div className="pointer-events-none absolute top-4 left-5 sm:top-5 sm:left-6 right-5 sm:right-6 z-10 flex items-start justify-between gap-3">
 {overlayHeader}
 </div>
 )}
 {onCanvasClick && !isFullscreen && (
 <div className="pointer-events-none absolute top-2.5 right-2.5 flex items-center justify-center p-1.5 rounded-lg bg-white/80 dark:bg-[#22252D]/75 text-zinc-600 dark:text-zinc-300 opacity-75 group-hover:opacity-100 car-transition">
 <Maximize2 className="w-3.5 h-3.5"/>
 </div>
 )}
 </div>
 </div>
 );
};
