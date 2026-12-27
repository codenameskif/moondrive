import { COCKPIT_LABELS } from '../../data/cockpitLabels';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bluetooth, Car, Check, ChevronRight, CircleGauge, Compass, Copy, Grid2X2, LayoutGrid, Moon, Music, Navigation, Pencil, Phone, Plus, Radio, RotateCcw, Settings, SkipBack, SkipForward, Play, Pause, Sun, Trash2, Video, Volume2, VolumeX, Wifi, X, type LucideIcon } from 'lucide-react';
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
export type WorkspaceControls = {
  settings:CockpitSettings; desktop:CockpitDesktop;
  onSelect:(id:string)=>void; onAction:(id:CockpitAction)=>void;
  actionAvailable:(id:CockpitAction)=>boolean;
};
export function WorkspaceList({settings,desktop,onSelect,onAction,actionAvailable}:WorkspaceControls) {
  const actions=desktop.quickActions.filter(actionAvailable);
  return <div className="md-workspace-content">
    <div className="md-workspace-list" role="group" aria-label={t('Рабочие столы')}>
      {settings.desktops.map(d=><button type="button" className="md-workspace-option" key={d.id} aria-pressed={d.id===desktop.id} onClick={()=>onSelect(d.id)}>
        <LayoutGrid size={18}/><span>{desktopName(d)}</span>{d.id===desktop.id&&<Check size={18}/>}
      </button>)}
    </div>
    {actions.length>0&&<section className="md-workspace-actions">
      <h3>{t('Быстрые действия')}</h3>
      <div className="md-control-tiles">{actions.map(id=>{const Icon=ACTION_ICONS[id]??Grid2X2;return <button type="button" className="md-control-tile" key={id} onClick={()=>onAction(id)}><Icon size={21}/><span>{t(DOCK_CATALOG[id].label)}</span></button>;})}</div>
    </section>}
  </div>;
}

export function CockpitDialog({title,onClose,children,wide=false,sheet=false,onBack,onEdit}:{title:string;onClose:()=>void;children:ReactNode;wide?:boolean;sheet?:boolean;onBack?:()=>void;onEdit?:()=>void}) {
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
  useEffect(()=>{panel.current?.focus();},[title]);
  return <div className={'cockpit-dialog-backdrop'+(sheet?' md-control-backdrop':'')} data-gesture-ignore="true" onClick={onClose}>
    <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={'cockpit-dialog '+(sheet?'md-control-sheet':wide?'cockpit-dialog-wide':'')} onClick={e=>e.stopPropagation()}>
      <header className={sheet?'md-control-header':'cockpit-dialog-header'}>
        <div className="md-control-heading">{onBack&&<button type="button" className="md-control-icon" onClick={onBack} aria-label={t('Назад')}><ArrowLeft size={22}/></button>}<h2>{title}</h2></div>
        <div className="md-control-header-actions">{onEdit&&<button type="button" className="md-control-icon" onClick={onEdit} title={t('Настроить Cockpit')} aria-label={t('Настроить Cockpit')}><Pencil size={18}/></button>}
        <button type="button" className={sheet?'md-control-icon':'cockpit-icon-btn'} onClick={onClose} aria-label={t('Закрыть')}><X size={22}/></button></div>
      </header>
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
type ControlCenterProps = {
  tiles:ControlState[]; onClose:()=>void; onEdit:()=>void; editingAllowed:boolean;
  volume:number; brightness:number; effectiveVolume:number; effectiveBrightness:number;
  onVolume:(n:number)=>void; onBrightness:(n:number)=>void; muted:boolean; onMute:()=>void;
  playing:boolean; onPlay:()=>void; onPrev:()=>void; onNext:()=>void; feedback?:string;
  volumeNative:boolean; brightnessNative:boolean; autoBrightness:boolean;
  workspace:WorkspaceControls;
};
function ControlSlider({label,value,min=0,onChange,icon:Icon,detail}:{label:string;value:number;min?:number;onChange:(n:number)=>void;icon:LucideIcon;detail?:string}) {
  const fill=Math.max(0,Math.min(100,(value-min)*100/(100-min)));
  return <div className="md-control-level">
    <div className="md-control-level-top"><Icon size={18}/><label>{label}</label><output>{Math.round(value)}%</output></div>
    <div className="md-control-range" style={{'--level-fill':fill+'%'} as CSSProperties}>
      <input aria-label={label} type="range" min={min} max={100} value={value} onChange={e=>onChange(+e.target.value)}/>
    </div>
    {detail&&<small>{detail}</small>}
  </div>;
}
export function ControlCenter({tiles,onClose,onEdit,editingAllowed,volume,brightness,effectiveVolume,effectiveBrightness,onVolume,onBrightness,muted,onMute,playing,onPlay,onPrev,onNext,feedback,volumeNative,brightnessNative,autoBrightness,workspace}:ControlCenterProps) {
  const [page,setPage]=useState<'controls'|'workspaces'>('controls');
  const actualVolume=effectiveVolume!==volume?t('Фактически')+': '+Math.round(effectiveVolume)+'%':undefined;
  const volumeDetail=[volumeNative?undefined:t('Внутри лаунчера'),actualVolume].filter(Boolean).join(' · ')||undefined;
  const brightnessDetail=autoBrightness||effectiveBrightness!==brightness ? t('Фактически')+': '+Math.round(effectiveBrightness)+'%'+(autoBrightness?' · AUTO':'') : brightnessNative?undefined:t(COCKPIT_LABELS.software);
  return <CockpitDialog title={page==='controls'?t('Центр управления'):t('Рабочие столы')} onClose={onClose} sheet
    onBack={page==='workspaces'?()=>setPage('controls'):undefined} onEdit={editingAllowed?onEdit:undefined}>
    <div className="md-control-body car-scroll" key={page}>
      {page==='workspaces'?<WorkspaceList {...workspace}/>:<>
        <div className="md-control-levels">
          <ControlSlider label={t('Громкость')} value={volume} onChange={onVolume} icon={muted?VolumeX:Volume2} detail={volumeDetail}/>
          <ControlSlider label={t('Яркость')} value={brightness} min={5} onChange={onBrightness} icon={Sun} detail={brightnessDetail}/>
        </div>
        <div className="md-control-playback">
          <button type="button" className="md-control-icon md-mute" aria-pressed={muted} onClick={onMute} aria-label={muted?t('Включить звук'):t(COCKPIT_LABELS.mute)}>{muted?<VolumeX size={22}/>:<Volume2 size={22}/>}</button>
          <div className="md-control-player" role="group" aria-label={t('Мультимедиа')}>
            <button type="button" className="md-control-icon" onClick={onPrev} aria-label={t('Предыдущий трек')}><SkipBack size={21}/></button>
            <button type="button" className="md-control-icon md-control-play" onClick={onPlay} aria-label={playing?t('Пауза'):t('Воспроизвести')}>{playing?<Pause size={21} fill="currentColor"/>:<Play size={21} fill="currentColor"/>}</button>
            <button type="button" className="md-control-icon" onClick={onNext} aria-label={t('Следующий трек')}><SkipForward size={21}/></button>
          </div>
          <span className="md-control-playback-spacer" aria-hidden="true"/>
        </div>
        {feedback&&<p className="md-control-feedback" role="status">{feedback}</p>}
        <button type="button" className="md-workspace-entry" onClick={()=>setPage('workspaces')} aria-label={t('Рабочие столы')}>
          <LayoutGrid size={20}/><span>{t('Рабочий стол')}</span><strong>{desktopName(workspace.desktop)}</strong><ChevronRight size={18}/>
        </button>
        {tiles.length>0&&<div className="md-control-tiles">{tiles.map(({id,active,detail,onClick})=>{const Icon=controlIcon(id);return <button type="button" key={id} className="md-control-tile" aria-pressed={active} title={detail} onClick={onClick}><div className="md-control-tile-icon"><Icon size={21}/>{active===true&&<span className="md-control-indicator" aria-hidden="true"/>}</div><span>{controlLabel(id)}</span>{detail&&<small>{detail}</small>}</button>;})}</div>}
      </>}
    </div>
  </CockpitDialog>;
}
