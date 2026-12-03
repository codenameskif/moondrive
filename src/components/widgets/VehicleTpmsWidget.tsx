import React from 'react';
import { ChevronRight, DoorOpen, Lightbulb, Lock, Unlock } from 'lucide-react';
import type { CarTelemetry, DriveMode, TpmsUnit } from '../../types/launcher';
import { CarSchematicSvg } from '../CarSchematicSvg';

interface VehicleTpmsWidgetProps {
  telemetry: CarTelemetry;
  tpmsUnit: TpmsUnit;
  driveMode: DriveMode;
  vehicleName: string;
  onToggleLock: () => void;
  onToggleTrunk: () => void;
  onToggleHeadlights: () => void;
  onCycleDriveMode: () => void;
  onOpenVehicleView: () => void;
}

const DRIVE_MODE_LABELS: Record<DriveMode, string> = {
  eco: 'Эко',
  comfort: 'Комфорт',
  sport: 'Спорт',
  snow: 'Снег',
};

export const VehicleTpmsWidget: React.FC<VehicleTpmsWidgetProps> = ({
  telemetry,
  tpmsUnit,
  driveMode,
  vehicleName,
  onToggleLock,
  onToggleTrunk,
  onToggleHeadlights,
  onCycleDriveMode,
  onOpenVehicleView,
}) => {
  return (
    <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3 flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="font-display text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {vehicleName}
          </h3>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular truncate">
            TPMS в норме · Заряд {telemetry.batterySoc}%
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenVehicleView}
          className="min-h-[34px] px-2.5 rounded-xl text-[11px] font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
        >
          Настройки
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center Car Schematic */}
      <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        <CarSchematicSvg telemetry={telemetry} tpmsUnit={tpmsUnit} compact />
      </div>

      {/* Quick Action Row */}
      <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
        <button
          type="button"
          onClick={onToggleLock}
          className={`min-h-[38px] px-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium car-transition cursor-pointer ${
            telemetry.doorsLocked
              ? 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
              : 'bg-[var(--accent-color)] text-white'
          }`}
        >
          {telemetry.doorsLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          <span className="truncate max-w-full">{telemetry.doorsLocked ? 'Закрыто' : 'Открыто'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTrunk}
          className={`min-h-[38px] px-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium car-transition cursor-pointer ${
            telemetry.trunkOpen
              ? 'bg-[var(--accent-color)] text-white'
              : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
          }`}
        >
          <DoorOpen className="w-3.5 h-3.5" />
          <span className="truncate max-w-full">Багажник</span>
        </button>

        <button
          type="button"
          onClick={onToggleHeadlights}
          className={`min-h-[38px] px-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium car-transition cursor-pointer ${
            telemetry.headlightsOn
              ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
              : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5" />
          <span className="truncate max-w-full">Свет</span>
        </button>

        <button
          type="button"
          onClick={onCycleDriveMode}
          className="min-h-[38px] px-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 car-transition cursor-pointer"
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: 'var(--accent-color)' }}
          />
          <span className="truncate max-w-full">{DRIVE_MODE_LABELS[driveMode]}</span>
        </button>
      </div>
    </section>
  );
};
