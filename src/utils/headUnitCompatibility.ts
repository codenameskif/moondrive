import type { DeviceFeaturesSnapshot, SystemCapabilities } from '../types/nativeBridge';
export type HardwareKey = 'wifi'|'bluetooth'|'gps'|'hotspot'|'mobileData'|'fm'|'volume'|'brightness'|'usb'|'home';
export type FeatureAccess = 'direct'|'settings'|'present'|'unavailable'|'unknown';
/** Do not allow a vendor capability bit to override an explicit absence of hardware.
 * Settings fallback is distinct from a confirmed direct toggle; no simulated success. */
export function resolveHeadUnitAccess(
  native:boolean, features:Partial<DeviceFeaturesSnapshot>|null, caps:Partial<SystemCapabilities>|null,
  methods:{toggle:boolean;settings:boolean},
):Record<HardwareKey,FeatureAccess> {
  const absent='unavailable' as const, unknown='unknown' as const;
  const direct=(hardware:boolean|undefined,allowed:boolean|undefined,settings:boolean):FeatureAccess=>{
    if(!native)return unknown;
    if(hardware===false)return absent;
    if(allowed===true&&methods.toggle)return 'direct';
    if(hardware===true&&settings&&methods.settings)return 'settings';
    if(hardware===undefined&&allowed!==true)return unknown;
    return absent;
  };
  return {
    wifi:direct(features?.wifiHardware,caps?.canToggleWifi,true),
    bluetooth:direct(features?.bluetoothHardware,caps?.canToggleBluetooth,true),
    gps:direct(features?.gpsHardware,caps?.canToggleGps,true),
    hotspot:direct(features?.wifiHardware,caps?.canToggleHotspot,true),
    mobileData:direct(features?.telephonyHardware,caps?.canToggleMobileData,true),
    fm:!native?unknown:caps?.canControlFmTuner===true?'direct':caps?.canControlFmTuner===false?absent:unknown,
    volume:!native?unknown:features?.audioVolumeFixed===true?absent:caps?.canSetVolume===true?'direct':caps?.canSetVolume===false?absent:unknown,
    brightness:!native?unknown:caps?.canSetBrightness===true?'direct':caps?.canSetBrightness===false?'settings':unknown,
    usb:!native?unknown:features?.usbHostOtg===true?'present':features?.usbHostOtg===false?absent:unknown,
    home:!native?unknown:caps?.canAssignDefaultLauncher===true?'direct':features?.homeSettingsAvailable===true?'settings':features?.homeSettingsAvailable===false?absent:unknown,
  };
}
