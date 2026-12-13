let sharedAlertAudioCtx: AudioContext | null = null;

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
      gain.gain.exponentialRampToValueAtTime(0.24, now + t.start + 0.015);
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
  withResumedAlertAudioContext((ctx) => {
    const now = ctx.currentTime;
    const pulses = severity === 'crit' ? [0, 0.19] : [0];
    for (const offset of pulses) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'crit' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(severity === 'crit' ? 880 : 660, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.09, now + offset + 0.015);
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
      gain.gain.exponentialRampToValueAtTime(0.14, now + n.offset + 0.015);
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
      gain.gain.exponentialRampToValueAtTime(0.11, now + n.offset + 0.02);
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
