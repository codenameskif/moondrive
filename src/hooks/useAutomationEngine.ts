import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActiveScreen,
  AutomationAction,
  AutomationRule,
  AutomationSettings,
  LauncherSettings,
} from '../types/launcher';
import { t } from '../utils/i18n';

export interface AutomationSensorSnapshot {
  btConnected: boolean;
  headlightsOn: boolean | null;
  speedKmh: number | null;
  isDark: boolean;
  obdConnected: boolean;
  wifiConnected: boolean;
  isPlaying: boolean;
}

export interface AutomationToast {
  id: number;
  ruleName: string;
  summary: string;
}

export interface UseAutomationEngineOptions {
  settings: AutomationSettings | undefined;
  sensors: AutomationSensorSnapshot;
  updateProfile: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onTogglePlay: () => void;
  onNavigateScreen: (screen: ActiveScreen) => void;
}

const SPEED_HYSTERESIS_KMH = 5;

function evaluateTriggerActive(
  rule: AutomationRule,
  sensors: AutomationSensorSnapshot,
  prevActive: boolean,
): boolean | null {
  switch (rule.trigger) {
    case 'bt_connected':
      return sensors.btConnected;
    case 'bt_disconnected':
      return !sensors.btConnected;
    case 'headlights_on':
      return sensors.headlightsOn === null ? null : sensors.headlightsOn;
    case 'headlights_off':
      return sensors.headlightsOn === null ? null : !sensors.headlightsOn;
    case 'speed_above': {
      if (sensors.speedKmh === null || !Number.isFinite(sensors.speedKmh)) return null;
      const threshold = rule.triggerValue ?? 15;
      if (prevActive) {
        return sensors.speedKmh > Math.max(0, threshold - SPEED_HYSTERESIS_KMH);
      }
      return sensors.speedKmh >= threshold;
    }
    case 'speed_below': {
      if (sensors.speedKmh === null || !Number.isFinite(sensors.speedKmh)) return null;
      const threshold = rule.triggerValue ?? 15;
      if (prevActive) {
        return sensors.speedKmh < threshold + SPEED_HYSTERESIS_KMH;
      }
      return sensors.speedKmh <= threshold;
    }
    case 'night_time':
      return sensors.isDark;
    case 'day_time':
      return !sensors.isDark;
    case 'obd_connected':
      return sensors.obdConnected;
    case 'wifi_connected':
      return sensors.wifiConnected;
  }
}

export function describeAutomationAction(action: AutomationAction): string {
  switch (action.type) {
    case 'play_media':
      return t('Включить музыку');
    case 'pause_media':
      return t('Пауза музыки');
    case 'set_theme_dark':
      return t('Ночная тема');
    case 'set_theme_light':
      return t('Дневная тема');
    case 'set_theme_auto':
      return t('Авто-тема');
    case 'set_brightness':
      return t('Яркость {}%', action.value ?? 25);
    case 'set_volume':
      return t('Громкость {}%', action.value ?? 40);
    case 'open_map':
      return t('Открыть карту');
    case 'open_media':
      return t('Открыть плеер');
    case 'dim_extras':
      return t('Приглушить лишнее');
  }
}

export function describeAutomationTrigger(rule: Pick<AutomationRule, 'trigger' | 'triggerValue'>): string {
  const speedVal = rule.triggerValue ?? 15;
  switch (rule.trigger) {
    case 'bt_connected':
      return t('Подключился Bluetooth');
    case 'bt_disconnected':
      return t('Отключился Bluetooth');
    case 'headlights_on':
      return t('Включились фары');
    case 'headlights_off':
      return t('Выключились фары');
    case 'speed_above':
      return t('Скорость > {} км/ч', speedVal);
    case 'speed_below':
      return t('Скорость < {} км/ч', speedVal);
    case 'night_time':
      return t('Наступила ночь');
    case 'day_time':
      return t('Наступил день');
    case 'obd_connected':
      return t('Подключился OBD-II');
    case 'wifi_connected':
      return t('Подключился Wi-Fi');
  }
}

export function useAutomationEngine({
  settings,
  sensors,
  updateProfile,
  onTogglePlay,
  onNavigateScreen,
}: UseAutomationEngineOptions) {
  const [driveFocusActive, setDriveFocusActive] = useState(false);
  const [lastTriggeredMap, setLastTriggeredMap] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<AutomationToast | null>(null);

  const prevStatesRef = useRef<Map<string, boolean>>(new Map());
  const manualFocusRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const sensorsRef = useRef(sensors);
  sensorsRef.current = sensors;
  const updateProfileRef = useRef(updateProfile);
  updateProfileRef.current = updateProfile;
  const onTogglePlayRef = useRef(onTogglePlay);
  onTogglePlayRef.current = onTogglePlay;
  const onNavigateScreenRef = useRef(onNavigateScreen);
  onNavigateScreenRef.current = onNavigateScreen;

  const showToast = useCallback((ruleName: string, actions: AutomationAction[]) => {
    const summary = actions.map(describeAutomationAction).join(' · ');
    setToast({ id: Date.now(), ruleName, summary });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  const executeRule = useCallback(
    (rule: AutomationRule, source: 'auto' | 'manual') => {
      const currentSensors = sensorsRef.current;
      let nextThemeMode: LauncherSettings['themeSettings']['mode'] | null = null;
      let nextBrightness: number | null = null;
      let nextVolume: number | null = null;
      let enableFocus = false;

      for (const action of rule.actions) {
        switch (action.type) {
          case 'play_media':
            if (!currentSensors.isPlaying) {
              onTogglePlayRef.current();
            }
            break;
          case 'pause_media':
            if (currentSensors.isPlaying) {
              onTogglePlayRef.current();
            }
            break;
          case 'set_theme_dark':
            nextThemeMode = 'dark';
            break;
          case 'set_theme_light':
            nextThemeMode = 'light';
            break;
          case 'set_theme_auto':
            nextThemeMode = 'auto-time';
            break;
          case 'set_brightness':
            nextBrightness = Math.min(100, Math.max(5, Math.round(action.value ?? 25)));
            break;
          case 'set_volume':
            nextVolume = Math.min(100, Math.max(0, Math.round(action.value ?? 40)));
            break;
          case 'open_map':
            onNavigateScreenRef.current('map');
            break;
          case 'open_media':
            onNavigateScreenRef.current('media');
            break;
          case 'dim_extras':
            enableFocus = true;
            break;
        }
      }

      if (nextThemeMode !== null || nextBrightness !== null || nextVolume !== null) {
        updateProfileRef.current((prev) => ({
          ...prev,
          themeSettings:
            nextThemeMode !== null || nextBrightness !== null
              ? {
                  ...prev.themeSettings,
                  ...(nextThemeMode !== null ? { mode: nextThemeMode } : {}),
                  ...(nextBrightness !== null ? { autoBrightness: false } : {}),
                }
              : prev.themeSettings,
          audioSettings:
            nextBrightness !== null || nextVolume !== null
              ? {
                  ...prev.audioSettings,
                  ...(nextBrightness !== null ? { brightness: nextBrightness } : {}),
                  ...(nextVolume !== null ? { volume: nextVolume } : {}),
                }
              : prev.audioSettings,
        }));
      }

      if (enableFocus) {
        if (source === 'manual') {
          manualFocusRef.current = true;
          setDriveFocusActive(true);
        } else {
          manualFocusRef.current = false;
          setDriveFocusActive(true);
        }
      }

      const nowMs = Date.now();
      setLastTriggeredMap((prev) => ({ ...prev, [rule.id]: nowMs }));
      showToast(rule.name, rule.actions);
    },
    [showToast],
  );

  // Sync subtle CSS focus attribute on document root
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (driveFocusActive) {
      document.documentElement.dataset.driveFocus = 'true';
    } else {
      delete document.documentElement.dataset.driveFocus;
    }
    return () => {
      delete document.documentElement.dataset.driveFocus;
    };
  }, [driveFocusActive]);

  // Cleanup toast timer
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Edge-triggered evaluation loop
  useEffect(() => {
    const enabled = settings?.enabled !== false;
    const rules = settings?.rules ?? [];
    if (!enabled) {
      prevStatesRef.current.clear();
      manualFocusRef.current = false;
      if (driveFocusActive) setDriveFocusActive(false);
      return;
    }

    const activeRuleIds = new Set(rules.map((r) => r.id));
    for (const id of Array.from(prevStatesRef.current.keys())) {
      if (!activeRuleIds.has(id)) {
        prevStatesRef.current.delete(id);
      }
    }

    let anyActiveFocusRule = false;
    for (const rule of rules) {
      if (!rule.enabled) {
        prevStatesRef.current.delete(rule.id);
        continue;
      }
      const hadPrev = prevStatesRef.current.has(rule.id);
      const prevActive = prevStatesRef.current.get(rule.id) ?? false;
      const nextActive = evaluateTriggerActive(rule, sensors, prevActive);
      if (nextActive === null) continue;

      if (nextActive && rule.actions.some((a) => a.type === 'dim_extras')) {
        anyActiveFocusRule = true;
      }

      if (!hadPrev) {
        // Record initial baseline without spuriously firing on boot
        prevStatesRef.current.set(rule.id, nextActive);
        continue;
      }

      if (!prevActive && nextActive) {
        prevStatesRef.current.set(rule.id, true);
        executeRule(rule, 'auto');
      } else if (prevActive && !nextActive) {
        prevStatesRef.current.set(rule.id, false);
      }
    }

    const hasEnabledFocusRule = rules.some(
      (r) => r.enabled && r.actions.some((a) => a.type === 'dim_extras'),
    );
    if (driveFocusActive && hasEnabledFocusRule && !anyActiveFocusRule && !manualFocusRef.current) {
      // Automatically release auto-triggered drive focus once the condition ends (e.g. stopped)
      setDriveFocusActive(false);
    }
  }, [
    driveFocusActive,
    executeRule,
    sensors,
    settings?.enabled,
    settings?.rules,
  ]);

  const runRuleNow = useCallback(
    (ruleId: string) => {
      const rule = settings?.rules?.find((r) => r.id === ruleId);
      if (rule) executeRule(rule, 'manual');
    },
    [executeRule, settings?.rules],
  );

  const dismissToast = useCallback(() => {
    setToast(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  return {
    driveFocusActive,
    setDriveFocusActive,
    lastTriggeredMap,
    toast,
    dismissToast,
    runRuleNow,
  };
}
