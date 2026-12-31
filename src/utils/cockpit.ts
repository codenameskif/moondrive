import type { BackgroundStyle, DockItemId, HomeWidgetStyle, PinnedContactItem, VehicleMetricKey, WidgetId } from '../types/launcher';
import type { HomeGridPlan, PlacedWidget } from './gridLayout';

export const COCKPIT_WIDGETS: WidgetId[] = ['media','vehicle_tpms','clock_weather','speed_trip','apps','clock','weather','contacts','eco','vehicle_metrics','calendar','engine_warmup','maintenance','vehicle_health','map','parking','android_1','android_2','android_3'];
export const COCKPIT_ACTIONS = ['navi','media','phone','apps','radio','vehicle','obd','connectivity','checklist','weather','kit','settings','theme','carplay','android_auto','dvr','cam360'] as const;
export type CockpitAction = typeof COCKPIT_ACTIONS[number];
export const CONTROL_TILES = ['wifi','bluetooth','gps','hotspot','theme','connectivity','navi','media','radio','obd','carplay','android_auto','dvr','cam360','settings'] as const;
export type ControlTile = typeof CONTROL_TILES[number];
export const COCKPIT_BACKGROUNDS: BackgroundStyle[] = ['aero','wave','circuit','topo','hex','radar','horizon','orbit','dragon','crane','kitsune','redmoon','sakura','photo1','photo2'];
export interface CockpitPlacement { widget: WidgetId; x: number; y: number; w: number; h: number }
export interface CockpitDesktop {
  id: string;
  name: string;
  placements: CockpitPlacement[];
  quickActions: CockpitAction[];
  background?: BackgroundStyle | null;
  style: HomeWidgetStyle;
  appsWidgetApps?: DockItemId[];
  pinnedContacts?: PinnedContactItem[];
  vehicleWidgetMetrics?: VehicleMetricKey[];
}
export interface CockpitSettings {
  activeDesktopId: string;
  desktops: CockpitDesktop[];
  autoSwitch: boolean;
  controlTiles: ControlTile[];
}
const p = (widget: WidgetId, x: number, y: number, w = 1, h = 1): CockpitPlacement => ({widget,x,y,w,h});
export const PRESET_IDS = ['cockpit','minimal','navigation','performance','classic'] as const;
const PRESETS: CockpitDesktop[] = [
  { id:'cockpit', name:'Cockpit', style:'compact', background:'orbit', placements:[p('speed_trip',0,0,1,2),p('clock_weather',1,0),p('media',2,0,1,2),p('vehicle_metrics',1,1)], quickActions:['navi','phone','apps'] },
  { id:'minimal', name:'Minimal', style:'compact', background:'horizon', placements:[p('clock_weather',0,0,2),p('media',2,0,1,2),p('apps',0,1,2)], quickActions:['navi','media','phone'] },
  { id:'navigation', name:'Navigation', style:'compact', background:'topo', placements:[p('map',0,0,2,2),p('media',2,0),p('speed_trip',2,1)], quickActions:['navi','media','phone'] },
  { id:'performance', name:'Performance', style:'compact', background:'circuit', placements:[p('speed_trip',0,0,1,2),p('vehicle_metrics',1,0),p('vehicle_tpms',2,0),p('vehicle_health',1,1),p('eco',2,1)], quickActions:['obd','vehicle','checklist'] },
  { id:'classic', name:'Classic', style:'compact', placements:[], quickActions:['navi','media','settings'] },
];
export function getCockpitPreset(id: string): CockpitDesktop | undefined {
  const preset = PRESETS.find(d => d.id === id);
  return preset && {...preset, placements:preset.placements.map(item => ({...item})), quickActions:[...preset.quickActions]};
}
export function defaultCockpitSettings(): CockpitSettings {
  return {activeDesktopId:'classic', desktops:PRESET_IDS.map(id=>getCockpitPreset(id)!), autoSwitch:false, controlTiles:[...CONTROL_TILES]};
}
export function canPlace(placement: CockpitPlacement, others: CockpitPlacement[]): boolean {
  const {x,y,w,h,widget}=placement;
  return COCKPIT_WIDGETS.includes(widget) && [x,y,w,h].every(Number.isInteger) &&
    x>=0 && y>=0 && w>=1 && h>=1 && x+w<=3 && y+h<=2 &&
    others.every(o => o.widget !== widget && (x+w<=o.x || o.x+o.w<=x || y+h<=o.y || o.y+o.h<=y));
}
export function swapCockpitPlacements(placements:CockpitPlacement[], first:WidgetId, second:WidgetId):CockpitPlacement[]|null {
  if(first===second)return null;
  const a=placements.find(p=>p.widget===first), b=placements.find(p=>p.widget===second);
  if(!a||!b)return null;
  const next=placements.map(p=>p.widget===first?{...p,x:b.x,y:b.y}:p.widget===second?{...p,x:a.x,y:a.y}:p);
  return next.every((p,i)=>canPlace(p,next.filter((_,j)=>i!==j)))?next:null;
}
export function findFreePlacement(widget: WidgetId, others: CockpitPlacement[], w=1, h=1): CockpitPlacement | null {
  for(let y=0;y<2;y++) for(let x=0;x<3;x++) {
    const item=p(widget,x,y,w,h);
    if(canPlace(item,others)) return item;
  }
  return null;
}
function obj(input:unknown): Record<string,unknown> {
  return input && typeof input==='object' && !Array.isArray(input) ? input as Record<string,unknown> : {};
}
function validList<T extends string>(input:unknown, catalog:readonly T[], fallback:T[], limit:number): T[] {
  return Array.isArray(input) ? [...new Set(input.filter((x): x is T => typeof x==='string' && catalog.includes(x as T)))].slice(0,limit) : [...fallback];
}
export function sanitizeCockpitSettings(input:unknown): CockpitSettings {
  const raw=obj(input), defaults=defaultCockpitSettings();
  const saved=Array.isArray(raw.desktops)?raw.desktops:[];
  const desktops: CockpitDesktop[]=[];
  const sanitizeDesktop=(data:unknown, fallback:CockpitDesktop):CockpitDesktop=>{
    const d=obj(data);
    const placements: CockpitPlacement[]=[];
    if(Array.isArray(d.placements)) for(const candidate of d.placements.slice(0,32)) {
      const c=obj(candidate);
      const placement={widget:c.widget,x:c.x,y:c.y,w:c.w,h:c.h} as CockpitPlacement;
      if(canPlace(placement,placements)) placements.push(placement);
    }
    const appsWidgetApps = Array.isArray(d.appsWidgetApps)?[...new Set(d.appsWidgetApps.filter((x):x is DockItemId=>typeof x==='string' && (COCKPIT_ACTIONS.includes(x as CockpitAction)||x==='widgets'||/^android:[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(x)) && x.length<=136))].slice(0,18):undefined;
    const pinnedContacts:PinnedContactItem[]|undefined=Array.isArray(d.pinnedContacts)?d.pinnedContacts.slice(0,12).map(obj).filter(contact=>typeof contact.number==='string'&&contact.number.trim()).map((contact,i)=>({id:typeof contact.id==='string'?contact.id.slice(0,64):'pin-'+i,name:typeof contact.name==='string'?contact.name.slice(0,80):String(contact.number).slice(0,40),number:String(contact.number).trim().slice(0,40)})).filter((contact,i,all)=>all.findIndex(c=>c.number===contact.number)===i).slice(0,3):undefined;
    const metrics:VehicleMetricKey[]=['range','fuelLiters','fuelPct','voltage','oilTemp','oilPressure','coolant','cabinTemp','outsideTemp','rpm','cons','load','iat','throttle','batterySoc'];
    const vehicleWidgetMetrics=Array.isArray(d.vehicleWidgetMetrics)?validList(d.vehicleWidgetMetrics,metrics,[],4):undefined;
    return {id:fallback.id,name:typeof d.name==='string' && d.name.trim()?d.name.trim().slice(0,24):fallback.name,
      placements:fallback.id==='classic'?[]:Array.isArray(d.placements)?placements:fallback.placements,
      quickActions:validList(d.quickActions,COCKPIT_ACTIONS,fallback.quickActions,5),
      appsWidgetApps,pinnedContacts,vehicleWidgetMetrics,
      style:d.style==='expanded'?'expanded':d.style==='compact'?'compact':fallback.style,
      background:typeof d.background==='string' && COCKPIT_BACKGROUNDS.includes(d.background as BackgroundStyle)?d.background as BackgroundStyle : d.background===null?null:fallback.background};
  };
  for(const preset of defaults.desktops) desktops.push(sanitizeDesktop(saved.find(d=>obj(d).id===preset.id),preset));
  for(const data of saved.slice(0,32)) {
    const d=obj(data);
    if(desktops.length>=8) break;
    if(typeof d.id!=='string' || !/^custom-[a-z0-9-]{1,48}$/.test(d.id) || desktops.some(x=>x.id===d.id)) continue;
    desktops.push(sanitizeDesktop(data,{id:d.id,name:'Custom',placements:[],quickActions:[],style:'compact'}));
  }
  return {activeDesktopId:desktops.some(d=>d.id===raw.activeDesktopId)?raw.activeDesktopId as string:defaults.activeDesktopId,desktops,autoSwitch:raw.autoSwitch===true,controlTiles:validList(raw.controlTiles,CONTROL_TILES,defaults.controlTiles,CONTROL_TILES.length)};
}
export function computeCockpitPlan(placements:CockpitPlacement[], expanded:WidgetId|null):HomeGridPlan {
  const active = expanded && placements.some(p=>p.widget===expanded) ? [p(expanded,0,0,3,2)] : placements;
  const placed:PlacedWidget[] = [...active].sort((a,b)=>a.y-b.y||a.x-b.x).map(item=>({
    id:item.widget,size:expanded===item.widget?'full':item.h===2?'column':'compact',
    colStart:(item.x+1) as PlacedWidget['colStart'],rowStart:(item.y+1) as PlacedWidget['rowStart'],
    colSpan:item.w as PlacedWidget['colSpan'],rowSpan:item.h as PlacedWidget['rowSpan'],
  }));
  return {placed,overflow:[],usedSlots:active.reduce((n,p)=>n+p.w*p.h,0),fullWidgetId:active.find(p=>p.w===3&&p.h===2)?.widget??null};
}
export type DrivingContext = 'minimal'|'cockpit'|'navigation';
/** Hysteresis: do not flip desktops when speed oscillates around a threshold. */
export function classifyDrivingContext(speed: number|null, previous:DrivingContext|null):DrivingContext|null {
  if(speed===null || !Number.isFinite(speed) || speed<0) return null;
  if(previous==='navigation' && speed>=55) return 'navigation';
  if(speed>=70) return 'navigation';
  if(previous==='minimal' && speed<8) return 'minimal';
  if(speed<=3) return 'minimal';
  return 'cockpit';
}
