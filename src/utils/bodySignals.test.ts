import {describe,it,expect} from 'vitest';
import {BodyMonitor,bodyWarnings,sanitizeBody,validId} from './bodySignals';
import {sanitizeLauncherSettings} from './validation';
import {DEFAULT_SETTINGS} from '../data/defaults';

describe('Open Cockpit',()=>{
  const bodyControl=sanitizeBody({enabled:true,rules:{
    doorFL:{source:'can',id:'401',byte:1,bit:7,invert:true},
    hood:{source:'pid',id:'hoodSensor',invert:false},
  }});
  it('retains all user-selected slots and mappings without changing the preset',()=>{
    const launcherLayout={...DEFAULT_SETTINGS.launcherLayout,homeWidgets:['android_1','android_2','android_3'] as const};
    const saved=sanitizeLauncherSettings({launcherLayout:{...launcherLayout,homeWidgets:[...launcherLayout.homeWidgets]},bodyControl},DEFAULT_SETTINGS);
    expect(saved.launcherLayout.homeWidgets).toEqual(launcherLayout.homeWidgets);
    expect(saved.bodyControl).toEqual(bodyControl);
    expect(DEFAULT_SETTINGS.bodyControl?.enabled).toBe(false);
    expect(DEFAULT_SETTINGS.launcherLayout.homeWidgets).not.toContain('android_1');
  });
  it('rejects invalid addresses and out-of-range bits',()=>{
    expect(['000','7FF','1FFFFFFF'].every(validId)).toBe(true);
    expect(['800','20000000','x','FFF','0A'].some(validId)).toBe(false);
    expect(sanitizeBody({enabled:1,rules:{doorFL:{source:'can',id:'401',byte:0,bit:8}}})).toEqual({enabled:false,rules:{}});
  });
  it('keeps the configured source, respects polarity and forgets stale values',()=>{
    const m=new BodyMonitor(bodyControl);
    m.observe('mcu',1000,{doorFL:true,trunk:true},1000);
    m.observe('can',1000,{id:'401',data:'0080'},1000);
    m.observe('can',900,{id:'401',data:'0000'},1000);
    m.observe('pid',1000,{hoodSensor:1},1000);
    expect(m.snapshot(1010)).toEqual({doorFL:false,hood:true,trunk:true});
    m.observe('can',1100,{id:'401',data:'FF00'},1100);
    expect(m.snapshot(1100).doorFL).toBe(true);
    expect(m.snapshot(4100)).toEqual({trunk:true,hood:true});
    expect(m.snapshot(11000)).toEqual({trunk:true});
    expect(m.snapshot(16000)).toEqual({});
  });
  it('does not infer state from lighting, bad data, empty frames or old measurements',()=>{
    const m=new BodyMonitor(bodyControl);
    m.observe('mcu',1000,{illumination:true,locked:'0'},1000);
    m.observe('pid',1000,{hoodSensor:3},1000);
    m.observe('can',1000,{id:'401',data:'FF'},1000);
    m.observe('can',1000,{id:'401',data:'FF00'},5000);
    expect(m.snapshot(5000)).toEqual({});
    m.observe('can',5000,{id:'401',data:'FF00'},5000);
    m.forget('can');
    expect(m.snapshot(5000)).toEqual({});
  });
  it('limits moving-only alerts and ignores unknown signals',()=>{
    expect(bodyWarnings({},100)).toEqual([]);
    expect(bodyWarnings({parkBrake:true,driverBelt:true},null)).toEqual([]);
    expect(bodyWarnings({parkBrake:true,driverBelt:true},5).map(p=>p.level)).toEqual(['crit','crit']);
    expect(bodyWarnings({trunk:true,reverse:true},0).map(p=>p.id)).toEqual(['body-trunk']);
  });
});

import {binaryPid} from './bodyPid';
it('requires an actual binary PID response and every referenced byte',()=>{
  expect(binaryPid('62 10 11 00 01','221011','B')).toBe(1);
  expect(binaryPid('62 10 11 00','221011','B')).toBeNull();
  expect(binaryPid('62 10 11 00','221011','A')).toBe(0);
  expect(binaryPid('62 10 11 0F','221011','A')).toBeNull();
  expect(binaryPid('62 10 11 00\r62 10 11 01','221011','A')).toBeNull();
  expect(binaryPid('7F 22 31','221011','A')).toBeNull();
});
