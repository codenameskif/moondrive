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

export interface ExternalMediaQueueItem {
  queueId: number;
  title: string;
  artist?: string;
  album?: string;
  durationSec?: number;
}

export interface ExternalMediaHistoryItem {
  key: string;
  packageName?: string;
  appName?: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  playedAt: number;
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
  queueTitle?: string;
  activeQueueItemId?: number | null;
  queue?: ExternalMediaQueueItem[];
  updatedAt?: number;
}

export interface InstalledAndroidApp {
  packageName: string;
  label: string;
  iconDataUrl?: string;
  category?: 'navi' | 'media' | 'comm' | 'system' | 'other';
}

export interface NativeObdEventPayload {
  pollTier?: string;
  pollIntervalMs?: number;
  vinChecked?: boolean;
  pollErrors?: string[];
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
  reconnecting?: boolean;
  reconnectAttempt?: number;
  autoReconnect?: boolean;
  lastTransport?: string | null;
  lastAddress?: string | null;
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

export interface NativeTpmsScanDevice {
  address: string;
  name: string;
  rssi: number;
  tpmsLikely?: boolean;
  bonded?: boolean;
  serviceUuids?: string[];
  manufacturerIds?: number[];
}

export interface NativeTpmsScanState {
  scanning: boolean;
  devices: NativeTpmsScanDevice[];
  permissionGranted?: boolean;
  btEnabled?: boolean;
  bleHardware?: boolean;
  error?: string | null;
}

export interface NativeModuleStatus {
  pollTier?: string;
  pollIntervalMs?: number;
  available: boolean;
  connected: boolean;
  source?: CanBusSource;
  adapterName?: string | null;
  protocol?: string | null;
  baudRate?: number | null;
  vin?: string | null;
  dtcCodes?: string[];
  error?: string | null;
  reconnecting?: boolean;
  reconnectAttempt?: number;
  autoReconnect?: boolean;
  lastTransport?: string | null;
  lastAddress?: string | null;
}

export interface NativeTpmsStatus {
  available?: boolean;
  connected: boolean;
  source?: 'none' | 'obd-can' | 'ble-tpms' | 'android-bt-tpms';
  deviceName?: string | null;
  reconnecting?: boolean;
  reconnectAttempt?: number;
  autoReconnect?: boolean;
  lastAddress?: string | null;
  lastFrameAt?: number | null;
  tiresBar?: Partial<CarTelemetry['tiresBar']>;
  error?: string | null;
}

export interface NativeMcuSnapshot {
  available?: boolean;
  connected?: boolean;
  platformVendor?: 'fyt' | 'topway' | 'mtc' | 'standard' | string;
  platformChip?: string;
  fytMcuDetected?: boolean;
  topwayDetected?: boolean;
  mtcDetected?: boolean;
  sleepState?: 'awake' | 'sleeping' | 'shutting_down' | string;
  reverseGear?: boolean | null;
  headlightsOn?: boolean | null;
  illuminationSource?: string;
  accPowered?: boolean | null;
  mcuSource?: string;
  wakeTimestamp?: number;
  voltage12v?: number | null;
  outsideTempC?: number | null;
  canTypeId?: number | null;
  accSource?: string;
  externalPower?: boolean | null;
  screenInteractive?: boolean;
}

export type NativeMcuEventPayload = NativeMcuSnapshot;

export interface NativeModuleStates {
  obd?: NativeModuleStatus;
  can?: NativeModuleStatus;
  tpms?: NativeTpmsStatus;
  mcu?: NativeMcuSnapshot;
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
  batteryOptimizationIgnored?: boolean;
  canInstallUpdates?: boolean;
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
  | 'battery_optimization'
  | 'install_packages'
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
  group?: 'driving' | 'system' | string;
  priority?: 'essential' | 'recommended' | string;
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

export interface NativeBtProfilesReadySnapshot {
  a2dpProxyReady?: boolean;
  headsetProxyReady?: boolean;
  discovering?: boolean;
  connectPermissionGranted?: boolean;
  scanPermissionGranted?: boolean;
}

export interface HeadUnitPlatformSnapshot {
  platformVendor?: 'fyt' | 'topway' | 'mtc' | 'standard' | string;
  platformChip?: string;
  fytMcuDetected?: boolean;
  topwayBtDetected?: boolean;
  mtcDetected?: boolean;
  headlightsOn?: boolean | null;
  accPowered?: boolean | null;
  sleepState?: 'awake' | 'sleeping' | string;
  reverseGear?: boolean | null;
  mcuSource?: string;
  accSource?: string;
  wakeTimestamp?: number;
  btProfilesReady?: NativeBtProfilesReadySnapshot | null;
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
  accPowered?: boolean | null;
  sleepState?: 'awake' | 'sleeping' | string;
  reverseGear?: boolean | null;
  mcuSource?: string;
  accSource?: string;
  wakeTimestamp?: number;
  platformVendor?: 'fyt' | 'topway' | 'mtc' | 'standard' | string;
  platformChip?: string;
  fytMcuDetected?: boolean;
  topwayBtDetected?: boolean;
  mtcDetected?: boolean;
  btProfilesReady?: NativeBtProfilesReadySnapshot;
}

export type NativeMediaControlAction = 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek' | 'skipToQueueItem';

export type NativeSystemSettingsSection =
  | 'main'
  | 'wifi'
  | 'internet'
  | 'hotspot'
  | 'bluetooth'
  | 'bt_enable'
  | 'display'
  | 'location'
  | 'battery'
  | 'battery_optimization'
  | 'install_packages'
  | 'unknown_sources';

export type NativeAppUpdateStatus =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'needs_permission'
  | 'installing'
  | 'error';

export interface NativeAppUpdateState {
  status: NativeAppUpdateStatus;
  version?: string | null;
  apkName?: string | null;
  downloadedBytes?: number;
  totalBytes?: number;
  progress?: number;
  expectedSha256?: string | null;
  verifiedSha256?: string | null;
  signatureMatch?: boolean | null;
  canInstall?: boolean;
  hasReadyApk?: boolean;
  error?: string | null;
  code?: string | null;
}

export interface MoonDriveNativeBridge {
  cockpitPanel?: (action:string, slot:number, data:string) => boolean;
  configurePeripherals?:()=>boolean;
  requestErase?:()=>boolean;
  wheelKeys?:(bindings:string, learn:boolean)=>boolean;
  callLevel?:(percent:number)=>number;
  sendAutomationEvent?:(pkg:string,name:string)=>boolean;
  takeNavigation?:()=>string;
  externalGuidance?:()=>string;
  chooseRoute?:(id:number,labels:string)=>boolean;
  pickNativeMusic?: (source: 'local'|'usb') => boolean;
  getNativeMusicPage?: (offset: number, size: number) => string;
  getNativeMusicState?: () => string;
  getNativeMusicProgress?: () => string;
  getNativeMusicSpectrum?: () => string;
  requestNativeMusicVisualizer?: () => boolean;
  getNativeMusicResume?: () => string;
  getNativeMusicResumeForSource?: (source: string) => string;
  nativeMusicCommand?: (action: string, id: string, seconds: number, play: boolean) => boolean;
  configureNativeMusic?: (gain: number, balance: number, bands: string, repeat: boolean, shuffle: boolean) => boolean;

  getTomTomApiKey?: () => string;
  setTomTomApiKey?: (key: string) => boolean;
  openTomTomKeyGuide?: () => boolean;
  getPerformanceInfo?: () => string | import('../utils/adaptive').DevicePerformanceInfo;
  notifyUiReady?: () => boolean;
  notifyUiHeartbeat?: () => boolean;
  getAutomotiveCore?: () => string | Record<string, unknown> | null;
  requestInstalledAppsRefresh?: () => boolean;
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
  setObdAutoReconnect?: (enabled: boolean) => NativeOperationResult | string | void;
  triggerObdReconnect?: () => NativeOperationResult | string | void;
  getTpmsStatus?: () => NativeTpmsStatus | string | null;
  getTpmsScanState?: () => NativeTpmsScanState | string | null;
  startTpmsBleScan?: () => NativeOperationResult | string | null;
  stopTpmsBleScan?: () => NativeOperationResult | string | null;
  connectBleTpms?: (address?: string) => NativeOperationResult | string | null;
  connectBleTpmsAsync?: (address: string, requestId: string) => NativeOperationResult | string | null;
  disconnectBleTpms?: () => NativeOperationResult | string | null;
  setTpmsAutoReconnect?: (enabled: boolean) => NativeOperationResult | string | null;
  triggerTpmsReconnect?: () => NativeOperationResult | string | null;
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
  setMcuMediaPolicy?: (
    autoPauseOnSleep: boolean,
    autoResumeOnWake: boolean,
  ) => NativeOperationResult | string | void;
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
  requestPermissionsForKeys?: (keysCsv: string) => NativeOperationResult | string | null;
  requestPermissionsForKeysAsync?: (
    keysCsv: string,
    requestId: string,
  ) => NativeOperationResult | string | null;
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
  getAppUpdateState?: () => NativeAppUpdateState | string | null;
  downloadAndInstallUpdateAsync?: (
    apkUrl: string,
    version: string,
    expectedSha256: string,
    requestId: string,
  ) => NativeOperationResult | string | null;
  installDownloadedUpdate?: () => NativeOperationResult | string | null;
  cancelUpdateDownload?: () => NativeOperationResult | string | null;
  reboot?: () => void;
  shutdown?: () => void;

  // On-device SQLite (Android SQLiteOpenHelper)
  dbAppendTelemetry?: (jsonPayload: string) => string;
  dbQueryTelemetry?: (sinceMs: number, untilMs: number, limit: number) => string;
  dbClearTelemetry?: () => string;
  dbPutMapCache?: (
    key: string,
    kind: string,
    payloadJson: string,
    expiresAtMs: number,
  ) => string;
  dbGetMapCache?: (key: string) => string;
  dbDeleteMapCache?: (key: string) => string;
  dbGetStats?: () => string;
  dbOptimize?: (force: boolean) => string;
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
