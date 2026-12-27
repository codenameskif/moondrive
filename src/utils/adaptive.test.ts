import { describe, expect, it } from 'vitest';
import { advanceAdaptiveState, hardwareCeiling, initialAdaptiveState, normalizeDevicePerformance, sanitizePerformanceMode, visualPolicy, type WebFeatures } from './adaptive';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { sanitizeLauncherSettings } from './validation';
import { detectFormFactor, getResolutionPresetMeta, computePresetFrameStyle } from './screenLayout';
const modern:WebFeatures={bigInt:true,cssGrid:true,resizeObserver:true,webgl:true};
const high={totalRamMb:6144,availableRamMb:3000,cpuCores:8,sdkInt:35};
const low={totalRamMb:1024,cpuCores:4,sdkInt:23,lowRam:true};
const good={fps:60,longFrames:0,totalFrames:90};
const slow={fps:19,longFrames:15,totalFrames:28};
describe('Adaptive resource policy',()=>{
  it('defaults to balanced on unknown hardware and Lite on old low-memory head units',()=>{
    expect(initialAdaptiveState('adaptive',{},modern).effective).toBe('balanced');
    expect(initialAdaptiveState('adaptive',low,modern).effective).toBe('lite');
    expect(hardwareCeiling(high,{...modern,bigInt:false})).toBe('lite');
    expect(hardwareCeiling(high,{...modern,webgl:false})).toBe('lite');
  });
  it('downgrades after two slow windows and upgrades only after three fast windows',()=>{
    let state=initialAdaptiveState('adaptive',high,modern);
    state=advanceAdaptiveState(state,'adaptive',high,modern,slow);
    expect(state.effective).toBe('balanced');
    state=advanceAdaptiveState(state,'adaptive',high,modern,slow);
    expect(state.effective).toBe('lite');
    for(let i=0;i<2;i++)state=advanceAdaptiveState(state,'adaptive',high,modern,good);
    expect(state.effective).toBe('lite');
    state=advanceAdaptiveState(state,'adaptive',high,modern,good);
    expect(state.effective).toBe('balanced');
    for(let i=0;i<3;i++)state=advanceAdaptiveState(state,'adaptive',high,modern,good);
    expect(state.effective).toBe('ultra');
  });
  it('does not upgrade past measured hardware ceiling and ignores unavailable samples',()=>{
    let s=initialAdaptiveState('adaptive',low,modern);
    for(let i=0;i<9;i++)s=advanceAdaptiveState(s,'adaptive',low,modern,good);
    expect(s.effective).toBe('lite');
    expect(advanceAdaptiveState(s,'adaptive',high,modern,{fps:null,longFrames:0,totalFrames:0}).effective).toBe('lite');
  });
  it('respects manual selection but responds to actual memory pressure',()=>{
    const s=initialAdaptiveState('ultra',high,modern);
    expect(advanceAdaptiveState(s,'ultra',high,modern,slow).effective).toBe('ultra');
    expect(advanceAdaptiveState(s,'ultra',{...high,lowMemory:true},modern,good).effective).toBe('lite');
  });
  it('disables graphics only and refuses vector graphics without required browser features',()=>{
    expect(visualPolicy('lite',modern)).toMatchObject({simpleBackground:true,vectorMiniMap:false,visualizerHz:0,preload:'none'});
    expect(visualPolicy('balanced',modern)).toMatchObject({vectorMiniMap:true,visualizerHz:24,preload:'essential'});
    expect(visualPolicy('ultra',{...modern,bigInt:false}).vectorFullMap).toBe(false);
  });
  it('validates native data and migrates profiles without changing Cockpit',()=>{
    expect(sanitizePerformanceMode('bad')).toBe('adaptive');
    expect(normalizeDevicePerformance({totalRamMb:-1,cpuCores:NaN,sdkInt:35}).sdkInt).toBe(35);
    expect(normalizeDevicePerformance({totalRamMb:-1}).totalRamMb).toBeUndefined();
    const old={...DEFAULT_SETTINGS,themeSettings:{...DEFAULT_SETTINGS.themeSettings,performanceMode:undefined}};
    const migrated=sanitizeLauncherSettings(old,DEFAULT_SETTINGS);
    expect(migrated.themeSettings.performanceMode).toBe('adaptive');
    expect(migrated.cockpitSettings).toEqual(DEFAULT_SETTINGS.cockpitSettings);
    const next=sanitizeLauncherSettings({...old,themeSettings:{...old.themeSettings,performanceMode:'lite'},launcherLayout:{...old.launcherLayout,resolutionPreset:'800x480'}},DEFAULT_SETTINGS);
    expect(next.themeSettings.performanceMode).toBe('lite');
    expect(next.launcherLayout.resolutionPreset).toBe('800x480');
  });
  it('supports compact, portrait and ultrawide layouts and bounded manual viewport presets',()=>{
    expect(detectFormFactor(800,480)).toBe('standard');
    expect(detectFormFactor(768,1024)).toBe('portrait');
    expect(detectFormFactor(1920,720)).toBe('ultrawide');
    expect(getResolutionPresetMeta('1920x1080')?.height).toBe(1080);
    expect(computePresetFrameStyle('1920x1080',800,480).style).toMatchObject({width:'800px',height:'450px'});
  });
});
