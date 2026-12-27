import { describe, expect, it } from 'vitest';
import { canPlace, classifyDrivingContext, computeCockpitPlan, defaultCockpitSettings, findFreePlacement, sanitizeCockpitSettings } from './cockpit';
import { sanitizeLauncherSettings } from './validation';
import { DEFAULT_SETTINGS } from '../data/defaults';

describe('Cockpit settings and layout',()=>{
  it('ships five independent non-overlapping workspaces',()=>{
    const settings=defaultCockpitSettings();
    expect(settings.desktops).toHaveLength(5);
    expect(settings.activeDesktopId).toBe('cockpit');
    for(const d of settings.desktops) {
      expect(d.placements.every((p,i)=>canPlace(p,d.placements.filter((_,j)=>i!==j)))).toBe(true);
      if(d.id!=='classic')expect(computeCockpitPlan(d.placements,null).usedSlots).toBe(6);
    }
  });
  it('rejects collisions, duplicates, out of bounds and fractional sizes',()=>{
    const base={widget:'clock' as const,x:0,y:0,w:2,h:1};
    expect(canPlace(base,[])).toBe(true);
    expect(canPlace({...base,widget:'media',x:1},[base])).toBe(false);
    expect(canPlace({...base,x:1,y:1},[base])).toBe(false);
    expect(canPlace({...base,x:2},[])).toBe(false);
    expect(canPlace({...base,w:1.2},[])).toBe(false);
    expect(findFreePlacement('media',[base])).toEqual({widget:'media',x:2,y:0,w:1,h:1});
  });
  it('repairs corrupt backup fields without losing valid custom desktop',()=>{
    const input={autoSwitch:true,activeDesktopId:'custom-1',controlTiles:['wifi','wifi','invalid'],desktops:[{id:'custom-1',name:'  Test  ',background:null,placements:[{widget:'map',x:0,y:0,w:2,h:2},{widget:'media',x:1,y:0,w:1,h:1},{widget:'clock',x:2,y:1,w:1,h:1},{widget:'fake',x:2,y:0,w:1,h:1}],quickActions:['navi','navi','invalid']}]};
    const s=sanitizeCockpitSettings(input);
    expect(s.activeDesktopId).toBe('custom-1');expect(s.controlTiles).toEqual(['wifi']);
    const d=s.desktops.at(-1)!;expect(d.name).toBe('Test');expect(d.placements.map(p=>p.widget)).toEqual(['map','clock']);expect(d.quickActions).toEqual(['navi']);expect(d.background).toBeNull();
    expect(sanitizeCockpitSettings(s)).toEqual(s);
  });
  it('preserves classic grid and settings for old profiles',()=>{
    const old={...DEFAULT_SETTINGS,launcherLayout:{...DEFAULT_SETTINGS.launcherLayout,homeWidgets:['weather','media'] as const}};
    const result=sanitizeLauncherSettings({...old,launcherLayout:{...old.launcherLayout,homeWidgets:[...old.launcherLayout.homeWidgets]},cockpitSettings:undefined},DEFAULT_SETTINGS);
    expect(result.launcherLayout.homeWidgets).toEqual(['weather','media']);expect(result.cockpitSettings.desktops.some(d=>d.id==='classic')).toBe(true);
  });
  it('expands and restores a widget without mutating layout',()=>{
    const {placements}=defaultCockpitSettings().desktops[2];
    expect(computeCockpitPlan(placements,null).placed.find(p=>p.id==='map')).toMatchObject({colSpan:2,rowSpan:2});
    expect(computeCockpitPlan(placements,'map').fullWidgetId).toBe('map');
    expect(computeCockpitPlan(placements,'map').placed).toHaveLength(1);
    expect(computeCockpitPlan(placements,null).placed).toHaveLength(3);
  });
  it('uses hysteresis and rejects unavailable speed',()=>{
    expect(classifyDrivingContext(null,'navigation')).toBeNull();
    expect(classifyDrivingContext(NaN,null)).toBeNull();
    expect(classifyDrivingContext(0,null)).toBe('minimal');
    expect(classifyDrivingContext(6,'minimal')).toBe('minimal');
    expect(classifyDrivingContext(8,'minimal')).toBe('cockpit');
    expect(classifyDrivingContext(70,'cockpit')).toBe('navigation');
    expect(classifyDrivingContext(61,'navigation')).toBe('navigation');
    expect(classifyDrivingContext(54,'navigation')).toBe('cockpit');
  });
});
