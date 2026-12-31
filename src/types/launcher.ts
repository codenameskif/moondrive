import type { CockpitSettings } from '../utils/cockpit';

export type ThemeMode = 'auto-time' | 'light' | 'dark';
export type BackgroundStyle =
  | 'aero'
  | 'wave'
  | 'circuit'
  | 'topo'
  | 'hex'
  | 'radar'
  | 'horizon'
  | 'orbit'
  | 'dragon'
  | 'crane'
  | 'kitsune'
  | 'redmoon'
  | 'sakura'
  | 'photo1'
  | 'photo2';
export type DockStyle = 'm3-expressive';
export type DockPosition = 'bottom' | 'left' | 'right';
export type AccentColor =
  | 'nothing-red'
  | 'amber'
  | 'periwinkle'
  | 'ocean-slate'
  | 'deep-teal'
  | 'forest-sage'
  | 'dusty-lavender'
  | 'dusty-rose'
  | 'slate-mist';
export type EqPreset = 'flat' | 'bass' | 'vocal' | 'stage' | 'custom';
export type DriveMode = 'eco' | 'comfort' | 'sport' | 'snow';
export type RegenLevel = 'low' | 'standard' | 'high';
export type TpmsUnit = 'bar' | 'psi';
export type SpeedUnitMode = 'auto' | 'kmh' | 'mph';
export type DistanceUnitMode = 'same' | 'km' | 'mi';
export type SpeedVolumeSourceMode = 'auto' | 'obd' | 'gps';
export type ResolutionPreset =
  | 'auto'
  | '800x480'
  | '1920x1080'
  | '1024x600'
  | '1280x720'
  | '2000x1200'
  | '1280x480'
  | '1920x720'
  | '768x1024'
  | '800x1280'
  | '1080x1920';
export type AndroidTarget = 'android-6' | 'android-7+';

export type WidgetId =
  | 'android_1' | 'android_2' | 'android_3'
  | 'media'
  | 'vehicle_tpms'
  | 'clock_weather'
  | 'speed_trip'
  | 'apps'
  | 'clock'
  | 'weather'
  | 'contacts'
  | 'eco'
  | 'vehicle_metrics'
  | 'calendar'
  | 'engine_warmup'
  | 'maintenance'
  | 'vehicle_health'
  | 'map'
  | 'parking';

export type VehicleMetricKey =
  | 'range'
  | 'fuelLiters'
  | 'fuelPct'
  | 'voltage'
  | 'oilTemp'
  | 'oilPressure'
  | 'coolant'
  | 'cabinTemp'
  | 'outsideTemp'
  | 'rpm'
  | 'cons'
  | 'load'
  | 'iat'
  | 'throttle'
  | 'batterySoc';

export type WidgetSize = 'compact' | 'column' | 'full';
export type HomeLayoutPreset = 'bottom-row' | 'three-columns';
export type HomeWidgetStyle = 'compact' | 'expanded';

export type BuiltinDockItemId =
  | 'home'
  | 'media'
  | 'vehicle'
  | 'phone'
  | 'apps'
  | 'settings'
  | 'connectivity'
  | 'navi'
  | 'radio'
  | 'obd'
  | 'widgets'
  | 'checklist'
  | 'kit'
  | 'weather'
  | 'theme'
  | 'carplay'
  | 'android_auto'
  | 'dvr'
  | 'cam360';

export type DockItemId = BuiltinDockItemId | `android:${string}`;

export interface PinnedAndroidAppMeta {
  packageName: string;
  label: string;
  category?: 'navi' | 'media' | 'comm' | 'system' | 'other';
  iconDataUrl?: string;
}

export type DockIconKey =
  | 'home'
  | 'music'
  | 'disc'
  | 'headphones'
  | 'radio'
  | 'car'
  | 'gauge'
  | 'phone'
  | 'grid'
  | 'settings'
  | 'wifi'
  | 'bluetooth'
  | 'navigation'
  | 'map-pinned'
  | 'map-pin'
  | 'compass'
  | 'camera'
  | 'activity'
  | 'sliders'
  | 'shield'
  | 'zap'
  | 'flame'
  | 'volume'
  | 'smartphone'
  | 'layers'
  | 'list-checks'
  | 'road'
  | 'heart-pulse'
  | 'cloud-sun'
  | 'moon'
  | 'sun'
  | 'video'
  | 'cam360';

export type ActiveScreen = 'home' | 'media' | 'phone' | 'apps' | 'settings' | 'checklist' | 'weather' | 'map';

export type MediaSource = 'local' | 'bluetooth' | 'fm' | 'usb';

export type CanBusSource =
  | 'disconnected'
  | 'android-bridge'
  | 'obd-serial'
  | 'obd-ble'
  | 'obd-wifi'
  | 'can-ws'
  | 'demo-emu';

export interface CanBusStatus {
  pollTier?: string;
  pollIntervalMs?: number;
  connected: boolean;
  source: CanBusSource;
  adapterName: string | null;
  protocol: string | null;
  baudRate: number | null;
  dtcCount: number | null;
  dtcCodes: string[];
  lastFrameAt: number | null;
  error: string | null;
  reconnecting?: boolean;
  reconnectAttempt?: number;
  autoReconnect?: boolean;
  lastAddress?: string | null;
}

export interface TpmsBridgeStatus {
  connected: boolean;
  source: 'none' | 'obd-can' | 'ble-tpms' | 'android-bt-tpms';
  deviceName: string | null;
  lastFrameAt: number | null;
  error: string | null;
  reconnecting?: boolean;
  reconnectAttempt?: number;
  autoReconnect?: boolean;
  lastAddress?: string | null;
}

export type FontScaleIdx = 0 | 1 | 2 | 3;
export type FontFamilyKey = 'oswald' | 'dm-sans' | 'noto-sans';
export type EffectsMode = 'auto' | 'on' | 'off';
export type TimeFormatMode = 'auto' | '24' | '12';
export type DateDisplayMode = 0 | 1 | 2 | 3;
export type TempUnit = 'c' | 'f';
export type MapProviderMode = 'vector' | 'carto' | 'offline' | 'google';
export type MapColorMode = 'auto' | 'dark' | 'light';
export type OsmTileSource = 'openfreemap' | 'carto' | 'custom';
export type QuickMapAppTarget = 'google' | 'waze' | 'yandex' | '2gis';
export type QuickMusicAppTarget =
  | 'builtin'
  | 'yandex'
  | 'spotify'
  | 'youtube_music'
  | 'vk_music'
  | 'apple_music'
  | 'custom';
export type CurrencyCode = 'RUB' | 'KZT' | 'BYN' | 'UAH' | 'UZS' | 'KGS' | 'USD' | 'EUR';
export type TireCountryCode = 'ru' | 'kz' | 'by' | 'ua' | 'eu' | 'fi' | 'ca';
export type LanguageCode = 'auto' | 'ru' | 'en' | 'kk';
export type TouchSoundStyle = 'ios' | 'soft' | 'click' | 'glass' | 'wood';
export type ParkingAlertSound = 'chime' | 'bell' | 'radar' | 'gentle';
export type StatusBarIconId =
  | 'fuel'
  | 'coolant'
  | 'voltage'
  | 'rpm'
  | 'speed'
  | 'oilTemp'
  | 'oilPress'
  | 'cons'
  | 'load'
  | 'iat'
  | 'outTemp'
  | 'weather'
  | 'maint'
  | 'data'
  | 'gsm'
  | 'wifi'
  | 'bt'
  | 'gps'
  | 'hotspot'
  | 'alerts'
  | 'theme';

export type ObdThresholdKey =
  | 'coolant'
  | 'voltage'
  | 'rpm'
  | 'load'
  | 'iat'
  | 'fuel'
  | 'stft'
  | 'ltft'
  | 'oil';

export interface CustomMaintenanceItem {
  id: string;
  title: string;
  mode: 'mileage' | 'time' | 'both';
  intervalKm: number;
  lastOdoKm: number;
  intervalDays: number;
  lastDateIso: string;
}

export interface MaintenanceLogEntry {
  id: string;
  title: string;
  note: string;
  odoKm: number;
  dateIso: string;
}

export type StatusBarStyle = 'classic' | 'pill';

export interface StatusBarSettings {
  enabled?: boolean;
  style?: StatusBarStyle;
  showOnlyActive?: boolean;
  showClock: boolean;
  showSeconds: boolean;
  timeFormat: TimeFormatMode;
  dateDisplay: DateDisplayMode;
  showCityInWeather: boolean;
  openCalendarOnClockClick: boolean;
  iconOrder: StatusBarIconId[];
  hiddenIcons: StatusBarIconId[];
}

export interface MapWeatherSettings {
  mapProvider: MapProviderMode;
  mapColorMode: MapColorMode;
  map3d: boolean;
  offlineRadiusKm: 5 | 15 | 25;
  quickMapApp: QuickMapAppTarget;
  tileSource: OsmTileSource;
  customTileUrl: string;
  tileApiKey: string;
  orsApiKey: string;
  gmapsApiKey: string;
  autoFollow: boolean;
  showWeatherPanel: boolean;
  tempUnit: TempUnit;
}

export interface MediaSettingsConfig {
  interceptExternalMedia: boolean;
  autoFetchCovers?: boolean;
  autoPauseOnSleep?: boolean;
  autoResumeOnWake?: boolean;
  quickMusicApp: QuickMusicAppTarget;
  customAppLabel: string;
  customAppPackage: string;
}

export interface MaintenanceSettings {
  currentOdoKm: number;
  oilIntervalKm: number;
  oilLastOdoKm: number;
  serviceIntervalKm: number;
  serviceLastOdoKm: number;
  tankLiters: number;
  fuelPrice: number;
  currency: CurrencyCode;
  tireType: 'winter' | 'summer';
  tireRuleMode: 'country' | 'custom';
  tireCountry: TireCountryCode;
  winterStartDay: number;
  winterStartMonth: number;
  summerStartDay: number;
  summerStartMonth: number;
  tireWeatherAware: boolean;
  showOnHome: boolean;
  autoSyncOdometer?: boolean;
  customItems: CustomMaintenanceItem[];
  log: MaintenanceLogEntry[];
}

export type OsmSpeedToleranceKmh = 0 | 5 | 10 | 15 | 20;
export type FatigueIntervalMinutes = 90 | 120 | 180;
export type EcoStyleLabel = 'smooth' | 'moderate' | 'aggressive';
export type OsmPoiKind = 'fuel' | 'repair' | 'rest';

export interface EcoScoreSummary {
  score: number;
  style: EcoStyleLabel;
  harshAccelCount: number;
  harshBrakeCount: number;
  highRpmCount: number;
  overspeedCount: number;
  accelSmoothPct: number;
  brakeSmoothPct: number;
  currentAccelMs2: number | null;
  peakAccelMs2: number;
  peakBrakeMs2: number;
  scoreHistory: number[];
  sampleCount: number;
  mode: 'obd' | 'gps' | 'idle';
  tip: string;
}

export interface FatigueStatus {
  enabled: boolean;
  drivingMinutes: number;
  limitMinutes: number;
  remainingMinutes: number;
  isNightMode: boolean;
  restingMinutes: number;
  isResting: boolean;
  due: boolean;
  snoozedUntilMs: number | null;
}

export interface OsmNearbyPoi {
  id: string;
  kind: OsmPoiKind;
  name: string;
  brand?: string | null;
  lat: number;
  lon: number;
  distanceM: number;
  openingHours?: string | null;
  is24h?: boolean;
}

export interface SafetySettings {
  autoDrivingMode: boolean;
  drivingSpeedThreshold: 20 | 30 | 40;
  speedLimitAlert: boolean;
  speedLimitKmh: number;
  obdAlertsEnabled: boolean;
  obdThresholds: Record<
    ObdThresholdKey,
    { enabled: boolean; warn: number; crit: number; lowWarn?: number; lowCrit?: number }
  >;
  osmRoadAssistEnabled?: boolean;
  osmUseRoadLimit?: boolean;
  osmSpeedToleranceKmh?: OsmSpeedToleranceKmh;
  osmHazardAlertsEnabled?: boolean;
  osmHazardSoundEnabled?: boolean;
  ecoScoreEnabled?: boolean;
  fatigueAlertEnabled?: boolean;
  fatigueIntervalMinutes?: FatigueIntervalMinutes;
  fatigueNightShorten?: boolean;
  nearbyPoiAssistEnabled?: boolean;
}

export interface FirstAidKitItem {
  id: string;
  name: string;
  qty: number;
  exp: string;
  note?: string;
}

export type MandatoryGearCategory = 'extinguisher' | 'triangle' | 'vest' | 'tow' | 'other';

export interface MandatoryGearItem {
  id: string;
  name: string;
  category: MandatoryGearCategory;
  present: boolean;
  tracksExpiry: boolean;
  exp: string;
  note?: string;
}

export interface TourniquetTimerState {
  running: boolean;
  startedAt: number | null;
  season: 'summer' | 'winter';
}

export interface FirstAidSettings {
  showOnHome: boolean;
  kitItems: FirstAidKitItem[];
  gearItems: MandatoryGearItem[];
  tourniquetTimer: TourniquetTimerState;
}

export interface SystemSettings {
  language: LanguageCode;
  autoBackup: boolean;
  lastBackupAt: number | null;
  obdAutoReconnect?: boolean;
  tpmsAutoReconnect?: boolean;
  anrTelemetryEndpoint?: string;
  anrAutoUpload?: boolean;
  touchSoundsEnabled?: boolean;
  touchSoundStyle?: TouchSoundStyle;
  autoCheckUpdates?: boolean;
  autoOptimizeDb?: boolean;
}

export interface ThemeSettings {
  wallpaper?: import('../utils/wallpaper').Wallpaper;
  backgroundStyle?: BackgroundStyle;
  dockStyle?: DockStyle;
  dockPosition?: DockPosition;
  mode: ThemeMode;
  dayStartHour: number;
  nightStartHour: number;
  luxThreshold: number;
  accentColor: AccentColor;
  reduceMotion: boolean;
  autoBrightness: boolean;
  nightOnHeadlights?: boolean;
  amoledBlack?: boolean;
  fontScale: FontScaleIdx;
  fontFamily: FontFamilyKey;
  wakeLock: boolean;
  effectsMode: EffectsMode;
  performanceMode?: import('../utils/adaptive').PerformanceMode;
  lastFps: number | null;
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

export type VerticalSwipeAction = 'volume' | 'brightness' | 'none';
export type HorizontalSwipeAction = 'track' | 'none';
export type SwipeSensitivity = 'low' | 'medium' | 'high';
export type SwipeZoneSplit = 'half' | 'thirds';

export interface SwipeGesturesSettings {
  enabled: boolean;
  leftZoneAction: VerticalSwipeAction;
  rightZoneAction: VerticalSwipeAction;
  horizontalAction: HorizontalSwipeAction;
  zoneSplit: SwipeZoneSplit;
  sensitivity: SwipeSensitivity;
  invertVertical: boolean;
  showHud: boolean;
}

export interface AudioSettings {
  volume: number;
  navVolume?: number;
  callVolume?: number;
  systemVolume?: number;
  duckingEnabled?: boolean;
  duckingLevelPct?: number;
  duckingOnNav?: boolean;
  duckingOnReverse?: boolean;
  parkingAlertEnabled?: boolean;
  parkingAlertSound?: ParkingAlertSound;
  brightness: number;
  eqPreset: EqPreset;
  eqBands: [number, number, number, number, number];
  balanceX: number;
  balanceY: number;
  speedVolumeComp: boolean;
  speedVolumeMinSpeedKmh?: number;
  speedVolumeMaxBoost?: number;
  speedVolumeSource?: SpeedVolumeSourceMode;
  swipeGesturesEnabled?: boolean;
}

export type HeadUnitShortcutId = 'carplay' | 'android_auto' | 'dvr' | 'cam360';

export interface HeadUnitShortcutTarget {
  packageName: string;
  label?: string;
}

export interface HeadUnitShortcutsSettings {
  carplay: HeadUnitShortcutTarget;
  android_auto: HeadUnitShortcutTarget;
  dvr: HeadUnitShortcutTarget;
  cam360: HeadUnitShortcutTarget;
}

export interface VehicleSettings {
  driveMode: DriveMode;
  regenLevel: RegenLevel;
  autoHold: boolean;
  ambientLightLevel: number;
  climateTempLeft: number;
  climateTempRight: number;
  fanSpeed: number;
  acEnabled: boolean;
  tpmsUnit: TpmsUnit;
  speedUnit: SpeedUnitMode;
  distanceUnit: DistanceUnitMode;
  gpsSpeedOffsetKmh: number;
}

export interface PinnedContactItem {
  id: string;
  name: string;
  number: string;
}

export interface LauncherLayout {
  dockApps: DockItemId[];
  dockMaxApps?: number;
  dockIconOverrides?: Partial<Record<DockItemId, DockIconKey>>;
  appsWidgetApps?: DockItemId[];
  pinnedAndroidApps?: Record<string, PinnedAndroidAppMeta>;
  pinnedContacts?: PinnedContactItem[];
  vehicleWidgetMetrics?: VehicleMetricKey[];
  homePreset: HomeLayoutPreset;
  homeWidgetStyle?: HomeWidgetStyle;
  taxiBannerText?: string;
  homeWidgets: WidgetId[];
  widgetSizes: Record<WidgetId, WidgetSize>;
  showMapTile: boolean;
  showHomeCompass: boolean;
  showHomeTpms: boolean;
  showHomeEco: boolean;
  /** Legacy backup field; migrated to auto. The viewport always controls actual layout. */
  resolutionPreset: ResolutionPreset;
  androidTarget: AndroidTarget;
}

export interface CalendarReminder {
  id: string;
  dateIso: string;
  title: string;
  repeatYearly: boolean;
  createdAt: number;
}

export type AutomationTriggerType =
  | 'bt_named'
  | 'bt_left'
  | 'wifi_named'
  | 'usb_storage'
  | 'engine_on'
  | 'engine_off'
  | 'acc_on'
  | 'acc_off'
  | 'route_on'
  | 'route_off'
  | 'zone_in'
  | 'zone_out'
  | 'fuel_low'
  | 'dtc_new'
  | 'external_in'
  | 'bt_connected'
  | 'bt_disconnected'
  | 'headlights_on'
  | 'headlights_off'
  | 'speed_above'
  | 'speed_below'
  | 'night_time'
  | 'day_time'
  | 'obd_connected'
  | 'wifi_connected';

export type AutomationActionType =
  | 'launch_pkg'
  | 'audio_source'
  | 'route_home'
  | 'park_save'
  | 'park_time'
  | 'obd_report'
  | 'backup_now'
  | 'external_out'
  | 'play_media'
  | 'pause_media'
  | 'set_theme_dark'
  | 'set_theme_light'
  | 'set_theme_auto'
  | 'set_brightness'
  | 'set_volume'
  | 'open_map'
  | 'open_media'
  | 'dim_extras';

export interface AutomationAction {
  parameter?: string;
  type: AutomationActionType;
  value?: number;
}

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTriggerType;
  parameter?: string;
  triggerValue?: number;
  actions: AutomationAction[];
}

export interface AutomationSettings {
  enabled: boolean;
  rules: AutomationRule[];
}

export type CarBrandLogoId =
  | 'none'
  | 'toyota'
  | 'lexus'
  | 'bmw'
  | 'mercedes'
  | 'audi'
  | 'vw'
  | 'skoda'
  | 'kia'
  | 'hyundai'
  | 'lada'
  | 'honda'
  | 'mazda'
  | 'nissan'
  | 'mitsubishi'
  | 'subaru'
  | 'chevrolet'
  | 'renault'
  | 'opel'
  | 'volvo'
  | 'tesla'
  | 'geely'
  | 'chery'
  | 'haval';

export interface LauncherSettings {
  workspace?: import("../utils/workspace").WorkspaceSettings;
  region?: TireCountryCode;
  recorder?: boolean;
  wheel?: Record<string,string>;
  vehicleName: string;
  driverName: string;
  carBrandLogo?: CarBrandLogoId;
  canWsUrl: string;
  obdWifiAddress?: string;
  themeSettings: ThemeSettings;
  hardwareModules: HardwareModules;
  audioSettings: AudioSettings;
  vehicleSettings: VehicleSettings;
  launcherLayout: LauncherLayout;
  cockpitSettings: CockpitSettings;
  statusBarSettings: StatusBarSettings;
  mapWeatherSettings: MapWeatherSettings;
  mediaSettings: MediaSettingsConfig;
  maintenanceSettings: MaintenanceSettings;
  safetySettings: SafetySettings;
  firstAidSettings: FirstAidSettings;
  systemSettings: SystemSettings;
  swipeGestures?: SwipeGesturesSettings;
  automationSettings?: AutomationSettings;
  headUnitShortcuts?: HeadUnitShortcutsSettings;
  bodyControl?: import('../utils/bodySignals').BodyConfig;
  customPids: CustomPidDef[];
  calendarReminders: CalendarReminder[];
}

export interface MediaTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  source: MediaSource;
  url?: string;
  coverTint: string;
  coverArtUrl?: string;
  genre?: string;
  lyrics?: string;
}

export interface BluetoothDevice {
  id: string;
  name: string;
  address?: string;
  type: 'phone' | 'audio' | 'obd' | 'tpms';
  paired?: boolean;
  connected: boolean;
  origin?: 'android' | 'saved';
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

export interface PhoneContact {
  id: string;
  name: string;
  number: string;
  favorite?: boolean;
}

export interface TireReading {
  bar: number | null;
  tempC: number | null;
}

export interface CarTelemetry {
  gear: 'P' | 'R' | 'N' | 'D' | null;
  speedKmh: number | null;
  rpm: number | null;
  avgSpeedKmh: number | null;
  tripKm: number | null;
  odometerKm: number | null;
  driveMinutes: number | null;
  fuelLevelPct: number | null;
  tripFuelLiters: number | null;
  batterySoc: number | null;
  voltage12v: number | null;
  coolantTempC: number | null;
  outsideTempC: number | null;
  cabinTempC: number | null;
  doorsLocked: boolean | null;
  trunkOpen: boolean | null;
  headlightsOn: boolean | null;
  seatHeatLeft: 0 | 1 | 2 | 3 | null;
  seatHeatRight: 0 | 1 | 2 | 3 | null;
  recirculation: boolean | null;
  defrostFront: boolean | null;
  tiresBar: {
    fl: TireReading;
    fr: TireReading;
    rl: TireReading;
    rr: TireReading;
  };
}

export interface GpsReading {
  /** Optional age of the fix from Android, not the age of a satellite-status event. */
  fixAgeMs?: number;
  available: boolean;
  latitude: number | null;
  longitude: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  speedKmh: number | null;
  accuracyM: number | null;
  satellites?: number | null;
  error: string | null;
}

export type OsmHazardKind =
  | 'camera'
  | 'crossing'
  | 'tunnel'
  | 'traffic_signal'
  | 'crossing_ped'
  | 'stop';

export interface OsmHazardAlert {
  id: string;
  kind: OsmHazardKind;
  distanceM: number;
  maxspeed: number | null;
  name: string | null;
}

export interface OsmRoadMatch {
  streetName: string | null;
  speedLimitKmh: number | null;
  lastKnownSpeedLimitKmh?: number | null;
  highwayClass: string | null;
  inTunnel: boolean;
  upcomingHazard: OsmHazardAlert | null;
  wrongWay?: boolean;
  tileCached: boolean;
}

export interface NetworkLiveStatus {
  online: boolean;
  connectionType: string | null;
  effectiveType: string | null;
  downlinkMbps: number | null;
}

export interface CustomPidDef {
  id: string;
  name: string;
  header: string;
  cmd: string;
  formula: string;
  unit: string;
  decimals: number;
  max: number;
  enabled: boolean;
}

export interface ObdLogEntry {
  t: number;
  kind: 'tx' | 'rx' | 'err' | 'mark';
  src: 'app' | 'poll';
  msg: string;
}

export interface ObdDtcGroups {
  st: string[];
  pe: string[];
  pm: string[];
  at: number;
  verified?: {st:boolean;pe:boolean;pm:boolean};
}

export interface ObdFreezeFrame {
  at?: number;
  code?: string;
  vals?: Array<[string, string]>;
  none?: boolean;
}

export interface ObdReadinessMonitor {
  name: string;
  ready: boolean;
}

export type ObdDemoScenario = 'normal' | 'voltage-drop' | 'coolant-rise';

export interface ObdDriftSample {
  t: number;
  v: number;
}

export interface ObdDiagnosticsState {
  engineReport?:()=>string;
  demo: boolean;
  vin: string;
  mil: { on: boolean; n: number } | null;
  readiness: { diesel: boolean; items: ObdReadinessMonitor[] } | null;
  dtc: ObdDtcGroups | null;
  dtcBusy: boolean;
  ff: ObdFreezeFrame | null;
  ffBusy: boolean;
  values: Record<string, number | null>;
  history: Record<string, number[]>;
  driftHistory?: Record<string, ObdDriftSample[]>;
  lastSamples?: Record<string, ObdDriftSample>;
  minMax: Record<string, { min: number; max: number }>;
  log: ObdLogEntry[];
  showPoll: boolean;
  counters: {
    tx: number;
    rx: number;
    timeouts: number;
    canErrors?: number;
    otherErrors?: number;
  };
}

export interface ObdAlertEvent {
  id: string;
  at: number;
  severity: 'warn' | 'crit';
  metricKey: ObdThresholdKey | 'oilp' | 'dtc';
  kind?: 'threshold' | 'drift';
  title: string;
  detail: string;
}
