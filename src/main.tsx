import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { hydrateAppErrorLog, installGlobalErrorHandlers } from './utils/errorLog.ts';
import { initI18n, readSavedLanguageFromStorage, resolveLanguage } from './utils/i18n.ts';
import './index.css';

installGlobalErrorHandlers();

const scheduleIdleHydration = () => {
  const run = () => {
    void hydrateAppErrorLog().catch(() => {});
    void import('./utils/coverArt.ts')
      .then((m) => m.hydrateCoverArtCache())
      .catch(() => {});
    void import('./utils/gpsTrack.ts')
      .then((m) => m.hydrateGpsTrackFromLocalDb())
      .catch(() => {});
    void import('./utils/osmRoadData.ts')
      .then((m) => m.hydrateOsmRoadCacheFromLocalDb())
      .catch(() => {})
      .finally(() => {
        void import('./utils/localDb.ts')
          .then((db) => {
            if (db.readAutoOptimizeDbFromStorage()) {
              return db.optimizeLocalDb({ force: false });
            }
            return null;
          })
          .catch(() => {});
      });
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout: 2500 });
  } else {
    globalThis.setTimeout(run, 1500);
  }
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

