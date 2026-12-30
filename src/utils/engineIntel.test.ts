// @vitest-environment jsdom
import {expect,it,beforeEach} from 'vitest';
import {EngineIntel,monitorRows} from './engineIntel';
import {isAllowedObdRawCommand} from './obdDiagnostics';
import type {CustomPidDef} from '../types/launcher';
beforeEach(()=>localStorage.clear());
it('reads CAN monitor limits, rejects truncation, saves per vehicle',()=>{
  const engine=new EngineIntel('1');
  expect(isAllowedObdRawCommand('0621')).toBe(true);
  expect(isAllowedObdRawCommand('062100')).toBe(false);
  expect(monitorRows('46 21 30 01 00','21')).toEqual([]);
  expect(engine.record('00A\r0:46 21 30 01 00 30\r1:00 01 01 00>','21')[0]).toContain('CAT 21 TID 30 UASID 01 RAW 0030 MIN 0001 MAX 0100');
  expect(new EngineIntel('1').report()).toContain('CAT 21');
  expect(new EngineIntel('2').report()).not.toContain('CAT 21');
});
it('isolates uncertain samples, requires measured reference for boost',()=>{
  const e=new EngineIntel('1');
  expect(e.observe({spd:50,rpm:2200,map:110},1000,200).boost).toBeNull();
  for(let i=2;i<36;i++)e.observe({rpm:2200,map:180,baro:100,load:85},i*1000,200);
  for(let i=36;i<38;i++)expect(e.observe({rpm:2200,map:110,load:85},i*1000,200).underboost).toBeNull();
  expect(e.observe({rpm:2200,map:110,load:85},38000,200)).toMatchObject({boost:10,underboost:1});
});
it('uses closed DPF cycles only',()=>{
  const e=new EngineIntel('x');
  const p=[{name:'DPF REGEN',id:'r',enabled:true}] as CustomPidDef[];
  [1,0,1,1,0].forEach((x,i)=>e.observe({'custom:r':x},1000+i*10000,0,p));
  expect(new EngineIntel('x').report()).toContain('20 s');
});
it('prefers ECU over MAF, counts idle and calibrates gradually',()=>{
  const e=new EngineIntel('x');
  e.observe({spd:0,fuelRate:3.6,maf:10},1000,200);
  expect(e.observe({spd:0},2000,200).idleL).toBeCloseTo(.001,5);
  expect(e.observe({spd:72},3000,200).costKm).toBeCloseTo(10);
  e.command('FILL 45 42');
  expect(e.observe({spd:72},4000,200).estimatedRate).toBeCloseTo(3.69);
  expect(e.observe({spd:72},30000,200).estimatedRate).toBeNull();
});
it('requires displacement for MAP and suppresses petrol model on diesel',()=>{
  const e=new EngineIntel('1'),sample={spd:40,rpm:2100,map:75,iat:25};
  expect(e.observe(sample,1000,200).estimatedRate).toBeNull();
  e.command('ENGINE 2 PETROL');
  expect(e.observe(sample,2000,200).estimatedRate).toBeGreaterThan(0);
  e.command('ENGINE 2 DIESEL');
  expect(e.observe({...sample,maf:10},3000,200).estimatedRate).toBeNull();
});
it('learns gear ratios and usage, drops samples during shifts',()=>{
  const e=new EngineIntel('v');
  let t=1000;
  for(const speed of [25,50,100])for(let i=0;i<160;i++)e.observe({spd:speed,rpm:2000,fuelRate:5,load:30},t+=1000,200);
  expect(e.observe({spd:100,rpm:2000},t+1000,200)).toMatchObject({gear:3,recentCons:expect.any(Number)});
  expect(e.observe({spd:100,rpm:3700},t+2000,200).gear).toBeNull();
  expect(e.observe({spd:100,rpm:2000,load:30},t+40000,200).estimatedRate).toBeCloseTo(5);
});
it('does not carry learned petrol consumption into diesel mode',()=>{
  const e=new EngineIntel('one');
  for(let i=1;i<=50;i++)e.observe({spd:60,rpm:2000,load:50,maf:10},1000*i,200);
  expect(e.observe({spd:60,rpm:2000,load:50},80000,200,[],true).estimatedRate).toBeNull();
});
