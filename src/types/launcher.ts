export type ThemeMode = 'auto-time' | 'auto-sensor' | 'light' | 'dark';
export type AccentColor = 'nothing-red' | 'amber-signal' | 'ice-blue' | 'pure-mono';
export type EqPreset = 'flat' | 'bass' | 'vocal' | 'stage' | 'custom';
export type DriveMode = 'eco' | 'comfort' | 'sport' | 'snow';
export type RegenLevel = 'low' | 'standard' | 'high';
export type TpmsUnit = 'bar' | 'psi';
export type ResolutionPreset = 'auto' | '1024x600' | '1280x720' | '2000x1200';
export type AndroidTarget = 'android-6' | 'android-7+';

export type WidgetId =
  | 'media'
  | 'vehicle_tpms'
  | 'connectivity'
  | 'climate'
  | 'clock_weather'
  | 'speed_trip';

export type DockItemId =
  | 'home'
  | 'media'
  | 'vehicle'
  | 'phone'
  | 'apps'
  | 'settings'
  | 'climate'
  | 'connectivity';

export type ActiveScreen = 'home' | 'media' | 'vehicle' | 'phone' | 'apps' | 'settings';

export type MediaSource = 'local' | 'bluetooth' | 'fm' | 'usb';

export interface ThemeSettings {
  mode: ThemeMode;
  dayStartHour: number;
  nightStartHour: number;
  luxThreshold: number;
  accentColor: AccentColor;
  reduceMotion: boolean;
}

export interface HardwareModules {
  wifiEnabled: boolean;
  wifiSsid: string;
  hotspotEnabled: boolean;
  bluetoothEnabled: boolean;
  bluetoothDevice: string;
  gsmEnabled: boolean;
  gsmOperator: string;
  airplaneMode: boolean;
  gpsEnabled: boolean;
}

export interface AudioSettings {
  volume: number;
  brightness: number;
  eqPreset: EqPreset;
  eqBands: [number, number, number, number, number];
  balanceX: number;
  balanceY: number;
  speedVolumeComp: boolean;
}

export interface VehicleSettings {
  driveMode: DriveMode;
  regenLevel: RegenLevel;
  autoHold: boolean;
  autoHeadlights: boolean;
  ambientLightLevel: number;
  climateTempLeft: number;
  climateTempRight: number;
  fanSpeed: number;
  acEnabled: boolean;
  tpmsUnit: TpmsUnit;
}

export interface LauncherLayout {
  dockApps: DockItemId[];
  homeWidgets: WidgetId[];
  showMapTile: boolean;
  resolutionPreset: ResolutionPreset;
  androidTarget: AndroidTarget;
}

export interface LauncherSettings {
  vehicleName: string;
  themeSettings: ThemeSettings;
  hardwareModules: HardwareModules;
  audioSettings: AudioSettings;
  vehicleSettings: VehicleSettings;
  launcherLayout: LauncherLayout;
}

export interface MediaTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  source: MediaSource;
  bpm: number;
  baseFreq: number;
  coverTint: string;
}

export interface WifiNetwork {
  ssid: string;
  signal: number;
  secured: boolean;
  band: '2.4 GHz' | '5 GHz';
}

export interface BluetoothDevice {
  id: string;
  name: string;
  type: 'phone' | 'audio' | 'obd';
  connected: boolean;
  battery?: number;
  profiles: string;
}

export interface CallLogItem {
  id: string;
  name: string;
  number: string;
  time: string;
  direction: 'incoming' | 'outgoing' | 'missed';
}

export interface CarTelemetry {
  gear: 'P' | 'R' | 'N' | 'D';
  speedKmh: number;
  avgSpeedKmh: number;
  tripKm: number;
  odometerKm: number;
  driveMinutes: number;
  batterySoc: number;
  voltage12v: number;
  outsideTempC: number;
  doorsLocked: boolean;
  trunkOpen: boolean;
  headlightsOn: boolean;
  seatHeatLeft: 0 | 1 | 2 | 3;
  seatHeatRight: 0 | 1 | 2 | 3;
  recirculation: boolean;
  defrostFront: boolean;
  tiresBar: {
    fl: { bar: number; tempC: number };
    fr: { bar: number; tempC: number };
    rl: { bar: number; tempC: number };
    rr: { bar: number; tempC: number };
  };
}
