import { useEffect, useState } from 'react';
import { isHostForeground, subscribeHostForeground } from './useHostForeground';

/** Wall-clock aligned updates, without UI timers while the host is hidden. */
export function useNow(intervalMs: number): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let timerId: number | undefined;
    const stop = () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      timerId = undefined;
    };
    const sync = () => {
      stop();
      if (!isHostForeground()) return;
      setNow(new Date());
      const delay = intervalMs - (Date.now() % intervalMs) + 5;
      timerId = window.setTimeout(sync, delay);
    };
    const unsubscribe = subscribeHostForeground(sync);
    return () => {
      stop();
      unsubscribe();
    };
  }, [intervalMs]);

  return now;
}
