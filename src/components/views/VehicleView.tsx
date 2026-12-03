import React from 'react';
import {
  DoorOpen,
  Fan,
  Flame,
  Gauge,
  Lightbulb,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Snowflake,
  Unlock,
  Wind,
} from 'lucide-react';
import type {
  CarTelemetry,
  DriveMode,
  RegenLevel,
  VehicleSettings,
} from '../../types/launcher';
import { CarSchematicSvg } from '../CarSchematicSvg';

interface VehicleViewProps {
  vehicleName: string;
  telemetry: CarTelemetry;
  vehicleSettings: VehicleSettings;
  onUpdateVehicleSettings: (patch: Partial<VehicleSettings>) => void;
  onToggleLock: () => void;
  onToggleTrunk: () => void;
  onToggleHeadlights: () => void;
  onCycleSeatHeat: (side: 'left' | 'right') => void;
  onToggleRecirculation: () => void;
  onToggleDefrost: () => void;
  onCalibrateTpms: () => void;
}

export const VehicleView: React.FC<VehicleViewProps> = ({
  vehicleName,
  telemetry,
  vehicleSettings,
  onUpdateVehicleSettings,
  onToggleLock,
  onToggleTrunk,
  onToggleHeadlights,
  onCycleSeatHeat,
  onToggleRecirculation,
  onToggleDefrost,
  onCalibrateTpms,
}) => {
  const adjustTemp = (key: 'climateTempLeft' | 'climateTempRight', delta: number) => {
    const next = Math.min(30, Math.max(16, vehicleSettings[key] + delta));
    onUpdateVehicleSettings({ [key]: Math.round(next * 2) / 2 });
  };

  return (
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.25fr] gap-4 h-full">
        {/* Left: Car Schematic, Doors, Trunk & TPMS */}
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {vehicleName}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                Пробег {telemetry.odometerKm.toLocaleString('ru-RU')} км · АКБ {telemetry.voltage12v.toFixed(1)} В
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl">
              {(['bar', 'psi'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => onUpdateVehicleSettings({ tpmsUnit: unit })}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono-tabular uppercase cursor-pointer ${
                    vehicleSettings.tpmsUnit === unit
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center py-2">
            <CarSchematicSvg telemetry={telemetry} tpmsUnit={vehicleSettings.tpmsUnit} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
            <button
              type="button"
              onClick={onToggleLock}
              className={`min-h-[48px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer ${
                telemetry.doorsLocked
                  ? 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
                  : 'text-white'
              }`}
              style={
                !telemetry.doorsLocked
                  ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                  : undefined
              }
            >
              {telemetry.doorsLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              {telemetry.doorsLocked ? 'Закрыты' : 'Открыты'}
            </button>

            <button
              type="button"
              onClick={onToggleTrunk}
              className={`min-h-[48px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer ${
                telemetry.trunkOpen
                  ? 'text-white'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
              }`}
              style={
                telemetry.trunkOpen
                  ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                  : undefined
              }
            >
              <DoorOpen className="w-4 h-4" />
              Багажник
            </button>

            <button
              type="button"
              onClick={onToggleHeadlights}
              className={`min-h-[48px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer ${
                telemetry.headlightsOn
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
              }`}
            >
              <Lightbulb className="w-4 h-4" />
              Фары
            </button>

            <button
              type="button"
              onClick={onCalibrateTpms}
              className="min-h-[48px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Сброс TPMS
            </button>
          </div>
        </section>

        {/* Right: Drive Dynamics & Full Dual Climate */}
        <div className="flex flex-col gap-4">
          {/* Drive Mode & Chassis */}
          <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Gauge className="w-4 h-4 text-[var(--accent-color)]" />
                Динамика и ассистенты
              </h3>
              <span className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                CAN-Bus активен
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Режим движения</div>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: 'eco', label: 'Эко' },
                    { id: 'comfort', label: 'Комфорт' },
                    { id: 'sport', label: 'Спорт' },
                    { id: 'snow', label: 'Снег' },
                  ] as { id: DriveMode; label: string }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onUpdateVehicleSettings({ driveMode: mode.id })}
                    className={`min-h-[44px] rounded-xl text-xs font-semibold car-transition cursor-pointer border ${
                      vehicleSettings.driveMode === mode.id
                        ? 'border-transparent text-white'
                        : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                    }`}
                    style={
                      vehicleSettings.driveMode === mode.id
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-2">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Рекуперация</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'low', label: 'Слабая' },
                      { id: 'standard', label: 'Средн.' },
                      { id: 'high', label: 'Макс.' },
                    ] as { id: RegenLevel; label: string }[]
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onUpdateVehicleSettings({ regenLevel: r.id })}
                      className={`min-h-[40px] rounded-xl text-xs font-medium cursor-pointer border ${
                        vehicleSettings.regenLevel === r.id
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateVehicleSettings({ autoHold: !vehicleSettings.autoHold })}
                  className={`flex-1 min-h-[44px] px-3 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border cursor-pointer ${
                    vehicleSettings.autoHold
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  Auto Hold
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateVehicleSettings({ autoHeadlights: !vehicleSettings.autoHeadlights })
                  }
                  className={`flex-1 min-h-[44px] px-3 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border cursor-pointer ${
                    vehicleSettings.autoHeadlights
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <Lightbulb className="w-4 h-4" />
                  Авто свет
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <span className="text-xs text-zinc-600 dark:text-zinc-400 shrink-0">
                Контурная подсветка салона
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={vehicleSettings.ambientLightLevel}
                onChange={(e) =>
                  onUpdateVehicleSettings({ ambientLightLevel: Number(e.target.value) })
                }
                aria-label="Подсветка салона"
                className="flex-1 accent-[var(--accent-color)] cursor-pointer"
              />
              <span className="font-mono-tabular text-xs font-semibold w-10 text-right">
                {vehicleSettings.ambientLightLevel}%
              </span>
            </div>
          </section>

          {/* Climate Control Full */}
          <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4 flex-1 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Климат салона
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateVehicleSettings({ acEnabled: !vehicleSettings.acEnabled })}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    vehicleSettings.acEnabled
                      ? 'text-white'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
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

                <button
                  type="button"
                  onClick={onToggleRecirculation}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium cursor-pointer ${
                    telemetry.recirculation
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Рецирк.
                </button>

                <button
                  type="button"
                  onClick={onToggleDefrost}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                    telemetry.defrostFront
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  <Wind className="w-3.5 h-3.5" />
                  Обдув стекла
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { key: 'climateTempLeft' as const, label: 'Водитель', seat: telemetry.seatHeatLeft, side: 'left' as const },
                { key: 'climateTempRight' as const, label: 'Пассажир', seat: telemetry.seatHeatRight, side: 'right' as const },
              ].map((z) => (
                <div
                  key={z.key}
                  className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-3 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">{z.label}</span>
                    <button
                      type="button"
                      onClick={() => onCycleSeatHeat(z.side)}
                      className={`min-h-[30px] px-2 rounded-lg text-xs font-mono-tabular inline-flex items-center gap-1 cursor-pointer ${
                        z.seat > 0
                          ? 'text-[var(--accent-color)] bg-white dark:bg-zinc-800'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      {z.seat === 0 ? 'Выкл' : `Ур. ${z.seat}`}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => adjustTemp(z.key, -0.5)}
                      aria-label={`Холоднее ${z.label}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-mono-tabular text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                      {vehicleSettings[z.key].toFixed(1)}°
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustTemp(z.key, 0.5)}
                      aria-label={`Теплее ${z.label}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3 pt-1">
              <Fan className="w-4 h-4 text-zinc-500 shrink-0" />
              <div className="grid grid-cols-7 gap-1.5 flex-1">
                {[1, 2, 3, 4, 5, 6, 7].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() =>
                      onUpdateVehicleSettings({
                        fanSpeed: vehicleSettings.fanSpeed === lvl ? 0 : lvl,
                      })
                    }
                    className={`h-9 rounded-lg font-mono-tabular text-xs font-semibold cursor-pointer ${
                      lvl <= vehicleSettings.fanSpeed
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400'
                    }`}
                    style={
                      lvl <= vehicleSettings.fanSpeed
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
