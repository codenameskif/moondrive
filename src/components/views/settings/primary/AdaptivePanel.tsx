import { ADAPTIVE_LABELS } from '../../../../data/adaptiveLabels';
import { useEffect, useState } from 'react';
import { Activity, ChevronDown, Copy, Download, Gauge } from 'lucide-react';
import { useAdaptive } from '../../../../contexts/AdaptiveContext';
import { PERFORMANCE_MODES, type PerformanceMode } from '../../../../utils/adaptive';
import { getNativeBridge, parseBridgePayload } from '../../../../utils/nativeBridge';
import { copyDiagnosticText, exportDiagnosticReportFile } from '../../../../utils/errorLog';
import { useScreenFormFactor } from '../../../../hooks/useScreenFormFactor';
import { APP_VERSION } from '../../../../utils/githubUpdater';
import { resolveHeadUnitAccess, type FeatureAccess, type HardwareKey } from '../../../../utils/headUnitCompatibility';
import type { DeviceFeaturesSnapshot, SystemCapabilities } from '../../../../types/nativeBridge';
import type { LauncherSettings } from '../../../../types/launcher';
import { t, useLang } from '../../../../utils/i18n';
const MODE_LABELS:Record<PerformanceMode,string>={adaptive:'Adaptive',lite:'Lite',balanced:'Balanced',ultra:'Ultra'};
export function AdaptivePanel({settings,onUpdateSettings}:{settings:LauncherSettings;onUpdateSettings:(updater:(p:LauncherSettings)=>LauncherSettings)=>void}) {
  useLang();
  const runtime=useAdaptive();
  const [notice,setNotice]=useState('');
  const [expanded,setExpanded]=useState(false);
  const {viewportWidth,viewportHeight}=useScreenFormFactor();
  const [compat,setCompat]=useState<ReturnType<typeof resolveHeadUnitAccess>|null>(null);
  useEffect(()=>{
    if(!expanded)return;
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
  },[expanded]);
  const featureLabel=(key:HardwareKey):string=>{
    switch(key){case 'wifi':return 'Wi-Fi';case 'bluetooth':return 'Bluetooth';case 'gps':return 'GPS';case 'hotspot':return t('Точка доступа');case 'mobileData':return t('Мобильная сеть');case 'fm':return 'FM';case 'volume':return t('Громкость');case 'brightness':return t('Яркость');case 'usb':return 'USB OTG';case 'home':return t('Лаунчер');}
  };
  const accessLabel=(value:FeatureAccess)=>value==='direct'?t('Прямое управление'):value==='settings'?t('Настройки ОС'):value==='present'?t('Доступно'):value==='unavailable'?t('Недоступно'):t('Неизвестно');
  const text=()=>{
    // Deliberately export only performance/capability data: no device IDs, GPS, contacts, or logs.
    return JSON.stringify({version:APP_VERSION,mode:settings.themeSettings.performanceMode??'adaptive',effective:runtime?.effective,device:runtime?.device,web:runtime?.web,sample:runtime?.sample,firstPaintMs:runtime?.startupMs,resolution:{width:viewportWidth,height:viewportHeight,preset:'auto'},capabilities:compat},null,2);
  };
  const mode=settings.themeSettings.performanceMode??'adaptive';
  const info=runtime?.device;
  const unknown=t('Неизвестно');
  const mb=(n?:number)=>n===undefined?unknown:`${n} MB`;
  return <section className="md-adaptive-panel">
    <div className="md-adaptive-row">
      <Gauge size={22}/>
      <div className="md-adaptive-row-label">
        <strong>{t('Adaptive: производительность')}</strong>
        <small>{t('Активный профиль')}: {runtime?MODE_LABELS[runtime.effective]:MODE_LABELS[mode]}</small>
      </div>
      <select aria-label={t('Adaptive: производительность')} className="md-adaptive-select" value={mode} onChange={e=>{const next=e.currentTarget.value as PerformanceMode;onUpdateSettings(p=>({...p,themeSettings:{...p.themeSettings,performanceMode:next}}));}}>
        {PERFORMANCE_MODES.map(m=><option key={m} value={m}>{MODE_LABELS[m]}</option>)}
      </select>
    </div>
    <button type="button" className="md-adaptive-disclosure" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><Activity size={19}/><span>{t('Диагностика Adaptive')}</span><ChevronDown size={18}/></button>
    {expanded&&<div className="md-adaptive-details">
      <p className="text-xs opacity-75 mb-3">{t(ADAPTIVE_LABELS.description)}</p>
      <p className="text-xs opacity-75 mb-3">{mode==='lite'?t('Минимум эффектов, без векторной карты и анимации спектра.'):mode==='adaptive'?t('Автоматические изменения не затрагивают данные автомобиля и настройки Cockpit.'):t('Выбран ручной режим. Ограничения WebView и памяти учитываются.')}</p>
      <dl className="md-adaptive-metrics">
        {[[t('Разрешение интерфейса'),viewportWidth+' × '+viewportHeight+' · '+t('Авто')],[t('Android SDK'),info?.sdkInt??unknown],['WebView',info?.webViewVersion??unknown],[t('Оперативная память'),mb(info?.totalRamMb)],[t('Доступная память'),mb(info?.availableRamMb)],[t('Ядра процессора'),info?.cpuCores??unknown],['WebGL 2',runtime?.web.webgl===true?t('Да'):runtime?.web.webgl===false?t('Нет'):unknown],['BigInt',runtime?runtime.web.bigInt?t('Да'):t('Нет'):unknown],['FPS',runtime?.sample.fps??unknown],[t('Первый кадр интерфейса'),runtime?.startupMs==null?unknown:`${runtime.startupMs} ms`]].map(([label,value],i)=><div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {compat&&<div className="mb-3"><h4 className="text-sm font-semibold mb-2">{t('Совместимость оборудования')}</h4>{(Object.keys(compat) as HardwareKey[]).map(k=><div key={k} className="md-adaptive-capability"><span>{featureLabel(k)}</span><span className={compat[k]==='unavailable'?'opacity-65':'font-medium'}>{accessLabel(compat[k])}</span></div>)}</div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="cockpit-btn" onClick={async()=>setNotice((await copyDiagnosticText(text())).message)}><Copy size={17}/>{t('Копировать отчёт')}</button>
        <button type="button" className="cockpit-btn" onClick={()=>setNotice(exportDiagnosticReportFile(text(),'MoonDrive-adaptive-diagnostics.txt').message)}><Download size={17}/>{t('Сохранить отчёт')}</button>
      </div>
      {notice&&<p role="status" className="text-xs mt-2">{notice}</p>}
      <p className="text-xs opacity-70 mt-2">{t('Отчёт сохраняется локально и не содержит координат или контактов.')}</p>
    </div>}
  </section>;
}
