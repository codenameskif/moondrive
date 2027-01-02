import { hydrateGpsTrackFromLocalDb } from './utils/gpsTrack';
import { hydrateCoverArtCache } from './utils/coverArt';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { hydrateAppErrorLog, installGlobalErrorHandlers } from './utils/errorLog.ts';
import { initI18n, readSavedLanguageFromStorage, resolveLanguage } from './utils/i18n.ts';
import './index.css';

installGlobalErrorHandlers();

const scheduleIdleHydration = () => {
  // Restore GPS track first, then perform low-priority disk work one task at a time.
  const tasks: Array<() => Promise<unknown>> = [
    () => hydrateGpsTrackFromLocalDb(),
    () => hydrateAppErrorLog(),
    () => hydrateCoverArtCache(),
    () => import('./utils/osmRoadData.ts').then(m => m.hydrateOsmRoadCacheFromLocalDb()),
    () => import('./utils/localDb.ts').then(db => db.readAutoOptimizeDbFromStorage() ? db.optimizeLocalDb({ force: false }) : null),
  ];
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  let timer: number | undefined, idle: number | undefined;
  let running = false, nativeForeground = true;
  const visible = () => nativeForeground && !document.hidden;
  const cancelPending = () => {
    if (timer !== undefined) window.clearTimeout(timer);
    if (idle !== undefined) win.cancelIdleCallback?.(idle);
    timer = idle = undefined;
  };
  const schedule = (delay: number) => {
    if (!visible() || running || timer !== undefined || idle !== undefined || !tasks.length) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      if (!visible()) return;
      if (win.requestIdleCallback) idle = win.requestIdleCallback(next, { timeout: 5000 });
      else next();
    }, delay);
  };
  const onVisibility = () => {
    if (!visible()) cancelPending();
    else schedule(1000);
  };
  const onLifecycle = (event: Event) => {
    nativeForeground = (event as CustomEvent<{ foreground?: boolean }>).detail?.foreground !== false;
    onVisibility();
  };
  const cleanup = () => {
    cancelPending();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('moondrive:lifecycle', onLifecycle);
  };
  function next() {
    idle = undefined;
    if (!visible() || running || !tasks.length) return;
    running = true;
    const task = tasks.shift()!;
    void Promise.resolve().then(task).catch(() => {}).finally(() => {
      running = false;
      if (tasks.length) schedule(1600);
      else cleanup();
    });
  }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('moondrive:lifecycle', onLifecycle);
  schedule(1500);
};

const mountApp = () => {
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
  scheduleIdleHydration();
};

const initialLanguage = readSavedLanguageFromStorage();
if (resolveLanguage(initialLanguage) === 'ru') {
  void initI18n(initialLanguage);
  mountApp();
} else {
  void initI18n(initialLanguage).finally(mountApp);
}

