import { describe, expect, it } from 'vitest';
import { computeAudioDucking } from './audioDucking';

describe('computeAudioDucking', () => {
  const baseSettings = {
    duckingEnabled: true,
    duckingLevelPct: 25,
    duckingOnNav: true,
    duckingOnReverse: true,
  };

  it('leaves volume unchanged when no trigger is active', () => {
    const res = computeAudioDucking(80, baseSettings, {
      navPromptActive: false,
      reverseGear: false,
    });
    expect(res.active).toBe(false);
    expect(res.outputVolume).toBe(80);
    expect(res.factor).toBe(1);
  });

  it('ducks music volume during navigation prompt', () => {
    const res = computeAudioDucking(80, baseSettings, {
      navPromptActive: true,
      reverseGear: false,
    });
    expect(res.active).toBe(true);
    expect(res.reason).toBe('nav');
    expect(res.outputVolume).toBe(20);
  });

  it('prioritizes reverse gear ducking and respects disabled flags', () => {
    const rev = computeAudioDucking(60, baseSettings, {
      navPromptActive: true,
      reverseGear: true,
    });
    expect(rev.reason).toBe('reverse');
    expect(rev.outputVolume).toBe(15);

    const disabled = computeAudioDucking(
      60,
      { ...baseSettings, duckingEnabled: false },
      { navPromptActive: true, reverseGear: true },
    );
    expect(disabled.active).toBe(false);
    expect(disabled.outputVolume).toBe(60);
  });

  it('supports muting music completely when ducking level is 0%', () => {
    const res = computeAudioDucking(
      50,
      { ...baseSettings, duckingLevelPct: 0 },
      { navPromptActive: false, reverseGear: true },
    );
    expect(res.active).toBe(true);
    expect(res.outputVolume).toBe(0);
  });
});
