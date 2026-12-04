import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Pause,
  Play,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MediaTrack, TimeFormatMode } from '../types/launcher';

interface DrivingSpeedScreenProps {
  open: boolean;
  isTestMode: boolean;
  now: Date;
  timeFormat: TimeFormatMode;
  showSeconds: boolean;
  speedKmh: number | null;
  speedLimitAlert: boolean;
  speedLimitKmh: number;
  reduceMotion: boolean;
  volume: number;
  isPlaying: boolean;
  currentTrack: MediaTrack | null;
  onToggleMute: () => void;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onExitTest: () => void;
  onUnlock: () => void;
}

const UNLOCK_HOLD_MS = 1500;

function playOverspeedBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // AudioContext blocked or unsupported
  }
}

export const DrivingSpeedScreen: React.FC<DrivingSpeedScreenProps> = ({
  open,
  isTestMode,
  now,
  timeFormat,
  showSeconds,
  speedKmh,
  speedLimitAlert,
  speedLimitKmh,
  reduceMotion,
  volume,
  isPlaying,
  currentTrack,
  onToggleMute,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onExitTest,
  onUnlock,
}) => {
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const unlockedFiredRef = useRef<boolean>(false);
  const lastBeepAtRef = useRef<number>(0);

  const displaySpeed = speedKmh !== null && Number.isFinite(speedKmh) ? Math.max(0, Math.round(speedKmh)) : 0;
  const isOverspeed = open && speedLimitAlert && speedKmh !== null && displaySpeed > speedLimitKmh;
  const isMuted = volume <= 0;

  const timeStr = now.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    ...(showSeconds ? { second: '2-digit' } : {}),
    ...(timeFormat === '12' ? { hour12: true } : timeFormat === '24' ? { hour12: false } : {}),
  });

  // Overspeed periodic audio alert when exceeding configured speedLimitKmh
  useEffect(() => {
    if (!isOverspeed) return;
    const nowMs = Date.now();
    if (nowMs - lastBeepAtRef.current >= 4000) {
      lastBeepAtRef.current = nowMs;
      playOverspeedBeep();
    }
    const id = window.setInterval(() => {
      lastBeepAtRef.current = Date.now();
      playOverspeedBeep();
    }, 4000);
    return () => window.clearInterval(id);
  }, [isOverspeed]);

  const cancelHold = useCallback(() => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdStartRef.current = null;
    unlockedFiredRef.current = false;
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  useEffect(() => {
    if (!open) {
      cancelHold();
    }
  }, [open, cancelHold]);

  useEffect(() => {
    return () => {
      if (holdRafRef.current !== null) {
        window.cancelAnimationFrame(holdRafRef.current);
      }
    };
  }, []);

  const startHold = useCallback(() => {
    if (holdStartRef.current !== null) return;
    holdStartRef.current = performance.now();
    unlockedFiredRef.current = false;
    setIsHolding(true);
    setHoldProgress(0);

    const tick = (ts: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = ts - holdStartRef.current;
      const ratio = Math.min(1, elapsed / UNLOCK_HOLD_MS);
      setHoldProgress(ratio);

      if (ratio >= 1 && !unlockedFiredRef.current) {
        unlockedFiredRef.current = true;
        cancelHold();
        onUnlock();
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(tick);
    };

    holdRafRef.current = window.requestAnimationFrame(tick);
  }, [cancelHold, onUnlock]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Экран режима вождения"
      className="absolute inset-0 z-30 flex flex-col justify-between bg-[#15171D] text-white select-none overflow-hidden"
    >
      {/* Subtle Automotive Ambient Curved Lines */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 720"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
      >
        <path
          d="M -80 180 C 260 40, 520 300, 840 170 C 1060 80, 1210 150, 1360 110"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
        <path
          d="M -60 540 C 240 420, 580 650, 920 480 C 1100 390, 1230 430, 1360 500"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.38"
        />
        <path
          d="M 110 -40 C 30 220, 30 500, 120 760"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.32"
        />
        <path
          d="M 1170 -40 C 1250 220, 1250 500, 1160 760"
          fill="none"
          stroke="var(--accent-color)"
          strokeWidth="1.5"
          strokeOpacity="0.32"
        />
      </svg>

      {/* Subtle radial glow when overspeeding */}
      {isOverspeed && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-red-600/12 ${
            reduceMotion ? '' : 'animate-pulse'
          }`}
        />
      )}

      {/* Top Row: Time on left, Exit test + Hold-to-unlock on right */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-5 sm:px-7 pt-5 sm:pt-6">
        <div className="font-mono-tabular text-xl sm:text-2xl font-bold tracking-tight text-white">
          {timeStr}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {isTestMode && (
            <button
              type="button"
              onClick={onExitTest}
              className="min-h-[48px] px-4 sm:px-5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-sm font-semibold text-white inline-flex items-center gap-2.5 car-transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-4 h-4 text-zinc-300 shrink-0" />
              <span>Завершить тест</span>
            </button>
          )}

          <button
            type="button"
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onPointerCancel={cancelHold}
            onKeyDown={(e) => {
              if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                e.preventDefault();
                startHold();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                cancelHold();
              }
            }}
            title="Удерживайте 1.5 секунды для снятия блокировки"
            aria-label="Снять блок, удерживайте полторы секунды"
            className="relative overflow-hidden min-h-[48px] px-4 sm:px-5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-sm font-semibold text-white inline-flex items-center gap-2.5 car-transition cursor-pointer whitespace-nowrap shrink-0 touch-none"
          >
            {/* Hold fill progress */}
            <span
              aria-hidden="true"
              className="absolute inset-0 origin-left transition-none"
              style={{
                backgroundColor: 'var(--accent-color)',
                opacity: isHolding ? 0.85 : 0,
                transform: `scaleX(${holdProgress})`,
              }}
            />
            <ShieldCheck className="relative z-10 w-4 h-4 text-zinc-200 shrink-0" />
            <span className="relative z-10">
              {isHolding ? `Снять блок (${Math.ceil((1 - holdProgress) * 1.5)} с)` : 'Снять блок'}
            </span>
          </button>
        </div>
      </header>

      {/* Center: Speedometer Readout */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 text-center">
        <div
          className={`font-mono-tabular text-[7.5rem] sm:text-[9.5rem] lg:text-[10.5rem] font-light leading-none tracking-tight car-transition ${
            isOverspeed ? 'text-red-400' : 'text-white'
          }`}
        >
          {displaySpeed}
        </div>
        <div className="mt-3 text-sm sm:text-base font-medium tracking-[0.42em] text-zinc-300 uppercase pl-[0.42em]">
          КМ/Ч
        </div>

        {isOverspeed && (
          <div className="mt-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-red-500/20 border border-red-500/40 text-red-200 text-xs font-semibold">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>Превышение порога {speedLimitKmh} км/ч</span>
          </div>
        )}
      </div>

      {/* Bottom Row: Mute on left, Media Transport centered, Empty right balance */}
      <footer className="relative z-10 flex items-center justify-between gap-4 px-5 sm:px-7 pb-5 sm:pb-6">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Включить звук' : 'Выключить звук'}
          title={isMuted ? 'Включить звук' : 'Выключить звук'}
          className={`w-[54px] h-[54px] rounded-2xl border flex items-center justify-center car-transition cursor-pointer shrink-0 ${
            isMuted
              ? 'bg-red-500/20 border-red-500/40 text-red-300'
              : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-zinc-300'
          }`}
        >
          {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>

        <div className="flex flex-col items-center gap-2">
          {currentTrack && (
            <div className="max-w-[260px] sm:max-w-[360px] text-xs text-zinc-400 truncate">
              {currentTrack.title} · {currentTrack.artist}
            </div>
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onPrevTrack}
              aria-label="Предыдущий трек"
              className="w-[54px] h-[54px] rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.09] text-white flex items-center justify-center car-transition cursor-pointer"
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
              className="w-[68px] h-[54px] rounded-2xl flex items-center justify-center car-transition cursor-pointer shadow-lg"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-contrast)',
              }}
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNextTrack}
              aria-label="Следующий трек"
              className="w-[54px] h-[54px] rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.09] text-white flex items-center justify-center car-transition cursor-pointer"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>
          </div>
        </div>

        {/* Right spacer to keep media transport centered (no Map button) */}
        <div className="w-[54px] shrink-0" aria-hidden="true" />
      </footer>
    </div>
  );
};
