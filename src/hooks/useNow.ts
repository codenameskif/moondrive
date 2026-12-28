import { useEffect, useState } from 'react';

/** Wall-clock aligned updates, without UI timers while the host is hidden. */
export function useNow(intervalMs: number): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let timerId: number | undefined;
    let nativeForeground = true;
    const stop = () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      timerId = undefined;
    };
    const sync = () => {
      stop();
      if (document.hidden || !nativeForeground) return;
      setNow(new Date());
      const delay = intervalMs - (Date.now() % intervalMs) + 5;
      timerId = window.setTimeout(sync, delay);
    };
    const lifecycle = (event: Event) => {
      nativeForeground = (event as CustomEvent<{ foreground?: boolean }>).detail?.foreground !== false;
      sync();
    };
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('moondrive:lifecycle', lifecycle);
    sync();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('moondrive:lifecycle', lifecycle);
    };
  }, [intervalMs]);

  return now;
}
