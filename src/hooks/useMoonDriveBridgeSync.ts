import { useCallback, useEffect, useRef, useState } from 'react';
import type { HardwareModules, LauncherSettings } from '../types/launcher';
import type {
  HardwareActionFeedback,
  HardwareActionOutcome,
  HeadUnitPlatformSnapshot,
  InstalledAndroidApp,
  NativeHardwareActionResult,
  NativeHardwareEventPayload,
  NativeLauncherEventPayload,
  NativeMcuEventPayload,
  NativeSystemSettingsSection,
  SystemCapabilities,
  SystemEventLogEntry,
} from '../types/nativeBridge';
import { t } from '../utils/i18n';
import { normalizeInstalledApps } from '../utils/appDirectory';
import {
  getNativeBridge,
  parseBridgeOperationResult,
  parseBridgePayload,
  subscribeNativeEvent,
} from '../utils/nativeBridge';
import { resolveIncomingAudioSync } from './useAudioBrightnessController';

export interface UseMoonDriveBridgeSyncOptions {
  profile: LauncherSettings;
  updateProfile: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  capabilities: SystemCapabilities;
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  effectiveVolume: number;
  effectiveBrightness?: number;
  pauseForSleep: () => void;
  resumeAfterWake: () => void;
  setObdAutoReconnectEnabled: (enabled: boolean) => void;
  setTpmsAutoReconnectEnabled: (enabled: boolean) => void;
  syncAnrTelemetryConfig: (endpointUrl: string, autoUpload: boolean) => void;
  appendSystemEvent: (entry: Omit<SystemEventLogEntry, 'id' | 'timestamp'>) => void;
  onHomePressed: () => void;
}

export function useMoonDriveBridgeSync({
  profile,
  updateProfile,
  capabilities,
  headUnitPlatform,
  effectiveVolume,
  effectiveBrightness,
  pauseForSleep,
  resumeAfterWake,
  setObdAutoReconnectEnabled,
  setTpmsAutoReconnectEnabled,
  syncAnrTelemetryConfig,
  appendSystemEvent,
  onHomePressed,
}: UseMoonDriveBridgeSyncOptions) {
  const [hardwareFeedback, setHardwareFeedback] = useState<HardwareActionFeedback | null>(null);
  // Avoid package-manager/icon enumeration on the initial React render.
  const [androidApps, setAndroidApps] = useState<InstalledAndroidApp[]>([]);


  const prevMcuSleepStateRef = useRef<string | null>(null);
  const nativeHwReadyRef = useRef<boolean>(!Boolean(getNativeBridge()));
  const lastNativeVolumeRef = useRef<number | null>(null);
  const lastNativeBrightnessRef = useRef<number | null>(null);
  const lastVolumeUiEditAtRef = useRef<number>(0);
  const lastBrightnessUiEditAtRef = useRef<number>(0);
  const lastDispatchedNativeVolumeRef = useRef<number | null>(null);
  const lastSpeedVolumePushRef = useRef<{ vol: number; at: number } | null>(null);
  const autoBrightnessActiveRef = useRef<boolean>(profile.themeSettings.autoBrightness);
  const speedVolumeOffsetRef = useRef<number>(0);

  const latestEffectiveVolumeRef = useRef<number>(effectiveVolume);
  latestEffectiveVolumeRef.current = effectiveVolume;
  const latestEffectiveBrightnessRef = useRef<number>(
    effectiveBrightness ?? profile.audioSettings.brightness,
  );
  if (effectiveBrightness !== undefined) {
    latestEffectiveBrightnessRef.current = effectiveBrightness;
  }

  const autoPauseOnSleep = profile.mediaSettings.autoPauseOnSleep !== false;
  const autoResumeOnWake = profile.mediaSettings.autoResumeOnWake === true;
  const mediaSleepPolicyRef = useRef({ autoPauseOnSleep, autoResumeOnWake });
  mediaSleepPolicyRef.current = { autoPauseOnSleep, autoResumeOnWake };
  const pauseForSleepRef = useRef(pauseForSleep);
  pauseForSleepRef.current = pauseForSleep;
  const resumeAfterWakeRef = useRef(resumeAfterWake);
  resumeAfterWakeRef.current = resumeAfterWake;
  const onHomePressedRef = useRef(onHomePressed);
  onHomePressedRef.current = onHomePressed;

  useEffect(() => {
    if (!hardwareFeedback) return;
    const timer = window.setTimeout(() => setHardwareFeedback(null), 4500);
    return () => window.clearTimeout(timer);
  }, [hardwareFeedback]);

  // Sync MCU sleep/wake media pause-resume policy to Android native bridge
  useEffect(() => {
    getNativeBridge()?.setMcuMediaPolicy?.(autoPauseOnSleep, autoResumeOnWake);
  }, [autoPauseOnSleep, autoResumeOnWake]);

  // Sync OBD-II and BLE TPMS auto-reconnect policies
  const obdAutoReconnect = profile.systemSettings.obdAutoReconnect !== false;
  const tpmsAutoReconnect = profile.systemSettings.tpmsAutoReconnect !== false;
  useEffect(() => {
    setObdAutoReconnectEnabled(obdAutoReconnect);
  }, [obdAutoReconnect, setObdAutoReconnectEnabled]);

  useEffect(() => {
    setTpmsAutoReconnectEnabled(tpmsAutoReconnect);
  }, [tpmsAutoReconnect, setTpmsAutoReconnectEnabled]);

  // React to MCU sleep/wake broadcasts for web/local audio engine pause & resume
  useEffect(() => {
    if (headUnitPlatform?.sleepState && prevMcuSleepStateRef.current === null) {
      prevMcuSleepStateRef.current = headUnitPlatform.sleepState;
    }
    const onMcuEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeMcuEventPayload | undefined>).detail;
      const nextSleep = detail?.sleepState;
      if (!nextSleep) return;
      const prevSleep = prevMcuSleepStateRef.current;
      prevMcuSleepStateRef.current = nextSleep;
      const isSleeping = nextSleep === 'sleeping' || nextSleep === 'shutting_down';
      const wasSleeping = prevSleep === 'sleeping' || prevSleep === 'shutting_down';
      if (isSleeping && !wasSleeping && mediaSleepPolicyRef.current.autoPauseOnSleep) {
        pauseForSleepRef.current();
      } else if (nextSleep === 'awake' && wasSleeping && mediaSleepPolicyRef.current.autoResumeOnWake) {
        resumeAfterWakeRef.current();
      }
    };
    return subscribeNativeEvent('mcu', onMcuEvent);
  }, [headUnitPlatform?.sleepState]);

  const refreshAndroidApps = useCallback(() => {
    try {
      const bridge=getNativeBridge();
      if(bridge?.requestInstalledAppsRefresh?.())return;
      const list = parseBridgePayload(bridge?.getInstalledApps?.());
      if (Array.isArray(list)) setAndroidApps(normalizeInstalledApps(list));
    } catch { /* Keep the last valid catalogue if an OEM bridge is temporarily unavailable. */ }
  }, []);

  // Keep installed Android apps synchronized across Dock and AppsView
  useEffect(() => {
    const onAppsEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ apps?: InstalledAndroidApp[] } | InstalledAndroidApp[]>).detail;
      const list = Array.isArray(detail) ? detail : detail?.apps;
      if (Array.isArray(list)) {
        setAndroidApps(normalizeInstalledApps(list));
      }
    };
    const unsubscribe=subscribeNativeEvent('apps', onAppsEvent);
    // New core delivers a background snapshot once UI is ready. Older bridges get a delayed request.
    const timer=window.setTimeout(refreshAndroidApps,2500);
    return ()=>{window.clearTimeout(timer);unsubscribe();};
  }, [refreshAndroidApps]);

  // Keep native ANR telemetry endpoint & auto-upload config synchronized
  useEffect(() => {
    const endpoint = (profile.systemSettings.anrTelemetryEndpoint ?? '').trim();
    const autoUpload = Boolean(profile.systemSettings.anrAutoUpload);
    if (!endpoint) {
      syncAnrTelemetryConfig('', false);
      return;
    }
    try {
      const parsed = new URL(endpoint);
      if (parsed.protocol === 'https:') {
        syncAnrTelemetryConfig(endpoint, autoUpload);
      }
    } catch {
      // ignore partial/invalid input until valid HTTPS URL
    }
  }, [
    profile.systemSettings.anrTelemetryEndpoint,
    profile.systemSettings.anrAutoUpload,
    syncAnrTelemetryConfig,
  ]);

  // Listen to native hardware state changes and HOME launcher events pushed from Android Core
  useEffect(() => {
    const bridge = getNativeBridge();
    const initialHw = parseBridgePayload<NativeHardwareEventPayload>(
      bridge?.getActualSystemState?.() ?? bridge?.getHardwareState?.(),
    );
    const nativeVol = bridge?.getVolume?.();
    const nativeBri = bridge?.getBrightness?.();
    const nativeMuted = bridge?.isMuted?.() === true || initialHw?.isMuted === true;
    const rawInitVol =
      typeof initialHw?.volume === 'number'
        ? initialHw.volume
        : typeof nativeVol === 'number' && nativeVol >= 0
          ? nativeVol
          : null;
    const resolvedInitVol = nativeMuted ? 0 : rawInitVol;
    const resolvedInitBri =
      typeof initialHw?.brightness === 'number'
        ? initialHw.brightness
        : typeof nativeBri === 'number' && nativeBri >= 0
          ? nativeBri
          : null;

    nativeHwReadyRef.current = true;

    if (initialHw || resolvedInitVol !== null || resolvedInitBri !== null) {
      if (resolvedInitVol !== null) {
        const clampedInitVol = Math.min(100, Math.max(0, resolvedInitVol));
        if (clampedInitVol !== latestEffectiveVolumeRef.current) {
          lastNativeVolumeRef.current = clampedInitVol;
        }
      }
      if (resolvedInitBri !== null) {
        const clampedInitBri = Math.min(100, Math.max(5, resolvedInitBri));
        if (clampedInitBri !== latestEffectiveBrightnessRef.current) {
          lastNativeBrightnessRef.current = clampedInitBri;
        }
      }
      updateProfile((p) => ({
        ...p,
        hardwareModules: {
          ...p.hardwareModules,
          ...(typeof initialHw?.wifiEnabled === 'boolean' ? { wifiEnabled: initialHw.wifiEnabled } : {}),
          ...(typeof initialHw?.wifiSsid === 'string' ? { wifiSsid: initialHw.wifiSsid } : {}),
          ...(typeof initialHw?.hotspotEnabled === 'boolean' ? { hotspotEnabled: initialHw.hotspotEnabled } : {}),
          ...(typeof initialHw?.bluetoothEnabled === 'boolean' ? { bluetoothEnabled: initialHw.bluetoothEnabled } : {}),
          ...(typeof initialHw?.bluetoothDevice === 'string' ? { bluetoothDevice: initialHw.bluetoothDevice } : {}),
          ...(typeof initialHw?.gsmEnabled === 'boolean' ? { gsmEnabled: initialHw.gsmEnabled } : {}),
          ...(typeof initialHw?.gsmOperator === 'string' ? { gsmOperator: initialHw.gsmOperator } : {}),
          ...(typeof initialHw?.airplaneMode === 'boolean' ? { airplaneMode: initialHw.airplaneMode } : {}),
          ...(typeof initialHw?.gpsEnabled === 'boolean' ? { gpsEnabled: initialHw.gpsEnabled } : {}),
        },
        audioSettings: {
          ...p.audioSettings,
          ...(resolvedInitVol !== null ? { volume: Math.min(100, Math.max(0, resolvedInitVol)) } : {}),
          ...(resolvedInitBri !== null ? { brightness: Math.min(100, Math.max(5, resolvedInitBri)) } : {}),
        },
      }));
    }

    const onHardwareEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeHardwareEventPayload>).detail;
      if (!detail || typeof detail !== 'object') return;
      const { syncedVolume, syncedBrightness } = resolveIncomingAudioSync(detail, {
        lastVolumeUiEditAtRef,
        lastBrightnessUiEditAtRef,
        lastSpeedVolumePushRef,
        autoBrightnessActiveRef,
        speedVolumeOffsetRef,
        lastNativeVolumeRef,
        lastDispatchedNativeVolumeRef,
        lastNativeBrightnessRef,
      });

      updateProfile((p) => ({
        ...p,
        hardwareModules: {
          ...p.hardwareModules,
          ...(typeof detail.wifiEnabled === 'boolean' ? { wifiEnabled: detail.wifiEnabled } : {}),
          ...(typeof detail.wifiSsid === 'string' ? { wifiSsid: detail.wifiSsid } : {}),
          ...(typeof detail.hotspotEnabled === 'boolean' ? { hotspotEnabled: detail.hotspotEnabled } : {}),
          ...(typeof detail.bluetoothEnabled === 'boolean' ? { bluetoothEnabled: detail.bluetoothEnabled } : {}),
          ...(typeof detail.bluetoothDevice === 'string' ? { bluetoothDevice: detail.bluetoothDevice } : {}),
          ...(typeof detail.gsmEnabled === 'boolean' ? { gsmEnabled: detail.gsmEnabled } : {}),
          ...(typeof detail.gsmOperator === 'string' ? { gsmOperator: detail.gsmOperator } : {}),
          ...(typeof detail.airplaneMode === 'boolean' ? { airplaneMode: detail.airplaneMode } : {}),
          ...(typeof detail.gpsEnabled === 'boolean' ? { gpsEnabled: detail.gpsEnabled } : {}),
        },
        audioSettings: {
          ...p.audioSettings,
          ...(syncedVolume !== null ? { volume: syncedVolume } : {}),
          ...(syncedBrightness !== null ? { brightness: syncedBrightness } : {}),
        },
      }));
    };

    const unsubHw = subscribeNativeEvent('hardware', onHardwareEvent);
    const unsubLauncher = subscribeNativeEvent('launcher', (ev: Event) => {
      const detail = (ev as CustomEvent<NativeLauncherEventPayload>).detail;
      if (detail?.action === 'home_pressed') {
        onHomePressedRef.current();
      }
    });

    return () => {
      unsubHw();
      unsubLauncher();
    };
  }, [updateProfile]);

  // Screen Wake Lock (PowerManager via Android Bridge or Web WakeLock fallback)
  useEffect(() => {
    const bridge = getNativeBridge();
    if (typeof bridge?.setWakeLock === 'function') {
      bridge.setWakeLock(profile.themeSettings.wakeLock);
      const releaseNative = () => {
        bridge.setWakeLock?.(false);
      };
      window.addEventListener('pagehide', releaseNative);
      return () => {
        window.removeEventListener('pagehide', releaseNative);
        releaseNative();
      };
    }

    if (!profile.themeSettings.wakeLock) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let active = true;
    const acquire = async () => {
      try {
        const s = await nav.wakeLock!.request('screen');
        if (active) sentinel = s;
        else void s.release();
      } catch {
        // Ignore browser permission/visibility denial
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [profile.themeSettings.wakeLock]);

  const handleToggleHardware = useCallback(
    (
      key: keyof Pick<
        HardwareModules,
        'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'
      >,
    ): HardwareActionOutcome => {
      const bridge = getNativeBridge();
      const nextVal = !profile.hardwareModules[key];
      const moduleLabels: Record<typeof key, string> = {
        wifiEnabled: 'Wi-Fi',
        hotspotEnabled: t('Точка доступа'),
        bluetoothEnabled: 'Bluetooth',
        gsmEnabled: t('Мобильная сеть'),
        airplaneMode: t('Режим полёта'),
        gpsEnabled: 'GPS',
      };
      const moduleLabel = moduleLabels[key];

      if (bridge) {
        const capAllowed =
          key === 'wifiEnabled'
            ? capabilities.canToggleWifi
            : key === 'gsmEnabled'
              ? capabilities.canToggleMobileData
              : key === 'bluetoothEnabled'
                ? capabilities.canToggleBluetooth
                : key === 'hotspotEnabled'
                  ? capabilities.canToggleHotspot
                  : key === 'gpsEnabled'
                    ? capabilities.canToggleGps
                    : Boolean(capabilities.canToggleAirplaneMode);

        const section: NativeSystemSettingsSection =
          key === 'wifiEnabled'
            ? 'wifi'
            : key === 'hotspotEnabled'
              ? 'hotspot'
              : key === 'gsmEnabled' || key === 'airplaneMode'
                ? 'internet'
                : key === 'bluetoothEnabled'
                  ? !profile.hardwareModules.bluetoothEnabled
                    ? 'bt_enable'
                    : 'bluetooth'
                  : key === 'gpsEnabled'
                    ? 'location'
                    : 'main';

        if (!capAllowed || typeof bridge.setHardwareModule !== 'function') {
          const opened = bridge.openSystemSettings?.(section) === true;
          const msg = opened
            ? t('{}: прямое переключение недоступно в Android — открыты настройки ОС', moduleLabel)
            : t('{}: прямое переключение недоступно в Android', moduleLabel);
          setHardwareFeedback({
            outcome: 'unavailable',
            module: key,
            openedSettings: opened,
            message: msg,
          });
          appendSystemEvent({
            level: 'warn',
            category: 'hardware',
            code: 'UNAVAILABLE',
            operation: `setHardwareModule:${key}`,
            status: 'unavailable',
            message: msg,
          });
          return 'unavailable';
        }

        let result: NativeHardwareActionResult;
        try {
          const raw = bridge.setHardwareModule(key, nextVal);
          result = parseBridgeOperationResult(raw);
        } catch (err) {
          result = {
            status: 'error',
            reason:
              err instanceof Error ? err.message : t('Ошибка обращения к системному модулю'),
          };
        }

        if (result.status === 'unavailable') {
          const opened =
            result.openedSettings || bridge.openSystemSettings?.(section) === true;
          setHardwareFeedback({
            outcome: 'unavailable',
            module: key,
            openedSettings: opened,
            message:
              result.reason ||
              (opened
                ? t('{}: функция недоступна на устройстве — открыты настройки ОС', moduleLabel)
                : t('{}: функция недоступна на устройстве', moduleLabel)),
          });
          return 'unavailable';
        }

        if (result.status === 'error') {
          setHardwareFeedback({
            outcome: 'error',
            module: key,
            message: result.reason || t('{}: ошибка выполнения системной команды', moduleLabel),
          });
          return 'error';
        }

        if (result.status === 'rejected') {
          setHardwareFeedback({
            outcome: 'rejected',
            module: key,
            message: result.reason || t('{}: операция отклонена системой', moduleLabel),
          });
          return 'rejected';
        }

        const confirmedVal = typeof result.enabled === 'boolean' ? result.enabled : nextVal;
        updateProfile((p) => {
          if (key === 'airplaneMode') {
            return {
              ...p,
              hardwareModules: {
                ...p.hardwareModules,
                airplaneMode: confirmedVal,
              },
            };
          }
          return {
            ...p,
            hardwareModules: {
              ...p.hardwareModules,
              airplaneMode: false,
              [key]: confirmedVal,
            },
          };
        });
        setHardwareFeedback({
          outcome: 'success',
          module: key,
          message: confirmedVal ? t('{}: включено', moduleLabel) : t('{}: выключено', moduleLabel),
        });
        return 'success';
      }

      updateProfile((p) => {
        if (key === 'airplaneMode') {
          return {
            ...p,
            hardwareModules: {
              ...p.hardwareModules,
              airplaneMode: nextVal,
            },
          };
        }
        return {
          ...p,
          hardwareModules: {
            ...p.hardwareModules,
            airplaneMode: false,
            [key]: nextVal,
          },
        };
      });
      setHardwareFeedback({
        outcome: 'success',
        module: key,
        message: nextVal ? t('{}: включено', moduleLabel) : t('{}: выключено', moduleLabel),
      });
      return 'success';
    },
    [appendSystemEvent, capabilities, profile.hardwareModules, updateProfile],
  );

  return {
    androidApps,
    refreshAndroidApps,
    hardwareFeedback,
    setHardwareFeedback,
    handleToggleHardware,
    latestEffectiveBrightnessRef,
    bridgeSyncRefs: {
      nativeHwReadyRef,
      lastNativeVolumeRef,
      lastNativeBrightnessRef,
      lastVolumeUiEditAtRef,
      lastBrightnessUiEditAtRef,
      lastDispatchedNativeVolumeRef,
      lastSpeedVolumePushRef,
      autoBrightnessActiveRef,
      speedVolumeOffsetRef,
    },
  };
}
