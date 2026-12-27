import { describe,expect,it } from 'vitest';
import {resolveHeadUnitAccess} from './headUnitCompatibility';
describe('Capability-aware head unit controls',()=>{
  it('distinguishes hardware absence from OEM permission restrictions',()=>{
    const state=resolveHeadUnitAccess(true,{wifiHardware:true,bluetoothHardware:false,gpsHardware:true,usbHostOtg:true},{canToggleWifi:false,canToggleBluetooth:true,canToggleGps:true},{toggle:true,settings:true});
    expect(state.wifi).toBe('settings');expect(state.bluetooth).toBe('unavailable');expect(state.gps).toBe('direct');expect(state.usb).toBe('present');
  });
  it('does not advertise fake controls in browser mode or on unknown hardware',()=>{
    expect(resolveHeadUnitAccess(false,null,{canToggleWifi:true},{toggle:true,settings:true}).wifi).toBe('unknown');
    expect(resolveHeadUnitAccess(true,null,{}, {toggle:true,settings:true}).gps).toBe('unknown');
  });
  it('uses settings fallback if direct bridge is missing',()=>{
    expect(resolveHeadUnitAccess(true,{bluetoothHardware:true},{canToggleBluetooth:true},{toggle:false,settings:true}).bluetooth).toBe('settings');
  });
});
