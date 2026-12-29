import React, { useState } from "react";
import { MapPin, RefreshCw, Search } from "lucide-react";
import { QUICK_MAP_OPTIONS } from "../../../../data/settingsCatalog";
import type { CitySearchResult, WeatherData } from "../../../../hooks/useWeather";
import type { LauncherSettings, TempUnit } from "../../../../types/launcher";
import { t, useLang } from "../../../../utils/i18n";
import { TomTomRoutingSettings } from "./TomTomRoutingSettings";
import { SegmentedSwitch } from "../../../SegmentedSwitch";

export interface MapWeatherTabProps {
  settings: LauncherSettings;
  savedCityName: string | null;
  weatherData: WeatherData | null;
  weatherLoading: boolean;
  gpsActive: boolean;
  onSearchCities: (query: string) => Promise<CitySearchResult[]>;
  onSelectCity: (city: CitySearchResult) => void;
  onUseAutoLocation: () => void;
  onRefreshWeather: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export const MapWeatherTab = React.memo<MapWeatherTabProps>(({
  settings,
  savedCityName,
  weatherData,
  weatherLoading,
  gpsActive,
  onSearchCities,
  onSelectCity,
  onUseAutoLocation,
  onRefreshWeather,
  onUpdateSettings,
}) => {
  useLang();
  const [cityQuery, setCityQuery] = useState<string>("");
  const [cityResults, setCityResults] = useState<CitySearchResult[]>([]);
  const [citySearching, setCitySearching] = useState<boolean>(false);
  const [citySearchEmpty, setCitySearchEmpty] = useState<boolean>(false);
  const [citySearchError, setCitySearchError] = useState<string | null>(null);

  const handleSearchCity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityQuery.trim()) return;
    setCitySearching(true);
    setCitySearchEmpty(false);
    setCitySearchError(null);
    try {
      const res = await onSearchCities(cityQuery);
      setCityResults(res);
      setCitySearchEmpty(res.length === 0);
    } catch (err) {
      setCityResults([]);
      setCitySearchEmpty(false);
      setCitySearchError(
        !navigator.onLine
          ? t("Нет доступа к сети при поиске города")
          : err instanceof Error && err.message.trim()
            ? err.message
            : t("Не удалось выполнить поиск города. Проверьте подключение к сети."),
      );
    } finally {
      setCitySearching(false);
    }
  };

    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Карта и погода')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Настройка навигации, единиц температуры и города прогноза')}
          </p>
        </div>

        {/* Внешний навигатор для кнопки Карты */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Внешний навигатор для кнопки «Карты»')}
          </div>
          <SegmentedSwitch
            value={settings.mapWeatherSettings.quickMapApp}
            options={QUICK_MAP_OPTIONS.map((opt) => ({
              value: opt.id,
              label: t(opt.label),
            }))}
            onChange={(quickMapApp) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, quickMapApp },
              }))
            }
            size="sm"
            ariaLabel={t('Внешний навигатор')}
          />
        </div>

        <TomTomRoutingSettings />

        {/* Единицы температуры */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#333742] ">
          <div>
            <div className="text-sm font-medium">{t('Единицы температуры')}</div>
          </div>
          <SegmentedSwitch<TempUnit>
            value={settings.mapWeatherSettings.tempUnit}
            options={[
              { value: 'c', label: '°C' },
              { value: 'f', label: '°F' },
            ]}
            onChange={(tempUnit) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, tempUnit },
              }))
            }
            size="sm"
            className="font-mono-tabular"
            ariaLabel={t('Единицы температуры')}
          />
        </div>

        {/* Город для прогноза */}
        <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                <MapPin className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                <span>{t('Город для прогноза')}</span>
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span>{t('Сейчас:')}</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {savedCityName ??
                    weatherData?.locationLabel ??
                    (gpsActive ? t('Определение по GPS...') : t('Автоопределение...'))}
                </span>
                {weatherData && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular font-medium text-zinc-700 dark:text-zinc-300">
                      {settings.mapWeatherSettings.tempUnit === 'f'
                        ? `${Math.round((weatherData.temperatureC * 9) / 5 + 32)}°F`
                        : `${weatherData.temperatureC > 0 ? '+' : ''}${weatherData.temperatureC}°C`}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {savedCityName
                    ? t('выбран вручную')
                    : gpsActive
                      ? t('авто по GPS')
                      : t('авто по сети')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {savedCityName && (
                <button
                  type="button"
                  onClick={() => {
                    onUseAutoLocation();
                    setCityResults([]);
                    setCitySearchEmpty(false);
                    setCitySearchError(null);
                    setCityQuery('');
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-medium car-transition cursor-pointer whitespace-nowrap"
                >
                  {gpsActive ? t('Сбросить на GPS') : t('Автоопределение')}
                </button>
              )}
              <button
                type="button"
                onClick={onRefreshWeather}
                disabled={weatherLoading}
                className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 car-transition cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
                {t('Обновить')}
              </button>
            </div>
          </div>

          <form onSubmit={handleSearchCity} className="flex items-center gap-2 w-full">
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => {
                setCityQuery(e.target.value);
                if (citySearchEmpty) setCitySearchEmpty(false);
                if (citySearchError) setCitySearchError(null);
              }}
              placeholder={t('Поиск города (например: Алматы, Москва)...')}
              className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#22252D] text-sm focus:outline-none"
            />
            <button
              type="submit"
              disabled={citySearching}
              className="min-h-[44px] px-5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {citySearching ? t('Поиск...') : t('Найти')}
            </button>
          </form>

          {citySearchError && (
            <div role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {citySearchError}
            </div>
          )}

          {citySearchEmpty && (
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Город не найден. Попробуйте ввести название иначе.')}
            </div>
          )}

          {cityResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 w-full">
              {cityResults.map((c, idx) => (
                <button
                  key={`${c.name}-${c.latitude}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectCity(c);
                    setCityResults([]);
                    setCitySearchEmpty(false);
                    setCitySearchError(null);
                    setCityQuery('');
                  }}
                  className="min-h-[50px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#22252D] hover:bg-zinc-100 dark:hover:bg-[#2D313B] text-left car-transition cursor-pointer"
                >
                  <div className="text-xs font-semibold truncate text-zinc-900 dark:text-zinc-100">
                    {c.name}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {[c.admin1, c.country].filter(Boolean).join(', ')}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
});
