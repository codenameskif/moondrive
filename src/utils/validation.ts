import {cleanWorkspace} from "./workspace";
import {sanitizeBody} from "./bodySignals";
import { cleanWallpaper } from './wallpaper';
import { sanitizePerformanceMode } from './adaptive';
import { sanitizeCockpitSettings } from './cockpit';
import { t } from './i18n';
import type {
  AccentColor,
  AndroidTarget,
  AutomationAction,
  AutomationActionType,
  AutomationRule,
  AutomationTriggerType,
  BackgroundStyle,
  BuiltinDockItemId,
  CalendarReminder,
  CarBrandLogoId,
  CurrencyCode,
  CustomPidDef,
  DateDisplayMode,
  DistanceUnitMode,
  DockIconKey,
  DockItemId,
  DockPosition,
  DriveMode,
  EffectsMode,
  EqPreset,
  FontFamilyKey,
  FontScaleIdx,
  HomeLayoutPreset,
  HomeWidgetStyle,
  HorizontalSwipeAction,
  LanguageCode,
  LauncherSettings,
  MapColorMode,
  MapProviderMode,
  ObdThresholdKey,
  OsmTileSource,
  ParkingAlertSound,
  PinnedAndroidAppMeta,
  PinnedContactItem,
  QuickMapAppTarget,
  QuickMusicAppTarget,
  RegenLevel,
  SpeedUnitMode,
  SpeedVolumeSourceMode,
  StatusBarIconId,
  SwipeSensitivity,
  TempUnit,
  ThemeMode,
  TimeFormatMode,
  TireCountryCode,
  TouchSoundStyle,
  TpmsUnit,
  VehicleMetricKey,
  VerticalSwipeAction,
  WidgetId,
  WidgetSize,
} from '../types/launcher';

const VALID_THEME_MODES: ThemeMode[] = ['auto-time', 'light', 'dark'];
const VALID_BACKGROUND_STYLES: BackgroundStyle[] = [
  'aero',
  'wave',
  'circuit',
  'topo',
  'hex',
  'radar',
  'horizon',
  'orbit',
  'dragon',
  'crane',
  'kitsune',
  'redmoon',
  'sakura',
  'photo1','photo2',
];
const VALID_DOCK_POSITIONS: DockPosition[] = ['bottom', 'left', 'right'];
const VALID_AUTOMATION_TRIGGERS: AutomationTriggerType[] = [
  'bt_named',
  'bt_left',
  'wifi_named',
  'usb_storage',
  'engine_on',
  'engine_off',
  'acc_on',
  'acc_off',
  'route_on',
  'route_off',
  'zone_in',
  'zone_out',
  'fuel_low',
  'dtc_new',
  'external_in',
  'bt_connected',
  'bt_disconnected',
  'headlights_on',
  'headlights_off',
  'speed_above',
  'speed_below',
  'night_time',
  'day_time',
  'obd_connected',
  'wifi_connected',
];
const VALID_AUTOMATION_ACTIONS: AutomationActionType[] = [
  'launch_pkg',
  'audio_source',
  'route_home',
  'park_save',
  'park_time',
  'obd_report',
  'backup_now',
  'external_out',
  'play_media',
  'pause_media',
  'set_theme_dark',
  'set_theme_light',
  'set_theme_auto',
  'set_brightness',
  'set_volume',
  'open_map',
  'open_media',
  'dim_extras',
];
const VALID_CAR_BRAND_LOGOS: CarBrandLogoId[] = [
  'none',
  'toyota',
  'lexus',
  'bmw',
  'mercedes',
  'audi',
  'vw',
  'skoda',
  'kia',
  'hyundai',
  'lada',
  'honda',
  'mazda',
  'nissan',
  'mitsubishi',
  'subaru',
  'chevrolet',
  'renault',
  'opel',
  'volvo',
  'tesla',
  'geely',
  'chery',
  'haval',
];
const VALID_ACCENTS: AccentColor[] = [
  'nothing-red',
  'amber',
  'periwinkle',
  'ocean-slate',
  'deep-teal',
  'forest-sage',
  'dusty-lavender',
  'dusty-rose',
  'slate-mist',
];
const LEGACY_ACCENT_MAP: Record<string, AccentColor> = {
  'coral': 'nothing-red',
  'warm-sand': 'nothing-red',
  'ice-blue': 'periwinkle',
  'apple-blue': 'ocean-slate',
  'apple-green': 'forest-sage',
  'amber-signal': 'nothing-red',
  'pure-mono': 'slate-mist',
};
const VALID_FONT_SCALES: FontScaleIdx[] = [0, 1, 2, 3];
const VALID_FONT_FAMILIES: FontFamilyKey[] = ['oswald', 'dm-sans', 'noto-sans'];
const VALID_EFFECTS_MODES: EffectsMode[] = ['auto', 'on', 'off'];
const VALID_TIME_FORMATS: TimeFormatMode[] = ['auto', '24', '12'];
const VALID_DATE_DISPLAYS: DateDisplayMode[] = [0, 1, 2, 3];
const VALID_TEMP_UNITS: TempUnit[] = ['c', 'f'];
const VALID_MAP_PROVIDERS: MapProviderMode[] = ['vector', 'carto', 'offline', 'google'];
const VALID_MAP_COLORS: MapColorMode[] = ['auto', 'dark', 'light'];
const VALID_TILE_SOURCES: OsmTileSource[] = ['openfreemap', 'carto', 'custom'];
const VALID_QUICK_MAPS: QuickMapAppTarget[] = ['google', 'waze', 'yandex', '2gis'];
const VALID_QUICK_MUSIC: QuickMusicAppTarget[] = [
  'builtin',
  'yandex',
  'spotify',
  'youtube_music',
  'vk_music',
  'apple_music',
  'custom',
];
const VALID_CURRENCIES: CurrencyCode[] = ['RUB', 'KZT', 'BYN', 'UAH', 'UZS', 'KGS', 'USD', 'EUR'];
const VALID_TIRE_COUNTRIES: TireCountryCode[] = ['ru', 'kz', 'by', 'ua', 'eu', 'fi', 'ca'];
const VALID_LANGUAGES: LanguageCode[] = ['auto', 'ru', 'en', 'kk'];
const VALID_EQ_PRESETS: EqPreset[] = ['flat', 'bass', 'vocal', 'stage', 'custom'];
const VALID_DRIVE_MODES: DriveMode[] = ['eco', 'comfort', 'sport', 'snow'];
const VALID_REGEN: RegenLevel[] = ['low', 'standard', 'high'];
const VALID_TPMS: TpmsUnit[] = ['bar', 'psi'];
const VALID_SPEED_UNITS: SpeedUnitMode[] = ['auto', 'kmh', 'mph'];
const VALID_DISTANCE_UNITS: DistanceUnitMode[] = ['same', 'km', 'mi'];
const VALID_SPEED_VOLUME_SOURCES: SpeedVolumeSourceMode[] = ['auto', 'obd', 'gps'];
const VALID_VERTICAL_SWIPE_ACTIONS: VerticalSwipeAction[] = ['volume', 'brightness', 'none'];
const VALID_HORIZONTAL_SWIPE_ACTIONS: HorizontalSwipeAction[] = ['track', 'none'];
const VALID_SWIPE_SENSITIVITIES: SwipeSensitivity[] = ['low', 'medium', 'high'];
const VALID_ANDROID_TARGETS: AndroidTarget[] = ['android-6', 'android-7+'];
const VALID_TOUCH_SOUND_STYLES: TouchSoundStyle[] = ['ios', 'soft', 'click', 'glass', 'wood'];
const VALID_PARKING_ALERT_SOUNDS: ParkingAlertSound[] = ['chime', 'bell', 'radar', 'gentle'];
const VALID_DOCK_APPS: BuiltinDockItemId[] = [
  'navi',
  'media',
  'radio',
  'checklist',
  'obd',
  'phone',
  'apps',
  'settings',
  'kit',
  'vehicle',
  'connectivity',
  'weather',
  'theme',
  'carplay',
  'android_auto',
  'dvr',
  'cam360',
];
const ANDROID_PKG_RE = /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/;
const VALID_ANDROID_CATEGORIES = ['navi', 'media', 'comm', 'system', 'other'] as const;

function isValidDockItemId(val: unknown): val is DockItemId {
  if (typeof val !== 'string') return false;
  if ((VALID_DOCK_APPS as string[]).includes(val)) return true;
  if (val.startsWith('android:')) {
    const pkg = val.slice('android:'.length);
    return pkg.length <= 128 && ANDROID_PKG_RE.test(pkg);
  }
  return false;
}
const VALID_DOCK_ICON_KEYS: DockIconKey[] = [
  'home',
  'music',
  'disc',
  'headphones',
  'radio',
  'car',
  'gauge',
  'phone',
  'grid',
  'settings',
  'wifi',
  'bluetooth',
  'navigation',
  'map-pinned',
  'map-pin',
  'compass',
  'camera',
  'activity',
  'sliders',
  'shield',
  'zap',
  'flame',
  'volume',
  'smartphone',
  'layers',
  'list-checks',
  'road',
  'heart-pulse',
  'cloud-sun',
  'moon',
  'sun',
  'video',
  'cam360',
];
const VALID_WIDGETS: WidgetId[] = ['media', 'vehicle_tpms', 'clock_weather', 'speed_trip', 'apps', 'clock', 'weather', 'contacts', 'eco', 'vehicle_metrics', 'calendar', 'engine_warmup', 'maintenance', 'vehicle_health', 'map', 'parking','android_1','android_2','android_3'];
const VALID_VEHICLE_METRIC_KEYS: VehicleMetricKey[] = [
  'range',
  'fuelLiters',
  'fuelPct',
  'voltage',
  'oilTemp',
  'oilPressure',
  'coolant',
  'cabinTemp',
  'outsideTemp',
  'rpm',
  'cons',
  'load',
  'iat',
  'throttle',
  'batterySoc',
];
const VALID_WIDGET_SIZES: WidgetSize[] = ['compact', 'column', 'full'];
const VALID_HOME_PRESETS: HomeLayoutPreset[] = ['bottom-row', 'three-columns'];
const VALID_HOME_WIDGET_STYLES: HomeWidgetStyle[] = ['compact', 'expanded'];

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.min(max, Math.max(min, n));
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, n));
}

function clampTemp(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 2) / 2 : fallback;
  return Math.min(max, Math.max(min, n));
}

function safeString(val: unknown, maxLength: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

function safeBoundedString(val: unknown, maxLength: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLength);
}

function safeEditableString(val: unknown, maxLength: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLength);
}

export function sanitizeLauncherSettings(
  input: Partial<LauncherSettings>,
  defaults: LauncherSettings,
): LauncherSettings {
  const eqBandsRaw = Array.isArray(input.audioSettings?.eqBands)
    ? input.audioSettings.eqBands
    : defaults.audioSettings.eqBands;

  const eqBands: [number, number, number, number, number] = [
    clampInt(eqBandsRaw[0], -12, 12, 0),
    clampInt(eqBandsRaw[1], -12, 12, 0),
    clampInt(eqBandsRaw[2], -12, 12, 0),
    clampInt(eqBandsRaw[3], -12, 12, 0),
    clampInt(eqBandsRaw[4], -12, 12, 0),
  ];

  const dockAppsFiltered = Array.from(
    new Set(
      (Array.isArray(input.launcherLayout?.dockApps)
        ? input.launcherLayout.dockApps
        : defaults.launcherLayout.dockApps
      ).filter(isValidDockItemId),
    ),
  );

  const dockMaxApps = clampInt(
    input.launcherLayout?.dockMaxApps,
    3,
    10,
    defaults.launcherLayout.dockMaxApps ?? 5,
  );

  const dockApps = (
    dockAppsFiltered.length > 0 ? dockAppsFiltered : defaults.launcherLayout.dockApps
  ).slice(0, dockMaxApps);

  const dockIconOverrides: Partial<Record<DockItemId, DockIconKey>> = {};
  const rawOverrides = input.launcherLayout?.dockIconOverrides;
  if (rawOverrides && typeof rawOverrides === 'object') {
    for (const [appId, candidate] of Object.entries(rawOverrides)) {
      if (isValidDockItemId(appId) && candidate && VALID_DOCK_ICON_KEYS.includes(candidate as DockIconKey)) {
        dockIconOverrides[appId] = candidate as DockIconKey;
      }
    }
  }

  const appsWidgetApps = Array.from(
    new Set(
      (Array.isArray(input.launcherLayout?.appsWidgetApps)
        ? input.launcherLayout.appsWidgetApps
        : (defaults.launcherLayout.appsWidgetApps ?? [])
      ).filter((id): id is DockItemId => isValidDockItemId(id) && id !== 'home'),
    ),
  ).slice(0, 18);

  const pinnedAndroidApps: Record<string, PinnedAndroidAppMeta> = {};
  const rawPinnedAndroid = input.launcherLayout?.pinnedAndroidApps;
  if (rawPinnedAndroid && typeof rawPinnedAndroid === 'object') {
    let count = 0;
    for (const [pkg, meta] of Object.entries(rawPinnedAndroid)) {
      if (count >= 32) break;
      if (!ANDROID_PKG_RE.test(pkg) || pkg.length > 128 || !meta || typeof meta !== 'object') continue;
      const category = VALID_ANDROID_CATEGORIES.includes(
        meta.category as (typeof VALID_ANDROID_CATEGORIES)[number],
      )
        ? (meta.category as PinnedAndroidAppMeta['category'])
        : undefined;
      const iconDataUrl =
        typeof meta.iconDataUrl === 'string' &&
        meta.iconDataUrl.startsWith('data:image/') &&
        meta.iconDataUrl.length <= 200_000
          ? meta.iconDataUrl
          : undefined;
      pinnedAndroidApps[pkg] = {
        packageName: pkg,
        label: safeString(meta.label, 64, pkg),
        ...(category ? { category } : {}),
        ...(iconDataUrl ? { iconDataUrl } : {}),
      };
      count += 1;
    }
  }

  const pinnedContacts: PinnedContactItem[] = [];
  const rawPinnedContacts = input.launcherLayout?.pinnedContacts;
  if (Array.isArray(rawPinnedContacts)) {
    const seenContactKeys = new Set<string>();
    for (let i = 0; i < rawPinnedContacts.length && pinnedContacts.length < 3; i += 1) {
      const item = rawPinnedContacts[i];
      if (!item || typeof item !== 'object') continue;
      const number = safeBoundedString(item.number, 40, '');
      if (!number) continue;
      const dedupKey = number.replace(/[^\d+*#]/g, '') || number;
      if (seenContactKeys.has(dedupKey)) continue;
      seenContactKeys.add(dedupKey);
      pinnedContacts.push({
        id: safeString(item.id, 64, `pin-${i}`),
        name: safeString(item.name, 80, number),
        number,
      });
    }
  }

  const rawHomeWidgets = Array.isArray(input.launcherLayout?.homeWidgets)
    ? (input.launcherLayout.homeWidgets as string[])
    : defaults.launcherLayout.homeWidgets;
  const migratedFromConnectivity = rawHomeWidgets.includes('connectivity');

  const widgetsFiltered = rawHomeWidgets.filter((item): item is WidgetId =>
    VALID_WIDGETS.includes(item as WidgetId),
  );

  const homeWidgets = (
    widgetsFiltered.length > 0 ? widgetsFiltered : defaults.launcherLayout.homeWidgets
  ).slice(0, 6);

  const validIconSet = new Set<StatusBarIconId>(defaults.statusBarSettings.iconOrder);
  const rawOrder = Array.isArray(input.statusBarSettings?.iconOrder)
    ? input.statusBarSettings.iconOrder.filter((id): id is StatusBarIconId => validIconSet.has(id))
    : [];
  const iconOrder = Array.from(new Set([...rawOrder, ...defaults.statusBarSettings.iconOrder]));
  const hiddenIcons = Array.isArray(input.statusBarSettings?.hiddenIcons)
    ? Array.from(
        new Set(
          input.statusBarSettings.hiddenIcons.filter((id): id is StatusBarIconId => validIconSet.has(id)),
        ),
      )
    : defaults.statusBarSettings.hiddenIcons;

  const rawSpeedThreshold = input.safetySettings?.drivingSpeedThreshold;
  const drivingSpeedThreshold =
    rawSpeedThreshold === 20 || rawSpeedThreshold === 30 || rawSpeedThreshold === 40
      ? rawSpeedThreshold
      : defaults.safetySettings.drivingSpeedThreshold;

  const rawOfflineRadius = input.mapWeatherSettings?.offlineRadiusKm;
  const offlineRadiusKm =
    rawOfflineRadius === 5 || rawOfflineRadius === 15 || rawOfflineRadius === 25
      ? rawOfflineRadius
      : defaults.mapWeatherSettings.offlineRadiusKm;

  const obdKeys = Object.keys(defaults.safetySettings.obdThresholds) as ObdThresholdKey[];
  const obdThresholds = obdKeys.reduce(
    (acc, key) => {
      const def = defaults.safetySettings.obdThresholds[key];
      const raw = input.safetySettings?.obdThresholds?.[key];
      acc[key] = {
        enabled: Boolean(raw?.enabled ?? def.enabled),
        warn: typeof raw?.warn === 'number' && Number.isFinite(raw.warn) ? raw.warn : def.warn,
        crit: typeof raw?.crit === 'number' && Number.isFinite(raw.crit) ? raw.crit : def.crit,
        ...(def.lowWarn !== undefined
          ? {
              lowWarn:
                typeof raw?.lowWarn === 'number' && Number.isFinite(raw.lowWarn)
                  ? raw.lowWarn
                  : def.lowWarn,
              lowCrit:
                typeof raw?.lowCrit === 'number' && Number.isFinite(raw.lowCrit)
                  ? raw.lowCrit
                  : def.lowCrit,
            }
          : {}),
      };
      return acc;
    },
    {} as LauncherSettings['safetySettings']['obdThresholds'],
  );

  return {
    region: input.region && VALID_TIRE_COUNTRIES.includes(input.region) ? input.region : input.maintenanceSettings?.tireCountry && VALID_TIRE_COUNTRIES.includes(input.maintenanceSettings.tireCountry) ? input.maintenanceSettings.tireCountry : defaults.maintenanceSettings.tireCountry,
    recorder: input.recorder === true,
    wheel: Object.fromEntries(Object.entries(input.wheel ?? {}).filter(([k,v])=>/^\d{1,3}:(tap|hold|double)$/.test(k) && typeof v==="string" && /^(home|map|media|phone|mute|play|next|prev|record|rule:[a-zA-Z0-9_-]{1,100})$/.test(v)).slice(0,96)),
    vehicleName: safeEditableString(input.vehicleName, 64, defaults.vehicleName),
    driverName: safeEditableString(input.driverName, 32, defaults.driverName),
    carBrandLogo:
      input.carBrandLogo && VALID_CAR_BRAND_LOGOS.includes(input.carBrandLogo)
        ? input.carBrandLogo
        : (defaults.carBrandLogo ?? 'none'),
    canWsUrl: safeBoundedString(input.canWsUrl, 128, defaults.canWsUrl),
    obdWifiAddress: safeString(input.obdWifiAddress, 64, defaults.obdWifiAddress ?? '192.168.0.10:35000'),
    themeSettings: {
      wallpaper: cleanWallpaper(input.themeSettings?.wallpaper),
      backgroundStyle:
        input.themeSettings?.backgroundStyle &&
        VALID_BACKGROUND_STYLES.includes(input.themeSettings.backgroundStyle)
          ? input.themeSettings.backgroundStyle
          : defaults.themeSettings.backgroundStyle,
      dockStyle: 'm3-expressive',
      dockPosition:
        input.themeSettings?.dockPosition &&
        VALID_DOCK_POSITIONS.includes(input.themeSettings.dockPosition)
          ? input.themeSettings.dockPosition
          : (defaults.themeSettings.dockPosition ?? 'left'),
      mode:
        input.themeSettings?.mode && VALID_THEME_MODES.includes(input.themeSettings.mode)
          ? input.themeSettings.mode
          : defaults.themeSettings.mode,
      dayStartHour: clampInt(input.themeSettings?.dayStartHour, 0, 23, defaults.themeSettings.dayStartHour),
      nightStartHour: clampInt(input.themeSettings?.nightStartHour, 0, 23, defaults.themeSettings.nightStartHour),
      luxThreshold: clampInt(input.themeSettings?.luxThreshold, 10, 500, defaults.themeSettings.luxThreshold),
      accentColor: (() => {
        const raw = input.themeSettings?.accentColor as string | undefined;
        if (raw && VALID_ACCENTS.includes(raw as AccentColor)) return raw as AccentColor;
        if (raw && LEGACY_ACCENT_MAP[raw]) return LEGACY_ACCENT_MAP[raw];
        return defaults.themeSettings.accentColor;
      })(),
      reduceMotion: Boolean(input.themeSettings?.reduceMotion ?? defaults.themeSettings.reduceMotion),
      autoBrightness: Boolean(input.themeSettings?.autoBrightness ?? defaults.themeSettings.autoBrightness),
      nightOnHeadlights: Boolean(
        input.themeSettings?.nightOnHeadlights ?? defaults.themeSettings.nightOnHeadlights ?? true,
      ),
      amoledBlack: Boolean(
        input.themeSettings?.amoledBlack ?? defaults.themeSettings.amoledBlack ?? false,
      ),
      fontScale:
        input.themeSettings?.fontScale !== undefined && VALID_FONT_SCALES.includes(input.themeSettings.fontScale)
          ? input.themeSettings.fontScale
          : defaults.themeSettings.fontScale,
      fontFamily:
        input.themeSettings?.fontFamily && VALID_FONT_FAMILIES.includes(input.themeSettings.fontFamily)
          ? input.themeSettings.fontFamily
          : defaults.themeSettings.fontFamily,
      wakeLock: Boolean(input.themeSettings?.wakeLock ?? defaults.themeSettings.wakeLock),
      effectsMode:
        input.themeSettings?.effectsMode && VALID_EFFECTS_MODES.includes(input.themeSettings.effectsMode)
          ? input.themeSettings.effectsMode
          : defaults.themeSettings.effectsMode,
      performanceMode: sanitizePerformanceMode(input.themeSettings?.performanceMode ?? defaults.themeSettings.performanceMode),
      lastFps:
        typeof input.themeSettings?.lastFps === 'number' && Number.isFinite(input.themeSettings.lastFps)
          ? Math.max(1, Math.round(input.themeSettings.lastFps))
          : defaults.themeSettings.lastFps,
    },
    hardwareModules: {
      wifiEnabled: Boolean(input.hardwareModules?.wifiEnabled ?? defaults.hardwareModules.wifiEnabled),
      wifiSsid: safeBoundedString(input.hardwareModules?.wifiSsid, 64, defaults.hardwareModules.wifiSsid),
      hotspotEnabled: Boolean(input.hardwareModules?.hotspotEnabled ?? defaults.hardwareModules.hotspotEnabled),
      bluetoothEnabled: Boolean(input.hardwareModules?.bluetoothEnabled ?? defaults.hardwareModules.bluetoothEnabled),
      bluetoothDevice: safeBoundedString(
        input.hardwareModules?.bluetoothDevice,
        64,
        defaults.hardwareModules.bluetoothDevice,
      ),
      gsmEnabled: Boolean(input.hardwareModules?.gsmEnabled ?? defaults.hardwareModules.gsmEnabled),
      gsmOperator: safeBoundedString(input.hardwareModules?.gsmOperator, 32, defaults.hardwareModules.gsmOperator),
      airplaneMode: Boolean(input.hardwareModules?.airplaneMode ?? defaults.hardwareModules.airplaneMode),
      gpsEnabled: Boolean(input.hardwareModules?.gpsEnabled ?? defaults.hardwareModules.gpsEnabled),
    },
    audioSettings: {
      volume: clampInt(input.audioSettings?.volume, 0, 100, defaults.audioSettings.volume),
      navVolume: clampInt(
        input.audioSettings?.navVolume,
        0,
        100,
        defaults.audioSettings.navVolume ?? 75,
      ),
      callVolume: clampInt(
        input.audioSettings?.callVolume,
        0,
        100,
        defaults.audioSettings.callVolume ?? 80,
      ),
      systemVolume: clampInt(
        input.audioSettings?.systemVolume,
        0,
        100,
        defaults.audioSettings.systemVolume ?? 50,
      ),
      duckingEnabled: Boolean(
        input.audioSettings?.duckingEnabled ?? defaults.audioSettings.duckingEnabled ?? true,
      ),
      duckingLevelPct: clampInt(
        input.audioSettings?.duckingLevelPct,
        0,
        70,
        defaults.audioSettings.duckingLevelPct ?? 25,
      ),
      duckingOnNav: Boolean(
        input.audioSettings?.duckingOnNav ?? defaults.audioSettings.duckingOnNav ?? true,
      ),
      duckingOnReverse: Boolean(
        input.audioSettings?.duckingOnReverse ?? defaults.audioSettings.duckingOnReverse ?? true,
      ),
      parkingAlertEnabled: Boolean(
        input.audioSettings?.parkingAlertEnabled ??
          defaults.audioSettings.parkingAlertEnabled ??
          true,
      ),
      parkingAlertSound:
        input.audioSettings?.parkingAlertSound &&
        VALID_PARKING_ALERT_SOUNDS.includes(input.audioSettings.parkingAlertSound)
          ? input.audioSettings.parkingAlertSound
          : (defaults.audioSettings.parkingAlertSound ?? 'chime'),
      brightness: clampInt(input.audioSettings?.brightness, 5, 100, defaults.audioSettings.brightness),
      eqPreset:
        input.audioSettings?.eqPreset && VALID_EQ_PRESETS.includes(input.audioSettings.eqPreset)
          ? input.audioSettings.eqPreset
          : defaults.audioSettings.eqPreset,
      eqBands,
      balanceX: clampInt(input.audioSettings?.balanceX, -10, 10, defaults.audioSettings.balanceX),
      balanceY: clampInt(input.audioSettings?.balanceY, -10, 10, defaults.audioSettings.balanceY),
      speedVolumeComp: Boolean(input.audioSettings?.speedVolumeComp ?? defaults.audioSettings.speedVolumeComp),
      speedVolumeMinSpeedKmh: clampInt(
        input.audioSettings?.speedVolumeMinSpeedKmh,
        10,
        60,
        defaults.audioSettings.speedVolumeMinSpeedKmh ?? 25,
      ),
      speedVolumeMaxBoost: clampInt(
        input.audioSettings?.speedVolumeMaxBoost,
        5,
        30,
        defaults.audioSettings.speedVolumeMaxBoost ?? 15,
      ),
      speedVolumeSource:
        input.audioSettings?.speedVolumeSource &&
        VALID_SPEED_VOLUME_SOURCES.includes(input.audioSettings.speedVolumeSource)
          ? input.audioSettings.speedVolumeSource
          : (defaults.audioSettings.speedVolumeSource ?? 'auto'),
      swipeGesturesEnabled: Boolean(
        input.audioSettings?.swipeGesturesEnabled ??
          defaults.audioSettings.swipeGesturesEnabled ??
          true,
      ),
    },
    vehicleSettings: {
      driveMode:
        input.vehicleSettings?.driveMode && VALID_DRIVE_MODES.includes(input.vehicleSettings.driveMode)
          ? input.vehicleSettings.driveMode
          : defaults.vehicleSettings.driveMode,
      regenLevel:
        input.vehicleSettings?.regenLevel && VALID_REGEN.includes(input.vehicleSettings.regenLevel)
          ? input.vehicleSettings.regenLevel
          : defaults.vehicleSettings.regenLevel,
      autoHold: Boolean(input.vehicleSettings?.autoHold ?? defaults.vehicleSettings.autoHold),
      ambientLightLevel: clampInt(
        input.vehicleSettings?.ambientLightLevel,
        0,
        100,
        defaults.vehicleSettings.ambientLightLevel,
      ),
      climateTempLeft: clampTemp(
        input.vehicleSettings?.climateTempLeft,
        16,
        30,
        defaults.vehicleSettings.climateTempLeft,
      ),
      climateTempRight: clampTemp(
        input.vehicleSettings?.climateTempRight,
        16,
        30,
        defaults.vehicleSettings.climateTempRight,
      ),
      fanSpeed: clampInt(input.vehicleSettings?.fanSpeed, 0, 7, defaults.vehicleSettings.fanSpeed),
      acEnabled: Boolean(input.vehicleSettings?.acEnabled ?? defaults.vehicleSettings.acEnabled),
      tpmsUnit:
        input.vehicleSettings?.tpmsUnit && VALID_TPMS.includes(input.vehicleSettings.tpmsUnit)
          ? input.vehicleSettings.tpmsUnit
          : defaults.vehicleSettings.tpmsUnit,
      speedUnit:
        input.vehicleSettings?.speedUnit && VALID_SPEED_UNITS.includes(input.vehicleSettings.speedUnit)
          ? input.vehicleSettings.speedUnit
          : defaults.vehicleSettings.speedUnit,
      distanceUnit:
        input.vehicleSettings?.distanceUnit &&
        VALID_DISTANCE_UNITS.includes(input.vehicleSettings.distanceUnit)
          ? input.vehicleSettings.distanceUnit
          : defaults.vehicleSettings.distanceUnit,
      gpsSpeedOffsetKmh: clampInt(
        input.vehicleSettings?.gpsSpeedOffsetKmh,
        -30,
        30,
        defaults.vehicleSettings.gpsSpeedOffsetKmh,
      ),
    },
    cockpitSettings: sanitizeCockpitSettings(input.cockpitSettings ?? defaults.cockpitSettings),
    launcherLayout: {
      dockApps,
      dockMaxApps,
      dockIconOverrides,
      appsWidgetApps,
      pinnedAndroidApps,
      pinnedContacts,
      vehicleWidgetMetrics: (() => {
        const defaultMetrics = defaults.launcherLayout.vehicleWidgetMetrics ?? [
          'range',
          'fuelLiters',
          'coolant',
          'voltage',
        ];
        const raw = Array.isArray(input.launcherLayout?.vehicleWidgetMetrics)
          ? input.launcherLayout.vehicleWidgetMetrics
          : defaultMetrics;
        const valid = Array.from(
          new Set(
            raw.filter((m): m is VehicleMetricKey =>
              VALID_VEHICLE_METRIC_KEYS.includes(m as VehicleMetricKey),
            ),
          ),
        );
        for (const fallback of [...defaultMetrics, ...VALID_VEHICLE_METRIC_KEYS]) {
          if (valid.length >= 4) break;
          if (!valid.includes(fallback)) valid.push(fallback);
        }
        return valid.slice(0, 4);
      })(),
      homePreset:
        input.launcherLayout?.homePreset &&
        VALID_HOME_PRESETS.includes(input.launcherLayout.homePreset)
          ? input.launcherLayout.homePreset
          : defaults.launcherLayout.homePreset,
      homeWidgetStyle:
        input.launcherLayout?.homeWidgetStyle &&
        VALID_HOME_WIDGET_STYLES.includes(input.launcherLayout.homeWidgetStyle)
          ? input.launcherLayout.homeWidgetStyle
          : (defaults.launcherLayout.homeWidgetStyle ?? 'compact'),
      taxiBannerText:
        typeof input.launcherLayout?.taxiBannerText === 'string'
          ? input.launcherLayout.taxiBannerText.replace(/[\r\n]+/g, ' ').trim().slice(0, 80)
          : (defaults.launcherLayout.taxiBannerText ?? ''),
      homeWidgets,
      widgetSizes: (() => {
        const nextSizes = VALID_WIDGETS.reduce(
          (acc, id) => {
            const rawSize = input.launcherLayout?.widgetSizes?.[id];
            acc[id] =
              rawSize && VALID_WIDGET_SIZES.includes(rawSize)
                ? rawSize
                : defaults.launcherLayout.widgetSizes[id];
            return acc;
          },
          {} as Record<WidgetId, WidgetSize>,
        );
        if (migratedFromConnectivity && homeWidgets.length <= 4) {
          const totalUsed = homeWidgets.reduce(
            (sum, id) => sum + (nextSizes[id] === 'full' ? 6 : nextSizes[id] === 'column' ? 2 : 1),
            0,
          );
          if (totalUsed === 5) {
            const candidate = homeWidgets.find((id) => nextSizes[id] === 'compact');
            if (candidate) {
              nextSizes[candidate] = 'column';
            }
          }
        }
        return nextSizes;
      })(),
      showMapTile: Boolean(input.launcherLayout?.showMapTile ?? defaults.launcherLayout.showMapTile),
      showHomeCompass: Boolean(
        input.launcherLayout?.showHomeCompass ?? defaults.launcherLayout.showHomeCompass,
      ),
      showHomeTpms: Boolean(
        input.launcherLayout?.showHomeTpms ?? defaults.launcherLayout.showHomeTpms,
      ),
      showHomeEco: Boolean(
        input.launcherLayout?.showHomeEco ?? defaults.launcherLayout.showHomeEco,
      ),
      // Legacy 1.5.0 presets could shrink the UI and lock out settings. Always migrate to automatic.
      resolutionPreset: 'auto',
      androidTarget:
        input.launcherLayout?.androidTarget && VALID_ANDROID_TARGETS.includes(input.launcherLayout.androidTarget)
          ? input.launcherLayout.androidTarget
          : defaults.launcherLayout.androidTarget,
    },
    statusBarSettings: {
      enabled: Boolean(input.statusBarSettings?.enabled ?? defaults.statusBarSettings.enabled ?? true),
      style:
        input.statusBarSettings?.style === 'pill' || input.statusBarSettings?.style === 'classic'
          ? input.statusBarSettings.style
          : (defaults.statusBarSettings.style ?? 'pill'),
      showOnlyActive: Boolean(
        input.statusBarSettings?.showOnlyActive ?? defaults.statusBarSettings.showOnlyActive ?? false,
      ),
      showClock: Boolean(input.statusBarSettings?.showClock ?? defaults.statusBarSettings.showClock),
      showSeconds: Boolean(input.statusBarSettings?.showSeconds ?? defaults.statusBarSettings.showSeconds),
      timeFormat:
        input.statusBarSettings?.timeFormat && VALID_TIME_FORMATS.includes(input.statusBarSettings.timeFormat)
          ? input.statusBarSettings.timeFormat
          : defaults.statusBarSettings.timeFormat,
      dateDisplay:
        input.statusBarSettings?.dateDisplay !== undefined &&
        VALID_DATE_DISPLAYS.includes(input.statusBarSettings.dateDisplay)
          ? input.statusBarSettings.dateDisplay
          : defaults.statusBarSettings.dateDisplay,
      showCityInWeather: Boolean(
        input.statusBarSettings?.showCityInWeather ?? defaults.statusBarSettings.showCityInWeather,
      ),
      openCalendarOnClockClick: Boolean(
        input.statusBarSettings?.openCalendarOnClockClick ??
          defaults.statusBarSettings.openCalendarOnClockClick,
      ),
      iconOrder,
      hiddenIcons,
    },
    mapWeatherSettings: {
      mapProvider:
        input.mapWeatherSettings?.mapProvider && VALID_MAP_PROVIDERS.includes(input.mapWeatherSettings.mapProvider)
          ? input.mapWeatherSettings.mapProvider
          : defaults.mapWeatherSettings.mapProvider,
      mapColorMode:
        input.mapWeatherSettings?.mapColorMode && VALID_MAP_COLORS.includes(input.mapWeatherSettings.mapColorMode)
          ? input.mapWeatherSettings.mapColorMode
          : defaults.mapWeatherSettings.mapColorMode,
      map3d: Boolean(input.mapWeatherSettings?.map3d ?? defaults.mapWeatherSettings.map3d),
      offlineRadiusKm,
      quickMapApp:
        input.mapWeatherSettings?.quickMapApp && VALID_QUICK_MAPS.includes(input.mapWeatherSettings.quickMapApp)
          ? input.mapWeatherSettings.quickMapApp
          : defaults.mapWeatherSettings.quickMapApp,
      tileSource:
        input.mapWeatherSettings?.tileSource && VALID_TILE_SOURCES.includes(input.mapWeatherSettings.tileSource)
          ? input.mapWeatherSettings.tileSource
          : defaults.mapWeatherSettings.tileSource,
      customTileUrl: safeBoundedString(
        input.mapWeatherSettings?.customTileUrl,
        256,
        defaults.mapWeatherSettings.customTileUrl,
      ),
      tileApiKey: safeBoundedString(
        input.mapWeatherSettings?.tileApiKey,
        128,
        defaults.mapWeatherSettings.tileApiKey,
      ),
      orsApiKey: safeBoundedString(
        input.mapWeatherSettings?.orsApiKey,
        128,
        defaults.mapWeatherSettings.orsApiKey,
      ),
      gmapsApiKey: safeBoundedString(
        input.mapWeatherSettings?.gmapsApiKey,
        128,
        defaults.mapWeatherSettings.gmapsApiKey,
      ),
      autoFollow: Boolean(input.mapWeatherSettings?.autoFollow ?? defaults.mapWeatherSettings.autoFollow),
      showWeatherPanel: Boolean(
        input.mapWeatherSettings?.showWeatherPanel ?? defaults.mapWeatherSettings.showWeatherPanel,
      ),
      tempUnit:
        input.mapWeatherSettings?.tempUnit && VALID_TEMP_UNITS.includes(input.mapWeatherSettings.tempUnit)
          ? input.mapWeatherSettings.tempUnit
          : defaults.mapWeatherSettings.tempUnit,
    },
    mediaSettings: {
      interceptExternalMedia: Boolean(
        input.mediaSettings?.interceptExternalMedia ?? defaults.mediaSettings.interceptExternalMedia,
      ),
      autoFetchCovers: Boolean(
        input.mediaSettings?.autoFetchCovers ?? defaults.mediaSettings.autoFetchCovers ?? true,
      ),
      autoPauseOnSleep: Boolean(
        input.mediaSettings?.autoPauseOnSleep ?? defaults.mediaSettings.autoPauseOnSleep ?? true,
      ),
      autoResumeOnWake: Boolean(
        input.mediaSettings?.autoResumeOnWake ?? defaults.mediaSettings.autoResumeOnWake ?? false,
      ),
      quickMusicApp:
        input.mediaSettings?.quickMusicApp && VALID_QUICK_MUSIC.includes(input.mediaSettings.quickMusicApp)
          ? input.mediaSettings.quickMusicApp
          : defaults.mediaSettings.quickMusicApp,
      customAppLabel: safeBoundedString(
        input.mediaSettings?.customAppLabel,
        48,
        defaults.mediaSettings.customAppLabel,
      ),
      customAppPackage: safeBoundedString(
        input.mediaSettings?.customAppPackage,
        96,
        defaults.mediaSettings.customAppPackage,
      ),
    },
    maintenanceSettings: {
      currentOdoKm: clampInt(
        input.maintenanceSettings?.currentOdoKm,
        0,
        2_000_000,
        defaults.maintenanceSettings.currentOdoKm,
      ),
      oilIntervalKm: clampInt(
        input.maintenanceSettings?.oilIntervalKm,
        1000,
        50_000,
        defaults.maintenanceSettings.oilIntervalKm,
      ),
      oilLastOdoKm: clampInt(
        input.maintenanceSettings?.oilLastOdoKm,
        0,
        2_000_000,
        defaults.maintenanceSettings.oilLastOdoKm,
      ),
      serviceIntervalKm: clampInt(
        input.maintenanceSettings?.serviceIntervalKm,
        1000,
        100_000,
        defaults.maintenanceSettings.serviceIntervalKm,
      ),
      serviceLastOdoKm: clampInt(
        input.maintenanceSettings?.serviceLastOdoKm,
        0,
        2_000_000,
        defaults.maintenanceSettings.serviceLastOdoKm,
      ),
      tankLiters: clampInt(
        input.maintenanceSettings?.tankLiters,
        10,
        200,
        defaults.maintenanceSettings.tankLiters,
      ),
      fuelPrice: clampNum(
        input.maintenanceSettings?.fuelPrice,
        0,
        10_000,
        defaults.maintenanceSettings.fuelPrice,
      ),
      currency:
        input.maintenanceSettings?.currency && VALID_CURRENCIES.includes(input.maintenanceSettings.currency)
          ? input.maintenanceSettings.currency
          : defaults.maintenanceSettings.currency,
      tireType:
        input.maintenanceSettings?.tireType === 'summer' || input.maintenanceSettings?.tireType === 'winter'
          ? input.maintenanceSettings.tireType
          : defaults.maintenanceSettings.tireType,
      tireRuleMode:
        input.maintenanceSettings?.tireRuleMode === 'custom' || input.maintenanceSettings?.tireRuleMode === 'country'
          ? input.maintenanceSettings.tireRuleMode
          : defaults.maintenanceSettings.tireRuleMode,
      tireCountry:
        input.maintenanceSettings?.tireCountry && VALID_TIRE_COUNTRIES.includes(input.maintenanceSettings.tireCountry)
          ? input.maintenanceSettings.tireCountry
          : defaults.maintenanceSettings.tireCountry,
      winterStartDay: clampInt(
        input.maintenanceSettings?.winterStartDay,
        1,
        31,
        defaults.maintenanceSettings.winterStartDay,
      ),
      winterStartMonth: clampInt(
        input.maintenanceSettings?.winterStartMonth,
        1,
        12,
        defaults.maintenanceSettings.winterStartMonth,
      ),
      summerStartDay: clampInt(
        input.maintenanceSettings?.summerStartDay,
        1,
        31,
        defaults.maintenanceSettings.summerStartDay,
      ),
      summerStartMonth: clampInt(
        input.maintenanceSettings?.summerStartMonth,
        1,
        12,
        defaults.maintenanceSettings.summerStartMonth,
      ),
      tireWeatherAware: Boolean(
        input.maintenanceSettings?.tireWeatherAware ?? defaults.maintenanceSettings.tireWeatherAware,
      ),
      showOnHome: Boolean(input.maintenanceSettings?.showOnHome ?? defaults.maintenanceSettings.showOnHome),
      autoSyncOdometer: Boolean(
        input.maintenanceSettings?.autoSyncOdometer ??
          defaults.maintenanceSettings.autoSyncOdometer ??
          false,
      ),
      customItems: Array.isArray(input.maintenanceSettings?.customItems)
        ? input.maintenanceSettings.customItems
            .slice(0, 20)
            .filter(
              (item) =>
                Boolean(item && typeof item === 'object') &&
                typeof item.title === 'string' &&
                item.title.trim().length > 0,
            )
            .map((item, idx) => {
              const mode =
                item.mode === 'mileage' || item.mode === 'time' || item.mode === 'both'
                  ? item.mode
                  : 'mileage';
              const rawDate = typeof item.lastDateIso === 'string' ? item.lastDateIso.trim() : '';
              const lastDateIso =
                /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])/.test(rawDate) ||
                /^\d{4}-(0[1-9]|1[0-2])$/.test(rawDate)
                  ? rawDate.slice(0, 24)
                  : new Date().toISOString().slice(0, 10);
              return {
                id: safeString(item.id, 64, `maint-item-${idx}`),
                title: safeString(item.title, 80, t('Обслуживание')),
                mode,
                intervalKm: clampInt(item.intervalKm, 0, 500_000, 10_000),
                lastOdoKm: clampInt(item.lastOdoKm, 0, 2_000_000, 0),
                intervalDays: clampInt(item.intervalDays, 0, 3650, 365),
                lastDateIso,
              };
            })
        : defaults.maintenanceSettings.customItems,
      log: Array.isArray(input.maintenanceSettings?.log)
        ? input.maintenanceSettings.log
            .slice(0, 50)
            .filter(
              (entry) =>
                Boolean(entry && typeof entry === 'object') &&
                typeof entry.title === 'string' &&
                entry.title.trim().length > 0,
            )
            .map((entry, idx) => {
              const rawDate = typeof entry.dateIso === 'string' ? entry.dateIso.trim() : '';
              const validDate =
                rawDate && Number.isFinite(Date.parse(rawDate))
                  ? rawDate.slice(0, 32)
                  : new Date().toISOString();
              return {
                id: safeString(entry.id, 64, `maint-log-${idx}`),
                title: safeString(entry.title, 80, t('Запись ТО')),
                note: safeBoundedString(entry.note, 200, ''),
                odoKm: clampInt(entry.odoKm, 0, 2_000_000, 0),
                dateIso: validDate,
              };
            })
        : defaults.maintenanceSettings.log,
    },
    safetySettings: {
      autoDrivingMode: Boolean(input.safetySettings?.autoDrivingMode ?? defaults.safetySettings.autoDrivingMode),
      drivingSpeedThreshold,
      speedLimitAlert: Boolean(input.safetySettings?.speedLimitAlert ?? defaults.safetySettings.speedLimitAlert),
      speedLimitKmh: clampInt(
        input.safetySettings?.speedLimitKmh,
        20,
        240,
        defaults.safetySettings.speedLimitKmh,
      ),
      obdAlertsEnabled: Boolean(
        input.safetySettings?.obdAlertsEnabled ?? defaults.safetySettings.obdAlertsEnabled,
      ),
      obdThresholds,
      osmRoadAssistEnabled: Boolean(
        input.safetySettings?.osmRoadAssistEnabled ?? defaults.safetySettings.osmRoadAssistEnabled ?? true,
      ),
      osmUseRoadLimit: Boolean(
        input.safetySettings?.osmUseRoadLimit ?? defaults.safetySettings.osmUseRoadLimit ?? true,
      ),
      osmSpeedToleranceKmh: ([0, 5, 10, 15, 20] as const).includes(
        input.safetySettings?.osmSpeedToleranceKmh as 0 | 5 | 10 | 15 | 20,
      )
        ? (input.safetySettings?.osmSpeedToleranceKmh as 0 | 5 | 10 | 15 | 20)
        : (defaults.safetySettings.osmSpeedToleranceKmh ?? 10),
      osmHazardAlertsEnabled: Boolean(
        input.safetySettings?.osmHazardAlertsEnabled ?? defaults.safetySettings.osmHazardAlertsEnabled ?? true,
      ),
      osmHazardSoundEnabled: Boolean(
        input.safetySettings?.osmHazardSoundEnabled ?? defaults.safetySettings.osmHazardSoundEnabled ?? true,
      ),
      ecoScoreEnabled: Boolean(
        input.safetySettings?.ecoScoreEnabled ?? defaults.safetySettings.ecoScoreEnabled ?? true,
      ),
      fatigueAlertEnabled: Boolean(
        input.safetySettings?.fatigueAlertEnabled ?? defaults.safetySettings.fatigueAlertEnabled ?? true,
      ),
      fatigueIntervalMinutes: ([90, 120, 180] as const).includes(
        input.safetySettings?.fatigueIntervalMinutes as 90 | 120 | 180,
      )
        ? (input.safetySettings?.fatigueIntervalMinutes as 90 | 120 | 180)
        : (defaults.safetySettings.fatigueIntervalMinutes ?? 120),
      fatigueNightShorten: Boolean(
        input.safetySettings?.fatigueNightShorten ?? defaults.safetySettings.fatigueNightShorten ?? true,
      ),
      nearbyPoiAssistEnabled: Boolean(
        input.safetySettings?.nearbyPoiAssistEnabled ?? defaults.safetySettings.nearbyPoiAssistEnabled ?? true,
      ),
    },
    firstAidSettings: {
      showOnHome: Boolean(
        input.firstAidSettings?.showOnHome ?? defaults.firstAidSettings.showOnHome,
      ),
      kitItems: Array.isArray(input.firstAidSettings?.kitItems)
        ? input.firstAidSettings.kitItems
            .slice(0, 60)
            .filter((item) => Boolean(item && typeof item === 'object' && item.name))
            .map((item, idx) => {
              const rawExp = typeof item.exp === 'string' ? item.exp.trim() : '';
              const validExp = /^(\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(rawExp)
                ? rawExp
                : '';
              const note = safeBoundedString(item.note, 200, '');
              return {
                id: safeString(item.id, 48, `kit-${idx}-${Date.now()}`),
                name: safeString(item.name, 96, t('Позиция')),
                qty: clampInt(item.qty, 1, 99, 1),
                exp: validExp,
                ...(note ? { note } : {}),
              };
            })
        : defaults.firstAidSettings.kitItems,
      gearItems: Array.isArray(input.firstAidSettings?.gearItems)
        ? input.firstAidSettings.gearItems
            .slice(0, 20)
            .filter((item) => Boolean(item && typeof item === 'object' && item.name))
            .map((item, idx) => {
              const rawExp = typeof item.exp === 'string' ? item.exp.trim() : '';
              const validExp = /^(\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(rawExp)
                ? rawExp
                : '';
              const cat =
                item.category === 'extinguisher' ||
                item.category === 'triangle' ||
                item.category === 'vest' ||
                item.category === 'tow' ||
                item.category === 'other'
                  ? item.category
                  : 'other';
              const note = safeBoundedString(item.note, 200, '');
              return {
                id: safeString(item.id, 48, `gear-${idx}-${Date.now()}`),
                name: safeString(item.name, 96, t('Предмет')),
                category: cat,
                present: Boolean(item.present ?? true),
                tracksExpiry: Boolean(item.tracksExpiry ?? false),
                exp: validExp,
                ...(note ? { note } : {}),
              };
            })
        : defaults.firstAidSettings.gearItems,
      tourniquetTimer: {
        running: Boolean(
          input.firstAidSettings?.tourniquetTimer?.running ??
            defaults.firstAidSettings.tourniquetTimer.running,
        ),
        startedAt:
          typeof input.firstAidSettings?.tourniquetTimer?.startedAt === 'number' &&
          Number.isFinite(input.firstAidSettings.tourniquetTimer.startedAt)
            ? input.firstAidSettings.tourniquetTimer.startedAt
            : null,
        season:
          input.firstAidSettings?.tourniquetTimer?.season === 'winter' ||
          input.firstAidSettings?.tourniquetTimer?.season === 'summer'
            ? input.firstAidSettings.tourniquetTimer.season
            : defaults.firstAidSettings.tourniquetTimer.season,
      },
    },
    systemSettings: {
      language:
        input.systemSettings?.language && VALID_LANGUAGES.includes(input.systemSettings.language)
          ? input.systemSettings.language
          : defaults.systemSettings.language,
      autoBackup: Boolean(input.systemSettings?.autoBackup ?? defaults.systemSettings.autoBackup),
      lastBackupAt:
        typeof input.systemSettings?.lastBackupAt === 'number' &&
        Number.isFinite(input.systemSettings.lastBackupAt)
          ? input.systemSettings.lastBackupAt
          : defaults.systemSettings.lastBackupAt,
      obdAutoReconnect: Boolean(
        input.systemSettings?.obdAutoReconnect ?? defaults.systemSettings.obdAutoReconnect ?? true,
      ),
      tpmsAutoReconnect: Boolean(
        input.systemSettings?.tpmsAutoReconnect ?? defaults.systemSettings.tpmsAutoReconnect ?? true,
      ),
      anrTelemetryEndpoint: (() => {
        const raw = safeBoundedString(
          input.systemSettings?.anrTelemetryEndpoint,
          512,
          defaults.systemSettings.anrTelemetryEndpoint ?? '',
        );
        if (!raw) return '';
        try {
          const parsed = new URL(raw);
          return parsed.protocol === 'https:' ? raw : '';
        } catch {
          return '';
        }
      })(),
      anrAutoUpload: Boolean(
        input.systemSettings?.anrAutoUpload ?? defaults.systemSettings.anrAutoUpload ?? false,
      ),
      touchSoundsEnabled: Boolean(
        input.systemSettings?.touchSoundsEnabled ?? defaults.systemSettings.touchSoundsEnabled ?? true,
      ),
      touchSoundStyle:
        input.systemSettings?.touchSoundStyle &&
        VALID_TOUCH_SOUND_STYLES.includes(input.systemSettings.touchSoundStyle)
          ? input.systemSettings.touchSoundStyle
          : defaults.systemSettings.touchSoundStyle ?? 'ios',
      autoCheckUpdates: Boolean(
        input.systemSettings?.autoCheckUpdates ?? defaults.systemSettings.autoCheckUpdates ?? true,
      ),
      autoOptimizeDb: Boolean(
        input.systemSettings?.autoOptimizeDb ?? defaults.systemSettings.autoOptimizeDb ?? true,
      ),
    },
    swipeGestures: {
      enabled: Boolean(
        input.swipeGestures?.enabled ??
          input.audioSettings?.swipeGesturesEnabled ??
          defaults.swipeGestures?.enabled ??
          true,
      ),
      leftZoneAction:
        input.swipeGestures?.leftZoneAction &&
        VALID_VERTICAL_SWIPE_ACTIONS.includes(input.swipeGestures.leftZoneAction)
          ? input.swipeGestures.leftZoneAction
          : (defaults.swipeGestures?.leftZoneAction ?? 'volume'),
      rightZoneAction:
        input.swipeGestures?.rightZoneAction &&
        VALID_VERTICAL_SWIPE_ACTIONS.includes(input.swipeGestures.rightZoneAction)
          ? input.swipeGestures.rightZoneAction
          : (defaults.swipeGestures?.rightZoneAction ?? 'brightness'),
      horizontalAction:
        input.swipeGestures?.horizontalAction &&
        VALID_HORIZONTAL_SWIPE_ACTIONS.includes(input.swipeGestures.horizontalAction)
          ? input.swipeGestures.horizontalAction
          : (defaults.swipeGestures?.horizontalAction ?? 'track'),
      zoneSplit: 'half',
      sensitivity:
        input.swipeGestures?.sensitivity &&
        VALID_SWIPE_SENSITIVITIES.includes(input.swipeGestures.sensitivity)
          ? input.swipeGestures.sensitivity
          : (defaults.swipeGestures?.sensitivity ?? 'medium'),
      invertVertical: Boolean(
        input.swipeGestures?.invertVertical ?? defaults.swipeGestures?.invertVertical ?? false,
      ),
      showHud: Boolean(
        input.swipeGestures?.showHud ?? defaults.swipeGestures?.showHud ?? true,
      ),
    },
    automationSettings: {
      enabled: Boolean(
        input.automationSettings?.enabled ?? defaults.automationSettings?.enabled ?? true,
      ),
      rules: Array.isArray(input.automationSettings?.rules)
        ? input.automationSettings.rules
            .slice(0, 20)
            .filter(
              (item): item is AutomationRule =>
                Boolean(
                  item &&
                    typeof item === 'object' &&
                    typeof item.id === 'string' &&
                    VALID_AUTOMATION_TRIGGERS.includes(item.trigger) &&
                    Array.isArray(item.actions),
                ),
            )
            .map((item, idx) => {
              const sanitizedActions: AutomationAction[] = item.actions
                .slice(0, 4)
                .filter(
                  (a): a is AutomationAction =>
                    Boolean(a && typeof a === 'object' && VALID_AUTOMATION_ACTIONS.includes(a.type)),
                )
                .map((a) => {
                  if (a.type === 'set_brightness') {
                    return { type: a.type, value: clampInt(a.value, 5, 100, 25) };
                  }
                  if (a.type === 'set_volume') {
                    return { type: a.type, value: clampInt(a.value, 0, 100, 40) };
                  }
                  return { type: a.type, ...(typeof a.parameter==='string'?{parameter:a.parameter.slice(0,160)}:{}) };
                });
              return {
                id: safeString(item.id, 48, `rule-${idx}-${Date.now()}`),
                name: safeString(item.name, 64, t('Сценарий')),
                enabled: Boolean(item.enabled),
                trigger: item.trigger,
                ...(typeof item.parameter==='string'?{parameter:item.parameter.slice(0,160)}:{}),
                triggerValue:
                  item.trigger === 'speed_above' || item.trigger === 'speed_below'
                    ? clampInt(item.triggerValue, 5, 220, 15)
                    : undefined,
                actions: sanitizedActions.length > 0 ? sanitizedActions : [{ type: 'dim_extras' }],
              };
            })
        : (defaults.automationSettings?.rules ?? []).map((r) => ({
            ...r,
            actions: r.actions.map((a) => ({ ...a })),
          })),
    },
    headUnitShortcuts: (() => {
      const sanitizeTarget = (
        raw: { packageName?: unknown; label?: unknown } | undefined,
      ) => {
        const pkgRaw = typeof raw?.packageName === 'string' ? raw.packageName.trim() : '';
        const packageName = pkgRaw.length <= 128 && ANDROID_PKG_RE.test(pkgRaw) ? pkgRaw : '';
        const label =
          typeof raw?.label === 'string' && raw.label.trim().length > 0
            ? safeBoundedString(raw.label, 48, '')
            : undefined;
        return label ? { packageName, label } : { packageName };
      };
      return {
        carplay: sanitizeTarget(input.headUnitShortcuts?.carplay),
        android_auto: sanitizeTarget(input.headUnitShortcuts?.android_auto),
        dvr: sanitizeTarget(input.headUnitShortcuts?.dvr),
        cam360: sanitizeTarget(input.headUnitShortcuts?.cam360),
      };
    })(),
    workspace: cleanWorkspace(input.workspace, !!input.launcherLayout),
    bodyControl: sanitizeBody(input.bodyControl),
    customPids: Array.isArray(input.customPids)
      ? input.customPids
          .slice(0, 24)
          .filter((item): item is CustomPidDef => Boolean(item && typeof item === 'object' && item.id && item.cmd))
          .map((item) => ({
            id: safeString(item.id, 48, `pid-${Date.now()}`),
            name: safeString(item.name, 48, 'PID'),
            header: safeBoundedString(item.header, 8, '').toUpperCase(),
            cmd: safeString(item.cmd, 12, '0100').replace(/\s+/g, '').toUpperCase(),
            formula: safeString(item.formula, 64, 'A'),
            unit: safeBoundedString(item.unit, 16, ''),
            decimals: clampInt(item.decimals, 0, 3, 0),
            max: clampNum(item.max, 1, 1_000_000, 100),
            enabled: Boolean(item.enabled ?? true),
          }))
      : defaults.customPids,
    calendarReminders: Array.isArray(input.calendarReminders)
      ? input.calendarReminders
          .slice(0, 100)
          .filter((item): item is CalendarReminder =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof item.dateIso === 'string' &&
                /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(item.dateIso.trim()) &&
                typeof item.title === 'string' &&
                item.title.trim().length > 0,
            ),
          )
          .map((item, idx) => ({
            id: safeString(item.id, 64, `rem-${idx}-${Date.now()}`),
            dateIso: item.dateIso.trim(),
            title: safeString(item.title, 80, t('Напоминание')),
            repeatYearly: Boolean(item.repeatYearly),
            createdAt:
              typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
                ? item.createdAt
                : Date.now(),
          }))
      : defaults.calendarReminders,
  };
}
