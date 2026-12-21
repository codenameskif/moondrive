import React, { useMemo } from 'react';
import type { WeatherData } from '../../hooks/useWeather';
import { useLang } from '../../utils/i18n';
import type {
  CarTelemetry,
  DistanceUnitMode,
  FirstAidSettings,
  LanguageCode,
  MaintenanceSettings,
  SpeedUnitMode,
} from '../../types/launcher';
import {
  type MaintenanceUrgencyLevel,
  type NearestMaintenanceItem,
  computeNearestMaintenanceItem,
} from '../../utils/maintenance';
import type { MaintenanceModalTarget } from '../modals/NearestMaintenanceModal';

interface NearestMaintenanceWidgetProps {
  now: Date;
  telemetry: CarTelemetry;
  maintenanceSettings?: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  weather: WeatherData | null;
  distanceUnit?: DistanceUnitMode;
  speedUnit?: SpeedUnitMode;
  language?: LanguageCode;
  onOpenMaintenance?: () => void;
  onOpenTarget?: (target: MaintenanceModalTarget) => void;
}

function toModalTarget(item: NearestMaintenanceItem): MaintenanceModalTarget {
  if (item.kind === 'tire-winter' || item.kind === 'tire-summer') {
    return { kind: 'tires' };
  }
  if (item.kind === 'oil') return { kind: 'oil' };
  if (item.kind === 'service') return { kind: 'service' };
  if (item.kind === 'kit') return { kind: 'kit' };
  return { kind: 'custom', customItemId: item.customItemId ?? '' };
}

function barColorClass(level: MaintenanceUrgencyLevel): string {
  switch (level) {
    case 'crit':
      return 'bg-red-500/70';
    case 'warn':
    case 'info':
      return 'bg-amber-500/75';
    default:
      return 'bg-zinc-900/35 dark:bg-white/40';
  }
}

export const NearestMaintenanceWidget = React.memo<NearestMaintenanceWidgetProps>(({
  now,
  telemetry,
  maintenanceSettings,
  firstAidSettings,
  weather,
  distanceUnit,
  speedUnit,
  language,
  onOpenMaintenance,
  onOpenTarget,
}) => {
  const activeLang = useLang();
  const item = useMemo(
    () =>
      computeNearestMaintenanceItem({
        now,
        telemetry,
        maintenanceSettings,
        firstAidSettings,
        weather,
        distanceUnit,
        speedUnit,
        language,
      }),
    [now, telemetry, maintenanceSettings, firstAidSettings, weather, distanceUnit, speedUnit, language, activeLang],
  );

  if (!item) return null;

  const isWarn = item.level === 'warn' || item.level === 'info';
  const isCrit = item.level === 'crit';

  return (
    <button
      type="button"
      onClick={() => {
        if (onOpenTarget) {
          onOpenTarget(toModalTarget(item));
        } else {
          onOpenMaintenance?.();
        }
      }}
      aria-label={`${item.title}: ${item.detail}`}
      className="group inline-flex items-center gap-3 max-w-full sm:max-w-xs py-1 pl-2 text-right cursor-pointer select-none focus:outline-none car-transition opacity-90 hover:opacity-100"
    >
      <div className="min-w-0 flex-1">
        <div
          className={`text-sm sm:text-[15px] font-semibold leading-snug truncate ${
            isCrit || isWarn
              ? 'text-zinc-900/90 dark:text-white/90'
              : 'text-zinc-900/75 dark:text-white/75'
          }`}
        >
          {item.title}
        </div>
        <div
          className={`text-xs font-mono-tabular leading-snug truncate mt-0.5 ${
            isCrit
              ? 'text-red-600/85 dark:text-red-400/85 font-medium'
              : isWarn
                ? 'text-amber-600/85 dark:text-amber-400/85 font-medium'
                : 'text-zinc-700/70 dark:text-white/55'
          }`}
        >
          {item.detail}
        </div>
      </div>

      {/* Right vertical translucent status bar */}
      <span
        className={`w-[3px] self-stretch min-h-[36px] rounded-full shrink-0 transition-colors duration-300 ${barColorClass(item.level)}`}
      />
    </button>
  );
});
