import type { ParkingAlertSound, TouchSoundStyle } from '../types/launcher';
import { emitNavPromptEvent } from './audioDucking';

let sharedAlertAudioCtx: AudioContext | null = null;
let navigationGain=0.75;
export function setNavigationGain(percent:number){
  navigationGain=Number.isFinite(percent)?Math.min(100,Math.max(0,percent))/100:0.75
}
export function getNavigationGain(){return navigationGain}
let systemSoundGainScale = 0.5;

export function setSystemSoundVolumePct(volumePct: number | undefined): void {
  if (typeof volumePct !== 'number' || !Number.isFinite(volumePct)) {
    systemSoundGainScale = 0.5;
    return;
  }
  systemSoundGainScale = Math.min(1, Math.max(0, volumePct / 100));
}

export function getSystemSoundGainScale(): number {
  return systemSoundGainScale;
}

export function getSharedAlertAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAlertAudioCtx || sharedAlertAudioCtx.state === 'closed') {
    sharedAlertAudioCtx = new Ctx();
  }
  return sharedAlertAudioCtx;
}

function withResumedAlertAudioContext(run: (ctx: AudioContext) => void): void {
  const ctx = getSharedAlertAudioContext();
  if (!ctx) return;

  const invoke = () => {
    try {
      run(ctx);
    } catch {
      // Ignore Web Audio autoplay/device errors
    }
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(invoke).catch(() => {});
  } else {
    invoke();
  }
}

export function primeAlertAudio(): void {
  const ctx = getSharedAlertAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export function playSpeedLimitBeep(): void {
  if (navigationGain <= 0) return;
  emitNavPromptEvent(true, 1800);
  withResumedAlertAudioContext((ctx) => {
    const now = ctx.currentTime;
    const tones = [
      { start: 0, dur: 0.11, freq: 920 },
      { start: 0.16, dur: 0.13, freq: 920 },
    ];
    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(t.freq, now + t.start);
      gain.gain.setValueAtTime(0.0001, now + t.start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.24 * navigationGain), now + t.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t.start + t.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.02);
    }
  });
}

export function playObdAlertBeep(severity: 'warn' | 'crit'): void {
  if (systemSoundGainScale <= 0) return;
  withResumedAlertAudioContext((ctx) => {
    const now = ctx.currentTime;
    const pulses = severity === 'crit' ? [0, 0.19] : [0];
    for (const offset of pulses) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'crit' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(severity === 'crit' ? 880 : 660, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0011, 0.09 * systemSoundGainScale), now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    }
  });
}

export function playHazardAlertBeep(): void {
  if (navigationGain <= 0) return;
  emitNavPromptEvent(true, 1800);
  withResumedAlertAudioContext((ctx) => {
    const now = ctx.currentTime;
    const notes = [
      { offset: 0, freq: 1046, dur: 0.085 },
      { offset: 0.11, freq: 784, dur: 0.12 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.offset);
      gain.gain.setValueAtTime(0.001, now + n.offset);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0011, 0.14 * navigationGain), now + n.offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.offset + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now + n.offset);
      osc.stop(now + n.offset + n.dur + 0.02);
    }
  });
}

export function playFatigueReminderBeep(): void {
  if (systemSoundGainScale <= 0) return;
  withResumedAlertAudioContext((ctx) => {
    const now = ctx.currentTime;
    const notes = [
      { offset: 0, freq: 587, dur: 0.14 },
      { offset: 0.18, freq: 784, dur: 0.18 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.offset);
      gain.gain.setValueAtTime(0.001, now + n.offset);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0011, 0.11 * systemSoundGainScale), now + n.offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.offset + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now + n.offset);
      osc.stop(now + n.offset + n.dur + 0.02);
    }
  });
}

export function playParkingTimerAlertSound(
  style: ParkingAlertSound = 'chime',
  forcePreview = false,
): void {
  if (!forcePreview && systemSoundGainScale <= 0) return;
  const gainScale = forcePreview ? Math.max(0.25, systemSoundGainScale) : systemSoundGainScale;
  if (!forcePreview) {
    emitNavPromptEvent(true, 2200);
  }
  withResumedAlertAudioContext((ctx) => {
    const now = ctx.currentTime + 0.01;
    const scheduleNote = (
      offset: number,
      freq: number,
      dur: number,
      peak: number,
      type: OscillatorType = 'sine',
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * gainScale), now + offset + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.03);
    };

    switch (style) {
      case 'bell': {
        scheduleNote(0, 1046.5, 0.55, 0.18, 'sine');
        scheduleNote(0, 2093, 0.35, 0.08, 'sine');
        scheduleNote(0.32, 1046.5, 0.65, 0.18, 'sine');
        scheduleNote(0.32, 2093, 0.4, 0.08, 'sine');
        break;
      }
      case 'radar': {
        scheduleNote(0, 880, 0.14, 0.18, 'triangle');
        scheduleNote(0.2, 880, 0.14, 0.18, 'triangle');
        scheduleNote(0.4, 1174.7, 0.24, 0.2, 'triangle');
        break;
      }
      case 'gentle': {
        scheduleNote(0, 587.3, 0.26, 0.13, 'sine');
        scheduleNote(0.22, 880, 0.34, 0.14, 'sine');
        scheduleNote(0.48, 1174.7, 0.48, 0.12, 'sine');
        break;
      }
      case 'chime':
      default: {
        scheduleNote(0, 523.3, 0.22, 0.16, 'sine');
        scheduleNote(0.14, 659.3, 0.22, 0.16, 'sine');
        scheduleNote(0.28, 784, 0.26, 0.18, 'sine');
        scheduleNote(0.44, 1046.5, 0.46, 0.18, 'sine');
        break;
      }
    }
  });
}

let lastUiClickAt = 0;
const cachedTapBuffers = new Map<string, AudioBuffer>();

function normalizeBuffer(data: Float32Array, targetPeak = 0.85): void {
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const abs = Math.abs(data[i]);
    if (abs > peak) peak = abs;
  }
  if (peak > 0) {
    const norm = targetPeak / peak;
    for (let i = 0; i < data.length; i++) {
      data[i] *= norm;
    }
  }
}

function getUiSoundBuffer(ctx: AudioContext, style: TouchSoundStyle): AudioBuffer {
  const key = `${style}:${ctx.sampleRate}`;
  const cached = cachedTapBuffers.get(key);
  if (cached) return cached;

  const durationSec =
    style === 'click' ? 0.014 : style === 'ios' ? 0.016 : style === 'soft' ? 0.024 : style === 'wood' ? 0.028 : 0.032;
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i++) {
    const t = i / ctx.sampleRate;
    const attack = t < 0.00035 ? Math.sin((t / 0.00035) * (Math.PI / 2)) : 1;
    let sample = 0;

    switch (style) {
      case 'soft': {
        // Gentle muted tap ideal for night driving
        const low = 0.72 * Math.sin(2 * Math.PI * 290 * t) * Math.exp(-t / 0.0055);
        const mid = 0.34 * Math.sin(2 * Math.PI * 660 * t) * Math.exp(-t / 0.003);
        const softAttack = t < 0.0018 ? Math.sin((t / 0.0018) * (Math.PI / 2)) : 1;
        sample = (low + mid) * softAttack;
        break;
      }
      case 'click': {
        // Crisp mechanical micro-switch snap
        const snap = 0.56 * Math.sin(2 * Math.PI * 4200 * t) * Math.exp(-t / 0.0009);
        const mid = 0.52 * Math.sin(2 * Math.PI * 2150 * t) * Math.exp(-t / 0.0015);
        const body = 0.32 * Math.sin(2 * Math.PI * 680 * t) * Math.exp(-t / 0.0024);
        sample = (snap + mid + body) * attack;
        break;
      }
      case 'glass': {
        // Light airy glassy tick / subtle droplet
        const chime = 0.55 * Math.sin(2 * Math.PI * 2080 * t) * Math.exp(-t / 0.0068);
        const overtone = 0.32 * Math.sin(2 * Math.PI * 3120 * t) * Math.exp(-t / 0.004);
        const warm = 0.2 * Math.sin(2 * Math.PI * 1040 * t) * Math.exp(-t / 0.0045);
        const glassAttack = t < 0.0008 ? Math.sin((t / 0.0008) * (Math.PI / 2)) : 1;
        sample = (chime + overtone + warm) * glassAttack;
        break;
      }
      case 'wood': {
        // Warm hollow woodblock / marimba tap
        const fundamental = 0.72 * Math.sin(2 * Math.PI * 620 * t) * Math.exp(-t / 0.0062);
        const harmonic = 0.36 * Math.sin(2 * Math.PI * 1240 * t) * Math.exp(-t / 0.0032);
        const thump = 0.22 * Math.sin(2 * Math.PI * 310 * t) * Math.exp(-t / 0.0045);
        const woodAttack = t < 0.0006 ? Math.sin((t / 0.0006) * (Math.PI / 2)) : 1;
        sample = (fundamental + harmonic + thump) * woodAttack;
        break;
      }
      case 'ios':
      default: {
        // Crisp dry Apple-style "Tock"
        const snap = 0.42 * Math.sin(2 * Math.PI * 3100 * t) * Math.exp(-t / 0.0011);
        const tock = 0.62 * Math.sin(2 * Math.PI * 1140 * t) * Math.exp(-t / 0.0025);
        const thump = 0.34 * Math.sin(2 * Math.PI * 410 * t) * Math.exp(-t / 0.0036);
        sample = (snap + tock + thump) * attack;
        break;
      }
    }

    data[i] = sample;
  }

  normalizeBuffer(data, 0.85);
  cachedTapBuffers.set(key, buffer);
  return buffer;
}

const UI_SOUND_CONFIG: Record<TouchSoundStyle, { gain: number; cutoffHz: number }> = {
  ios: { gain: 0.48, cutoffHz: 4800 },
  soft: { gain: 0.38, cutoffHz: 2200 },
  click: { gain: 0.44, cutoffHz: 6200 },
  glass: { gain: 0.3, cutoffHz: 5600 },
  wood: { gain: 0.44, cutoffHz: 3400 },
};

export function playUiClickSound(style: TouchSoundStyle = 'ios', forcePreview = false): void {
  if (!forcePreview && systemSoundGainScale <= 0) return;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!forcePreview && nowMs - lastUiClickAt < 35) return;
  lastUiClickAt = nowMs;

  const cfg = UI_SOUND_CONFIG[style] ?? UI_SOUND_CONFIG.ios;
  const gainScale = forcePreview ? Math.max(0.15, systemSoundGainScale) : systemSoundGainScale;

  withResumedAlertAudioContext((ctx) => {
    const now = ctx.currentTime + 0.002;
    const src = ctx.createBufferSource();
    src.buffer = getUiSoundBuffer(ctx, style);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(cfg.cutoffHz, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(cfg.gain * gainScale, now);

    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);

    src.onended = () => {
      src.disconnect();
      lowpass.disconnect();
      gain.disconnect();
    };
    src.start(now);
  });
}


// One cooldown per road hazard across the HUD, mini-map and system Road Assist.
const lastRoadHazardAt = new Map<string,number>();
export function playRoadHazardOnce(id:string,cooldownMs=90_000): boolean {
  if (navigationGain<=0) return false;
  const now=Date.now();
  if(now-(lastRoadHazardAt.get(id)??-Infinity)<cooldownMs)return false;
  lastRoadHazardAt.set(id,now);
  if(lastRoadHazardAt.size>100)lastRoadHazardAt.delete(lastRoadHazardAt.keys().next().value!);
  playHazardAlertBeep();
  return true;
}
