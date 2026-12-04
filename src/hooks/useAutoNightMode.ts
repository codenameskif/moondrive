import { useEffect, useMemo, useState } from 'react';
import type { ThemeSettings } from '../types/launcher';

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
    const bridgeLux = window.MonoDriveBridge?.getLux?.();
    if (typeof bridgeLux === 'number') {
      setHardwareLux(Math.round(bridgeLux));
      setSensorAvailable(true);
    }

    if (typeof window === 'undefined' || !window.AmbientLightSensor) {
      if (typeof bridgeLux !== 'number') {
        setSensorAvailable(false);
      }
      return;
    }

    let sensor: AmbientSensorInstance | null = null;
    const handleReading = () => {
      if (sensor && typeof sensor.illuminance === 'number') {
        setHardwareLux(Math.round(sensor.illuminance));
      }
    };

    try {
      sensor = new window.AmbientLightSensor({ frequency: 1 });
      sensor.addEventListener('reading', handleReading);
      sensor.start();
      setSensorAvailable(true);
    } catch {
      setSensorAvailable(false);
    }

    return () => {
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
    const { mode, dayStartHour, nightStartHour } = themeSettings;

    if (mode === 'dark') {
      return { isDark: true, reason: 'Принудительно ночь' };
    }
    if (mode === 'light') {
      return { isDark: false, reason: 'Принудительно день' };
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
  }, [now, themeSettings, currentLux]);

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
