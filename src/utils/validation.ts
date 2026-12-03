import type {
  AccentColor,
  AndroidTarget,
  DockItemId,
  DriveMode,
  EqPreset,
  LauncherSettings,
  RegenLevel,
  ResolutionPreset,
  ThemeMode,
  TpmsUnit,
  WidgetId,
} from '../types/launcher';

const VALID_THEME_MODES: ThemeMode[] = ['auto-time', 'auto-sensor', 'light', 'dark'];
const VALID_ACCENTS: AccentColor[] = ['nothing-red', 'amber-signal', 'ice-blue', 'pure-mono'];
const VALID_EQ_PRESETS: EqPreset[] = ['flat', 'bass', 'vocal', 'stage', 'custom'];
const VALID_DRIVE_MODES: DriveMode[] = ['eco', 'comfort', 'sport', 'snow'];
const VALID_REGEN: RegenLevel[] = ['low', 'standard', 'high'];
const VALID_TPMS: TpmsUnit[] = ['bar', 'psi'];
const VALID_RESOLUTIONS: ResolutionPreset[] = ['auto', '1024x600', '1280x720', '2000x1200'];
const VALID_ANDROID_TARGETS: AndroidTarget[] = ['android-6', 'android-7+'];
const VALID_DOCK_APPS: DockItemId[] = ['media', 'vehicle', 'phone', 'apps', 'settings', 'climate', 'connectivity'];
const VALID_WIDGETS: WidgetId[] = ['media', 'vehicle_tpms', 'connectivity', 'climate', 'clock_weather', 'speed_trip'];

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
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

  const dockAppsFiltered = (Array.isArray(input.launcherLayout?.dockApps)
    ? input.launcherLayout.dockApps
    : defaults.launcherLayout.dockApps
  ).filter((item): item is DockItemId => VALID_DOCK_APPS.includes(item));

  const dockApps = (dockAppsFiltered.length > 0 ? dockAppsFiltered : defaults.launcherLayout.dockApps).slice(0, 8);

  const widgetsFiltered = (Array.isArray(input.launcherLayout?.homeWidgets)
    ? input.launcherLayout.homeWidgets
    : defaults.launcherLayout.homeWidgets
  ).filter((item): item is WidgetId => VALID_WIDGETS.includes(item));

  const homeWidgets = (
    widgetsFiltered.length > 0 ? widgetsFiltered : defaults.launcherLayout.homeWidgets
  ).slice(0, 6);

  return {
    vehicleName: safeString(input.vehicleName, 64, defaults.vehicleName),
    themeSettings: {
      mode: input.themeSettings?.mode && VALID_THEME_MODES.includes(input.themeSettings.mode)
        ? input.themeSettings.mode
        : defaults.themeSettings.mode,
      dayStartHour: clampInt(input.themeSettings?.dayStartHour, 0, 23, defaults.themeSettings.dayStartHour),
      nightStartHour: clampInt(input.themeSettings?.nightStartHour, 0, 23, defaults.themeSettings.nightStartHour),
      luxThreshold: clampInt(input.themeSettings?.luxThreshold, 10, 500, defaults.themeSettings.luxThreshold),
      accentColor:
        input.themeSettings?.accentColor && VALID_ACCENTS.includes(input.themeSettings.accentColor)
          ? input.themeSettings.accentColor
          : defaults.themeSettings.accentColor,
      reduceMotion: Boolean(input.themeSettings?.reduceMotion ?? defaults.themeSettings.reduceMotion),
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
      brightness: clampInt(input.audioSettings?.brightness, 5, 100, defaults.audioSettings.brightness),
      eqPreset:
        input.audioSettings?.eqPreset && VALID_EQ_PRESETS.includes(input.audioSettings.eqPreset)
          ? input.audioSettings.eqPreset
          : defaults.audioSettings.eqPreset,
      eqBands,
      balanceX: clampInt(input.audioSettings?.balanceX, -10, 10, defaults.audioSettings.balanceX),
      balanceY: clampInt(input.audioSettings?.balanceY, -10, 10, defaults.audioSettings.balanceY),
      speedVolumeComp: Boolean(input.audioSettings?.speedVolumeComp ?? defaults.audioSettings.speedVolumeComp),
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
      autoHeadlights: Boolean(input.vehicleSettings?.autoHeadlights ?? defaults.vehicleSettings.autoHeadlights),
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
    },
    launcherLayout: {
      dockApps,
      homeWidgets,
      showMapTile: Boolean(input.launcherLayout?.showMapTile ?? defaults.launcherLayout.showMapTile),
      resolutionPreset:
        input.launcherLayout?.resolutionPreset && VALID_RESOLUTIONS.includes(input.launcherLayout.resolutionPreset)
          ? input.launcherLayout.resolutionPreset
          : defaults.launcherLayout.resolutionPreset,
      androidTarget:
        input.launcherLayout?.androidTarget && VALID_ANDROID_TARGETS.includes(input.launcherLayout.androidTarget)
          ? input.launcherLayout.androidTarget
          : defaults.launcherLayout.androidTarget,
    },
  };
}
