import { DEFAULT_SETTINGS } from '../data/defaults';
import type { LauncherSettings } from '../types/launcher';
import type { SettingsCategory } from '../components/views/SettingsView';
export function resetPreferences(p: LauncherSettings): LauncherSettings {
  return {
    ...DEFAULT_SETTINGS,
    vehicleName: p.vehicleName,
    maintenanceSettings: p.maintenanceSettings,
    firstAidSettings: p.firstAidSettings,
    customPids: p.customPids,
    calendarReminders: p.calendarReminders,
    region: p.region ?? p.maintenanceSettings.tireCountry,
  };
}
export function resetSection(p: LauncherSettings, activeTab: SettingsCategory): LauncherSettings {
  switch (activeTab) {
    case 'view':
      return {
        ...p,
        driverName: DEFAULT_SETTINGS.driverName,
        audioSettings: { ...p.audioSettings, brightness: DEFAULT_SETTINGS.audioSettings.brightness },
        carBrandLogo: DEFAULT_SETTINGS.carBrandLogo,
        themeSettings: { ...DEFAULT_SETTINGS.themeSettings },
        launcherLayout: {
          ...p.launcherLayout,
          dockMaxApps: DEFAULT_SETTINGS.launcherLayout.dockMaxApps,
          taxiBannerText: DEFAULT_SETTINGS.launcherLayout.taxiBannerText,
          homePreset: DEFAULT_SETTINGS.launcherLayout.homePreset,
          homeWidgetStyle: DEFAULT_SETTINGS.launcherLayout.homeWidgetStyle,
          resolutionPreset: DEFAULT_SETTINGS.launcherLayout.resolutionPreset,
        },
      };
    case 'bar':
      return {
        ...p,
        statusBarSettings: {
          ...DEFAULT_SETTINGS.statusBarSettings,
          iconOrder: [...DEFAULT_SETTINGS.statusBarSettings.iconOrder],
          hiddenIcons: [...DEFAULT_SETTINGS.statusBarSettings.hiddenIcons],
        },
      };
    case 'wx':
      return {
        ...p,
        mapWeatherSettings: { ...DEFAULT_SETTINGS.mapWeatherSettings },
      };
    case 'media':
      return {
        ...p,
        audioSettings: {
          ...DEFAULT_SETTINGS.audioSettings,
          brightness: p.audioSettings.brightness,
          swipeGesturesEnabled: p.audioSettings.swipeGesturesEnabled,
          eqBands: [...DEFAULT_SETTINGS.audioSettings.eqBands] as [number, number, number, number, number],
        },
        mediaSettings: { ...DEFAULT_SETTINGS.mediaSettings },
      };
    case 'gestures':
      return {
        ...p,
        wheel: {},
        swipeGestures: DEFAULT_SETTINGS.swipeGestures ? { ...DEFAULT_SETTINGS.swipeGestures } : undefined,
        audioSettings: {
          ...p.audioSettings,
          swipeGesturesEnabled: DEFAULT_SETTINGS.swipeGestures?.enabled ?? true,
        },
      };
    case 'safe':
      return {
        ...p,
        safetySettings: {
          ...DEFAULT_SETTINGS.safetySettings,
          obdThresholds: { ...DEFAULT_SETTINGS.safetySettings.obdThresholds },
        },
      };
    case 'automation':
      return {
        ...p,
        automationSettings: {
          enabled: true,
          rules: (DEFAULT_SETTINGS.automationSettings?.rules ?? []).map((r) => ({
            ...r,
            actions: r.actions.map((a) => ({ ...a })),
          })),
        },
      };
    case 'maint':
      return {
        ...p,
        maintenanceSettings: {
          ...DEFAULT_SETTINGS.maintenanceSettings,
          oilLastOdoKm: p.maintenanceSettings.oilLastOdoKm,
          serviceLastOdoKm: p.maintenanceSettings.serviceLastOdoKm,
          currency: p.maintenanceSettings.currency,
          tireCountry: p.maintenanceSettings.tireCountry,
          tankLiters: p.maintenanceSettings.tankLiters,
          fuelPrice: p.maintenanceSettings.fuelPrice,
          tireType: p.maintenanceSettings.tireType,
          currentOdoKm: p.maintenanceSettings.currentOdoKm,
          customItems: [...p.maintenanceSettings.customItems],
          log: [...p.maintenanceSettings.log],
        },
      };
    case 'kit':
      return {
        ...p,
        firstAidSettings: {
          ...DEFAULT_SETTINGS.firstAidSettings,
          kitItems: [...p.firstAidSettings.kitItems],
          gearItems: [...p.firstAidSettings.gearItems],
        },
      };
    case 'system': {
      const { language, touchSoundsEnabled, touchSoundStyle } = DEFAULT_SETTINGS.systemSettings;
      const { speedUnit, distanceUnit, tpmsUnit } = DEFAULT_SETTINGS.vehicleSettings;
      return {
        ...p,
        region: DEFAULT_SETTINGS.maintenanceSettings.tireCountry,
        vehicleSettings: { ...p.vehicleSettings, speedUnit, distanceUnit, tpmsUnit },
        maintenanceSettings: {
          ...p.maintenanceSettings,
          currency: DEFAULT_SETTINGS.maintenanceSettings.currency,
        },
        systemSettings: { ...p.systemSettings, language, touchSoundsEnabled, touchSoundStyle },
      };
    }
    default:
      return p;
  }
}
