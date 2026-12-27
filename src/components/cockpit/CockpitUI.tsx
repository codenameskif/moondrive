import { COCKPIT_LABELS } from '../../data/cockpitLabels';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bluetooth, Car, Check, CircleGauge, Compass, Copy, Grid2X2, LayoutGrid, Moon, Music, Navigation, Pencil, Phone, Plus, Radio, RotateCcw, Settings, SlidersHorizontal, Sun, Trash2, Video, Wifi, X, type LucideIcon } from 'lucide-react';
import { DOCK_CATALOG, WIDGET_CATALOG } from '../../data/defaults';
import type { BackgroundStyle, WidgetId } from '../../types/launcher';
import { t } from '../../utils/i18n';
import { canPlace, COCKPIT_ACTIONS, COCKPIT_BACKGROUNDS, COCKPIT_WIDGETS, CONTROL_TILES, findFreePlacement, getCockpitPreset, sanitizeCockpitSettings, swapCockpitPlacements, type CockpitAction, type CockpitDesktop, type CockpitPlacement, type CockpitSettings, type ControlTile } from '../../utils/cockpit';

const ACTION_ICONS: Partial<Record<CockpitAction,LucideIcon>> = {navi:Navigation,media:Music,phone:Phone,apps:LayoutGrid,radio:Radio,vehicle:Car,obd:CircleGauge,connectivity:Wifi,settings:Settings,theme:Moon,carplay:Phone,android_auto:Car,dvr:Video,cam360:Video};
const CONTROL_INFO: Partial<Record<ControlTile,{label:string;icon:LucideIcon}>> = {
  wifi:{label:'Wi-Fi',icon:Wifi},bluetooth:{label:'Bluetooth',icon:Bluetooth},gps:{label:'GPS',icon:Compass},hotspot:{label:COCKPIT_LABELS.hotspot,icon:Wifi},theme:{label:COCKPIT_LABELS.night,icon:Moon},
};
function controlLabel(id:ControlTile) {return t(CONTROL_INFO[id]?.label ?? DOCK_CATALOG[id as CockpitAction].label);}
function controlIcon(id:ControlTile) {return CONTROL_INFO[id]?.icon ?? ACTION_ICONS[id as CockpitAction] ?? Grid2X2;}
const desktopName=(desktop:CockpitDesktop)=>desktop.name;
export function CockpitToolbar({settings,desktop,onSelect,onEdit,onControl,onAction,actionAvailable,editingAllowed}:{settings:CockpitSettings;desktop:CockpitDesktop;onSelect:(id:string)=>void;onEdit:()=>void;onControl:()=>void;onAction:(id:CockpitAction)=>void;actionAvailable:(id:CockpitAction)=>boolean;editingAllowed:boolean}) {
  return <div className="cockpit-toolbar" data-gesture-ignore="true">
    <div className="cockpit-tabs car-scroll" role="group" aria-label={t('Рабочие столы')}>
      {settings.desktops.map(d=><button key={d.id} type="button" className="cockpit-tab" aria-pressed={d.id===desktop.id} onClick={()=>onSelect(d.id)}>{desktopName(d)}</button>)}
    </div>
    <div className="cockpit-actions car-scroll" role="group" aria-label={t('Быстрые действия')}>
      {desktop.quickActions.filter(actionAvailable).map(id=>{const Icon=ACTION_ICONS[id]??Grid2X2;return <button className="cockpit-icon-btn" key={id} aria-label={t(DOCK_CATALOG[id].label)} title={t(DOCK_CATALOG[id].label)} onClick={()=>onAction(id)}><Icon size={20}/></button>;})}
    </div>
    <div className="cockpit-toolbar-end">
      {settings.autoSwitch && <span className="cockpit-auto-dot" title={t('Автопереключение рабочих столов')}>AUTO</span>}
      <button className="cockpit-icon-btn" disabled={!editingAllowed} onClick={onEdit} title={t('Настроить Cockpit')} aria-label={t('Настроить Cockpit')}><Pencil size={19}/></button>
      <button className="cockpit-icon-btn cockpit-control-btn" onClick={onControl} title={t('Центр управления')} aria-label={t('Центр управления')}><SlidersHorizontal size={22}/></button>
    </div>
  </div>;
}

export function CockpitDialog({title,onClose,children,wide=false}:{title:string;onClose:()=>void;children:ReactNode;wide?:boolean}) {
  const panel=useRef<HTMLDivElement>(null);
  const closeRef=useRef(onClose);
  closeRef.current=onClose;
  useEffect(()=>{
    const prev=document.activeElement as HTMLElement|null;
    panel.current?.focus();
    function key(e:KeyboardEvent){
      if(e.key==='Escape'){e.preventDefault();closeRef.current();return;}
      if(e.key!=='Tab')return;
      const nodes=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')??[]);
      if(!nodes.length)return;
      if(e.shiftKey && (document.activeElement===nodes[0] || document.activeElement===panel.current)){e.preventDefault();nodes[nodes.length-1]?.focus();}
      else if(!e.shiftKey && (document.activeElement===nodes[nodes.length-1]||document.activeElement===panel.current)){e.preventDefault();nodes[0].focus();}
    }
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('keydown',key);if(prev?.isConnected)prev.focus();};
  },[]);
  return <div className="cockpit-dialog-backdrop" data-gesture-ignore="true" onClick={onClose}>
    <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={'cockpit-dialog '+(wide?'cockpit-dialog-wide':'')} onClick={e=>e.stopPropagation()}>
      <header className="cockpit-dialog-header"><div><div className="cockpit-eyebrow">MOONDRIVE 1.4</div><h2>{title}</h2></div><button className="cockpit-icon-btn" onClick={onClose} aria-label={t('Закрыть')}><X size={24}/></button></header>
      {children}
    </div>
  </div>;
}
function reorder<T>(arr:T[],item:T,delta:number):T[] {
  const next=[...arr],index=next.indexOf(item),to=index+delta;
  if(index<0||to<0||to>=next.length)return next;
  [next[index],next[to]]=[next[to],next[index]];return next;
}
export function CockpitEditor({settings,onSave,onClose}:{settings:CockpitSettings;onSave:(settings:CockpitSettings)=>void;onClose:()=>void}) {
  const [draft,setDraft]=useState(()=>sanitizeCockpitSettings(settings));
  const [tab,setTab]=useState<'layout'|'control'>('layout');
  const [selected,setSelected]=useState<WidgetId|null>(null);
  const desktop=draft.desktops.find(d=>d.id===draft.activeDesktopId)!;
  const item=desktop.placements.find(p=>p.widget===selected);
  const others=desktop.placements.filter(p=>p.widget!==selected);
  const change=(patch:Partial<CockpitDesktop>)=>setDraft(prev=>({...prev,desktops:prev.desktops.map(d=>d.id===desktop.id?{...d,...patch}:d)}));
  const changeItem=(patch:Partial<CockpitPlacement>)=>{
    if(!item)return;
    const next={...item,...patch};
    if(canPlace(next,others))change({placements:desktop.placements.map(p=>p.widget===item.widget?next:p)});
  };
  const add=(widget:WidgetId)=>{
    const placement=findFreePlacement(widget,desktop.placements);
    if(placement){change({placements:[...desktop.placements,placement]});setSelected(widget);}
  };
  const duplicate=()=>{
    if(draft.desktops.length>=8)return;
    const id='custom-'+Date.now().toString(36);
    const source=desktop.id==='classic'?getCockpitPreset('cockpit')!:desktop;
    setDraft(prev=>({...prev,activeDesktopId:id,desktops:[...prev.desktops,{...source,id,name:(desktop.name+' +').slice(0,24),placements:source.placements.map(p=>({...p})),quickActions:[...source.quickActions]}]}));
    setSelected(null);
  };
  const removeDesktop=()=>{
    if(!desktop.id.startsWith('custom-'))return;
    setDraft(prev=>({...prev,activeDesktopId:'cockpit',desktops:prev.desktops.filter(d=>d.id!==desktop.id)}));setSelected(null);
  };
  const full=desktop.placements.reduce((n,p)=>n+p.w*p.h,0)>=6;
  return <CockpitDialog title={t('Настроить Cockpit')} onClose={onClose} wide>
    <div className="cockpit-editor-tabs"><button aria-pressed={tab==='layout'} onClick={()=>setTab('layout')}>{t('Рабочие столы')}</button><button aria-pressed={tab==='control'} onClick={()=>setTab('control')}>{t('Центр управления')}</button></div>
    <div className="cockpit-dialog-body car-scroll">
      {tab==='layout'?<>
        <div className="cockpit-editor-top"><label className="cockpit-field">{t('Рабочий стол')}<select value={desktop.id} onChange={e=>{setDraft(p=>({...p,activeDesktopId:e.target.value}));setSelected(null);}}>{draft.desktops.map(d=><option key={d.id} value={d.id}>{desktopName(d)}</option>)}</select></label>
          <button className="cockpit-btn" disabled={draft.desktops.length>=8} onClick={duplicate}><Copy size={17}/>{t('Дублировать')}</button>
          {desktop.id.startsWith('custom-')?<button className="cockpit-btn" onClick={removeDesktop}><Trash2 size={17}/>{t('Удалить')}</button>:<button className="cockpit-btn" onClick={()=>{const preset=getCockpitPreset(desktop.id);if(preset)change({...preset,appsWidgetApps:undefined,pinnedContacts:undefined,vehicleWidgetMetrics:undefined});setSelected(null);}}><RotateCcw size={17}/>{t('Сбросить')}</button>}
        </div>
        <div className="cockpit-editor-grid">
          <div className="cockpit-editor-card">
            <label className="cockpit-field">{t('Название рабочего стола')}<input aria-label={t('Название рабочего стола')} maxLength={24} value={desktop.name} onChange={e=>change({name:e.target.value})}/></label>
            {desktop.id==='classic'?<p className="cockpit-note">{t('Classic сохраняет прежнюю сетку и настройки виджетов. Настройте её долгим нажатием на виджет.')}</p>:<>
              <div className="cockpit-preview" aria-label={t('Сетка виджетов')}>
                {Array.from({length:6},(_,i)=>{const x=i%3,y=Math.floor(i/3);return <button key={i} className="cockpit-preview-cell" style={{gridColumn:x+1,gridRow:y+1}} disabled={!item||!canPlace({...item,x,y},others)} onDragOver={e=>{if(item&&canPlace({...item,x,y},others))e.preventDefault();}} onDrop={e=>{e.preventDefault();const widget=e.dataTransfer.getData('text/plain');const moving=desktop.placements.find(p=>p.widget===widget);if(moving&&canPlace({...moving,x,y},desktop.placements.filter(p=>p.widget!==widget))){change({placements:desktop.placements.map(p=>p.widget===widget?{...p,x,y}:p)});setSelected(moving.widget);}}} aria-label={`${t(COCKPIT_LABELS.move)} ${x+1}, ${y+1}`} onClick={()=>changeItem({x,y})}><Plus size={18}/></button>;})}
                {desktop.placements.map(p=><button key={p.widget} draggable onDragStart={e=>{setSelected(p.widget);e.dataTransfer.setData('text/plain',p.widget);}} className="cockpit-preview-widget"  aria-pressed={selected===p.widget} style={{gridColumn:`${p.x+1} / span ${p.w}`,gridRow:`${p.y+1} / span ${p.h}`}} onDragOver={e=>{if(selected&&swapCockpitPlacements(desktop.placements,selected,p.widget))e.preventDefault();}} onDrop={e=>{e.preventDefault();const first=e.dataTransfer.getData('text/plain') as WidgetId;const next=swapCockpitPlacements(desktop.placements,first,p.widget);if(next)change({placements:next});}} onClick={()=>setSelected(p.widget)}>{t(WIDGET_CATALOG[p.widget].title)}<small>{p.w} × {p.h}</small></button>)}
              </div>
              <p className="cockpit-note">{desktop.placements.reduce((n,p)=>n+p.w*p.h,0)} / 6 · {t('Выберите виджет, затем свободную ячейку или размер.')}</p>
              {item&&<div className="cockpit-widget-tools"><strong>{t(WIDGET_CATALOG[item.widget].title)}</strong>
                <label className="cockpit-field">{t(COCKPIT_LABELS.swap)}<select value="" onChange={e=>{const next=swapCockpitPlacements(desktop.placements,item.widget,e.target.value as WidgetId);if(next)change({placements:next});}}><option value="">{t('Выбрать виджет')}</option>{others.filter(p=>swapCockpitPlacements(desktop.placements,item.widget,p.widget)).map(p=><option key={p.widget} value={p.widget}>{t(WIDGET_CATALOG[p.widget].title)}</option>)}</select></label>
                <div className="cockpit-flex">{[[1,1],[1,2],[2,1],[2,2],[3,1],[3,2]].map(([w,h])=><button key={`${w}x${h}`} className="cockpit-btn" aria-pressed={item.w===w&&item.h===h} disabled={!canPlace({...item,w,h},others)} onClick={()=>changeItem({w,h})}>{w}×{h}</button>)}</div>
                <div className="cockpit-flex">{([[ArrowLeft,-1,0],[ArrowRight,1,0],[ArrowUp,0,-1],[ArrowDown,0,1]] as [LucideIcon,number,number][]).map(([Icon,dx,dy],i)=><button key={i} className="cockpit-icon-btn" aria-label={`${t(COCKPIT_LABELS.move)} ${['←','→','↑','↓'][i]}`} disabled={!canPlace({...item,x:item.x+dx,y:item.y+dy},others)} onClick={()=>changeItem({x:item.x+dx,y:item.y+dy})}><Icon size={18}/></button>)}<button className="cockpit-btn" onClick={()=>{change({placements:others});setSelected(null);}}><Trash2 size={18}/>{t('Удалить')}</button></div>
              </div>}
              <label className="cockpit-field">{t('Добавить виджет')}<select aria-label={t('Добавить виджет')} value="" disabled={full} onChange={e=>add(e.target.value as WidgetId)}><option value="">{full?t('Нет свободных ячеек'):t('Выбрать виджет')}</option>{COCKPIT_WIDGETS.filter(w=>!desktop.placements.some(p=>p.widget===w)).map(w=><option key={w} value={w}>{t(WIDGET_CATALOG[w].title)}</option>)}</select></label>
            </>}
          </div>
          <div className="cockpit-editor-card">
            {desktop.id!=='classic'&&<><label className="cockpit-field">{t('Фон')}<select value={desktop.background??''} onChange={e=>change({background:(e.target.value as BackgroundStyle)||null})}><option value="">{t('Системный')}</option>{COCKPIT_BACKGROUNDS.map(b=><option key={b} value={b}>{b}</option>)}</select></label>
              <label className="cockpit-field">{t('Стиль виджетов')}<select value={desktop.style} onChange={e=>change({style:e.target.value as CockpitDesktop['style']})}><option value="compact">{t('Компактный')}</option><option value="expanded">{t(COCKPIT_LABELS.expanded)}</option></select></label></>}
            <strong>{t('Быстрые действия')} · {desktop.quickActions.length}/5</strong>
            <div className="cockpit-order-list">{desktop.quickActions.map((id,i)=><div className="cockpit-order-row" key={id}><span>{t(DOCK_CATALOG[id].label)}</span><button aria-label={t(COCKPIT_LABELS.up)} disabled={i===0} onClick={()=>change({quickActions:reorder(desktop.quickActions,id,-1)})}><ArrowUp size={16}/></button><button aria-label={t('Ниже')} disabled={i===desktop.quickActions.length-1} onClick={()=>change({quickActions:reorder(desktop.quickActions,id,1)})}><ArrowDown size={16}/></button><button aria-label={t('Удалить')} onClick={()=>change({quickActions:desktop.quickActions.filter(a=>a!==id)})}><X size={18}/></button></div>)}</div>
            <label className="cockpit-field">{t('Добавить действие')}<select value="" disabled={desktop.quickActions.length>=5} onChange={e=>change({quickActions:[...desktop.quickActions,e.target.value as CockpitAction]})}><option value="">{t('Выбрать действие')}</option>{COCKPIT_ACTIONS.filter(a=>!desktop.quickActions.includes(a)).map(a=><option key={a} value={a}>{t(DOCK_CATALOG[a].label)}</option>)}</select></label>
            <label className="cockpit-switch-row"><input type="checkbox" checked={draft.autoSwitch} onChange={e=>setDraft(p=>({...p,autoSwitch:e.target.checked}))}/><span>{t('Автопереключение рабочих столов')}</span></label>
            <p className="cockpit-note">{t('Стоянка → Minimal, город → Cockpit, трасса → Navigation. Только при наличии достоверной скорости.')}</p>
          </div>
        </div>
      </>:<div className="cockpit-editor-card"><p className="cockpit-note">{t(COCKPIT_LABELS.tileHelp)}</p>
        {draft.controlTiles.map((id,i)=><div className="cockpit-order-row" key={id}><span>{controlLabel(id)}</span><button aria-label={t(COCKPIT_LABELS.up)} disabled={!i} onClick={()=>setDraft(p=>({...p,controlTiles:reorder(p.controlTiles,id,-1)}))}><ArrowUp size={16}/></button><button aria-label={t('Ниже')} disabled={i===draft.controlTiles.length-1} onClick={()=>setDraft(p=>({...p,controlTiles:reorder(p.controlTiles,id,1)}))}><ArrowDown size={16}/></button><button aria-label={t('Удалить')} onClick={()=>setDraft(p=>({...p,controlTiles:p.controlTiles.filter(x=>x!==id)}))}><X size={18}/></button></div>)}
        <label className="cockpit-field">{t('Добавить плитку')}<select value="" onChange={e=>setDraft(p=>({...p,controlTiles:[...p.controlTiles,e.target.value as ControlTile]}))}><option value="">{t('Выбрать действие')}</option>{CONTROL_TILES.filter(a=>!draft.controlTiles.includes(a)).map(a=><option key={a} value={a}>{controlLabel(a)}</option>)}</select></label>
        <button className="cockpit-btn" onClick={()=>setDraft(p=>({...p,controlTiles:[...CONTROL_TILES]}))}><RotateCcw size={18}/>{t('Сбросить')}</button>
      </div>}
    </div>
    <footer className="cockpit-dialog-footer"><button className="cockpit-btn" onClick={onClose}>{t('Отмена')}</button><button className="cockpit-primary" onClick={()=>onSave(sanitizeCockpitSettings(draft))}><Check size={20}/>{t('Сохранить')}</button></footer>
  </CockpitDialog>;
}

export interface ControlState {id:ControlTile; active?:boolean; detail?:string; onClick:()=>void}
export function ControlCenter({tiles,onClose,onEdit,editingAllowed,volume,brightness,effectiveVolume,effectiveBrightness,onVolume,onBrightness,muted,onMute,playing,onPlay,onPrev,onNext,feedback,native,volumeNative,brightnessNative,autoBrightness}:{tiles:ControlState[];onClose:()=>void;onEdit:()=>void;editingAllowed:boolean;volume:number;brightness:number;effectiveVolume:number;effectiveBrightness:number;onVolume:(n:number)=>void;onBrightness:(n:number)=>void;muted:boolean;onMute:()=>void;playing:boolean;onPlay:()=>void;onPrev:()=>void;onNext:()=>void;feedback?:string;native:boolean;volumeNative:boolean;brightnessNative:boolean;autoBrightness:boolean}) {
  return <CockpitDialog title={t('Центр управления')} onClose={onClose} wide>
    <div className="cockpit-dialog-body car-scroll">
      {!native&&<p className="cockpit-note">{t('Веб-режим: системные переключатели доступны на Android-устройстве.')}</p>}
      <div className="cockpit-controls">
        <div className="cockpit-slider-card"><Music size={23}/><label className="cockpit-field">{t('Громкость')} · {volume}%<input type="range" min={0} max={100} value={volume} onChange={e=>onVolume(+e.target.value)}/></label><button className="cockpit-btn" aria-pressed={muted} onClick={onMute}>{muted?t('Включить звук'):t(COCKPIT_LABELS.mute)}</button><small>{volumeNative?t('Системная'):t('Внутри лаунчера')} · {t('Фактически')}: {Math.round(effectiveVolume)}%</small></div>
        <div className="cockpit-slider-card"><Sun size={23}/><label className="cockpit-field">{t('Яркость')} · {brightness}%<input type="range" min={5} max={100} value={brightness} onChange={e=>onBrightness(+e.target.value)}/></label><small>{brightnessNative?t('Системная'):t(COCKPIT_LABELS.software)} · {t('Фактически')}: {Math.round(effectiveBrightness)}%{autoBrightness?' · AUTO':''}</small></div>
        <div className="cockpit-slider-card cockpit-playback"><Music size={23}/><strong>{t('Мультимедиа')}</strong><div className="cockpit-flex"><button className="cockpit-icon-btn" onClick={onPrev} aria-label={t('Предыдущий трек')}>⏮</button><button className="cockpit-primary" onClick={onPlay} aria-label={playing?t('Пауза'):t('Воспроизвести')}>{playing?'Ⅱ':'▶'}</button><button className="cockpit-icon-btn" onClick={onNext} aria-label={t('Следующий трек')}>⏭</button></div></div>
      </div>
      {feedback&&<p className="cockpit-feedback" role="status">{feedback}</p>}
      <div className="cockpit-tile-grid">{tiles.map(({id,active,detail,onClick})=>{const Icon=controlIcon(id);return <button key={id} className="cockpit-tile" aria-pressed={active} onClick={onClick}><Icon size={23}/><span>{controlLabel(id)}</span>{detail&&<small>{detail}</small>}</button>;})}</div>
    </div>
    <footer className="cockpit-dialog-footer"><button className="cockpit-btn" disabled={!editingAllowed} onClick={onEdit}><Pencil size={17}/>{t('Настроить Cockpit')}</button><button className="cockpit-primary" onClick={onClose}>{t('Готово')}</button></footer>
  </CockpitDialog>;
}
