import { useEffect, useMemo, useState } from 'react';
import type { ThemeSettings } from '../types/launcher';
import { getNativeBridge, NATIVE_EVENTS } from '../utils/nativeBridge';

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

export function useAutoNightMode(themeSettings: ThemeSettings, now: Date) {
  const [hardwareLux, setHardwareLux] = useState<number | null>(null);
  const [sensorAvailable, setSensorAvailable] = useState<boolean>(false);

  useEffect(() => {
    const bridge = getNativeBridge();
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
    window.addEventListener(NATIVE_EVENTS.lux, onNativeLux);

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
        window.removeEventListener(NATIVE_EVENTS.lux, onNativeLux);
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
      window.removeEventListener(NATIVE_EVENTS.lux, onNativeLux);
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

  const { isDark, reason } = useMemo(() => {
    const hour = now.getHours();
    const { mode, dayStartHour, nightStartHour, luxThreshold } = themeSettings;

    if (mode === 'dark') {
      return { isDark: true, reason: 'Принудительно ночь' };
    }
    if (mode === 'light') {
      return { isDark: false, reason: 'Принудительно день' };
    }

    if (sensorAvailable && currentLux !== null) {
      const darkByLux = currentLux < luxThreshold;
      return {
        isDark: darkByLux,
        reason: darkByLux
          ? `Датчик света: ${currentLux} лк (< ${luxThreshold} лк)`
          : `Датчик света: ${currentLux} лк (>= ${luxThreshold} лк)`,
      };
    }

    const isDay =
      dayStartHour < nightStartHour
        ? hour >= dayStartHour && hour < nightStartHour
        : hour >= dayStartHour || hour < nightStartHour;

    return {
      isDark: !isDay,
      reason: isDay
        ? `Расписание: день (${String(dayStartHour).padStart(2, '0')}:00–${String(nightStartHour).padStart(2, '0')}:00)`
        : `Расписание: ночь (${String(nightStartHour).padStart(2, '0')}:00–${String(dayStartHour).padStart(2, '0')}:00)`,
    };
  }, [now, themeSettings, currentLux, sensorAvailable]);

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
  };
}
