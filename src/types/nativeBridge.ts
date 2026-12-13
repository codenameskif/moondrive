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

export interface NativeObdAdapterInfo {
  transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp';
  addressOrPort: string;
  name: string;
  hasPermission: boolean;
  obdLikely?: boolean;
  rssi?: number;
  bonded?: boolean;
}

export interface NativeObdBleScanDevice {
  address: string;
  name: string;
  rssi: number;
  obdLikely?: boolean;
  bonded?: boolean;
  deviceType?: number;
  recommendedTransport?: 'ble' | 'bt-spp';
  serviceUuids?: string[];
}

export interface NativeObdBleScanState {
  scanning: boolean;
  devices: NativeObdBleScanDevice[];
  permissionGranted?: boolean;
  btEnabled?: boolean;
  bleHardware?: boolean;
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
  phone?: { available: boolean; connected: boolean };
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
  canWriteSettings?: boolean;
  canAccessLocation?: boolean;
  canAccessBluetooth?: boolean;
  canScanWifi?: boolean;
  hasWifiPanel?: boolean;
  hasInternetPanel?: boolean;
  canAssignDefaultLauncher?: boolean;
  canRebootShutdown: boolean;
  canControlFmTuner?: boolean;
}

export interface NativeWifiNetwork {
  ssid: string;
  bssid?: string;
  rssi: number;
  signalPercent: number;
  frequencyMhz?: number;
  secured: boolean;
  security?: string;
  connected?: boolean;
}

export interface NativeWifiStateSnapshot {
  enabled: boolean;
  connected: boolean;
  ssid: string;
  bssid?: string;
  rssi?: number;
  signalPercent?: number;
  linkSpeedMbps?: number;
  frequencyMhz?: number;
  ipAddress?: string;
  locationPermissionGranted?: boolean;
  canDirectToggle?: boolean;
  panelAvailable?: boolean;
  networks: NativeWifiNetwork[];
}

export interface NativeDiscoveredBtDevice {
  address: string;
  name: string;
  rssi?: number;
  type?: 'audio' | 'phone' | 'obd' | string;
  bonding?: boolean;
}

export interface NativeBtScanStateSnapshot {
  scanning: boolean;
  adapterEnabled: boolean;
  scanPermissionGranted?: boolean;
  discovered: NativeDiscoveredBtDevice[];
}

export interface DeviceFeaturesSnapshot {
  sdkInt: number;
  androidRelease: string;
  manufacturer: string;
  model: string;
  wifiHardware: boolean;
  wifiDirectToggle: boolean;
  bluetoothHardware: boolean;
  bleHardware: boolean;
  bluetoothDirectToggle: boolean;
  gpsHardware: boolean;
  gpsProviders: string[];
  lightSensor: boolean;
  telephonyHardware: boolean;
  usbHostOtg: boolean;
  audioVolumeFixed: boolean;
  homeSettingsAvailable: boolean;
  roleHomeAvailable: boolean;
  notificationListenerAvailable: boolean;
  installedNavigators: string[];
}

export interface LauncherStatusSnapshot {
  isDefaultLauncher: boolean;
  currentHomePackage: string | null;
  currentHomeLabel: string | null;
  roleHomeSupported: boolean;
  homeSettingsAvailable: boolean;
}

export type BridgeOperationStatus = 'success' | 'rejected' | 'unavailable' | 'error';

export type HardwareActionOutcome = BridgeOperationStatus;

export interface NativeOperationResult {
  status: BridgeOperationStatus;
  operation?: string;
  code?: string;
  pending?: boolean;
  requestId?: string;
  message?: string;
  reason?: string;
  data?: Record<string, unknown>;
  timestamp?: number;
  enabled?: boolean;
  volume?: number;
  brightness?: number;
  openedSettings?: boolean;
  openedDialog?: boolean;
  isDefaultLauncher?: boolean;
  granted?: boolean;
  permanentlyDenied?: boolean;
  connected?: boolean;
  address?: string;
  name?: string;
  protocol?: string;
  vin?: string;
  response?: string;
  key?: string;
}

export type NativeHardwareActionResult = NativeOperationResult;

export interface SystemEventLogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  category: string;
  code: string;
  operation: string;
  status: BridgeOperationStatus;
  message: string;
  details?: Record<string, unknown>;
}

export interface AnrReportEntry {
  id: string;
  timestamp: number;
  isoTime?: string;
  type?: 'stall' | 'recovered';
  stallMs: number;
  thresholdMs?: number;
  threadState?: string;
  topFrame?: string;
  stack?: string;
  frames?: string[];
  recoveredDurationMs?: number;
  recoveredAt?: number;
  totalStallsSession?: number;
  maxStallMsSession?: number;
}

export interface AnrTelemetrySnapshot {
  active: boolean;
  thresholdMs: number;
  checkIntervalMs?: number;
  totalStalls: number;
  maxStallMs: number;
  persistedCount: number;
  lastStallAt?: number;
  lastStallMs?: number;
  lastTopFrame?: string;
  endpointUrl?: string;
  endpointConfigured?: boolean;
  autoUpload?: boolean;
  lastUploadAt?: number;
  lastUploadOk?: boolean;
  lastUploadMessage?: string;
  reports: AnrReportEntry[];
}

export interface NativeLauncherEventPayload {
  action: 'home_pressed' | 'role_result';
  launcher?: LauncherStatusSnapshot;
}

export type NativePermissionKey =
  | 'location'
  | 'bluetooth'
  | 'phone'
  | 'notifications'
  | 'write_settings'
  | 'notification_listener'
  | 'app_settings'
  | 'location_source'
  | 'bluetooth_settings';

export type NativePermissionStatus =
  | 'granted'
  | 'denied'
  | 'permanently_denied'
  | 'needs_settings'
  | 'not_required';

export interface NativePermissionItem {
  key: NativePermissionKey | string;
  label: string;
  description: string;
  kind: 'runtime' | 'special';
  granted: boolean;
  permanentlyDenied: boolean;
  canRequestInApp: boolean;
  requiresSystemSettings: boolean;
  status: NativePermissionStatus;
}

export interface NativePermissionsLastRequest {
  granted: string[];
  denied: string[];
  permanentlyDenied: string[];
  hasDenied: boolean;
  hasPermanentlyDenied: boolean;
}

export interface NativePermissionsSnapshot {
  permissions: NativePermissionItem[];
  allGranted: boolean;
  allRuntimeGranted: boolean;
  recheckedAfterSettings?: boolean;
  checkedKey?: string;
  changedKeys?: string[];
  summary?: {
    total: number;
    granted: number;
    deniedRuntime: number;
    permanentlyDeniedRuntime: number;
    pendingSpecial: number;
  };
  lastRequest?: NativePermissionsLastRequest;
}

export type NativePermissionRequestResult = NativeOperationResult;

export interface HardwareActionFeedback {
  outcome: BridgeOperationStatus;
  module: string;
  message: string;
  openedSettings?: boolean;
}

export interface NativeHardwareEventPayload extends Partial<HardwareModules> {
  pairedDevices?: BluetoothDevice[];
  connectedDevices?: BluetoothDevice[];
  capabilities?: Partial<SystemCapabilities>;
  deviceFeatures?: DeviceFeaturesSnapshot;
  launcher?: LauncherStatusSnapshot;
  volume?: number;
  isMuted?: boolean;
  brightness?: number;
  brightnessAutoMode?: boolean;
  wakeLockActive?: boolean;
  headlightsOn?: boolean | null;
  fytMcuDetected?: boolean;
  topwayBtDetected?: boolean;
}

export type NativeMediaControlAction = 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek';

export type NativeSystemSettingsSection =
  | 'main'
  | 'wifi'
  | 'internet'
  | 'hotspot'
  | 'bluetooth'
  | 'bt_enable'
  | 'display'
  | 'location';

export interface MoonDriveNativeBridge {
  // Telemetry & CAN / OBD-II
  getTelemetry?: () => (Partial<CarTelemetry> & { connected?: boolean }) | string | null;
  getObdStatus?: () => NativeModuleStatus | string | null;
  getObdAdapters?: () => NativeObdAdapterInfo[] | string | null;
  getObdBleScanState?: () => NativeObdBleScanState | string | null;
  startObdBleScan?: () => NativeOperationResult | string | null;
  stopObdBleScan?: () => NativeOperationResult | string | null;
  getCanStatus?: () => NativeModuleStatus | string | null;
  getModuleStates?: () => NativeModuleStates | string | null;
  sendCommand?: (command: string, payload?: unknown) => boolean | void;
  connectObd?: (
    transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp' | 'can',
    addressOrPort?: string,
  ) => boolean | NativeOperationResult | string | void;
  connectObdAsync?: (
    transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp' | 'can',
    addressOrPort: string,
    requestId: string,
  ) => NativeOperationResult | string | null;
  disconnectObd?: () => NativeOperationResult | string | void;
  sendObdRaw?: (command: string) => string | Promise<string> | null;
  sendObdRawAsync?: (command: string, requestId: string) => NativeOperationResult | string | null;

  // GPS & Ambient Light
  getLocation?: () => Partial<GpsReading> | string | null;
  setGpsEnabled?: (enabled: boolean) => boolean | NativeOperationResult | string | void;
  getLux?: () => number | null;

  // MediaSession & FM Radio
  getActiveMediaApp?: () => ActiveMediaAppInfo | string | null;
  getExternalMediaState?: () => ExternalMediaSessionState | string | null;
  openMediaApp?: (packageName?: string) => NativeOperationResult | string | void;
  mediaControl?: (
    action: NativeMediaControlAction,
    positionSec?: number,
  ) => boolean | NativeOperationResult | string | void;
  mediaSeek?: (positionSec: number) => boolean | NativeOperationResult | string | void;
  setFmFrequency?: (freq: string) => boolean | void;
  openMediaListenerSettings?: () => boolean | void;

  // Hardware, Actual State, Device Features & Event Log
  getSystemCapabilities?: () => Partial<SystemCapabilities> | string | null;
  getHardwareState?: () => NativeHardwareEventPayload | string | null;
  getActualSystemState?: () => NativeHardwareEventPayload | string | null;
  getDeviceFeatures?: () => DeviceFeaturesSnapshot | string | null;
  getSystemEvents?: () => SystemEventLogEntry[] | string | null;
  clearSystemEvents?: () => NativeOperationResult | string | null;
  getAnrTelemetry?: () => AnrTelemetrySnapshot | string | null;
  exportAnrReportFile?: (format?: 'json' | 'txt') => NativeOperationResult | string | null;
  shareAnrReport?: (format?: 'json' | 'txt') => NativeOperationResult | string | null;
  setAnrTelemetryConfig?: (endpointUrl: string, autoUpload: boolean) => NativeOperationResult | string | null;
  uploadAnrTelemetryAsync?: (endpointUrl: string, requestId: string) => NativeOperationResult | string | null;
  clearAnrReports?: () => NativeOperationResult | string | null;
  saveDiagnosticFile?: (filename: string, content: string) => NativeOperationResult | string | null;
  shareDiagnosticText?: (title: string, content: string) => NativeOperationResult | string | null;
  copyToClipboard?: (label: string, text: string) => NativeOperationResult | string | null;
  setHardwareModule?: (
    module: string,
    enabled: boolean,
  ) => boolean | NativeOperationResult | string | void;
  getBluetoothDevices?: () => BluetoothDevice[] | string | null;
  getPairedBluetoothDevices?: () => BluetoothDevice[] | string | null;
  connectBluetoothDevice?: (
    addressOrId: string,
  ) => boolean | NativeOperationResult | string | void;
  connectBluetoothDeviceAsync?: (
    addressOrId: string,
    requestId: string,
  ) => NativeOperationResult | string | null;
  disconnectBluetoothDevice?: (
    addressOrId: string,
  ) => boolean | NativeOperationResult | string | void;
  disconnectBluetoothDeviceAsync?: (
    addressOrId: string,
    requestId: string,
  ) => NativeOperationResult | string | null;
  getBluetoothScanState?: () => NativeBtScanStateSnapshot | string | null;
  scanBluetoothDevices?: () => NativeOperationResult | string | null;
  stopBluetoothScan?: () => NativeOperationResult | string | null;
  pairBluetoothDevice?: (addressOrId: string) => NativeOperationResult | string | null;
  unpairBluetoothDevice?: (addressOrId: string) => NativeOperationResult | string | null;
  getWifiState?: () => NativeWifiStateSnapshot | string | null;
  scanWifiNetworks?: () => NativeOperationResult | string | null;
  getVolume?: () => number | null;
  getBrightness?: () => number | null;
  isMuted?: () => boolean;
  setMuted?: (muted: boolean) => boolean | NativeOperationResult | string | void;
  setVolume?: (volumePercent: number) => boolean | NativeOperationResult | string | void;
  setBrightness?: (brightnessPercent: number) => boolean | NativeOperationResult | string | void;
  canWriteSettings?: () => boolean;
  requestWriteSettingsPermission?: () => boolean | void;
  setWakeLock?: (enabled: boolean) => boolean | NativeOperationResult | string | void;
  isWakeLockActive?: () => boolean;

  // Unified PermissionManager
  getPermissionsState?: () => NativePermissionsSnapshot | string | null;
  recheckPermissions?: () => NativePermissionsSnapshot | string | null;
  requestPermission?: (key: NativePermissionKey | 'all' | string) => NativeOperationResult | string | null;
  requestPermissionAsync?: (
    key: NativePermissionKey | 'all' | string,
    requestId: string,
  ) => NativeOperationResult | string | null;
  requestAllRuntimePermissions?: () => NativeOperationResult | string | null;
  requestAllRuntimePermissionsAsync?: (requestId: string) => NativeOperationResult | string | null;
  openPermissionSettings?: (key?: NativePermissionKey | string) => boolean;

  // Phone (HFP / PBAP / Android Telephony)
  getPhoneState?: () =>
    | (NativePhoneCallState & { available?: boolean; permissionGranted?: boolean })
    | string
    | null;
  dial?: (number: string) => NativeOperationResult | string | void;
  answerCall?: () => NativeOperationResult | string | void;
  endCall?: () => NativeOperationResult | string | void;
  getContacts?: () => PhoneContact[] | string | null;
  getCallLogs?: () => CallLogItem[] | string | null;
  syncPhone?: () => NativeOperationResult | string | null;

  // HOME Launcher & System
  getInstalledApps?: () => InstalledAndroidApp[] | string | null;
  launchApp?: (packageName: string) => boolean | NativeOperationResult | string | void;
  openNavigation?: (
    target: string,
    latitude?: number | null,
    longitude?: number | null,
  ) => void;
  openNavigationQuery?: (
    target: string,
    latitude?: number | null,
    longitude?: number | null,
    query?: string,
  ) => void;
  getLauncherStatus?: () => LauncherStatusSnapshot | string | null;
  requestDefaultLauncher?: () => NativeOperationResult | string | null;
  requestDefaultLauncherAsync?: (requestId: string) => NativeOperationResult | string | null;
  openLauncherChooser?: () => NativeOperationResult | string | void;
  openSystemSettings?: (section?: NativeSystemSettingsSection) => boolean | void;
  getAppVersion?: () => string | null;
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
