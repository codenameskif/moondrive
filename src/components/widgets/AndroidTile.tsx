import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppWindow, Expand, LayoutGrid, Maximize2, Minimize2, Settings2, X } from 'lucide-react';
import { getNativeBridge } from '../../utils/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { FeatureHelp } from '../FeatureHelp';

type State = {
  slot:number; mode:'empty'|'missing'|'widget'|'panel'|'fallback'; label:string;
  error:string; bound:boolean; app:boolean; window:boolean; launch:boolean;
};

function send(slot:number, action:string, data:object = {}) {
  try { return getNativeBridge()?.cockpitPanel?.(action,slot,JSON.stringify(data)) === true; }
  catch { return false; }
}

export function useAndroidBindings(active:boolean){
  const [bindings,set]=useState<Record<number,State>>({});
  useEffect(()=>{
    if(!active) return;
    const receive=(e:Event)=>{
      const info=(e as CustomEvent<State>).detail;
      if(info && [1,2,3].includes(info.slot)) set(prev=>({...prev,[info.slot]:info}));
    };
    window.addEventListener('moondrive:panel',receive);
    for(const slot of [1,2,3])send(slot,'status');
    return ()=>window.removeEventListener('moondrive:panel',receive);
  },[active]);
  return bindings;
}

export function tileBounds(element:HTMLElement) {
  const r=element.getBoundingClientRect(), w=window.innerWidth, h=window.innerHeight;
  if (!w || !h || r.width<16 || r.height<16 || r.left<0 || r.top<0 || r.right>w || r.bottom>h) return null;
  // A native view is above WebView. Suppress it if the slot is clipped or covered.
  for (const x of [r.left+4,r.right-4,(r.left+r.right)/2]) {
    for (const y of [r.top+4,r.bottom-4,(r.top+r.bottom)/2]) {
      const hit=document.elementFromPoint(x,y);
      if (!hit || !element.contains(hit)) return null;
    }
  }
  return {l:r.left/w,t:r.top/h,r:r.right/w,b:r.bottom/h};
}

function errorMessage(error?:string) {
  switch(error) {
    case 'failed':return t('Не удалось подключить. Попробуйте другой виджет.');
    case 'cancel':return t('Привязка отменена');
    case 'missing':return t('Приложение или виджет недоступны');
    case 'none':return t('Совместимых вариантов нет');
    case 'panel':return t('Панель приложения не ответила');
    case 'noConfig':return t('Виджет не имеет настроек');
    default:return '';
  }
}

const btn='shrink-0 h-10 min-w-10 inline-flex items-center justify-center rounded-xl hover:bg-zinc-500/10 active:scale-95';
const choice='min-h-10 px-3 rounded-xl bg-zinc-500/10 inline-flex items-center justify-center gap-2 text-xs';
export function AndroidTile({slot,editing,full,expand}:{slot:number;editing:boolean;full:boolean;expand:()=>void}) {
  useLang();
  const {dropdownsBlocked,modalHostEl,dropdownHostEl}=useLauncherOverlay();
  const [state,setState]=useState<State>();
  const [menu,setMenu]=useState(false);
  const [clearing,confirmClear]=useState(false);
  const [offline,setOffline]=useState(false);
  const area=useRef<HTMLDivElement>(null);
  const supported=Boolean(getNativeBridge()?.cockpitPanel);
  const blocked=editing || dropdownsBlocked || menu || !supported;
  const embedded=state?.mode==='panel'||state?.mode==='widget';
  useEffect(()=>{
    const receive=(event:Event)=>{
      const s=(event as CustomEvent<State>).detail;
      if(s?.slot!==slot)return;
      setState(s);
      setOffline(false);
      if(s.error)setMenu(true);
    };
    window.addEventListener('moondrive:panel',receive);
    if(!send(slot,'status'))setOffline(true);
    const timer=setTimeout(()=>setOffline(true),3200);
    return ()=>{clearTimeout(timer);window.removeEventListener('moondrive:panel',receive)};
  },[slot]);
  useLayoutEffect(()=>{
    const el=area.current;
    if(!el || blocked) {send(slot,'hide');return}
    let frame=0,last='',settle=0;
    const hide=()=>{if(last)send(slot,'hide');last=''};
    const sync=()=>{
      frame=0;
      if(document.hidden || modalHostEl?.childElementCount || dropdownHostEl?.childElementCount ||
        document.querySelector('[aria-modal="true"],[data-help-layer]')) {hide();return}
      const rect=tileBounds(el);
      if(!rect){hide();return}
      const key=JSON.stringify(rect);
      if(key!==last && send(slot,'layout',rect))last=key;
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync)};
    const lifecycle=(e:Event)=>{
      last='';
      if((e as CustomEvent).detail?.foreground){send(slot,'status');schedule()}
    };
    window.addEventListener('moondrive:lifecycle',lifecycle);
    const scroll=()=>{hide();clearTimeout(settle);settle=window.setTimeout(schedule,140)};
    const resize=typeof ResizeObserver!=='undefined'?new ResizeObserver(schedule):null;
    resize?.observe(el);
    const observer=new MutationObserver(schedule);
    for(const target of [modalHostEl,dropdownHostEl])if(target)observer.observe(target,{childList:true});
    window.addEventListener('resize',schedule);
    document.addEventListener('scroll',scroll,true);
    document.addEventListener('visibilitychange',schedule);
    document.addEventListener('animationend',schedule,true);
    const check=window.setInterval(schedule,850);
    schedule();
    return ()=>{
      window.removeEventListener('moondrive:lifecycle',lifecycle);
      resize?.disconnect();observer.disconnect();cancelAnimationFrame(frame);
      clearInterval(check);clearTimeout(settle);
      window.removeEventListener('resize',schedule);
      document.removeEventListener('scroll',scroll,true);
      document.removeEventListener('visibilitychange',schedule);
      document.removeEventListener('animationend',schedule,true);
      send(slot,'hide');
    };
  },[slot,blocked,full,modalHostEl,dropdownHostEl]);
  function invoke(action:string,same=false){
    const title=action==='apps'?t('Приложения'):t('Виджеты Android');
    if(!send(slot,action,{title,same})) {setOffline(true);return}
    if(action!=='launch'&&action!=='window')setMenu(false);
  }
  return <div className="h-full w-full min-h-0 rounded-[var(--md-card-radius)] bg-white dark:bg-[#1B1E24] flex flex-col overflow-hidden text-zinc-900 dark:text-zinc-100" data-android-tile={slot}>
    <div className="flex px-1 items-center shrink-0">
      <div className="px-2 min-w-0 flex-1 truncate font-semibold text-xs">{state?.label || t('Карточка {}',slot)}</div>
      {state?.launch && <button type="button" className={btn} aria-label={t('Открыть приложение')} onClick={()=>invoke('launch')}><AppWindow size={17}/></button>}
      <button className={btn} type="button" aria-label={t('Настройки')} onClick={()=>{confirmClear(false);setMenu(v=>!v)}}>{menu?<X size={17}/>:<Settings2 size={17}/>}</button>
      <button className={btn} type="button" aria-label={full?t('Вернуть виджет в сетку'):t('Развернуть виджет')} onClick={expand}>{full?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
    </div>
    <div ref={area} data-gesture-ignore="true" className="min-h-0 flex-1 overflow-auto car-scroll mx-1 mb-1">
      {editing ? <div className="grid h-full place-items-center"><LayoutGrid size={24}/></div> :
       !supported || (!state && offline) ? <p className="p-2 text-xs">{t('Только Android APK')}</p> :
       menu || !state?.app || !embedded ?
        <div className="flex items-center justify-center flex-wrap gap-1 p-1 text-center">
          {state?.error && <p role="status" className="text-xs w-full">{errorMessage(state.error)}</p>}
          {!menu && state?.app && <>
            {state.launch && <button type="button" className={choice} onClick={()=>invoke('launch')}>{t('Открыть приложение')}</button>}
            {state.window && state.launch && <button type="button" className={choice} onClick={()=>invoke('window')}><Expand size={15}/>{t('В окне')}</button>}
            <button type="button" className={choice} onClick={()=>invoke('widgets',true)}>{t('Виджеты приложения')}</button>
            <FeatureHelp topic="appPanel"/>
          </>}
          {(menu || !state?.app) && <>
            <span className="inline-flex items-center"><button type="button" className={choice} onClick={()=>invoke('widgets')}>{t('Виджеты Android')}</button><FeatureHelp topic="androidWidget"/></span>
            <span className="inline-flex items-center"><button type="button" className={choice} onClick={()=>invoke('apps')}>{t('Приложения')}</button><FeatureHelp topic="appPanel"/></span>
            {state?.bound && <button className={choice} type="button" onClick={()=>invoke('configure')}>{t('Настроить виджет')}</button>}
            {state?.app && (clearing ? <>
              <span className="w-full text-xs">{t('Убрать привязку из этой карточки?')}</span>
              <button type="button" className={choice} onClick={()=>confirmClear(false)}>{t('Отмена')}</button>
              <button type="button" className={choice} onClick={()=>{confirmClear(false);invoke('clear')}}>
                {t('Отвязать')}
              </button>
            </> : <button className={choice} type="button" onClick={()=>confirmClear(true)}>
              {t('Отвязать')}
            </button>)}
          </>}
        </div> : null}
    </div>
  </div>;
}
