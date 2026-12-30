// @vitest-environment jsdom
import {act,cleanup,renderHook} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
import {nmea,slcan,readSensor,useHardwareHub} from './useHardwareHub';
import {evaluateTriggerActive,useAutomationEngine,type AutomationSensorSnapshot} from './useAutomationEngine';
import {performAutomation} from '../utils/automationActions';
import {loadParkingSpot} from '../utils/parking';
import {DEFAULT_SETTINGS,EMPTY_TELEMETRY} from '../data/defaults';
import {sanitizeLauncherSettings} from '../utils/validation';
import type {AutomationRule,GpsReading} from '../types/launcher';
const fix:GpsReading={available:true,latitude:51,longitude:71,speedKmh:1,altitudeM:null,accuracyM:5,headingDeg:null,error:null};
const gpsLine='$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A';
const sensors:AutomationSensorSnapshot={btConnected:false,headlightsOn:null,speedKmh:null,isDark:false,obdConnected:true,wifiConnected:true,isPlaying:false};
const rule:AutomationRule={id:'one',name:'one',trigger:'external_in',enabled:true,parameter:'arrive',actions:[{type:'audio_source',parameter:'usb'}]};
afterEach(()=>{cleanup();vi.useRealTimers();localStorage.clear();delete window.MoonDriveBridge});
it('decodes RMC position, knots, heading and GGA height',()=>{
  expect(nmea(gpsLine)).toMatchObject({latitude:expect.closeTo(48.1173,6),headingDeg:84.4});
  expect((nmea(gpsLine) as GpsReading).speedKmh).toBeCloseTo(41.48);
  expect(nmea('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47')).toMatchObject({satellites:8,altitudeM:545.4});
  expect(nmea(gpsLine.slice(0,-1)+'F')).toBeNull();
});
it('falls back on timeout and on unplug',()=>{
  vi.useFakeTimers();
  const log=vi.fn();
  const {result}=renderHook(()=>useHardwareHub(EMPTY_TELEMETRY,fix,true,true,log));
  const send=(lost=false)=>act(()=>window.dispatchEvent(new CustomEvent('moondrive:usb',{detail:{line:gpsLine,at:Date.now(),mode:'NMEA 9600',lost}})));
  send();expect(result.current.gps.latitude).toBeCloseTo(48.1173);
  act(()=>vi.advanceTimersByTime(5100));expect(result.current.gps).toBe(fix);
  send();send(true);expect(result.current.gps).toBe(fix);
});
it('keeps only valid CAN data frames',()=>{
  expect(slcan('t7FF2FF00')).toMatchObject({id:'7FF',data:'FF00'});
  expect(slcan('T18DA10F1101')).toMatchObject({extended:true,data:'01'});
  for(const x of ['t8000','t1119','t2002AB','TFFFFFFFF0','O','R1111','t123100\nO'])expect(slcan(x)).toBeNull();
});
it('validates tyres and external sensors independently',()=>{
  expect(readSensor('TPMS,FL,2.25,21')).toMatchObject({key:'fl',value:{bar:2.25,tempC:21}});
  expect(readSensor('VOLT,14.3')?.value).toBe(14.3);
  expect(readSensor('TEMP,-23')?.value).toBe(-23);
  for(const s of ['TPMS,LL,2','TPMS,FR,150','TEMP,NaN','VOLT,-2'])expect(readSensor(s)).toBeNull();
});
it('preserves rules and action parameters through profile validation',()=>{
  const p=sanitizeLauncherSettings({...DEFAULT_SETTINGS,automationSettings:{enabled:true,rules:[rule]}},DEFAULT_SETTINGS);
  expect(p.automationSettings?.rules[0]).toMatchObject(rule);
});
it('does not invent fuel, engine or ACC data',()=>{
  for(const trigger of ['engine_on','engine_off','fuel_low','acc_off','acc_on','usb_storage'] as const)
    expect(evaluateTriggerActive({...rule,trigger},sensors,false)).toBeNull();
  expect(evaluateTriggerActive({...rule,trigger:'engine_off'},{...sensors,rpm:0},false)).toBe(true);
  expect(evaluateTriggerActive({...rule,trigger:'fuel_low',parameter:'10'},{...sensors,fuel:11},true)).toBe(true);
});
it('checks geographic accuracy and ignores jitter around a boundary',()=>{
  const r={...rule,trigger:'zone_in' as const,parameter:'51,71,100'};
  expect(evaluateTriggerActive(r,{...sensors,position:fix},false)).toBe(true);
  expect(evaluateTriggerActive(r,{...sensors,position:{...fix,latitude:51.0009}},false)).toBeNull();
  expect(evaluateTriggerActive(r,{...sensors,position:{...fix,fixAgeMs:25000}},false)).toBeNull();
});
it('matches device and network by name',()=>{
  expect(evaluateTriggerActive({...rule,trigger:'bt_named',parameter:'car'},{...sensors,devices:['Car']},false)).toBe(true);
  expect(evaluateTriggerActive({...rule,trigger:'wifi_named',parameter:'Home'},{...sensors,ssid:'Home2'},false)).toBe(false);
});
it('rejects repeated and unrelated external events',()=>{
  const perform=vi.fn();
  renderHook(()=>useAutomationEngine({settings:{enabled:true,rules:[rule]},sensors,perform,updateProfile:vi.fn(),onTogglePlay:vi.fn(),onNavigateScreen:vi.fn()}));
  for(const event of ['other','arrive','arrive'])act(()=>window.dispatchEvent(new CustomEvent('moondrive:trigger',{detail:{event}})));
  expect(perform).toHaveBeenCalledTimes(1);
});
it('fires for added DTCs only and skips the boot baseline',()=>{
  const perform=vi.fn();
  const {rerender}=renderHook((codes:string[])=>useAutomationEngine({settings:{enabled:true,rules:[{...rule,trigger:'dtc_new'}]},sensors:{...sensors,codes},perform,updateProfile:vi.fn(),onTogglePlay:vi.fn(),onNavigateScreen:vi.fn()}),{initialProps:['P0100']});
  rerender(['P0100']);rerender([]);expect(perform).not.toHaveBeenCalled();
  rerender(['P0101']);expect(perform).toHaveBeenCalledTimes(1);
});
it('saves a timer and routes outgoing events by allowlist',()=>{
  const sendAutomationEvent=vi.fn(()=>true);
  window.MoonDriveBridge={sendAutomationEvent};
  const ctx={gps:fix,profile:DEFAULT_SETTINGS,source:vi.fn(),adapter:null,openMap:vi.fn(),obd:{} as any};
  performAutomation({type:'park_time',parameter:'30'},ctx);
  expect(loadParkingSpot()).toMatchObject({paidMinutes:30,lat:51,lng:71});
  for(const parameter of ['unknown:go','tasker:go:other','tasker:go'])performAutomation({type:'external_out',parameter},ctx);
  expect(sendAutomationEvent).toHaveBeenCalledTimes(1);
  expect(sendAutomationEvent).toHaveBeenCalledWith('net.dinglisch.android.taskerm','go');
});
