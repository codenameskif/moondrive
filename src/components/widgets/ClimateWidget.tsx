import React from 'react';
import { Fan, Flame, Minus, Plus, Snowflake } from 'lucide-react';
import type { CarTelemetry, VehicleSettings } from '../../types/launcher';

interface ClimateWidgetProps {
  vehicleSettings: VehicleSettings;
  telemetry: CarTelemetry;
  onUpdateClimate: (patch: Partial<VehicleSettings>) => void;
  onCycleSeatHeat: (side: 'left' | 'right') => void;
}

export const ClimateWidget: React.FC<ClimateWidgetProps> = ({
  vehicleSettings,
  telemetry,
  onUpdateClimate,
  onCycleSeatHeat,
}) => {
  const adjustTemp = (side: 'climateTempLeft' | 'climateTempRight', delta: number) => {
    const next = Math.min(30, Math.max(16, vehicleSettings[side] + delta));
    onUpdateClimate({ [side]: Math.round(next * 2) / 2 });
  };

  return (
    <section className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-3 flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="font-display text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
            Климат-контроль
          </h3>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono-tabular truncate">
            Салон 21°C · Улица {telemetry.outsideTempC}°C
          </p>
        </div>

        <button
          type="button"
          onClick={() => onUpdateClimate({ acEnabled: !vehicleSettings.acEnabled })}
          className={`min-h-[34px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 car-transition cursor-pointer shrink-0 ${
            vehicleSettings.acEnabled
              ? 'text-white'
              : 'bg-zinc-100 dark:bg-[#333742] text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700'
          }`}
          style={
            vehicleSettings.acEnabled
              ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
              : undefined
          }
        >
          <Snowflake className="w-3.5 h-3.5" />
          A/C
        </button>
      </div>

      {/* Dual Zone Temperature */}
      <div className="grid grid-cols-2 gap-2 flex-1 min-h-0 items-center">
        {[
          { key: 'climateTempLeft' as const, label: 'Водитель', seat: telemetry.seatHeatLeft, side: 'left' as const },
          { key: 'climateTempRight' as const, label: 'Пассажир', seat: telemetry.seatHeatRight, side: 'right' as const },
        ].map((zone) => (
          <div
            key={zone.key}
            className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-2 flex flex-col items-center gap-1.5 min-w-0"
          >
            <div className="flex items-center justify-between w-full px-0.5">
              <span className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">{zone.label}</span>
              <button
                type="button"
                onClick={() => onCycleSeatHeat(zone.side)}
                title="Подогрев сиденья"
                className={`min-w-[26px] min-h-[24px] px-1 rounded-lg inline-flex items-center justify-center gap-0.5 text-[11px] font-mono-tabular cursor-pointer shrink-0 ${
                  (zone.seat ?? 0) > 0
                    ? 'text-[var(--accent-color)] bg-white dark:bg-zinc-700'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                }`}
              >
                <Flame className="w-3 h-3" />
                {(zone.seat ?? 0) > 0 ? zone.seat : ''}
              </button>
            </div>

            <div className="flex items-center justify-between w-full gap-1">
              <button
                type="button"
                onClick={() => adjustTemp(zone.key, -0.5)}
                aria-label={`Уменьшить температуру ${zone.label}`}
                className="min-w-[32px] min-h-[34px] rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 flex items-center justify-center cursor-pointer shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono-tabular text-sm lg:text-base font-bold text-zinc-900 dark:text-zinc-100">
                {vehicleSettings[zone.key].toFixed(1)}°
              </span>
              <button
                type="button"
                onClick={() => adjustTemp(zone.key, 0.5)}
                aria-label={`Увеличить температуру ${zone.label}`}
                className="min-w-[32px] min-h-[34px] rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 flex items-center justify-center cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Fan Speed Bar */}
      <div className="flex items-center gap-2 pt-1 border-t border-zinc-100 dark:border-zinc-700/80 shrink-0">
        <Fan className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
        <div className="grid grid-cols-7 gap-1 flex-1">
          {[1, 2, 3, 4, 5, 6, 7].map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() =>
                onUpdateClimate({ fanSpeed: vehicleSettings.fanSpeed === lvl ? 0 : lvl })
              }
              aria-label={`Скорость вентилятора ${lvl}`}
              className="h-6 rounded-md car-transition cursor-pointer"
              style={{
                backgroundColor:
                  lvl <= vehicleSettings.fanSpeed ? 'var(--accent-color)' : undefined,
              }}
            >
              <span
                className={`block w-full h-full rounded-md ${
                  lvl <= vehicleSettings.fanSpeed
                    ? 'opacity-100'
                    : 'bg-zinc-100 dark:bg-zinc-700'
                }`}
              />
            </button>
          ))}
        </div>
        <span className="font-mono-tabular text-xs font-medium text-zinc-600 dark:text-zinc-300 w-7 text-right">
          {vehicleSettings.fanSpeed}/7
        </span>
      </div>
    </section>
  );
};
