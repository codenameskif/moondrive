import React, { useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Cross,
  Droplets,
  Loader2,
  Pill,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { FuelSolid, MapPinSolid } from '../icons/SolidIcons';
import { t } from '../../utils/i18n';
import {
  formatRouteDistance,
  type MapPlaceResult,
  type MapShortcutItem,
  type RecentDestinationItem,
} from '../../utils/mapRouting';
import { haversineDistanceMeters } from '../../utils/osmRoadData';
import { getShortcutDisplayLabel } from './mapViewHelpers';

const POI_VISUALS: Record<
  'fuel' | 'repair' | 'car_wash' | 'parking' | 'pharmacy' | 'hospital',
  { circleCls: string; renderIcon: () => React.ReactNode }
> = {
  fuel: {
    circleCls:
      'bg-[#FF6A5C]/14 text-[#E04F40] group-hover:bg-[#FF6A5C]/22 dark:bg-[#FF6A5C]/18 dark:text-[#FF6A5C] dark:group-hover:bg-[#FF6A5C]/26',
    renderIcon: () => <FuelSolid className="w-[18px] h-[18px]" />,
  },
  repair: {
    circleCls:
      'bg-emerald-500/12 text-emerald-700 group-hover:bg-emerald-500/20 dark:bg-[#42E0A0]/16 dark:text-[#42E0A0] dark:group-hover:bg-[#42E0A0]/24',
    renderIcon: () => <Wrench className="w-[18px] h-[18px]" strokeWidth={2.2} />,
  },
  car_wash: {
    circleCls:
      'bg-sky-500/14 text-sky-700 group-hover:bg-sky-500/22 dark:bg-[#38BDF8]/18 dark:text-[#38BDF8] dark:group-hover:bg-[#38BDF8]/26',
    renderIcon: () => <Droplets className="w-[18px] h-[18px]" strokeWidth={2.1} />,
  },
  parking: {
    circleCls:
      'bg-blue-500/14 text-blue-700 group-hover:bg-blue-500/22 dark:bg-[#60A5FA]/20 dark:text-[#60A5FA] dark:group-hover:bg-[#60A5FA]/28',
    renderIcon: () => (
      <span className="text-[18px] font-extrabold leading-none tracking-tight select-none">
        P
      </span>
    ),
  },
  pharmacy: {
    circleCls:
      'bg-teal-500/14 text-teal-700 group-hover:bg-teal-500/22 dark:bg-teal-400/18 dark:text-teal-300 dark:group-hover:bg-teal-400/26',
    renderIcon: () => <Pill className="w-[18px] h-[18px]" strokeWidth={2.1} />,
  },
  hospital: {
    circleCls:
      'bg-rose-500/14 text-rose-600 group-hover:bg-rose-500/22 dark:bg-rose-400/18 dark:text-rose-400 dark:group-hover:bg-rose-400/26',
    renderIcon: () => <Cross className="w-[17px] h-[17px]" fill="currentColor" strokeWidth={1.6} />,
  },
};

export interface MapSearchCardProps {
  searchQuery: string;
  searchFocused: boolean;
  searchOpen: boolean;
  searchLoading: boolean;
  searchPerformed: boolean;
  searchResults: MapPlaceResult[];
  recentDestinations: RecentDestinationItem[];
  poiShortcuts: MapShortcutItem[];
  originLat?: number | null;
  originLng?: number | null;
  weatherTemp?: string | null;
  weatherTitle?: string;
  weatherIcon?: React.ReactNode;
  expandDirection?: 'down' | 'up';
  onQueryChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onFocus: () => void;
  onToggleExpand: () => void;
  onClearQuery: () => void;
  onShortcutClick: (item: MapShortcutItem) => void;
  onSelectPlace: (place: MapPlaceResult | RecentDestinationItem) => void;
  onClearRecent: () => void;
  onRemoveRecent: (lat: number, lng: number) => void;
}

export const MapSearchCard: React.FC<MapSearchCardProps> = ({
  searchQuery,
  searchFocused,
  searchOpen,
  searchLoading,
  searchPerformed,
  searchResults,
  recentDestinations,
  poiShortcuts,
  originLat = null,
  originLng = null,
  weatherTemp,
  weatherTitle,
  weatherIcon,
  expandDirection = 'down',
  onQueryChange,
  onSubmit,
  onFocus,
  onToggleExpand,
  onClearQuery,
  onShortcutClick,
  onSelectPlace,
  onClearRecent,
  onRemoveRecent,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const trimmedQuery = searchQuery.trim();
  const showResults =
    searchOpen &&
    Boolean(trimmedQuery) &&
    (searchResults.length > 0 || (searchPerformed && !searchLoading));
  const showQuickSection = searchFocused && !trimmedQuery;
  const isExpanded = showQuickSection || showResults;
  const isUp = expandDirection === 'up';
  const hasOrigin =
    typeof originLat === 'number' &&
    typeof originLng === 'number' &&
    Number.isFinite(originLat) &&
    Number.isFinite(originLng);
  const formatPlaceDistance = (place: MapPlaceResult | RecentDestinationItem): string | null => {
    const explicitDist =
      'distanceM' in place && typeof place.distanceM === 'number' && Number.isFinite(place.distanceM)
        ? place.distanceM
        : null;
    const dist =
      explicitDist !== null
        ? explicitDist
        : hasOrigin
          ? haversineDistanceMeters(originLat, originLng, place.lat, place.lng)
          : null;
    if (dist === null || !Number.isFinite(dist) || dist < 0) return null;
    return formatRouteDistance(Math.max(10, dist));
  };

  return (
    <div
      className={`pointer-events-auto flex ${
        isUp ? 'flex-col-reverse' : 'flex-col'
      } w-full rounded-[22px] bg-white text-zinc-900 shadow-[0_10px_30px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.06)] dark:bg-[#161A1F]/92 dark:text-[#F4F2ED] dark:backdrop-blur-md dark:shadow-[0_12px_32px_rgba(0,0,0,0.48)] transition-colors duration-200 ${
        isExpanded ? 'p-2' : isUp ? 'p-1' : 'p-1.5'
      }`}
    >
      {/* Search Pill with inline weather indicator */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(searchQuery);
        }}
        className={`relative flex items-center gap-2 pl-3 pr-1 ${
          isUp ? 'h-9' : 'h-11'
        } transition-colors ${
          isExpanded ? 'rounded-[14px] bg-zinc-100 dark:bg-[#22272F]' : 'rounded-full bg-transparent'
        }`}
      >
        <Search className="w-[18px] h-[18px] text-zinc-500 dark:text-[#B0B5BE] shrink-0" strokeWidth={2.2} />
        <input
          ref={inputRef}
          type="text"
          value={searchQuery}
          onFocus={onFocus}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={t('Поиск адреса или места...')}
          aria-label={t('Поиск адреса или места...')}
          className="flex-1 min-w-0 bg-transparent text-sm font-medium text-zinc-900 placeholder:text-zinc-500 dark:text-[#F4F2ED] dark:placeholder:text-[#B0B5BE] outline-none"
        />

        {searchLoading && (
          <Loader2 className="w-4 h-4 text-[var(--accent-color)] animate-spin shrink-0" />
        )}

        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              onClearQuery();
              inputRef.current?.focus();
            }}
            aria-label={t('Очистить поиск')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-[#B0B5BE] dark:hover:text-[#F4F2ED] dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {!searchQuery && !searchLoading && weatherTemp && (
          <div
            title={weatherTitle}
            className="flex items-center gap-1.5 pr-1 shrink-0 select-none text-zinc-900 dark:text-[#F4F2ED]"
          >
            {weatherIcon}
            <span className="font-mono-tabular text-sm font-bold leading-none whitespace-nowrap">
              {weatherTemp}
            </span>
          </div>
        )}

        <div className="h-5 w-px bg-zinc-200/80 dark:bg-white/10 shrink-0" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (isExpanded) {
              inputRef.current?.blur();
            } else {
              inputRef.current?.focus();
            }
            onToggleExpand();
          }}
          aria-label={isExpanded ? t('Свернуть поиск') : t('Развернуть поиск')}
          aria-expanded={isExpanded}
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-[#B0B5BE] dark:hover:text-[#F4F2ED] dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
        >
          {(isUp ? !isExpanded : isExpanded) ? (
            <ChevronUp className="w-[17px] h-[17px]" strokeWidth={2.2} />
          ) : (
            <ChevronDown className="w-[17px] h-[17px]" strokeWidth={2.2} />
          )}
        </button>
      </form>

      {/* Quick Category Circles (АЗС, СТО, Мойка, Парковка, Аптека, Больница) + Recent Places */}
      {showQuickSection && (
        <div className={isUp ? 'pb-2' : ''}>
          {poiShortcuts.length > 0 && (
            <div className={`grid grid-cols-6 gap-1 px-0.5 ${isUp ? 'pt-1 pb-2' : 'pt-3 pb-2.5'}`}>
              {poiShortcuts.map((item) => {
                const visual =
                  item.kind === 'fuel' ||
                  item.kind === 'repair' ||
                  item.kind === 'car_wash' ||
                  item.kind === 'parking' ||
                  item.kind === 'pharmacy' ||
                  item.kind === 'hospital'
                    ? POI_VISUALS[item.kind]
                    : POI_VISUALS.parking;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onShortcutClick(item)}
                    className="group flex flex-col items-center gap-1 min-w-0 cursor-pointer outline-none"
                  >
                    <span
                      className={`w-[42px] h-[42px] rounded-full flex items-center justify-center transition-[transform,background-color] duration-150 group-hover:scale-105 group-active:scale-95 ${visual.circleCls}`}
                    >
                      {visual.renderIcon()}
                    </span>
                    <span className="text-[11px] font-semibold text-zinc-800 dark:text-[#F4F2ED]/92 leading-tight truncate max-w-full">
                      {getShortcutDisplayLabel(item)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-px mx-2 bg-zinc-200/80 dark:bg-white/8" />

          {recentDestinations.length === 0 ? (
            <div className="px-3 pt-3 pb-1.5 text-xs font-medium text-zinc-500 dark:text-[#B0B5BE]">
              {t('Здесь появятся места, куда вы ездите')}
            </div>
          ) : (
            <div className="pt-2 flex flex-col gap-0.5 max-h-[34vh] overflow-y-auto car-scroll">
              <div className="px-2.5 pb-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-zinc-500 dark:text-[#B0B5BE]">
                  {t('Недавние поездки')}
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onClearRecent}
                  className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:text-[#B0B5BE] dark:hover:text-[#F4F2ED] cursor-pointer transition-colors"
                >
                  {t('Очистить')}
                </button>
              </div>
              {recentDestinations.map((place, idx) => {
                const distanceLabel = formatPlaceDistance(place);
                return (
                  <div
                    key={`recent-${place.lat}-${place.lng}-${idx}`}
                    className="flex items-center gap-1 rounded-2xl hover:bg-zinc-100 dark:hover:bg-white/7 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPlace(place)}
                      className="flex-1 min-w-0 min-h-[46px] px-2.5 py-2 flex items-start gap-2.5 text-left cursor-pointer"
                    >
                      <Clock className="w-4 h-4 mt-0.5 text-zinc-500 dark:text-[#B0B5BE] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-zinc-900 dark:text-[#F4F2ED] truncate">
                          {place.name}
                        </div>
                        {place.address && (
                          <div className="text-xs text-zinc-500 dark:text-[#B0B5BE] truncate">
                            {place.address}
                          </div>
                        )}
                      </div>
                      {distanceLabel && (
                        <span className="font-mono-tabular text-xs font-semibold text-zinc-500 dark:text-[#B0B5BE] shrink-0 whitespace-nowrap pt-0.5">
                          {distanceLabel}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveRecent(place.lat, place.lng)}
                      aria-label={t('Удалить из истории')}
                      className="w-9 h-9 mr-1 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-[#B0B5BE] dark:hover:text-[#F4F2ED] dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Search Results inside the same card */}
      {showResults && (
        <div className={isUp ? 'pb-2 flex flex-col-reverse' : ''}>
          <div className={`h-px mx-2 bg-zinc-200/80 dark:bg-white/8 ${isUp ? 'mt-1.5' : 'mt-2'}`} />
          <div className={`${isUp ? 'pb-1.5' : 'pt-1.5'} max-h-[40vh] overflow-y-auto car-scroll flex flex-col gap-0.5`}>
            {searchResults.length === 0 ? (
              <div className="px-3 py-3 text-sm text-zinc-500 dark:text-[#B0B5BE] text-center">
                {t('Ничего не найдено')}
              </div>
            ) : (
              searchResults.map((place, idx) => {
                const distanceLabel = formatPlaceDistance(place);
                return (
                  <button
                    key={`${place.lat}-${place.lng}-${idx}`}
                    type="button"
                    onClick={() => onSelectPlace(place)}
                    className="w-full min-h-[48px] px-2.5 py-2 rounded-2xl flex items-start gap-2.5 text-left hover:bg-zinc-100 dark:hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    <MapPinSolid className="w-4 h-4 mt-0.5 text-[var(--accent-color)] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-zinc-900 dark:text-[#F4F2ED] truncate">
                        {place.name}
                      </div>
                      {place.address && (
                        <div className="text-xs text-zinc-500 dark:text-[#B0B5BE] truncate">
                          {place.address}
                        </div>
                      )}
                    </div>
                    {distanceLabel && (
                      <span className="font-mono-tabular text-xs font-semibold text-zinc-500 dark:text-[#B0B5BE] shrink-0 whitespace-nowrap pt-0.5">
                        {distanceLabel}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
