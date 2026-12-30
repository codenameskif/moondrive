import {ruleIssue} from "../utils/ruleIssue"
import { haversineDistanceMeters } from '../utils/osmRoadData';
import type {GpsReading} from '../types/launcher';
import {usableFix} from '../navigation/position';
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
  devices?:string[];ssid?:string|null;storage?:boolean|null;rpm?:number|null;fuel?:number|null;
  acc?:boolean|null;route?:boolean;position?:GpsReading;codes?:string[]|null;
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
  perform?:(action:AutomationAction)=>void;
  onTogglePlay: () => void;
  onNavigateScreen: (screen: ActiveScreen) => void;
}

const SPEED_HYSTERESIS_KMH = 5;

export function evaluateTriggerActive(
  rule: AutomationRule,
  sensors: AutomationSensorSnapshot,
  prevActive: boolean,
): boolean | null {
  const arg=rule.parameter?.trim()??'';
  switch (rule.trigger) {
    case 'external_in':case 'dtc_new':return null;
    case 'bt_named':case 'bt_left':
      if(!arg||!sensors.devices)return null;
      return sensors.devices.some(d=>d.toLowerCase()===arg.toLowerCase())===(rule.trigger==='bt_named');
    case 'wifi_named':return !arg||sensors.ssid==null?null:sensors.ssid===arg;
    case 'usb_storage':return sensors.storage??null;
    case 'engine_on':case 'engine_off':
      if(sensors.rpm==null||!Number.isFinite(sensors.rpm)||sensors.rpm<0||sensors.rpm>15000||(sensors.rpm>0&&sensors.rpm<450))return null;
      return (sensors.rpm>=450)===(rule.trigger==='engine_on');
    case 'acc_on':case 'acc_off':return sensors.acc==null?null:sensors.acc===(rule.trigger==='acc_on');
    case 'route_on':case 'route_off':return sensors.route==null?null:sensors.route===(rule.trigger==='route_on');
    case 'fuel_low':{
      const limit=Number(arg.replace('%','').trim()||'15');
      if(!(limit>0&&limit<=100)||sensors.fuel==null||!(sensors.fuel>=0&&sensors.fuel<=100))return null;
      return sensors.fuel<(prevActive?limit+3:limit);
    }
    case 'zone_in':case 'zone_out':{
      const fields=arg.split(',');
      if(fields.length!==3||fields.some(x=>!x.trim())||!sensors.position||!usableFix(sensors.position))return null;
      const [lat,lng,radius]=fields.map(Number);
      if(!(Math.abs(lat)<=90&&Math.abs(lng)<=180&&radius>=50&&radius<=50000))return null;
      const diff=haversineDistanceMeters(sensors.position.latitude!,sensors.position.longitude!,lat,lng)-radius;
      const margin=Math.max(15,sensors.position.accuracyM??25);
      return Math.abs(diff)<margin?null:(diff<0)===(rule.trigger==='zone_in');
    }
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
    case 'launch_pkg': return t('Запустить приложение по пакету');
    case 'audio_source': return t('Выбрать источник музыки');
    case 'route_home': return t('Построить маршрут домой');
    case 'park_save': return t('Сохранить место стоянки');
    case 'park_time': return t('Запустить таймер стоянки');
    case 'obd_report': return t('Сохранить отчёт ЭБУ');
    case 'backup_now': return t('Сохранить локальную копию');
    case 'external_out': return t('Отправить событие Android');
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
    case 'bt_named': return t('Подключилось выбранное устройство');
    case 'bt_left': return t('Отключилось выбранное устройство');
    case 'wifi_named': return t('Подключение к выбранной сети');
    case 'usb_storage': return t('Подключён USB-накопитель');
    case 'engine_on': return t('Двигатель запущен');
    case 'engine_off': return t('Двигатель остановлен');
    case 'acc_on': return t('Включение ACC');
    case 'acc_off': return t('Выключение ACC');
    case 'route_on': return t('Начато ведение по маршруту');
    case 'route_off': return t('Завершено ведение по маршруту');
    case 'zone_in': return t('Въезд в геозону');
    case 'zone_out': return t('Выезд из геозоны');
    case 'fuel_low': return t('Топливо ниже порога');
    case 'dtc_new': return t('Новый код ошибки ЭБУ');
    case 'external_in': return t('Внешнее событие Android');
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
  perform,
}: UseAutomationEngineOptions) {
  const [driveFocusActive, setDriveFocusActive] = useState(false);
  const [lastTriggeredMap, setLastTriggeredMap] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<AutomationToast | null>(null);

  const performer=useRef(perform);performer.current=perform;
  const cooldown=useRef(new Map<string,number>());
  const configs=useRef(new Map<string,string>());
  const previousCodes=useRef<string[]|null>(null);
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
      if(ruleIssue(rule,true))return;
      const currentSensors = sensorsRef.current;
      if(source==='auto'){
        const now=performance.now();
        if(now-(cooldown.current.get(rule.id)??-Infinity)<5000)return;
        cooldown.current.set(rule.id,now);
      }
      let nextThemeMode: LauncherSettings['themeSettings']['mode'] | null = null;
      let nextBrightness: number | null = null;
      let nextVolume: number | null = null;
      let enableFocus = false;

      for (const action of rule.actions) {
        switch (action.type) {
          default:
            try{ performer.current?.(action) }catch{ /* keep other actions independent */ }
            break;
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

  useEffect(()=>{
    if(settings?.enabled===false)return;
    const listener=(e:Event)=>{
      const value=(e as CustomEvent).detail?.event;
      if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,48}$/.test(value))return;
      for(const r of settings?.rules??[])if(r.enabled&&r.trigger==='external_in'&&r.parameter?.trim()===value)executeRule(r,'auto');
    };
    window.addEventListener('moondrive:trigger',listener);
    return ()=>window.removeEventListener('moondrive:trigger',listener);
  },[settings,executeRule]);

  // Edge-triggered evaluation loop
  useEffect(() => {
    const enabled = settings?.enabled !== false;
    const rules = settings?.rules ?? [];
    if (!enabled) {
      prevStatesRef.current.clear();previousCodes.current=null;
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

    const added=previousCodes.current!==null&&sensors.codes?.some(c=>!previousCodes.current!.includes(c));
    previousCodes.current=sensors.codes??null;
    let anyActiveFocusRule = false;
    for (const rule of rules) {
      if (!rule.enabled) {
        prevStatesRef.current.delete(rule.id);
        continue;
      }
      if(rule.trigger==='dtc_new'){if(added)executeRule(rule,'auto');continue}
      const key=JSON.stringify([rule.trigger,rule.parameter,rule.triggerValue]);
      if(configs.current.get(rule.id)!==key){prevStatesRef.current.delete(rule.id);configs.current.set(rule.id,key)}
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
