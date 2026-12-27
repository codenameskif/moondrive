import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ENGINE_WARMUP_TARGET_C,
  computeWarmupBaseTempC,
  computeWarmupPercent,
} from '../utils/driverBriefing';

export type EngineWarmupPhase = 'idle' | 'heating' | 'ready' | 'done';

interface UseEngineWarmupParams {
  obdConnected: boolean;
  startupBriefingDone: boolean;
  coolantTempC: number | null;
  outsideTempC: number | null;
}

export function useEngineWarmup({
  obdConnected,
  startupBriefingDone,
  coolantTempC,
  outsideTempC,
}: UseEngineWarmupParams) {
  const [warmupPhase, setWarmupPhase] = useState<EngineWarmupPhase>('idle');
  const warmupBaseTempRef = useRef<number | null>(null);

  useEffect(() => {
    if (!obdConnected) {
      warmupBaseTempRef.current = null;
      if (warmupPhase !== 'idle') {
        setWarmupPhase('idle');
      }
      return;
    }

    if (!startupBriefingDone || coolantTempC === null || !Number.isFinite(coolantTempC)) {
      return;
    }

    if (warmupPhase === 'idle') {
      if (coolantTempC < ENGINE_WARMUP_TARGET_C) {
        warmupBaseTempRef.current = computeWarmupBaseTempC(coolantTempC, outsideTempC);
        setWarmupPhase('heating');
      } else {
        setWarmupPhase('done');
      }
      return;
    }

    if (warmupPhase === 'heating' && coolantTempC >= ENGINE_WARMUP_TARGET_C) {
      setWarmupPhase('ready');
    }
  }, [obdConnected, startupBriefingDone, warmupPhase, coolantTempC, outsideTempC]);

  useEffect(() => {
    if (warmupPhase !== 'ready') return;
    const timer = window.setTimeout(() => {
      setWarmupPhase('done');
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [warmupPhase]);

  const warmupProgressPct = useMemo(() => {
    if (warmupPhase === 'ready') return 100;
    if (
      warmupPhase !== 'heating' ||
      coolantTempC === null ||
      !Number.isFinite(coolantTempC)
    ) {
      return 0;
    }
    const base = warmupBaseTempRef.current ?? computeWarmupBaseTempC(coolantTempC, outsideTempC);
    return computeWarmupPercent(coolantTempC, base, ENGINE_WARMUP_TARGET_C);
  }, [warmupPhase, coolantTempC, outsideTempC]);

  const handleDismissWarmup = useCallback(() => {
    setWarmupPhase('done');
  }, []);

  const showWarmupWidget =
    startupBriefingDone &&
    (warmupPhase === 'heating' || warmupPhase === 'ready') &&
    coolantTempC !== null &&
    Number.isFinite(coolantTempC);

  return {
    warmupPhase,
    warmupProgressPct,
    showWarmupWidget,
    handleDismissWarmup,
  };
}
