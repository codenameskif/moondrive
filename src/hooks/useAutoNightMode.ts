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
  const [simulatedLux, setSimulatedLux] = useState<number>(340);
  const [hardwareLux, setHardwareLux] = useState<number | null>(null);
  const [sensorAvailable, setSensorAvailable] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.AmbientLightSensor) {
      setSensorAvailable(false);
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

  const currentLux = hardwareLux ?? simulatedLux;

  const { isDark, reason } = useMemo(() => {
    const hour = now.getHours();
    const { mode, dayStartHour, nightStartHour, luxThreshold } = themeSettings;

    if (mode === 'dark') {
      return { isDark: true, reason: 'Принудительно ночь' };
    }
    if (mode === 'light') {
      return { isDark: false, reason: 'Принудительно день' };
    }
    if (mode === 'auto-sensor') {
      const darkByLux = currentLux <= luxThreshold;
      return {
        isDark: darkByLux,
        reason: darkByLux
          ? `Датчик света: ${currentLux} lx ≤ ${luxThreshold} lx`
          : `Датчик света: ${currentLux} lx > ${luxThreshold} lx`,
      };
    }

    // auto-time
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
    if (themeSettings.reduceMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }
  }, [isDark, themeSettings.accentColor, themeSettings.reduceMotion]);

  return {
    isDark,
    reason,
    currentLux,
    sensorAvailable,
    setSimulatedLux,
  };
}
