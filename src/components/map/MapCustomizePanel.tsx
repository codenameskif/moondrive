import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { t } from '../../utils/i18n';
import type {
  MapMarkerOffset,
  MapMarkerSize,
  MapMarkerStyle,
  MapPerfMode,
  MapPreferences,
} from '../../utils/mapPreferences';
import { ToggleTrack } from '../ToggleSwitch';

export interface MapCustomizePanelProps {
  insetLeft: number;
  insetRight: number;
  surfaceCls: string;
  mapPrefs: MapPreferences;
  onUpdateMapPrefs: (patch: Partial<MapPreferences>) => void;
  onResetMapPrefs: () => void;
  onClose: () => void;
}

export const MapCustomizePanel = React.memo<MapCustomizePanelProps>(({
  insetLeft,
  insetRight,
  surfaceCls,
  mapPrefs,
  onUpdateMapPrefs,
  onResetMapPrefs,
  onClose,
}) => (
  <div
    data-gesture-ignore="true"
    role="dialog"
    aria-label={t('Вид и производительность')}
    style={{
      right: 68 + insetRight,
      maxWidth: `calc(100% - ${84 + insetLeft + insetRight}px)`,
    }}
    className={`dark absolute top-[68px] z-20 w-[316px] max-h-[calc(100%-144px)] overflow-y-auto car-scroll rounded-2xl p-3.5 flex flex-col gap-3.5 ${surfaceCls}`}
  >
    <div className="shrink-0 flex items-center justify-between gap-2">
      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
        {t('Вид и производительность')}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('Закрыть')}
        className="w-8 h-8 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>

    {/* Performance Section */}
    <div className="shrink-0 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
          {t('Производительность')}
        </span>
        {mapPrefs.perfMode === 'eco' && (
          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            {t('Эконом-режим')}
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8">
        {(
          [
            ['auto', t('Авто')],
            ['eco', t('Эконом')],
            ['max', t('Макс')],
          ] as Array<[MapPerfMode, string]>
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => onUpdateMapPrefs({ perfMode: mode })}
            aria-pressed={mapPrefs.perfMode === mode}
            className={`h-9 rounded-lg text-xs font-semibold car-transition cursor-pointer ${
              mapPrefs.perfMode === mode
                ? 'bg-[var(--accent-color)] text-white shadow-sm'
                : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-col rounded-xl bg-zinc-200/60 dark:bg-white/8 divide-y divide-zinc-300/60 dark:divide-white/10 overflow-hidden">
        <button
          type="button"
          role="switch"
          disabled={mapPrefs.perfMode === 'eco'}
          onClick={() => onUpdateMapPrefs({ show3dBuildings: !mapPrefs.show3dBuildings })}
          aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.show3dBuildings}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <span>{t('3D-здания')}</span>
          <ToggleTrack
            checked={mapPrefs.perfMode !== 'eco' && mapPrefs.show3dBuildings}
            size="sm"
            disabled={mapPrefs.perfMode === 'eco'}
          />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ showHouseNumbers: !mapPrefs.showHouseNumbers })}
          aria-checked={mapPrefs.showHouseNumbers}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Номера домов')}</span>
          <ToggleTrack checked={mapPrefs.showHouseNumbers} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          disabled={mapPrefs.perfMode === 'eco'}
          onClick={() => onUpdateMapPrefs({ smoothAnimations: !mapPrefs.smoothAnimations })}
          aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.smoothAnimations}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <span>{t('Анимации')}</span>
          <ToggleTrack
            checked={mapPrefs.perfMode !== 'eco' && mapPrefs.smoothAnimations}
            size="sm"
            disabled={mapPrefs.perfMode === 'eco'}
          />
        </button>
      </div>
    </div>

    <div className="shrink-0 h-px bg-zinc-300/60 dark:bg-white/10" />

    {/* Vehicle Marker Section */}
    <div className="shrink-0 flex flex-col gap-2.5">
      <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
        {t('Маркер авто')}
      </span>

      {/* Style */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8">
        {(
          [
            ['prism', t('Призма')],
            ['arrow', t('Стрелка')],
            ['car', t('Авто')],
            ['dot', t('Точка')],
          ] as Array<[MapMarkerStyle, string]>
        ).map(([style, label]) => (
          <button
            key={style}
            type="button"
            onClick={() => onUpdateMapPrefs({ markerStyle: style })}
            aria-pressed={mapPrefs.markerStyle === style}
            className={`h-9 rounded-lg text-[11px] font-semibold car-transition cursor-pointer ${
              mapPrefs.markerStyle === style
                ? 'bg-[var(--accent-color)] text-white shadow-sm'
                : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Size */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-600 dark:text-zinc-300">{t('Размер')}</span>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8 w-36">
          {(
            [
              ['sm', 'S'],
              ['md', 'M'],
              ['lg', 'L'],
            ] as Array<[MapMarkerSize, string]>
          ).map(([sz, label]) => (
            <button
              key={sz}
              type="button"
              onClick={() => onUpdateMapPrefs({ markerSize: sz })}
              aria-pressed={mapPrefs.markerSize === sz}
              className={`h-8 rounded-lg text-xs font-bold car-transition cursor-pointer ${
                mapPrefs.markerSize === sz
                  ? 'bg-[var(--accent-color)] text-white shadow-sm'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Offset */}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-zinc-600 dark:text-zinc-300">
          {t('Позиция маркера')}
        </span>
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8">
          {(
            [
              ['center', t('Центр')],
              ['bottom', t('Ниже')],
              ['left', t('Левее')],
              ['right', t('Правее')],
            ] as Array<[MapMarkerOffset, string]>
          ).map(([off, label]) => (
            <button
              key={off}
              type="button"
              onClick={() => onUpdateMapPrefs({ markerOffset: off })}
              aria-pressed={mapPrefs.markerOffset === off}
              className={`h-9 rounded-lg text-[11px] font-semibold car-transition cursor-pointer ${
                mapPrefs.markerOffset === off
                  ? 'bg-[var(--accent-color)] text-white shadow-sm'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Effects toggles */}
      <div className="flex flex-col rounded-xl bg-zinc-200/60 dark:bg-white/8 divide-y divide-zinc-300/60 dark:divide-white/10 overflow-hidden">
        <button
          type="button"
          role="switch"
          disabled={mapPrefs.perfMode === 'eco'}
          onClick={() => onUpdateMapPrefs({ markerGlow: !mapPrefs.markerGlow })}
          aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.markerGlow}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <span>{t('Свечение')}</span>
          <ToggleTrack
            checked={mapPrefs.perfMode !== 'eco' && mapPrefs.markerGlow}
            size="sm"
            disabled={mapPrefs.perfMode === 'eco'}
          />
        </button>
        <button
          type="button"
          role="switch"
          disabled={mapPrefs.perfMode === 'eco'}
          onClick={() => onUpdateMapPrefs({ headlightBeam: !mapPrefs.headlightBeam })}
          aria-checked={mapPrefs.perfMode !== 'eco' && mapPrefs.headlightBeam}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <span>{t('Луч фар')}</span>
          <ToggleTrack
            checked={mapPrefs.perfMode !== 'eco' && mapPrefs.headlightBeam}
            size="sm"
            disabled={mapPrefs.perfMode === 'eco'}
          />
        </button>
        <button
          type="button"
          role="switch"
          disabled={mapPrefs.perfMode === 'eco' || !mapPrefs.headlightBeam}
          onClick={() =>
            onUpdateMapPrefs({ headlightBeamNightOnly: !mapPrefs.headlightBeamNightOnly })
          }
          aria-checked={
            mapPrefs.perfMode !== 'eco' &&
            mapPrefs.headlightBeam &&
            mapPrefs.headlightBeamNightOnly
          }
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <span>{t('Луч фар только ночью')}</span>
          <ToggleTrack
            checked={
              mapPrefs.perfMode !== 'eco' &&
              mapPrefs.headlightBeam &&
              mapPrefs.headlightBeamNightOnly
            }
            size="sm"
            disabled={mapPrefs.perfMode === 'eco' || !mapPrefs.headlightBeam}
          />
        </button>
      </div>
    </div>

    <div className="shrink-0 h-px bg-zinc-300/60 dark:bg-white/10" />

    {/* Navigation & Safety Layers Section */}
    <div className="shrink-0 flex flex-col gap-2">
      <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
        {t('Навигация и безопасность')}
      </span>
      <div className="flex flex-col rounded-xl bg-zinc-200/60 dark:bg-white/8 divide-y divide-zinc-300/60 dark:divide-white/10 overflow-hidden">
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ showHazards: !mapPrefs.showHazards })}
          aria-checked={mapPrefs.showHazards}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Камеры и переезды')}</span>
          <ToggleTrack checked={mapPrefs.showHazards} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ showSharpBends: !mapPrefs.showSharpBends })}
          aria-checked={mapPrefs.showSharpBends}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Опасные повороты')}</span>
          <ToggleTrack checked={mapPrefs.showSharpBends} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ autoReroute: !mapPrefs.autoReroute })}
          aria-checked={mapPrefs.autoReroute}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Автоперестроение')}</span>
          <ToggleTrack checked={mapPrefs.autoReroute} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ autoZoom: !mapPrefs.autoZoom })}
          aria-checked={mapPrefs.autoZoom}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Авто-зум по скорости')}</span>
          <ToggleTrack checked={mapPrefs.autoZoom} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ flattenAtTurns: !mapPrefs.flattenAtTurns })}
          aria-checked={mapPrefs.flattenAtTurns}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('2D перед манёвром')}</span>
          <ToggleTrack checked={mapPrefs.flattenAtTurns} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ showWeatherRadar: !mapPrefs.showWeatherRadar })}
          aria-checked={mapPrefs.showWeatherRadar}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Радар осадков')}</span>
          <ToggleTrack checked={mapPrefs.showWeatherRadar} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ showWeatherAlerts: !mapPrefs.showWeatherAlerts })}
          aria-checked={mapPrefs.showWeatherAlerts}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Погодные подсказки')}</span>
          <ToggleTrack checked={mapPrefs.showWeatherAlerts} size="sm" />
        </button>
        <button
          type="button"
          role="switch"
          onClick={() => onUpdateMapPrefs({ soundAlerts: !mapPrefs.soundAlerts })}
          aria-checked={mapPrefs.soundAlerts}
          className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-white/50 dark:hover:bg-white/6 car-transition cursor-pointer"
        >
          <span>{t('Звук знаков и лимитов')}</span>
          <ToggleTrack checked={mapPrefs.soundAlerts} size="sm" />
        </button>
      </div>
    </div>

    <button
      type="button"
      onClick={onResetMapPrefs}
      className="shrink-0 w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs font-bold text-zinc-800 dark:text-zinc-100 bg-zinc-200/75 dark:bg-white/10 ring-1 ring-inset ring-zinc-300/70 dark:ring-white/12 hover:bg-zinc-300/75 dark:hover:bg-white/16 active:scale-[0.98] car-transition cursor-pointer"
    >
      <RotateCcw className="w-4 h-4 shrink-0" />
      <span>{t('Сбросить вид карты')}</span>
    </button>
  </div>
));
