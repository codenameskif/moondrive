import {setNavigationGain} from '../utils/soundAlert'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AudioSettings } from '../types/launcher';
import {
  computeAudioDucking,
  NAV_PROMPT_EVENT_NAME,
  type DuckingReason,
  type DuckingState,
} from '../utils/audioDucking';
import { setSystemSoundVolumePct } from '../utils/soundAlert';

export interface UseAudioDuckingOptions {
  audioSettings: AudioSettings;
  baseEffectiveVolume: number;
  reverseGear: boolean;
}

export interface UseAudioDuckingResult {
  duckingState: DuckingState;
  triggerDuckTest: (reason: Exclude<DuckingReason, null>, durationMs?: number) => void;
  stopDuckTest: () => void;
  testReason: DuckingReason;
}

export function useAudioDucking({
  audioSettings,
  baseEffectiveVolume,
  reverseGear,
}: UseAudioDuckingOptions): UseAudioDuckingResult {
  const [navPromptActive, setNavPromptActive] = useState(false);
  const [testReason, setTestReason] = useState<DuckingReason>(null);
  const navTimerRef = useRef<number | null>(null);
  const testTimerRef = useRef<number | null>(null);

  useEffect(()=>{setNavigationGain(audioSettings.navVolume??75)},[audioSettings.navVolume])
  // Keep global UI/alert sound volume synchronized with the dedicated systemVolume channel
  useEffect(() => {
    setSystemSoundVolumePct(audioSettings.systemVolume ?? 50);
  }, [audioSettings.systemVolume]);

  useEffect(() => {
    const clearNavTimer = () => {
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
        navTimerRef.current = null;
      }
    };

    const onNavPrompt = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean; autoClearMs?: number }>).detail;
      const active = Boolean(detail?.active);
      clearNavTimer();
      setNavPromptActive(active);
      if (active) {
        const ms =
          typeof detail?.autoClearMs === 'number' && Number.isFinite(detail.autoClearMs)
            ? Math.max(400, Math.min(20_000, detail.autoClearMs))
            : 3500;
        navTimerRef.current = window.setTimeout(() => {
          navTimerRef.current = null;
          setNavPromptActive(false);
        }, ms);
      }
    };

    window.addEventListener(NAV_PROMPT_EVENT_NAME, onNavPrompt);
    return () => {
      window.removeEventListener(NAV_PROMPT_EVENT_NAME, onNavPrompt);
      clearNavTimer();
      if (testTimerRef.current !== null) {
        window.clearTimeout(testTimerRef.current);
        testTimerRef.current = null;
      }
    };
  }, []);

  const stopDuckTest = useCallback(() => {
    if (testTimerRef.current !== null) {
      window.clearTimeout(testTimerRef.current);
      testTimerRef.current = null;
    }
    setTestReason(null);
  }, []);

  const triggerDuckTest = useCallback(
    (reason: Exclude<DuckingReason, null>, durationMs = 3000) => {
      if (testTimerRef.current !== null) {
        window.clearTimeout(testTimerRef.current);
        testTimerRef.current = null;
      }
      setTestReason(reason);
      testTimerRef.current = window.setTimeout(() => {
        testTimerRef.current = null;
        setTestReason(null);
      }, durationMs);
    },
    [],
  );

  const duckingState = useMemo(
    () =>
      computeAudioDucking(baseEffectiveVolume, audioSettings, {
        navPromptActive: navPromptActive || testReason === 'nav',
        reverseGear: reverseGear || testReason === 'reverse',
      }),
    [
      audioSettings,
      baseEffectiveVolume,
      navPromptActive,
      reverseGear,
      testReason,
    ],
  );

  return {
    duckingState,
    triggerDuckTest,
    stopDuckTest,
    testReason,
  };
}
