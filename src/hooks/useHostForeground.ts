import { useEffect, useState } from 'react';

// One native/browser lifecycle subscription shared by all UI-only work.
let nativeForeground = true;
let pageVisible = true;
const listeners = new Set<(foreground: boolean) => void>();
let lastForeground = true;

export function isHostForeground(): boolean {
  return nativeForeground && pageVisible && (typeof document === 'undefined' || !document.hidden);
}

function publish() {
  const next = isHostForeground();
  if (next === lastForeground) return;
  lastForeground = next;
  listeners.forEach(listener => listener(next));
}
function nativeLifecycle(event: Event) {
  const value = (event as CustomEvent<{foreground?: boolean}>).detail?.foreground;
  if (typeof value !== 'boolean') return;
  nativeForeground = value;
  publish();
}
function pageHide() { pageVisible = false; publish(); }
function pageShow() { pageVisible = true; publish(); }

export function subscribeHostForeground(listener: (foreground: boolean) => void): () => void {
  if (!listeners.size) {
    lastForeground = isHostForeground();
    document.addEventListener('visibilitychange', publish);
    window.addEventListener('moondrive:lifecycle', nativeLifecycle);
    window.addEventListener('pagehide', pageHide);
    window.addEventListener('pageshow', pageShow);
  }
  listeners.add(listener);
  listener(isHostForeground());
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    document.removeEventListener('visibilitychange', publish);
    window.removeEventListener('moondrive:lifecycle', nativeLifecycle);
    window.removeEventListener('pagehide', pageHide);
    window.removeEventListener('pageshow', pageShow);
    nativeForeground = true;
    pageVisible = true;
  };
}

export function useHostForeground(): boolean {
  const [foreground, setForeground] = useState(isHostForeground);
  useEffect(() => subscribeHostForeground(setForeground), []);
  return foreground;
}
