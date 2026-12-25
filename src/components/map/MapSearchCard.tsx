import React, { useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Droplets,
  Loader2,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { FuelSolid, MapPinSolid } from '../icons/SolidIcons';
import { t } from '../../utils/i18n';
import type {
  MapPlaceResult,
  MapShortcutItem,
  RecentDestinationItem,
} from '../../utils/mapRouting';
import { getShortcutDisplayLabel } from './mapViewHelpers';

const POI_VISUALS: Record<
  'fuel' | 'repair' | 'car_wash' | 'parking',
  { circleCls: string; renderIcon: () => React.ReactNode }
> = {
  fuel: {
    circleCls: 'bg-[#FF6A5C]/18 text-[#FF6A5C] group-hover:bg-[#FF6A5C]/26',
    renderIcon: () => <FuelSolid className="w-[22px] h-[22px]" />,
  },
  repair: {
    circleCls: 'bg-[#42E0A0]/16 text-[#42E0A0] group-hover:bg-[#42E0A0]/24',
    renderIcon: () => <Wrench className="w-[21px] h-[21px]" strokeWidth={2.2} />,
  },
  car_wash: {
    circleCls: 'bg-[#38BDF8]/18 text-[#38BDF8] group-hover:bg-[#38BDF8]/26',
    renderIcon: () => <Droplets className="w-[22px] h-[22px]" strokeWidth={2.1} />,
  },
  parking: {
    circleCls: 'bg-[#60A5FA]/20 text-[#60A5FA] group-hover:bg-[#60A5FA]/28',
    renderIcon: () => (
      <span className="text-[22px] font-extrabold leading-none tracking-tight select-none">
        P
      </span>
    ),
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

  return (
    <div
      className={`pointer-events-auto rounded-[24px] bg-[#161A1F]/92 text-[#F4F2ED] backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.48)] transition-[padding,background-color] duration-200 ${
        isExpanded ? 'p-2.5' : 'p-1.5'
      }`}
    >
      {/* Top Search Pill (no weather chip, no mic button) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(searchQuery);
        }}
        className={`relative flex items-center gap-2 rounded-full pl-3.5 pr-1.5 h-11 transition-colors ${
          isExpanded ? 'bg-[#22272F]' : 'bg-transparent'
        }`}
      >
        <Search className="w-[18px] h-[18px] text-[#B0B5BE] shrink-0" strokeWidth={2.2} />
        <input
          ref={inputRef}
          type="text"
          value={searchQuery}
          onFocus={onFocus}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={t('Поиск адреса или места...')}
          aria-label={t('Поиск адреса или места...')}
          className="flex-1 min-w-0 bg-transparent text-sm font-medium text-[#F4F2ED] placeholder:text-[#B0B5BE] outline-none"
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
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#B0B5BE] hover:text-[#F4F2ED] hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="h-5 w-px bg-white/10 shrink-0" />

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
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#B0B5BE] hover:text-[#F4F2ED] hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
        >
          {isExpanded ? (
            <ChevronUp className="w-[18px] h-[18px]" strokeWidth={2.2} />
          ) : (
            <ChevronDown className="w-[18px] h-[18px]" strokeWidth={2.2} />
          )}
        </button>
      </form>

      {/* Quick Category Circles (АЗС, СТО, Мойка, Парковка) + Recent Places */}
      {showQuickSection && (
        <>
          {poiShortcuts.length > 0 && (
            <div className="grid grid-cols-4 gap-2 px-1.5 pt-3.5 pb-3">
              {poiShortcuts.map((item) => {
                const visual =
                  item.kind === 'fuel' ||
                  item.kind === 'repair' ||
                  item.kind === 'car_wash' ||
                  item.kind === 'parking'
                    ? POI_VISUALS[item.kind]
                    : POI_VISUALS.parking;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onShortcutClick(item)}
                    className="group flex flex-col items-center gap-1.5 min-w-0 cursor-pointer outline-none"
                  >
                    <span
                      className={`w-[52px] h-[52px] rounded-full flex items-center justify-center transition-[transform,background-color] duration-150 group-hover:scale-105 group-active:scale-95 ${visual.circleCls}`}
                    >
                      {visual.renderIcon()}
                    </span>
                    <span className="text-xs font-semibold text-[#F4F2ED]/92 leading-tight truncate max-w-full">
                      {getShortcutDisplayLabel(item)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-px mx-2 bg-white/8" />

          {recentDestinations.length === 0 ? (
            <div className="px-3 pt-3 pb-1.5 text-xs font-medium text-[#B0B5BE]">
              {t('Здесь появятся места, куда вы ездите')}
            </div>
          ) : (
            <div className="pt-2 flex flex-col gap-0.5 max-h-[34vh] overflow-y-auto car-scroll">
              <div className="px-2.5 pb-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#B0B5BE]">
                  {t('Недавние поездки')}
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onClearRecent}
                  className="text-[11px] font-semibold text-[#B0B5BE] hover:text-[#F4F2ED] cursor-pointer transition-colors"
                >
                  {t('Очистить')}
                </button>
              </div>
              {recentDestinations.map((place, idx) => (
                <div
                  key={`recent-${place.lat}-${place.lng}-${idx}`}
                  className="flex items-center gap-1 rounded-2xl hover:bg-white/7 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPlace(place)}
                    className="flex-1 min-w-0 min-h-[46px] px-2.5 py-2 flex items-start gap-2.5 text-left cursor-pointer"
                  >
                    <Clock className="w-4 h-4 mt-0.5 text-[#B0B5BE] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[#F4F2ED] truncate">
                        {place.name}
                      </div>
                      {place.address && (
                        <div className="text-xs text-[#B0B5BE] truncate">
                          {place.address}
                        </div>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveRecent(place.lat, place.lng)}
                    aria-label={t('Удалить из истории')}
                    className="w-9 h-9 mr-1 rounded-full flex items-center justify-center text-[#B0B5BE] hover:text-[#F4F2ED] hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Search Results inside the same card */}
      {showResults && (
        <>
          <div className="h-px mx-2 mt-2 bg-white/8" />
          <div className="pt-1.5 max-h-[40vh] overflow-y-auto car-scroll flex flex-col gap-0.5">
            {searchResults.length === 0 ? (
              <div className="px-3 py-3 text-sm text-[#B0B5BE] text-center">
                {t('Ничего не найдено')}
              </div>
            ) : (
              searchResults.map((place, idx) => (
                <button
                  key={`${place.lat}-${place.lng}-${idx}`}
                  type="button"
                  onClick={() => onSelectPlace(place)}
                  className="w-full min-h-[48px] px-2.5 py-2 rounded-2xl flex items-start gap-2.5 text-left hover:bg-white/8 transition-colors cursor-pointer"
                >
                  <MapPinSolid className="w-4 h-4 mt-0.5 text-[var(--accent-color)] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#F4F2ED] truncate">
                      {place.name}
                    </div>
                    {place.address && (
                      <div className="text-xs text-[#B0B5BE] truncate">
                        {place.address}
                      </div>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
