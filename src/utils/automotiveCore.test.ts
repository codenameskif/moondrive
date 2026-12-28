// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTOMOTIVE_SESSION_KEY, checkpointScreen, collectAutomotiveProfile, initialAutomotiveScreen, readSessionScreen } from './automotiveCore';

afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

describe('automotive core profile and checkpoint', () => {
  it('restores recent valid screen only in native Automotive Core', () => {
    checkpointScreen(localStorage,'map',Date.now());
    expect(initialAutomotiveScreen()).toBe('home');
    vi.stubGlobal('MoonDriveBridge',{getAutomotiveCore:()=>({schemaVersion:1})});
    expect(initialAutomotiveScreen()).toBe('map');
    expect(readSessionScreen(localStorage,Date.now()+13*3600_000)).toBeNull();
  });
  it.each(['{broken','null','{"schema":1,"screen":"unknown","at":100}','{"schema":1,"screen":"home","at":101}'])('rejects bad checkpoint %s',raw=>{
    localStorage.setItem(AUTOMOTIVE_SESSION_KEY,raw);
    expect(readSessionScreen(localStorage,100)).toBeNull();
  });
  it('handles full storage without altering launcher startup',()=>{
    expect(checkpointScreen({setItem(){throw new Error('quota');}},'media',100)).toBe(false);
  });
  it('treats absent and faulty bridges as unknown, not supported',()=>{
    expect(collectAutomotiveProfile(null)).toMatchObject({runtime:'web',capabilities:{gps:'unknown'},lifecycle:null});
    expect(collectAutomotiveProfile({getDeviceFeatures(){throw new Error('denied')}})).toMatchObject({
      hardware:{gps:null,bluetooth:null}, lifecycle:null,
    });
  });
  it('does not assume direct hardware access from a chipset name',()=>{
    const report=collectAutomotiveProfile({
      getPerformanceInfo:()=>JSON.stringify({sdkInt:23,totalRamMb:2048,model:'TS10'}),
      getDeviceFeatures:()=>JSON.stringify({bluetoothHardware:false,gpsHardware:true,usbHostOtg:true}),
      getSystemCapabilities:()=>JSON.stringify({canToggleBluetooth:true,canToggleGps:false}),
      getAutomotiveCore:()=>JSON.stringify({schemaVersion:1,active:true,rawCanAvailable:false}),
    });
    expect(report).toMatchObject({performance:{sdkInt:23,totalRamMb:2048},hardware:{usbHost:true},
      capabilities:{bluetooth:'unavailable',gps:'unavailable'},lifecycle:{rawCanAvailable:false}});
  });
});
