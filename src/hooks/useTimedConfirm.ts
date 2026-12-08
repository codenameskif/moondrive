import { useEffect, useState } from 'react';

/**
 * Shared 2-step confirmation state for destructive actions on touch head-unit screens.
 * Automatically resets pending state after `timeoutMs` so the UI never gets stuck.
 */
export function useTimedConfirm<T extends string | boolean = string>(timeoutMs = 5500) {
  const [pending, setPending] = useState<T | null>(null);

  useEffect(() => {
    if (pending === null || pending === false) return;
    const id = window.setTimeout(() => setPending(null), timeoutMs);
    return () => window.clearTimeout(id);
  }, [pending, timeoutMs]);

  return [pending, setPending] as const;
}
