import React from 'react';
import {
  HardDrive,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  WifiOff,
} from 'lucide-react';
import type { QuickMapAppTarget } from '../../types/launcher';
import { t } from '../../utils/i18n';
import { MapCompassBadge } from './MapCompassBadge';

export interface MapControlsRailProps {
  insetRight: number;
  controlBtnCls?: string;
  surfaceCls: string;
  offlineOpen: boolean;
  isOffline: boolean;
  savedPackCount: number;
  hasActivePmtiles: boolean;
  view3D: boolean;
  locating: boolean;
  followCar: boolean;
  hasGpsFix: boolean;
  mapBearingDeg: number;
  headingDeg: number;
  quickMapApp?: QuickMapAppTarget;
  navigatorLabel: string;
  onResetNorth: () => void;
  onToggleOffline: () => void;
  onToggleView3D: () => void;
  onZoom: (delta: 1 | -1) => void;
  onRecenter: () => void;
  onOpenExternal: () => void;
}

const PILL_BTN_BASE =
  'relative w-10 h-10 rounded-full flex items-center justify-center car-transition cursor-pointer active:scale-95 shrink-0';

const PILL_BTN_IDLE =
  'bg-zinc-100 text-zinc-900 hover:bg-zinc-200/80 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/16';

export const MapControlsRail = React.memo<MapControlsRailProps>(({
  insetRight,
  surfaceCls,
  offlineOpen,
  isOffline,
  savedPackCount,
  hasActivePmtiles,
  view3D,
  locating,
  followCar,
  hasGpsFix,
  mapBearingDeg,
  headingDeg,
  navigatorLabel,
  onResetNorth,
  onToggleOffline,
  onToggleView3D,
  onZoom,
  onRecenter,
  onOpenExternal,
}) => (
  <div
    data-gesture-ignore="true"
    style={{ right: 12 + insetRight }}
    className="absolute top-3 z-10 flex flex-col items-center gap-2.5"
  >
    {/* Standalone Circular Compass */}
    <MapCompassBadge
      mapBearingDeg={mapBearingDeg}
      headingDeg={headingDeg}
      hasGpsFix={hasGpsFix}
      surfaceCls={surfaceCls}
      onResetNorth={onResetNorth}
    />

    {/* Grouped Vertical Pill with Circular Action Buttons */}
    <div className={`w-[52px] rounded-full p-1.5 flex flex-col items-center gap-1.5 ${surfaceCls}`}>
      <button
        type="button"
        onClick={onToggleView3D}
        aria-label={t('Переключить 2D/3D')}
        title={view3D ? t('Режим 3D') : t('Режим 2D')}
        aria-pressed={view3D}
        className={`${PILL_BTN_BASE} font-mono-tabular text-[11px] font-extrabold tracking-tight ${
          view3D ? 'bg-[var(--accent-color)] text-white shadow-sm' : PILL_BTN_IDLE
        }`}
      >
        {view3D ? '3D' : '2D'}
      </button>

      <button
        type="button"
        onClick={onToggleOffline}
        aria-label={t('Офлайн-пакеты регионов')}
        title={t('Офлайн-пакеты регионов')}
        aria-pressed={offlineOpen}
        className={`${PILL_BTN_BASE} ${
          offlineOpen
            ? 'bg-[var(--accent-color)] text-white shadow-sm'
            : isOffline
              ? 'bg-amber-500 text-white shadow-sm'
              : PILL_BTN_IDLE
        }`}
      >
        {isOffline ? <WifiOff className="w-[18px] h-[18px]" /> : <HardDrive className="w-[18px] h-[18px]" />}
        {!offlineOpen && !isOffline && (savedPackCount > 0 || hasActivePmtiles) && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-500" />
        )}
      </button>

      <button
        type="button"
        onClick={onRecenter}
        disabled={locating}
        aria-label={t('Моё местоположение')}
        title={t('Моё местоположение')}
        aria-pressed={followCar && hasGpsFix}
        className={`${PILL_BTN_BASE} ${
          followCar && hasGpsFix ? 'bg-[var(--accent-color)] text-white shadow-sm' : PILL_BTN_IDLE
        } ${locating ? 'opacity-90' : ''}`}
      >
        {locating ? (
          <Loader2 className="w-[18px] h-[18px] animate-spin" />
        ) : (
          <LocateFixed className="w-[18px] h-[18px]" />
        )}
      </button>

      <button
        type="button"
        onClick={onOpenExternal}
        aria-label={t('Открыть в {}', navigatorLabel)}
        title={t('Открыть в {}', navigatorLabel)}
        className={`${PILL_BTN_BASE} ${PILL_BTN_IDLE}`}
      >
        <MapPin className="w-[18px] h-[18px]" />
      </button>
    </div>

    {/* Grouped Vertical Zoom Pill */}
    <div className={`w-[52px] rounded-full overflow-hidden flex flex-col items-center ${surfaceCls}`}>
      <button
        type="button"
        onClick={() => onZoom(1)}
        aria-label={t('Увеличить')}
        title={t('Увеличить')}
        className="w-full h-[46px] flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/12 cursor-pointer active:scale-95"
      >
        <Plus className="w-5 h-5" strokeWidth={2.2} />
      </button>
      <div className="h-px w-6 bg-zinc-200 dark:bg-white/12" />
      <button
        type="button"
        onClick={() => onZoom(-1)}
        aria-label={t('Уменьшить')}
        title={t('Уменьшить')}
        className="w-full h-[46px] flex items-center justify-center text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/12 cursor-pointer active:scale-95"
      >
        <Minus className="w-5 h-5" strokeWidth={2.2} />
      </button>
    </div>
  </div>
));
