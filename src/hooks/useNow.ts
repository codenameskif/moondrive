import { useEffect, useState } from 'react';

/**
 * Часы, которые обновляются ровно по границе интервала (секунды или минуты).
 * Перерисовывается только компонент, в котором вызван хук.
 */
export function useNow(intervalMs: number): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let timerId = 0;
    const schedule = () => {
      const delay = intervalMs - (Date.now() % intervalMs) + 5;
      timerId = window.setTimeout(() => {
        setNow(new Date());
        schedule();
      }, delay);
    };
    setNow(new Date());
    schedule();
    return () => window.clearTimeout(timerId);
  }, [intervalMs]);

  return now;
}
