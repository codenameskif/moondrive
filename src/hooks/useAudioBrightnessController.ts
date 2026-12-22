import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { AudioSettings, LauncherSettings, ThemeSettings } from '../types/launcher';
import type { HardwareActionFeedback, NativeHardwareEventPayload } from '../types/nativeBridge';
import { t } from '../utils/i18n';
import { getNativeBridge, parseBridgeOperationResult } from '../utils/nativeBridge';
import { computeEffectiveBrightness } from './useAutoNightMode';

export interface UseAudioBrightnessControllerOptions {
  audioSettings: AudioSettings;
  themeSettings: ThemeSettings;
  effectiveVolume: number;
  speedVolumeBoost: number;
  now: Date;
  currentLux: number | null;
  headlightsOn: boolean | null;
  darkByLux: boolean | null;
  updateProfile: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  setHardwareFeedback: (fb: HardwareActionFeedback | null) => void;
  nativeHwReadyRef: { current: boolean };
  lastNativeVolumeRef: { current: number | null };
  lastNativeBrightnessRef: { current: number | null };
  lastVolumeUiEditAtRef: { current: number };
  lastBrightnessUiEditAtRef: { current: number };
  lastDispatchedNativeVolumeRef: { current: number | null };
  lastSpeedVolumePushRef: { current: { vol: number; at: number } | null };
  autoBrightnessActiveRef: { current: boolean };
  speedVolumeOffsetRef: { current: number };
}

export function useAudioBrightnessController({
  audioSettings,
  themeSettings,
  effectiveVolume,
  speedVolumeBoost,
  now,
  currentLux,
  headlightsOn,
  darkByLux,
  updateProfile,
  setHardwareFeedback,
  nativeHwReadyRef,
  lastNativeVolumeRef,
  lastNativeBrightnessRef,
  lastVolumeUiEditAtRef,
  lastBrightnessUiEditAtRef,
  lastDispatchedNativeVolumeRef,
  lastSpeedVolumePushRef,
  autoBrightnessActiveRef,
  speedVolumeOffsetRef,
}: UseAudioBrightnessControllerOptions) {
  const lastNonZeroVolumeRef = useRef<number>(40);
  const lastVolumeSyncSentAtRef = useRef<number>(0);
  const prevBaseVolumeRef = useRef<number | null>(null);
  const lastBrightnessSyncSentAtRef = useRef<number>(0);
  const pendingVolumeRef = useRef<{ vol: number; fromUserEdit: boolean } | null>(null);
  const pendingBrightnessRef = useRef<number | null>(null);
  const volumeThrottleTimerRef = useRef<number | null>(null);
  const brightnessThrottleTimerRef = useRef<number | null>(null);

  const effectiveBrightness = useMemo(
    () =>
      computeEffectiveBrightness(
        audioSettings.brightness,
        themeSettings,
        now,
        currentLux,
        headlightsOn,
        darkByLux,
      ).brightness,
    [audioSettings.brightness, themeSettings, now, currentLux, headlightsOn, darkByLux],
  );

  autoBrightnessActiveRef.current = themeSettings.autoBrightness;
  speedVolumeOffsetRef.current = speedVolumeBoost;

  // Cleanup pending throttle timers on unmount
  useEffect(() => {
    return () => {
      if (volumeThrottleTimerRef.current !== null) {
        window.clearTimeout(volumeThrottleTimerRef.current);
      }
      if (brightnessThrottleTimerRef.current !== null) {
        window.clearTimeout(brightnessThrottleTimerRef.current);
      }
    };
  }, []);

  // Track last non-zero volume and sync effective volume (including smooth SpeedVolume boost) to Android Native Bridge
  useEffect(() => {
    const baseVol = audioSettings.volume;
    const baseChanged = prevBaseVolumeRef.current !== null && prevBaseVolumeRef.current !== baseVol;
    prevBaseVolumeRef.current = baseVol;

    if (baseVol > 0) {
      lastNonZeroVolumeRef.current = baseVol;
    }
    if (!nativeHwReadyRef.current) return;
    const targetVolume = effectiveVolume;
    const skippedNativeVol = lastNativeVolumeRef.current;
    lastNativeVolumeRef.current = null;
    if (skippedNativeVol === targetVolume) {
      lastDispatchedNativeVolumeRef.current = targetVolume;
      return;
    }
    if (!baseChanged && lastDispatchedNativeVolumeRef.current === targetVolume) {
      return;
    }
    const nowMs = Date.now();
    if (baseChanged) {
      lastVolumeUiEditAtRef.current = nowMs;
    }
    pendingVolumeRef.current = { vol: targetVolume, fromUserEdit: baseChanged };

    const sendVolume = (val: number, fromUserEdit: boolean) => {
      const sentAt = Date.now();
      lastVolumeSyncSentAtRef.current = sentAt;
      lastDispatchedNativeVolumeRef.current = val;
      if (fromUserEdit) {
        lastVolumeUiEditAtRef.current = sentAt;
      }
      const raw = getNativeBridge()?.setVolume?.(val);
      let actualVol = val;
      if (raw !== undefined) {
        const res = parseBridgeOperationResult(raw);
        if (typeof res.volume === 'number' && Number.isFinite(res.volume)) {
          actualVol = Math.min(100, Math.max(0, Math.round(res.volume)));
        }
        if (res.status !== 'success') {
          setHardwareFeedback({
            outcome: res.status,
            module: 'volume',
            message: res.reason || t('Не удалось изменить громкость ОС'),
          });
        }
      }
      if (!fromUserEdit) {
        lastSpeedVolumePushRef.current = { vol: actualVol, at: Date.now() };
      }
    };

    const elapsed = nowMs - lastVolumeSyncSentAtRef.current;
    if (elapsed >= 50) {
      if (volumeThrottleTimerRef.current !== null) {
        window.clearTimeout(volumeThrottleTimerRef.current);
        volumeThrottleTimerRef.current = null;
      }
      pendingVolumeRef.current = null;
      sendVolume(targetVolume, baseChanged);
    } else if (volumeThrottleTimerRef.current === null) {
      volumeThrottleTimerRef.current = window.setTimeout(() => {
        volumeThrottleTimerRef.current = null;
        const pending = pendingVolumeRef.current;
        pendingVolumeRef.current = null;
        if (pending !== null) {
          sendVolume(pending.vol, pending.fromUserEdit);
        }
      }, 50 - elapsed);
    }
  }, [
    audioSettings.volume,
    effectiveVolume,
    lastDispatchedNativeVolumeRef,
    lastNativeVolumeRef,
    lastSpeedVolumePushRef,
    lastVolumeUiEditAtRef,
    nativeHwReadyRef,
    setHardwareFeedback,
  ]);

  useEffect(() => {
    if (!nativeHwReadyRef.current) return;
    const targetBrightness = effectiveBrightness;
    const skippedNativeBri = lastNativeBrightnessRef.current;
    lastNativeBrightnessRef.current = null;
    if (skippedNativeBri === targetBrightness) {
      return;
    }
    const nowMs = Date.now();
    lastBrightnessUiEditAtRef.current = nowMs;
    pendingBrightnessRef.current = targetBrightness;

    const sendBrightness = (val: number) => {
      lastBrightnessSyncSentAtRef.current = Date.now();
      lastBrightnessUiEditAtRef.current = lastBrightnessSyncSentAtRef.current;
      const raw = getNativeBridge()?.setBrightness?.(val);
      if (raw !== undefined) {
        const res = parseBridgeOperationResult(raw);
        if (res.status !== 'success') {
          setHardwareFeedback({
            outcome: res.status,
            module: 'brightness',
            message: res.reason || t('Не удалось изменить яркость экрана'),
          });
        }
      }
    };

    const elapsed = nowMs - lastBrightnessSyncSentAtRef.current;
    if (elapsed >= 50) {
      if (brightnessThrottleTimerRef.current !== null) {
        window.clearTimeout(brightnessThrottleTimerRef.current);
        brightnessThrottleTimerRef.current = null;
      }
      pendingBrightnessRef.current = null;
      sendBrightness(targetBrightness);
    } else if (brightnessThrottleTimerRef.current === null) {
      brightnessThrottleTimerRef.current = window.setTimeout(() => {
        brightnessThrottleTimerRef.current = null;
        const pending = pendingBrightnessRef.current;
        pendingBrightnessRef.current = null;
        if (pending !== null) {
          sendBrightness(pending);
        }
      }, 50 - elapsed);
    }
  }, [
    effectiveBrightness,
    lastBrightnessUiEditAtRef,
    lastNativeBrightnessRef,
    nativeHwReadyRef,
    setHardwareFeedback,
  ]);

  const handleVolumeDelta = useCallback(
    (delta: number) => {
      updateProfile((p) => ({
        ...p,
        audioSettings: {
          ...p.audioSettings,
          volume: Math.min(100, Math.max(0, p.audioSettings.volume + delta)),
        },
      }));
    },
    [updateProfile],
  );

  const handleBrightnessDelta = useCallback(
    (delta: number) => {
      updateProfile((p) => ({
        ...p,
        audioSettings: {
          ...p.audioSettings,
          brightness: Math.min(100, Math.max(5, p.audioSettings.brightness + delta)),
        },
      }));
    },
    [updateProfile],
  );

  const handleToggleMute = useCallback(() => {
    const current = audioSettings.volume;
    const nextMuted = current > 0;
    const nextVolume = nextMuted ? 0 : Math.max(10, lastNonZeroVolumeRef.current || 40);

    const bridge = getNativeBridge();
    if (typeof bridge?.setMuted === 'function') {
      lastVolumeUiEditAtRef.current = Date.now();
      if (nextMuted) {
        lastNativeVolumeRef.current = 0;
      }
      const raw = bridge.setMuted(nextMuted);
      const res = parseBridgeOperationResult(raw);
      if (res.status !== 'success') {
        setHardwareFeedback({
          outcome: res.status,
          module: 'volume',
          message: res.reason || t('Не удалось отключить звук устройства'),
        });
      }
    }

    updateProfile((p) => ({
      ...p,
      audioSettings: {
        ...p.audioSettings,
        volume: nextVolume,
      },
    }));
  }, [
    audioSettings.volume,
    lastNativeVolumeRef,
    lastVolumeUiEditAtRef,
    setHardwareFeedback,
    updateProfile,
  ]);

  const handleAudioChange = useCallback(
    (patch: Partial<AudioSettings>) =>
      updateProfile((p) => ({
        ...p,
        audioSettings: { ...p.audioSettings, ...patch },
      })),
    [updateProfile],
  );

  const brightnessOverlayOpacity = Math.max(
    0,
    Math.min(0.75, (100 - effectiveBrightness) / 115),
  );

  return {
    effectiveBrightness,
    brightnessOverlayOpacity,
    handleVolumeDelta,
    handleBrightnessDelta,
    handleToggleMute,
    handleAudioChange,
  };
}

export function resolveIncomingAudioSync(
  detail: NativeHardwareEventPayload,
  refs: {
    lastVolumeUiEditAtRef: { current: number };
    lastBrightnessUiEditAtRef: { current: number };
    lastSpeedVolumePushRef: { current: { vol: number; at: number } | null };
    autoBrightnessActiveRef: { current: boolean };
    speedVolumeOffsetRef: { current: number };
    lastNativeVolumeRef: { current: number | null };
    lastDispatchedNativeVolumeRef: { current: number | null };
    lastNativeBrightnessRef: { current: number | null };
  },
): { syncedVolume: number | null; syncedBrightness: number | null } {
  const nowMs = Date.now();
  const rawHardwareVolCandidate =
    (typeof detail.volume === 'number' || typeof detail.isMuted === 'boolean') &&
    nowMs - refs.lastVolumeUiEditAtRef.current >= 1800
      ? detail.isMuted === true
        ? 0
        : typeof detail.volume === 'number'
          ? Math.min(100, Math.max(0, detail.volume))
          : null
      : null;
  const speedPush = refs.lastSpeedVolumePushRef.current;
  const isSpeedVolumeEcho =
    speedPush !== null &&
    nowMs - speedPush.at < 900 &&
    rawHardwareVolCandidate !== null &&
    Math.abs(rawHardwareVolCandidate - speedPush.vol) <= 2;
  const rawHardwareVol = isSpeedVolumeEcho ? null : rawHardwareVolCandidate;
  const allowBrightnessSync =
    !refs.autoBrightnessActiveRef.current &&
    typeof detail.brightness === 'number' &&
    nowMs - refs.lastBrightnessUiEditAtRef.current >= 1800;

  const syncedVolume =
    rawHardwareVol !== null
      ? rawHardwareVol === 0
        ? 0
        : Math.min(100, Math.max(1, rawHardwareVol - refs.speedVolumeOffsetRef.current))
      : null;
  const syncedBrightness = allowBrightnessSync
    ? Math.min(100, Math.max(5, detail.brightness!))
    : null;

  if (rawHardwareVol !== null) {
    refs.lastNativeVolumeRef.current = rawHardwareVol;
    refs.lastDispatchedNativeVolumeRef.current = rawHardwareVol;
  }
  if (syncedBrightness !== null) {
    refs.lastNativeBrightnessRef.current = syncedBrightness;
  }

  return { syncedVolume, syncedBrightness };
}
