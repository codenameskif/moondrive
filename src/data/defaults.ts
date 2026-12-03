import type {
  BluetoothDevice,
  CallLogItem,
  CarTelemetry,
  EqPreset,
  LauncherSettings,
  MediaTrack,
  WifiNetwork,
} from '../types/launcher';

export const DEFAULT_SETTINGS: LauncherSettings = {
  vehicleName: 'MonoDrive EV',
  themeSettings: {
    mode: 'auto-time',
    dayStartHour: 7,
    nightStartHour: 19,
    luxThreshold: 120,
    accentColor: 'nothing-red',
    reduceMotion: false,
  },
  hardwareModules: {
    wifiEnabled: true,
    wifiSsid: 'CarLink_5G',
    hotspotEnabled: false,
    bluetoothEnabled: true,
    bluetoothDevice: 'Phone Audio',
    gsmEnabled: true,
    gsmOperator: 'LTE 4G',
    airplaneMode: false,
    gpsEnabled: true,
  },
  audioSettings: {
    volume: 42,
    brightness: 85,
    eqPreset: 'stage',
    eqBands: [2, 1, 0, 2, 3],
    balanceX: 0,
    balanceY: 0,
    speedVolumeComp: true,
  },
  vehicleSettings: {
    driveMode: 'comfort',
    regenLevel: 'standard',
    autoHold: true,
    autoHeadlights: true,
    ambientLightLevel: 65,
    climateTempLeft: 21.5,
    climateTempRight: 22.0,
    fanSpeed: 3,
    acEnabled: true,
    tpmsUnit: 'bar',
  },
  launcherLayout: {
    dockApps: ['media', 'vehicle', 'phone', 'apps', 'settings'],
    homeWidgets: ['media', 'vehicle_tpms', 'connectivity', 'climate', 'clock_weather', 'speed_trip'],
    showMapTile: false,
    resolutionPreset: 'auto',
    androidTarget: 'android-7+',
  },
};

export const INITIAL_TELEMETRY: CarTelemetry = {
  gear: 'P',
  speedKmh: 0,
  avgSpeedKmh: 46,
  tripKm: 18.4,
  odometerKm: 24810,
  driveMinutes: 24,
  batterySoc: 78,
  voltage12v: 12.6,
  outsideTempC: 14,
  doorsLocked: true,
  trunkOpen: false,
  headlightsOn: false,
  seatHeatLeft: 0,
  seatHeatRight: 0,
  recirculation: false,
  defrostFront: false,
  tiresBar: {
    fl: { bar: 2.5, tempC: 24 },
    fr: { bar: 2.5, tempC: 25 },
    rl: { bar: 2.6, tempC: 23 },
    rr: { bar: 2.6, tempC: 23 },
  },
};

export const EQ_PRESET_BANDS: Record<Exclude<EqPreset, 'custom'>, [number, number, number, number, number]> = {
  flat: [0, 0, 0, 0, 0],
  bass: [6, 4, 0, 1, 2],
  vocal: [-2, 0, 4, 3, 1],
  stage: [2, 1, 0, 2, 3],
};

export const EQ_FREQ_LABELS = ['60 Гц', '230 Гц', '910 Гц', '3.6 кГц', '14 кГц'];

export const MEDIA_TRACKS: MediaTrack[] = [
  {
    id: 'trk-1',
    title: 'Night Highway',
    artist: 'Klangwerk',
    album: 'Autobahn Sessions',
    durationSec: 214,
    source: 'local',
    bpm: 108,
    baseFreq: 196,
    coverTint: '#D71921',
  },
  {
    id: 'trk-2',
    title: 'Monochrome Rain',
    artist: 'Nils & Nord',
    album: 'Minimal Motion',
    durationSec: 188,
    source: 'local',
    bpm: 96,
    baseFreq: 220,
    coverTint: '#27272A',
  },
  {
    id: 'trk-3',
    title: 'City Grid 04',
    artist: 'M. Kovacs',
    album: 'Telemetry Tape',
    durationSec: 242,
    source: 'bluetooth',
    bpm: 118,
    baseFreq: 246.94,
    coverTint: '#52525B',
  },
  {
    id: 'trk-4',
    title: 'Suburban Pulse',
    artist: 'A. Soren',
    album: 'Signal Drift',
    durationSec: 196,
    source: 'usb',
    bpm: 102,
    baseFreq: 174.61,
    coverTint: '#B91C1C',
  },
];

export const FM_PRESETS = [
  { freq: '87.5', name: 'Авто Радио' },
  { freq: '91.2', name: 'Lounge FM' },
  { freq: '96.4', name: 'Jazz Drive' },
  { freq: '101.7', name: 'Rock Classic' },
  { freq: '104.2', name: 'Mono News' },
  { freq: '107.4', name: 'Deep Beat' },
];

export const INITIAL_WIFI_NETWORKS: WifiNetwork[] = [
  { ssid: 'CarLink_5G', signal: 92, secured: true, band: '5 GHz' },
  { ssid: 'Phone_Hotspot', signal: 78, secured: true, band: '5 GHz' },
  { ssid: 'Garage_Net', signal: 54, secured: true, band: '2.4 GHz' },
  { ssid: 'Service_Diag', signal: 38, secured: false, band: '2.4 GHz' },
];

export const INITIAL_BT_DEVICES: BluetoothDevice[] = [
  {
    id: 'bt-1',
    name: 'Phone Audio',
    type: 'phone',
    connected: true,
    battery: 84,
    profiles: 'HFP · A2DP · PBAP',
  },
  {
    id: 'bt-2',
    name: 'OBD-II CAN Adapter',
    type: 'obd',
    connected: true,
    profiles: 'SPP Telemetry',
  },
  {
    id: 'bt-3',
    name: 'Passenger Phone',
    type: 'audio',
    connected: false,
    battery: 62,
    profiles: 'A2DP Audio',
  },
];

export const INITIAL_CALL_LOGS: CallLogItem[] = [
  { id: 'c1', name: 'Алексей (Сервис)', number: '+7 (916) 442-10-88', time: '14:20', direction: 'incoming' },
  { id: 'c2', name: 'Марина', number: '+7 (926) 715-03-41', time: '12:05', direction: 'outgoing' },
  { id: 'c3', name: 'Офис Парковка', number: '+7 (495) 800-19-20', time: '10:42', direction: 'missed' },
  { id: 'c4', name: 'Дмитрий', number: '+7 (903) 312-94-11', time: 'Вчера', direction: 'incoming' },
];

export const WIDGET_CATALOG: Record<
  import('../types/launcher').WidgetId,
  { title: string; subtitle: string }
> = {
  media: { title: 'Мультимедиа', subtitle: 'Плеер, источник звука и прогресс трека' },
  vehicle_tpms: { title: 'Авто и TPMS', subtitle: 'Давление в шинах, замки и статус авто' },
  connectivity: { title: 'Модули связи', subtitle: 'Bluetooth, Wi-Fi, 4G GSM, точка доступа' },
  climate: { title: 'Климат-контроль', subtitle: 'Двухзонная температура и обдув салона' },
  clock_weather: { title: 'Время и датчик света', subtitle: 'Часы, дата, погода и уровень освещенности' },
  speed_trip: { title: 'Поездка и скорость', subtitle: 'Скорость, дистанция и режим движения' },
};

export const DOCK_CATALOG: Record<
  import('../types/launcher').DockItemId,
  { label: string }
> = {
  home: { label: 'Главная' },
  media: { label: 'Медиа' },
  vehicle: { label: 'Авто' },
  phone: { label: 'Телефон' },
  apps: { label: 'Приложения' },
  settings: { label: 'Настройки' },
  climate: { label: 'Климат' },
  connectivity: { label: 'Связь' },
};
