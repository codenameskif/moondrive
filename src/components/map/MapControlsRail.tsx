import React from 'react';
import {
  HardDrive,
  Loader2,
  LocateFixed,
  Minus,
  Plus,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import type { QuickMapAppTarget } from '../../types/launcher';
import { t } from '../../utils/i18n';
import type { MapPreferences } from '../../utils/mapPreferences';
import { CloudRainSolid } from '../icons/SolidIcons';
import { MapCompassBadge } from './MapCompassBadge';
import { NavigatorAppIcon } from './NavigatorAppIcon';

export interface MapControlsRailProps {
  insetRight: number;
  controlBtnCls: string;
  surfaceCls: string;
  mapPrefs: MapPreferences;
  offlineOpen: boolean;
  prefsOpen: boolean;
  isOffline: boolean;
  savedPackCount: number;
  hasActivePmtiles: boolean;
  view3D: boolean;
  locating: boolean;
  followCar: boolean;
  hasGpsFix: boolean;
  mapBearingDeg: number;
  headingDeg: number;
  quickMapApp: QuickMapAppTarget;
  navigatorLabel: string;
  onResetNorth: () => void;
  onToggleWeatherRadar: () => void;
  onToggleOffline: () => void;
  onToggleView3D: () => void;
  onZoom: (delta: 1 | -1) => void;
  onRecenter: () => void;
  onOpenExternal: () => void;
  onTogglePrefs: () => void;
}

export const MapControlsRail = React.memo<MapControlsRailProps>(({
  insetRight,
  controlBtnCls,
  surfaceCls,
  mapPrefs,
  offlineOpen,
  prefsOpen,
  isOffline,
  savedPackCount,
  hasActivePmtiles,
  view3D,
  locating,
  followCar,
  hasGpsFix,
  mapBearingDeg,
  headingDeg,
  quickMapApp,
  navigatorLabel,
  onResetNorth,
  onToggleWeatherRadar,
  onToggleOffline,
  onToggleView3D,
  onZoom,
  onRecenter,
  onOpenExternal,
  onTogglePrefs,
}) => (
  <>
    {/* Top-Right Horizontal Compass, Layer & Offline Strip */}
    <div
      data-gesture-ignore="true"
      style={{ right: 64 + insetRight }}
      className="absolute top-3 z-10 flex items-center gap-2"
    >
      <MapCompassBadge
        mapBearingDeg={mapBearingDeg}
        headingDeg={headingDeg}
        hasGpsFix={hasGpsFix}
        surfaceCls={surfaceCls}
        onResetNorth={onResetNorth}
      />

      <button
        type="button"
        onClick={onToggleWeatherRadar}
        aria-label={t('Радар осадков')}
        title={t('Радар осадков')}
        aria-pressed={mapPrefs.showWeatherRadar}
        className={`${controlBtnCls} ${
          mapPrefs.showWeatherRadar ? 'bg-sky-500 text-white shadow-lg' : surfaceCls
        }`}
      >
        <CloudRainSolid className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={onToggleOffline}
        aria-label={t('Офлайн-пакеты регионов')}
        title={t('Офлайн-пакеты регионов')}
        aria-pressed={offlineOpen}
        className={`${controlBtnCls} relative ${
          offlineOpen
            ? 'bg-[var(--accent-color)] text-white shadow-lg'
            : isOffline
              ? 'bg-amber-500 text-white shadow-lg'
              : surfaceCls
        }`}
      >
        {isOffline ? <WifiOff className="w-4 h-4" /> : <HardDrive className="w-4 h-4" />}
        {!offlineOpen && !isOffline && (savedPackCount > 0 || hasActivePmtiles) && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
        )}
      </button>
    </div>

    {/* Right Control Rail */}
    <div
      data-gesture-ignore="true"
      style={{ right: 12 + insetRight }}
      className="absolute top-3 z-10 flex flex-col gap-2"
    >
      <button
        type="button"
        onClick={onToggleView3D}
        aria-label={t('Переключить 2D/3D')}
        title={view3D ? t('Режим 3D') : t('Режим 2D')}
        aria-pressed={view3D}
        className={`${controlBtnCls} font-mono-tabular text-xs font-extrabold tracking-tight ${
          view3D ? 'bg-[var(--accent-color)] text-white shadow-lg' : surfaceCls
        }`}
      >
        {view3D ? '3D' : '2D'}
      </button>

      <div className={`rounded-2xl overflow-hidden flex flex-col ${surfaceCls}`}>
        <button
          type="button"
          onClick={() => onZoom(1)}
          aria-label={t('Увеличить')}
          title={t('Увеличить')}
          className="w-11 h-11 flex items-center justify-center hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 cursor-pointer active:scale-95"
        >
          <Plus className="w-5 h-5" />
        </button>
        <div className="h-px mx-2.5 bg-zinc-300/60 dark:bg-white/10" />
        <button
          type="button"
          onClick={() => onZoom(-1)}
          aria-label={t('Уменьшить')}
          title={t('Уменьшить')}
          className="w-11 h-11 flex items-center justify-center hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 cursor-pointer active:scale-95"
        >
          <Minus className="w-5 h-5" />
        </button>
      </div>

      <button
        type="button"
        onClick={onRecenter}
        disabled={locating}
        aria-label={t('Моё местоположение')}
        title={t('Моё местоположение')}
        aria-pressed={followCar && hasGpsFix}
        className={`${controlBtnCls} ${
          followCar && hasGpsFix ? 'bg-[var(--accent-color)] text-white shadow-lg' : surfaceCls
        } ${locating ? 'opacity-90' : ''}`}
      >
        {locating ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <LocateFixed className="w-5 h-5" />
        )}
      </button>

      <button
        type="button"
        onClick={onOpenExternal}
        aria-label={t('Открыть в {}', navigatorLabel)}
        title={t('Открыть в {}', navigatorLabel)}
        className={`${controlBtnCls} ${surfaceCls}`}
      >
        <NavigatorAppIcon target={quickMapApp} size="md" />
      </button>

      <button
        type="button"
        onClick={onTogglePrefs}
        aria-label={t('Вид и производительность')}
        title={t('Вид и производительность')}
        aria-pressed={prefsOpen}
        className={`${controlBtnCls} relative ${
          prefsOpen ? 'bg-[var(--accent-color)] text-white shadow-lg' : surfaceCls
        }`}
      >
        <SlidersHorizontal className="w-4 h-4" />
        {!prefsOpen && mapPrefs.perfMode === 'eco' && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
        )}
      </button>
    </div>
  </>
));
