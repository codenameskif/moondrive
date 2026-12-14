import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  EcoScoreSummary,
  FatigueStatus,
  SafetySettings,
} from '../types/launcher';
import {
  createInitialEcoState,
  createInitialFatigueState,
  evaluateFatigueStatus,
  FATIGUE_APP_GAP_RESET_MS,
  resetFatigueTracker,
  snoozeFatigueTracker,
  summarizeEcoScore,
  updateEcoTracker,
  updateFatigueTracker,
  type EcoTrackerState,
  type FatigueTrackerState,
} from '../utils/longTripAssistant';
import { useLang } from '../utils/i18n';
import { playFatigueReminderBeep } from '../utils/soundAlert';

const LONG_TRIP_STORAGE_KEY = 'moondrive_long_trip_v1';

interface PersistedLongTripState {
  savedAtMs: number;
  eco?: Partial<EcoTrackerState>;
  fatigue?: Partial<FatigueTrackerState>;
}

function loadPersistedLongTrip(): {
  eco: EcoTrackerState;
  fatigue: FatigueTrackerState;
} {
  const nowMs = Date.now();
  const baseEco = createInitialEcoState();
  const baseFatigue = createInitialFatigueState();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { eco: baseEco, fatigue: baseFatigue };
    }
    const raw = window.localStorage.getItem(LONG_TRIP_STORAGE_KEY);
    if (!raw) return { eco: baseEco, fatigue: baseFatigue };
    const parsed = JSON.parse(raw) as PersistedLongTripState;
    if (!parsed || typeof parsed.savedAtMs !== 'number') {
      return { eco: baseEco, fatigue: baseFatigue };
    }
    if (nowMs - parsed.savedAtMs >= FATIGUE_APP_GAP_RESET_MS) {
      return { eco: baseEco, fatigue: baseFatigue };
    }
    const eco: EcoTrackerState = {
      ...baseEco,
      ...(parsed.eco ?? {}),
      currentAccelMs2: null,
      lastSampleAtMs: null,
      lastSpeedKmh: null,
    };
    const fatigue: FatigueTrackerState = {
      ...baseFatigue,
      ...(parsed.fatigue ?? {}),
      lastTickAtMs: parsed.savedAtMs,
    };
    return { eco, fatigue };
  } catch {
    return { eco: baseEco, fatigue: baseFatigue };
  }
}

export interface UseLongTripAssistantOptions {
  speedKmh: number | null;
  rpm: number | null;
  hasObd: boolean;
  speedLimitKmh: number | null;
  safetySettings?: SafetySettings;
  isDarkTheme: boolean;
  soundEnabled?: boolean;
}

export interface UseLongTripAssistantResult {
  ecoSummary: EcoScoreSummary;
  fatigueStatus: FatigueStatus;
  markRested: () => void;
  snoozeFatigue: () => void;
  resetEcoSession: () => void;
}

export function useLongTripAssistant({
  speedKmh,
  rpm,
  hasObd,
  speedLimitKmh,
  safetySettings,
  isDarkTheme,
  soundEnabled = true,
}: UseLongTripAssistantOptions): UseLongTripAssistantResult {
  const initialRef = useRef<{ eco: EcoTrackerState; fatigue: FatigueTrackerState } | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadPersistedLongTrip();
  }

  const lang = useLang();
  const [ecoState, setEcoState] = useState<EcoTrackerState>(() => initialRef.current!.eco);
  const [fatigueState, setFatigueState] = useState<FatigueTrackerState>(
    () => initialRef.current!.fatigue,
  );
  const [tickNowMs, setTickNowMs] = useState<number>(() => Date.now());
  const prevDueRef = useRef<boolean>(false);

  const liveInputRef = useRef({
    speedKmh,
    rpm,
    hasObd,
    speedLimitKmh,
    rpmWarn: safetySettings?.obdThresholds.rpm.warn,
    speedToleranceKmh: safetySettings?.osmSpeedToleranceKmh,
    ecoEnabled: safetySettings?.ecoScoreEnabled ?? true,
    fatigueEnabled: safetySettings?.fatigueAlertEnabled ?? true,
  });
  liveInputRef.current = {
    speedKmh,
    rpm,
    hasObd,
    speedLimitKmh,
    rpmWarn: safetySettings?.obdThresholds.rpm.warn,
    speedToleranceKmh: safetySettings?.osmSpeedToleranceKmh,
    ecoEnabled: safetySettings?.ecoScoreEnabled ?? true,
    fatigueEnabled: safetySettings?.fatigueAlertEnabled ?? true,
  };

  // Sample Eco-score smoothly whenever speed/RPM changes (throttled to >= 900ms)
  useEffect(() => {
    if (!(safetySettings?.ecoScoreEnabled ?? true)) return;
    const nowMs = Date.now();
    setEcoState((prev) => {
      if (prev.lastSampleAtMs !== null && nowMs - prev.lastSampleAtMs < 900) {
        return prev;
      }
      return updateEcoTracker(prev, {
        nowMs,
        speedKmh,
        rpm,
        hasObd,
        speedLimitKmh,
        rpmWarn: safetySettings?.obdThresholds.rpm.warn,
        speedToleranceKmh: safetySettings?.osmSpeedToleranceKmh,
      });
    });
  }, [
    speedKmh,
    rpm,
    hasObd,
    speedLimitKmh,
    safetySettings?.ecoScoreEnabled,
    safetySettings?.obdThresholds.rpm.warn,
    safetySettings?.osmSpeedToleranceKmh,
  ]);

  // Periodic 10s heartbeat for continuous fatigue timer & steady Eco sampling
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      const snap = liveInputRef.current;
      setTickNowMs(nowMs);
      if (snap.fatigueEnabled) {
        setFatigueState((prev) =>
          updateFatigueTracker(prev, { nowMs, speedKmh: snap.speedKmh }),
        );
      }
      if (snap.ecoEnabled && snap.speedKmh !== null && snap.speedKmh >= 3) {
        setEcoState((prev) =>
          updateEcoTracker(prev, {
            nowMs,
            speedKmh: snap.speedKmh,
            rpm: snap.rpm,
            hasObd: snap.hasObd,
            speedLimitKmh: snap.speedLimitKmh,
            rpmWarn: snap.rpmWarn,
            speedToleranceKmh: snap.speedToleranceKmh,
          }),
        );
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, []);

  // Persist snapshot occasionally
  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const payload: PersistedLongTripState = {
        savedAtMs: Date.now(),
        eco: ecoState,
        fatigue: fatigueState,
      };
      window.localStorage.setItem(LONG_TRIP_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [ecoState, fatigueState]);

  const ecoSummary = useMemo(() => {
    void lang;
    return summarizeEcoScore(ecoState);
  }, [ecoState, lang]);
  const fatigueStatus = useMemo(
    () => evaluateFatigueStatus(fatigueState, safetySettings, isDarkTheme, tickNowMs),
    [fatigueState, safetySettings, isDarkTheme, tickNowMs],
  );

  // Play soft reminder chime once when fatigue break becomes due
  useEffect(() => {
    if (fatigueStatus.due && !prevDueRef.current && soundEnabled) {
      playFatigueReminderBeep();
    }
    prevDueRef.current = fatigueStatus.due;
  }, [fatigueStatus.due, soundEnabled]);

  const markRested = useCallback(() => {
    const nowMs = Date.now();
    setTickNowMs(nowMs);
    setFatigueState(resetFatigueTracker(nowMs));
  }, []);

  const snoozeFatigue = useCallback(() => {
    const nowMs = Date.now();
    setTickNowMs(nowMs);
    setFatigueState((prev) => snoozeFatigueTracker(prev, nowMs));
  }, []);

  const resetEcoSession = useCallback(() => {
    setEcoState(createInitialEcoState());
  }, []);

  return {
    ecoSummary,
    fatigueStatus,
    markRested,
    snoozeFatigue,
    resetEcoSession,
  };
}
