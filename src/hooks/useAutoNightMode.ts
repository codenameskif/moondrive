import { useEffect, useMemo, useState } from 'react';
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

export function computeEffectiveBrightness(
  baseBrightness: number,
  themeSettings: ThemeSettings,
  now: Date,
  currentLux: number | null,
  headlightsOn: boolean | null = null,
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
  if (currentLux !== null && currentLux < luxThreshold) {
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
      if (typeof bridgeLux === 'number' && Number.isFinite(bridgeLux)) {
        setHardwareLux(Math.round(bridgeLux));
        setSensorAvailable(true);
        return true;
      }
      return false;
    };

    const hasBridgeLux = readBridgeLux();
    const onNativeLux = (ev: Event) => {
      const detail = (ev as CustomEvent<{ lux?: number } | number>).detail;
      const val = typeof detail === 'number' ? detail : detail?.lux;
      if (typeof val === 'number' && Number.isFinite(val)) {
        setHardwareLux(Math.round(val));
        setSensorAvailable(true);
      }
    };
    const unsubscribeLux = subscribeNativeEvent('lux', onNativeLux);

    const luxPollId = bridge?.getLux
      ? window.setInterval(() => {
          readBridgeLux();
        }, 5000)
      : null;

    if (typeof window === 'undefined' || !window.AmbientLightSensor) {
      if (!hasBridgeLux) {
        setSensorAvailable(false);
      }
      return () => {
        unsubscribeMcu();
        unsubscribeHw();
        unsubscribeLux();
        if (luxPollId !== null) window.clearInterval(luxPollId);
      };
    }

    let sensor: AmbientSensorInstance | null = null;
    const handleReading = () => {
      if (sensor && typeof sensor.illuminance === 'number') {
        setHardwareLux(Math.round(sensor.illuminance));
        setSensorAvailable(true);
      }
    };

    try {
      sensor = new window.AmbientLightSensor({ frequency: 1 });
      sensor.addEventListener('reading', handleReading);
      sensor.start();
      setSensorAvailable(true);
    } catch {
      if (!hasBridgeLux) setSensorAvailable(false);
    }

    return () => {
      unsubscribeMcu();
      unsubscribeHw();
      unsubscribeLux();
      if (luxPollId !== null) window.clearInterval(luxPollId);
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

  const { isDark, reason } = useMemo(() => {
    const hour = now.getHours();
    const {
      mode,
      dayStartHour,
      nightStartHour,
      luxThreshold,
      nightOnHeadlights = true,
    } = themeSettings;

    if (mode === 'dark') {
      return { isDark: true, reason: t('Принудительно ночь') };
    }
    if (mode === 'light') {
      return { isDark: false, reason: t('Принудительно день') };
    }

    if (nightOnHeadlights && headlightsOn === true) {
      return { isDark: true, reason: t('Габариты / фары (ILL)') };
    }

    if (sensorAvailable && currentLux !== null) {
      const darkByLux = currentLux < luxThreshold;
      return {
        isDark: darkByLux,
        reason: darkByLux
          ? t('Датчик света: {} лк (< {} лк)', currentLux, luxThreshold)
          : t('Датчик света: {} лк (>= {} лк)', currentLux, luxThreshold),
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
    };
  }, [now, themeSettings, currentLux, sensorAvailable, headlightsOn, lang]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-accent', themeSettings.accentColor);
    if (themeSettings.reduceMotion || themeSettings.effectsMode === 'off') {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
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
  };
}
