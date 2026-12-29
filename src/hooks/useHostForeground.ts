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
  // A failed module must not prevent GPS, audio or other independent modules from suspending/resuming.
  listeners.forEach(listener => {
    try{listener(next);}catch(error){console.warn('MoonDrive lifecycle subscriber failed',error);}
  });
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
  try{listener(isHostForeground());}catch(error){console.warn('MoonDrive lifecycle subscriber failed',error);}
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
