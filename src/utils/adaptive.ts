/** Runtime resource policy. User settings and the persisted Cockpit layout are never rewritten by AUTO. */
export type PerformanceMode = 'adaptive' | 'lite' | 'balanced' | 'ultra';
export type EffectivePerformance = Exclude<PerformanceMode, 'adaptive'>;
export interface DevicePerformanceInfo {
  sdkInt?: number;
  totalRamMb?: number;
  availableRamMb?: number;
  lowRam?: boolean;
  lowMemory?: boolean;
  thermalStatus?:number;
  freeStorageMb?:number;
  cpuCores?: number;
  webViewVersion?: string;
  manufacturer?: string;
  model?: string;
}
export interface WebFeatures {
  bigInt: boolean;
  cssGrid: boolean;
  resizeObserver: boolean;
  webgl: boolean | null;
}
export interface AdaptiveSample { fps: number | null; longFrames: number; totalFrames: number }
export interface AdaptiveState {
  effective: EffectivePerformance;
  slowStreak: number;
  fastStreak: number;
}
export const PERFORMANCE_MODES: PerformanceMode[] = ['adaptive','lite','balanced','ultra'];
export function sanitizePerformanceMode(value: unknown): PerformanceMode {
  return PERFORMANCE_MODES.includes(value as PerformanceMode) ? value as PerformanceMode : 'adaptive';
}
export function hardwareCeiling(device: DevicePerformanceInfo, web: WebFeatures): EffectivePerformance {
  if ((device.thermalStatus??0)>=3 || device.lowRam || device.lowMemory || (device.totalRamMb && device.totalRamMb <= 1800) ||
      !web.bigInt || !web.cssGrid || web.webgl === false) return 'lite';
  if ((device.thermalStatus??0)>=2 || (device.totalRamMb && device.totalRamMb < 3800) || (device.cpuCores && device.cpuCores <= 4) ||
      (device.sdkInt && device.sdkInt <= 27)) return 'balanced';
  // Missing native measurements do not imply a powerful device.
  return device.totalRamMb && device.totalRamMb >= 3800 && device.cpuCores && device.cpuCores > 4 ? 'ultra' : 'balanced';
}
const order: EffectivePerformance[] = ['lite','balanced','ultra'];
const cap = (mode:EffectivePerformance, limit:EffectivePerformance) => order[Math.min(order.indexOf(mode),order.indexOf(limit))];
export function initialAdaptiveState(mode:PerformanceMode, device:DevicePerformanceInfo, web:WebFeatures):AdaptiveState {
  // Manual profiles remain selectable; old unsupported WebView features are always guarded separately.
  const effective = device.lowMemory || (device.thermalStatus??0)>=3 ? 'lite' : mode==='adaptive' ? cap('balanced',hardwareCeiling(device,web)) : mode;
  return {effective,slowStreak:0,fastStreak:0};
}
export function advanceAdaptiveState(state:AdaptiveState, mode:PerformanceMode, device:DevicePerformanceInfo, web:WebFeatures, sample:AdaptiveSample):AdaptiveState {
  if(device.lowMemory||(device.thermalStatus??0)>=3) return {effective:'lite',slowStreak:0,fastStreak:0};
  if(mode!=='adaptive') return {effective:mode,slowStreak:0,fastStreak:0};
  const ceiling=hardwareCeiling(device,web);
  const current=cap(state.effective,ceiling);
  // Ignore unavailable samples (background, hidden tab, or suspended renderer).
  if(sample.fps===null || sample.totalFrames<10) return {effective:current,slowStreak:0,fastStreak:0};
  const slow=sample.fps<27 || sample.longFrames/sample.totalFrames>0.2;
  const fast=sample.fps>=50 && sample.longFrames/sample.totalFrames<0.05;
  const slowStreak=slow?state.slowStreak+1:0;
  const fastStreak=fast?state.fastStreak+1:0;
  if(slowStreak>=2) return {effective:order[Math.max(0,order.indexOf(current)-1)],slowStreak:0,fastStreak:0};
  if(fastStreak>=3) return {effective:cap(order[Math.min(2,order.indexOf(current)+1)],ceiling),slowStreak:0,fastStreak:0};
  return {effective:current,slowStreak,fastStreak};
}
export function visualPolicy(effective:EffectivePerformance, web:WebFeatures) {
  return {
    reduceMotion:effective==='lite',
    simpleBackground:false, // keep the exact wallpaper; reduceMotion disables costly effects
    vectorMiniMap:effective!=='lite' && web.bigInt && web.webgl!==false,
    vectorFullMap:web.bigInt && web.webgl!==false, // Lite uses Eco rendering, not a disabled map
    visualizerHz:effective==='lite'?0:effective==='balanced'?24:30,
    visualizerDpr:effective==='ultra'?1.5:1,
    preload:effective==='lite'?'none':effective==='balanced'?'essential':'extended',
  } as const;
}
export function readWebFeatures(): WebFeatures {
  const supported = typeof CSS==='undefined' || typeof CSS.supports!=='function' ? false : CSS.supports('display','grid');
  return {bigInt:typeof BigInt==='function',cssGrid:supported,resizeObserver:typeof ResizeObserver==='function',webgl:null};
}
export function probeWebGL(): boolean | null {
  if(typeof document==='undefined' || (typeof navigator!=='undefined' && /jsdom/i.test(navigator.userAgent)))return null;
  try {
    const canvas=document.createElement('canvas');
    // MapLibre's modern vector renderer requires WebGL2. Release temporary context immediately.
    const gl=canvas.getContext('webgl2');
    if(!gl)return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {return false;}
}
export function normalizeDevicePerformance(raw:unknown):DevicePerformanceInfo {
  if(!raw || typeof raw!=='object')return {};
  const o=raw as Record<string,unknown>;
  const bounded=(v:unknown,min:number,max:number)=>typeof v==='number' && Number.isFinite(v)&&v>=min&&v<=max?Math.round(v):undefined;
  const str=(v:unknown)=>typeof v==='string'?v.slice(0,100):undefined;
  return {sdkInt:bounded(o.sdkInt,1,150),totalRamMb:bounded(o.totalRamMb,128,262144),availableRamMb:bounded(o.availableRamMb,0,262144),
    thermalStatus:bounded(o.thermalStatus,0,6),freeStorageMb:bounded(o.freeStorageMb,0,10_000_000),cpuCores:bounded(o.cpuCores,1,256),lowRam:typeof o.lowRam==='boolean'?o.lowRam:undefined,lowMemory:typeof o.lowMemory==='boolean'?o.lowMemory:undefined,
    webViewVersion:str(o.webViewVersion),manufacturer:str(o.manufacturer),model:str(o.model)};
}
