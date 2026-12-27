import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { hydrateAppErrorLog, installGlobalErrorHandlers } from './utils/errorLog.ts';
import { initI18n, readSavedLanguageFromStorage, resolveLanguage } from './utils/i18n.ts';
import './index.css';

installGlobalErrorHandlers();

const scheduleIdleHydration = () => {
  // Do not compete with the first paint; yield between independent disk/cache tasks.
  const tasks: Array<()=>Promise<unknown>>=[
    ()=>hydrateAppErrorLog(),
    ()=>import('./utils/coverArt.ts').then(m=>m.hydrateCoverArtCache()),
    ()=>import('./utils/osmRoadData.ts').then(m=>m.hydrateOsmRoadCacheFromLocalDb()),
    ()=>import('./utils/localDb.ts').then(db=>db.readAutoOptimizeDbFromStorage()?db.optimizeLocalDb({force:false}):null),
  ];
  const win=window as Window&{requestIdleCallback?:(cb:()=>void,opts?:{timeout:number})=>number};
  const next=()=>{
    if(document.hidden){window.setTimeout(next,3000);return;}
    const task=tasks.shift();
    if(!task)return;
    Promise.resolve().then(task).catch(()=>{}).finally(()=>window.setTimeout(schedule,1600));
  };
  const schedule=()=>{if(win.requestIdleCallback)win.requestIdleCallback(next,{timeout:5000});else next();};
  // Keep GPS storage restoration on the former early-idle schedule, before low-priority cache warming.
  const restoreGps=()=>void import('./utils/gpsTrack.ts').then(m=>m.hydrateGpsTrackFromLocalDb()).catch(()=>{});
  if(win.requestIdleCallback)win.requestIdleCallback(restoreGps,{timeout:2500});
  else window.setTimeout(restoreGps,1500);
  window.setTimeout(schedule,5000);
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

