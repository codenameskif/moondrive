import { normalizeInterfaceTheme } from '../utils/interfaceTheme';
import { subscribeHostForeground } from './useHostForeground';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ThemeSettings } from '../types/launcher';
import { t, useLang } from '../utils/i18n';
import { getNativeBridge, subscribeNativeEvent } from '../utils/nativeBridge';

interface AmbientSensorInstance {
  illuminance: number | null;
  start: () => void;
  stop: () => void;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

declare global {
  interface Window {
    AmbientLightSensor?: new (options?: { frequency?: number }) => AmbientSensorInstance;
  }
}

export function getLuxHysteresisExitThreshold(luxThreshold: number): number {
  return luxThreshold + Math.max(15, Math.round(luxThreshold * 0.15));
}

export function resolveLuxNightState(
  currentLux: number,
  luxThreshold: number,
  prevDarkByLux: boolean | null,
): boolean {
  if (currentLux < luxThreshold) {
    return true;
  }
  if (prevDarkByLux === true) {
    return currentLux < getLuxHysteresisExitThreshold(luxThreshold);
  }
  return false;
}

export function computeEffectiveBrightness(
  baseBrightness: number,
  themeSettings: ThemeSettings,
  now: Date,
  currentLux: number | null,
  headlightsOn: boolean | null = null,
  darkByLuxOverride?: boolean | null,
): { brightness: number; stage: 'manual' | 'day' | 'evening' | 'night' | 'lux-dark' } {
  const clampedBase = Math.min(100, Math.max(5, Math.round(baseBrightness)));
  if (!themeSettings.autoBrightness) {
    return { brightness: clampedBase, stage: 'manual' };
  }

  const { dayStartHour, nightStartHour, luxThreshold, nightOnHeadlights = true } = themeSettings;
  if (nightOnHeadlights && headlightsOn === true) {
    return {
      brightness: Math.min(clampedBase, Math.max(15, Math.round(clampedBase * 0.45))),
      stage: 'night',
    };
  }
  const isDarkByLux =
    darkByLuxOverride !== undefined && darkByLuxOverride !== null
      ? darkByLuxOverride
      : currentLux !== null && currentLux < luxThreshold;
  if (isDarkByLux) {
    return {
      brightness: Math.min(clampedBase, Math.max(15, Math.round(clampedBase * 0.45))),
      stage: 'lux-dark',
    };
  }

  const hour = now.getHours();
  const isDay =
    dayStartHour < nightStartHour
      ? hour >= dayStartHour && hour < nightStartHour
      : hour >= dayStartHour || hour < nightStartHour;

  if (!isDay) {
    return {
      brightness: Math.min(clampedBase, Math.max(15, Math.round(clampedBase * 0.45))),
      stage: 'night',
    };
  }

  const eveningStartHour = (nightStartHour - 1 + 24) % 24;
  if (hour === eveningStartHour) {
    return {
      brightness: Math.min(clampedBase, Math.max(25, Math.round(clampedBase * 0.72))),
      stage: 'evening',
    };
  }

  return { brightness: clampedBase, stage: 'day' };
}

export function useAutoNightMode(themeSettings: ThemeSettings, now: Date) {
  const [hardwareLux, setHardwareLux] = useState<number | null>(null);
  const [sensorAvailable, setSensorAvailable] = useState<boolean>(false);
  const [headlightsOn, setHeadlightsOn] = useState<boolean | null>(null);
  const prevLuxDarkRef = useRef<boolean | null>(null);
  const prevIsDarkRef = useRef<boolean | null>(null);
  const transitionRafRef = useRef<number | null>(null);
  const transitionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const bridge = getNativeBridge();
    try {
      const rawHw = bridge?.getActualSystemState?.();
      if (rawHw) {
        const parsed = (typeof rawHw === 'string' ? JSON.parse(rawHw) : rawHw) as {
          headlightsOn?: boolean | null;
        };
        if (typeof parsed?.headlightsOn === 'boolean') {
          setHeadlightsOn(parsed.headlightsOn);
        }
      }
    } catch {
      // ignore initial parse failure
    }

    const onHeadlightsPayload = (ev: Event) => {
      const detail = (ev as CustomEvent<{ headlightsOn?: boolean | null }>).detail;
      if (detail && 'headlightsOn' in detail) {
        if (typeof detail.headlightsOn === 'boolean') {
          setHeadlightsOn(detail.headlightsOn);
        } else if (detail.headlightsOn === null) {
          setHeadlightsOn(null);
        }
      }
    };
    const unsubscribeMcu = subscribeNativeEvent('mcu', onHeadlightsPayload);
    const unsubscribeHw = subscribeNativeEvent('hardware', onHeadlightsPayload);

    const readBridgeLux = () => {
      const bridgeLux = bridge?.getLux?.();
      if (typeof bridgeLux === 'number' && Number.isFinite(bridgeLux) && bridgeLux >= 0) {
        setHardwareLux(Math.round(bridgeLux));
        setSensorAvailable(true);
        return true;
      }
      return false;
    };

    const hasBridgeLux = readBridgeLux();
    const onNativeLux = (ev: Event) => {
      const detail = (ev as CustomEvent<{ lux?: number | null; available?: boolean } | number>).detail;
      if (detail && typeof detail === 'object' && detail.available === false) {
        setSensorAvailable(false);
        return;
      }
      const val = typeof detail === 'number' ? detail : detail?.lux;
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        setHardwareLux(Math.round(val));
        setSensorAvailable(true);
      }
    };
    const unsubscribeLux = subscribeNativeEvent('lux', onNativeLux);

    let luxPollId:number|null=null;
    const stopPoll=()=>{if(luxPollId!==null){window.clearInterval(luxPollId);luxPollId=null;}};
    const unsubForeground=subscribeHostForeground(active=>{
      stopPoll();
      if(active&&bridge?.getLux){if(!readBridgeLux())setSensorAvailable(false);luxPollId=window.setInterval(readBridgeLux,5000);}
      if(active&&bridge?.getActualSystemState)try{const data=bridge.getActualSystemState();const parsed=typeof data==='string'?JSON.parse(data):data;setHeadlightsOn(typeof parsed?.headlightsOn==='boolean'?parsed.headlightsOn:null);}catch{/* cannot infer */}
    });

    if (typeof window === 'undefined' || !window.AmbientLightSensor) {
      if (!hasBridgeLux) {
        setSensorAvailable(false);
      }
      return () => {
        unsubscribeMcu();
        unsubscribeHw();
        unsubscribeLux();
        stopPoll();unsubForeground();
      };
    }

    let sensor: AmbientSensorInstance | null = null;
    let unsubscribeSensor=()=>{};
    const handleReading = () => {
      if (sensor && typeof sensor.illuminance === 'number' && sensor.illuminance >= 0) {
        setHardwareLux(Math.round(sensor.illuminance));
        setSensorAvailable(true);
      }
    };

    try {
      sensor = new window.AmbientLightSensor({ frequency: 1 });
      sensor.addEventListener('reading', handleReading);
      unsubscribeSensor=subscribeHostForeground(active=>{
        try{if(active){sensor?.start();setSensorAvailable(true);}else sensor?.stop();}catch{if(!hasBridgeLux)setSensorAvailable(false);}
      });
    } catch {
      if (!hasBridgeLux) setSensorAvailable(false);
    }

    return () => {
      unsubscribeMcu();
      unsubscribeHw();
      unsubscribeLux();
      stopPoll();unsubForeground();
      unsubscribeSensor();
      if (sensor) {
        try {
          sensor.removeEventListener('reading', handleReading);
          sensor.stop();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, []);

  const currentLux = hardwareLux;
  const lang = useLang();

  const { isDark, reason, darkByLux } = useMemo(() => {
    const hour = now.getHours();
    const {
      mode,
      dayStartHour,
      nightStartHour,
      luxThreshold,
      nightOnHeadlights = true,
    } = themeSettings;

    if (mode === 'dark') {
      return { isDark: true, reason: t('Принудительно ночь'), darkByLux: null as boolean | null };
    }
    if (mode === 'light') {
      return { isDark: false, reason: t('Принудительно день'), darkByLux: null as boolean | null };
    }

    if (nightOnHeadlights && headlightsOn === true) {
      return {
        isDark: true,
        reason: t('Габариты / фары (ILL)'),
        darkByLux: null as boolean | null,
      };
    }

    if (sensorAvailable && currentLux !== null) {
      const nextDarkByLux = resolveLuxNightState(currentLux, luxThreshold, prevLuxDarkRef.current);
      const effectiveThreshold =
        nextDarkByLux && currentLux >= luxThreshold
          ? getLuxHysteresisExitThreshold(luxThreshold)
          : luxThreshold;
      return {
        isDark: nextDarkByLux,
        reason: nextDarkByLux
          ? t('Датчик света: {} лк (< {} лк)', currentLux, effectiveThreshold)
          : t('Датчик света: {} лк (>= {} лк)', currentLux, luxThreshold),
        darkByLux: nextDarkByLux,
      };
    }

    const isDay =
      dayStartHour < nightStartHour
        ? hour >= dayStartHour && hour < nightStartHour
        : hour >= dayStartHour || hour < nightStartHour;

    return {
      isDark: !isDay,
      reason: isDay
        ? t(
            'Расписание: день ({}:00–{}:00)',
            String(dayStartHour).padStart(2, '0'),
            String(nightStartHour).padStart(2, '0'),
          )
        : t(
            'Расписание: ночь ({}:00–{}:00)',
            String(nightStartHour).padStart(2, '0'),
            String(dayStartHour).padStart(2, '0'),
          ),
      darkByLux: null as boolean | null,
    };
  }, [now, themeSettings, currentLux, sensorAvailable, headlightsOn, lang]);

  useEffect(() => {
    prevLuxDarkRef.current = darkByLux;
  }, [darkByLux]);

  useEffect(() => {
    return () => {
      if (transitionRafRef.current !== null) {
        window.cancelAnimationFrame(transitionRafRef.current);
        transitionRafRef.current = null;
      }
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      document.documentElement.classList.remove('theme-switching');
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.removeAttribute('data-ui-style');
    const interfaceTheme = normalizeInterfaceTheme(themeSettings.interfaceTheme);
    if (interfaceTheme === 'vision') root.removeAttribute('data-interface-theme');
    else root.setAttribute('data-interface-theme', interfaceTheme);
    root.setAttribute('data-accent', themeSettings.accentColor);

    if (themeSettings.reduceMotion || themeSettings.effectsMode === 'off') {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }

    const wasDark = prevIsDarkRef.current;
    prevIsDarkRef.current = isDark;

    if (transitionRafRef.current !== null) {
      window.cancelAnimationFrame(transitionRafRef.current);
      transitionRafRef.current = null;
    }

    const applyDarkClass = (dark: boolean) => {
      if (dark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      if (dark && themeSettings.amoledBlack) {
        root.classList.add('amoled');
      } else {
        root.classList.remove('amoled');
      }
    };

    if (wasDark !== null && wasDark !== isDark) {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      root.classList.add('theme-switching');
      applyDarkClass(isDark);
      // Double rAF guarantees the new theme paints with transitions disabled, without forcing a synchronous reflow
      transitionRafRef.current = window.requestAnimationFrame(() => {
        transitionRafRef.current = window.requestAnimationFrame(() => {
          transitionRafRef.current = null;
          root.classList.remove('theme-switching');
        });
      });
    } else {
      root.classList.remove('theme-switching');
      applyDarkClass(isDark);
    }

    const scaleValues = [0.85, 1, 1.15, 1.28];
    const scale = scaleValues[themeSettings.fontScale] ?? 1;
    root.style.fontSize = `${Math.round(scale * 16)}px`;

    const fontMap: Record<string, string> = {
      oswald: '"Oswald", "Plus Jakarta Sans", system-ui, sans-serif',
      'dm-sans': '"DM Sans", system-ui, -apple-system, sans-serif',
      'noto-sans': '"Noto Sans", system-ui, -apple-system, sans-serif',
    };
    const chosenFont = fontMap[themeSettings.fontFamily] ?? fontMap['dm-sans'];
    root.style.setProperty('--font-sans', chosenFont);
  }, [
    isDark,
    themeSettings.amoledBlack,
    themeSettings.interfaceTheme,
    themeSettings.accentColor,
    themeSettings.reduceMotion,
    themeSettings.effectsMode,
    themeSettings.fontScale,
    themeSettings.fontFamily,
  ]);

  return {
    isDark,
    reason,
    currentLux,
    sensorAvailable,
    headlightsOn,
    darkByLux,
  };
}
