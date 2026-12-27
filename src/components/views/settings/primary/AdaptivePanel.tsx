import { ADAPTIVE_LABELS } from '../../../../data/adaptiveLabels';
import { useEffect, useState } from 'react';
import { Activity, Copy, Download, Gauge } from 'lucide-react';
import { useAdaptive } from '../../../../contexts/AdaptiveContext';
import { PERFORMANCE_MODES, type PerformanceMode } from '../../../../utils/adaptive';
import { getNativeBridge, parseBridgePayload } from '../../../../utils/nativeBridge';
import { copyDiagnosticText, exportDiagnosticReportFile } from '../../../../utils/errorLog';
import { RESOLUTION_PRESETS } from '../../../../utils/screenLayout';
import { resolveHeadUnitAccess, type FeatureAccess, type HardwareKey } from '../../../../utils/headUnitCompatibility';
import type { DeviceFeaturesSnapshot, SystemCapabilities } from '../../../../types/nativeBridge';
import type { LauncherSettings, ResolutionPreset } from '../../../../types/launcher';
import { t, useLang } from '../../../../utils/i18n';
const MODE_LABELS:Record<PerformanceMode,string>={adaptive:'Adaptive',lite:'Lite',balanced:'Balanced',ultra:'Ultra'};
export function AdaptivePanel({settings,onUpdateSettings}:{settings:LauncherSettings;onUpdateSettings:(updater:(p:LauncherSettings)=>LauncherSettings)=>void}) {
  useLang();
  const runtime=useAdaptive();
  const [notice,setNotice]=useState('');
  const [compat,setCompat]=useState<ReturnType<typeof resolveHeadUnitAccess>|null>(null);
  useEffect(()=>{
    const read=()=>{
      try {
        const bridge=getNativeBridge();
        const f=parseBridgePayload<Partial<DeviceFeaturesSnapshot>>(bridge?.getDeviceFeatures?.());
        const c=parseBridgePayload<Partial<SystemCapabilities>>(bridge?.getSystemCapabilities?.());
        setCompat(resolveHeadUnitAccess(!!bridge,f,c,{toggle:typeof bridge?.setHardwareModule==='function',settings:typeof bridge?.openSystemSettings==='function'}));
      }catch{setCompat(null);}
    };
    read();
    // Snapshot only on opening the diagnosis panel; do not query on high-frequency native events.
  },[]);
  const featureLabel=(key:HardwareKey):string=>{
    switch(key){case 'wifi':return 'Wi-Fi';case 'bluetooth':return 'Bluetooth';case 'gps':return 'GPS';case 'hotspot':return t('Точка доступа');case 'mobileData':return t('Мобильная сеть');case 'fm':return 'FM';case 'volume':return t('Громкость');case 'brightness':return t('Яркость');case 'usb':return 'USB OTG';case 'home':return t('Лаунчер');}
  };
  const accessLabel=(value:FeatureAccess)=>value==='direct'?t('Прямое управление'):value==='settings'?t('Настройки ОС'):value==='present'?t('Доступно'):value==='unavailable'?t('Недоступно'):t('Неизвестно');
  const text=()=>{
    // Deliberately export only performance/capability data: no device IDs, GPS, contacts, or logs.
    return JSON.stringify({version:'1.5.0',mode:settings.themeSettings.performanceMode??'adaptive',effective:runtime?.effective,device:runtime?.device,web:runtime?.web,sample:runtime?.sample,firstPaintMs:runtime?.startupMs,resolution:{width:window.innerWidth,height:window.innerHeight,preset:settings.launcherLayout.resolutionPreset},capabilities:compat},null,2);
  };
  const mode=settings.themeSettings.performanceMode??'adaptive';
  const info=runtime?.device;
  const unknown=t('Неизвестно');
  const mb=(n?:number)=>n===undefined?unknown:`${n} MB`;
  return <section className="rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#222222] p-4 space-y-4">
    <div className="flex items-center gap-3"><Gauge className="w-6 h-6 text-[var(--accent-color)]"/><div className="min-w-0"><h3 className="font-semibold text-base">{t('Adaptive: производительность')}</h3><p className="text-xs text-zinc-600 dark:text-zinc-400">{t(ADAPTIVE_LABELS.description)}</p></div></div>
    <div className="grid grid-cols-2 gap-2">
      {PERFORMANCE_MODES.map(m=><button type="button" key={m} aria-pressed={mode===m} className={`min-h-[44px] rounded-xl px-3 text-sm font-semibold ${mode===m?'bg-[var(--accent-color)] text-[var(--accent-contrast)]':'bg-zinc-200 dark:bg-zinc-700'}`} onClick={()=>onUpdateSettings(p=>({...p,themeSettings:{...p.themeSettings,performanceMode:m}}))}>{MODE_LABELS[m]}</button>)}
    </div>
    <p className="text-sm">{t('Активный профиль')}: <strong>{runtime?MODE_LABELS[runtime.effective]:MODE_LABELS[mode]}</strong></p>
    <p className="text-xs text-zinc-600 dark:text-zinc-400">{mode==='lite'?t('Минимум эффектов, без векторной карты и анимации спектра.'):mode==='adaptive'?t('Автоматические изменения не затрагивают данные автомобиля и настройки Cockpit.'):t('Выбран ручной режим. Ограничения WebView и памяти учитываются.')}</p>
    <label className="block text-sm font-medium">{t('Разрешение интерфейса')}
      <select className="mt-2 w-full min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3" value={settings.launcherLayout.resolutionPreset} onChange={e=>onUpdateSettings(p=>({...p,launcherLayout:{...p.launcherLayout,resolutionPreset:e.target.value as ResolutionPreset}}))}>
        <option value="auto">{t('Авто')}</option>{RESOLUTION_PRESETS.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
    </label>
    <div className="flex items-center gap-2 pt-2"><Activity size={20}/><h4 className="font-semibold">{t('Диагностика Adaptive')}</h4></div>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
      {[[t('Android SDK'),info?.sdkInt??unknown],['WebView',info?.webViewVersion??unknown],[t('Оперативная память'),mb(info?.totalRamMb)],[t('Доступная память'),mb(info?.availableRamMb)],[t('Ядра процессора'),info?.cpuCores??unknown],['WebGL 2',runtime?.web.webgl===true?t('Да'):runtime?.web.webgl===false?t('Нет'):unknown],['BigInt',runtime?runtime.web.bigInt?t('Да'):t('Нет'):unknown],['FPS',runtime?.sample.fps??unknown],[t('Первый кадр интерфейса'),runtime?.startupMs==null?unknown:`${runtime.startupMs} ms`]].map(([label,value],i)=><div key={i} className="rounded-lg p-2 bg-white dark:bg-zinc-800 min-w-0"><dt className="opacity-70">{label}</dt><dd className="font-semibold break-words mt-1">{value}</dd></div>)}
    </dl>
    {compat&&<div className="space-y-1"><h4 className="text-sm font-semibold">{t('Совместимость оборудования')}</h4>{(Object.keys(compat) as HardwareKey[]).map(k=><div key={k} className="flex justify-between gap-3 py-1 text-xs"><span>{featureLabel(k)}</span><span className={compat[k]==='unavailable'?'opacity-65':'font-medium'}>{accessLabel(compat[k])}</span></div>)}</div>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="cockpit-btn" onClick={async()=>setNotice((await copyDiagnosticText(text())).message)}><Copy size={17}/>{t('Копировать отчёт')}</button>
      <button type="button" className="cockpit-btn" onClick={()=>setNotice(exportDiagnosticReportFile(text(),'MoonDrive-adaptive-diagnostics.txt').message)}><Download size={17}/>{t('Сохранить отчёт')}</button>
    </div>
    {notice&&<p role="status" className="text-xs">{notice}</p>}
    <p className="text-xs opacity-70">{t('Отчёт сохраняется локально и не содержит координат или контактов.')}</p>
  </section>;
}
