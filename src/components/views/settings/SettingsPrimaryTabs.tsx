import React from "react";
import type { CitySearchResult, WeatherData } from "../../../hooks/useWeather";
import type { LauncherSettings } from "../../../types/launcher";
import type { NativePermissionsSnapshot } from "../../../types/nativeBridge";
import type { SpeedVolumeStatus } from "../../../utils/speedVolume";
import { DisplayTab } from "./primary/DisplayTab";
import { MapWeatherTab } from "./primary/MapWeatherTab";
import { MusicTab } from "./primary/MusicTab";
import { StatusBarTab } from "./primary/StatusBarTab";

export interface PrimaryTabsProps {
  activeTab: "view" | "bar" | "wx" | "media";
  settings: LauncherSettings;
  isDark: boolean;
  nightReason: string;
  savedCityName: string | null;
  weatherData: WeatherData | null;
  weatherLoading: boolean;
  gpsActive: boolean;
  permissionsState?: NativePermissionsSnapshot | null;
  onRecheckPermissions?: () => NativePermissionsSnapshot | null;
  onSearchCities: (query: string) => Promise<CitySearchResult[]>;
  onSelectCity: (city: CitySearchResult) => void;
  onUseAutoLocation: () => void;
  onRefreshWeather: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onScrollTop?: () => void;
  speedVolumeStatus?: SpeedVolumeStatus;
  onPreviewGreeting?: () => void;
}

export const SettingsPrimaryTabs = React.memo<PrimaryTabsProps>(({
  activeTab,
  settings,
  isDark,
  nightReason,
  savedCityName,
  weatherData,
  weatherLoading,
  gpsActive,
  permissionsState,
  onRecheckPermissions,
  onSearchCities,
  onSelectCity,
  onUseAutoLocation,
  onRefreshWeather,
  onUpdateSettings,
  onScrollTop,
  speedVolumeStatus,
  onPreviewGreeting,
}) => {
  if (activeTab === "view") {
    return (
      <DisplayTab
        settings={settings}
        isDark={isDark}
        nightReason={nightReason}
        onUpdateSettings={onUpdateSettings}
        onPreviewGreeting={onPreviewGreeting}
      />
    );
  }
  if (activeTab === "bar") {
    return (
      <StatusBarTab
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onScrollTop={onScrollTop}
      />
    );
  }
  if (activeTab === "wx") {
    return (
      <MapWeatherTab
        settings={settings}
        savedCityName={savedCityName}
        weatherData={weatherData}
        weatherLoading={weatherLoading}
        gpsActive={gpsActive}
        onSearchCities={onSearchCities}
        onSelectCity={onSelectCity}
        onUseAutoLocation={onUseAutoLocation}
        onRefreshWeather={onRefreshWeather}
        onUpdateSettings={onUpdateSettings}
      />
    );
  }
  return (
    <MusicTab
      settings={settings}
      permissionsState={permissionsState}
      onRecheckPermissions={onRecheckPermissions}
      onUpdateSettings={onUpdateSettings}
      onScrollTop={onScrollTop}
      speedVolumeStatus={speedVolumeStatus}
    />
  );
});
