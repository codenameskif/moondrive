import type {
  BluetoothDevice,
  CallLogItem,
  CanBusSource,
  CarTelemetry,
  GpsReading,
  HardwareModules,
  PhoneContact,
} from './launcher';

export interface ActiveMediaAppInfo {
  name?: string;
  packageName?: string;
  iconDataUrl?: string;
}

export interface ExternalMediaSessionState {
  active: boolean;
  packageName?: string;
  appName?: string;
  iconDataUrl?: string;
  title?: string;
  artist?: string;
  album?: string;
  artworkDataUrl?: string;
  isPlaying?: boolean;
  durationSec?: number;
  positionSec?: number;
  canSeek?: boolean;
  updatedAt?: number;
}

export interface InstalledAndroidApp {
  packageName: string;
  label: string;
  iconDataUrl?: string;
  category?: 'navi' | 'media' | 'comm' | 'system' | 'other';
}

export interface NativeObdEventPayload {
  connected?: boolean;
  source?: CanBusSource;
  adapterName?: string;
  protocol?: string;
  baudRate?: number;
  vin?: string;
  dtcCodes?: string[];
  pids?: Record<string, number | null>;
  telemetry?: Partial<CarTelemetry>;
  tx?: string;
  rx?: string;
  err?: string;
  error?: string | null;
}

export interface NativeModuleStatus {
  available: boolean;
  connected: boolean;
  source?: CanBusSource;
  adapterName?: string | null;
  protocol?: string | null;
  baudRate?: number | null;
  vin?: string | null;
  dtcCodes?: string[];
  error?: string | null;
}

export interface NativeModuleStates {
  obd?: NativeModuleStatus;
  can?: NativeModuleStatus;
  telemetry?: { available: boolean; connected: boolean };
  gps?: { available: boolean; connected: boolean };
  bluetooth?: { available: boolean; connected: boolean };
  media?: { available: boolean; connected: boolean };
  fm?: { available: boolean; connected: boolean; frequency?: string };
}

export interface NativePhoneCallState {
  state: 'idle' | 'ringing' | 'dialing' | 'active';
  number?: string;
  name?: string;
  contacts?: PhoneContact[];
  callLogs?: CallLogItem[];
}

export interface SystemCapabilities {
  canToggleWifi: boolean;
  canToggleMobileData: boolean;
  canToggleBluetooth: boolean;
  canToggleHotspot: boolean;
  canToggleGps: boolean;
  canToggleAirplaneMode?: boolean;
  canSetVolume: boolean;
  canSetBrightness: boolean;
  canRebootShutdown: boolean;
  canControlFmTuner?: boolean;
}

export type HardwareActionOutcome = 'unavailable' | 'rejected' | 'changed';

export interface NativeHardwareActionResult {
  status: HardwareActionOutcome;
  enabled?: boolean;
  reason?: string;
  openedSettings?: boolean;
}

export interface HardwareActionFeedback {
  outcome: HardwareActionOutcome;
  module: string;
  message: string;
  openedSettings?: boolean;
}

export interface NativeHardwareEventPayload extends Partial<HardwareModules> {
  pairedDevices?: BluetoothDevice[];
  connectedDevices?: BluetoothDevice[];
  capabilities?: Partial<SystemCapabilities>;
  volume?: number;
  brightness?: number;
}

export type NativeMediaControlAction = 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek';

export type NativeSystemSettingsSection = 'main' | 'wifi' | 'bluetooth' | 'display' | 'location';

export interface MoonDriveNativeBridge {
  // Telemetry & CAN / OBD-II
  getTelemetry?: () => (Partial<CarTelemetry> & { connected?: boolean }) | string | null;
  getObdStatus?: () => NativeModuleStatus | string | null;
  getCanStatus?: () => NativeModuleStatus | string | null;
  getModuleStates?: () => NativeModuleStates | string | null;
  sendCommand?: (command: string, payload?: unknown) => boolean | void;
  connectObd?: (
    transport: 'bt-spp' | 'ble' | 'usb-serial' | 'can',
    addressOrPort?: string,
  ) => boolean | void;
  disconnectObd?: () => void;
  sendObdRaw?: (command: string) => string | Promise<string> | null;

  // GPS & Ambient Light
  getLocation?: () => Partial<GpsReading> | string | null;
  setGpsEnabled?: (enabled: boolean) => boolean | NativeHardwareActionResult | string | void;
  getLux?: () => number | null;

  // MediaSession & FM Radio
  getActiveMediaApp?: () => ActiveMediaAppInfo | string | null;
  getExternalMediaState?: () => ExternalMediaSessionState | string | null;
  openMediaApp?: (packageName?: string) => void;
  mediaControl?: (action: NativeMediaControlAction, positionSec?: number) => boolean | void;
  setFmFrequency?: (freq: string) => boolean | void;
  openMediaListenerSettings?: () => void;

  // Hardware & Audio / Display
  getSystemCapabilities?: () => Partial<SystemCapabilities> | string | null;
  getHardwareState?: () => Partial<HardwareModules> | string | null;
  setHardwareModule?: (
    module: string,
    enabled: boolean,
  ) => boolean | NativeHardwareActionResult | string | void;
  getBluetoothDevices?: () => BluetoothDevice[] | string | null;
  getPairedBluetoothDevices?: () => BluetoothDevice[] | string | null;
  connectBluetoothDevice?: (
    addressOrId: string,
  ) => boolean | NativeHardwareActionResult | string | void;
  disconnectBluetoothDevice?: (
    addressOrId: string,
  ) => boolean | NativeHardwareActionResult | string | void;
  setVolume?: (volumePercent: number) => void;
  setBrightness?: (brightnessPercent: number) => void;

  // Phone (HFP / PBAP)
  dial?: (number: string) => void;
  answerCall?: () => void;
  endCall?: () => void;
  getContacts?: () => PhoneContact[] | string | null;
  getCallLogs?: () => CallLogItem[] | string | null;

  // Launcher & System
  getInstalledApps?: () => InstalledAndroidApp[] | string | null;
  launchApp?: (packageName: string) => boolean | void;
  openNavigation?: (
    target: string,
    latitude?: number | null,
    longitude?: number | null,
  ) => void;
  openLauncherChooser?: () => void;
  openSystemSettings?: (section?: NativeSystemSettingsSection) => boolean | void;
  reboot?: () => void;
  shutdown?: () => void;
}

/** @deprecated Use MoonDriveNativeBridge */
export type MonoDriveNativeBridge = MoonDriveNativeBridge;

declare global {
  interface Window {
    MoonDriveBridge?: MoonDriveNativeBridge;
    MonoDriveBridge?: MoonDriveNativeBridge;
    AndroidBridge?: MoonDriveNativeBridge;
    CarCanBridge?: MoonDriveNativeBridge;
  }
}
