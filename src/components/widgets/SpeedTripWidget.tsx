import React from 'react';
import { Gauge, RotateCcw } from 'lucide-react';
import type { CanBusStatus, CarTelemetry, GpsReading, WidgetSize } from '../../types/launcher';
import { WidgetSizeButton } from './WidgetSizeButton';

interface SpeedTripWidgetProps {
  size: WidgetSize;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  gps: GpsReading;
  onOpenVehicleCan: () => void;
  onOpenSpeedScreen?: () => void;
  onResetTrip: () => void;
  onCycleSize: () => void;
}

export const SpeedTripWidget: React.FC<SpeedTripWidgetProps> = ({
  size,
  telemetry,
  canStatus,
  gps,
  onOpenVehicleCan,
  onOpenSpeedScreen,
  onResetTrip,
  onCycleSize,
}) => {
  const speedValue = telemetry.speedKmh ?? gps.speedKmh;
  const speedSourceLabel =
    telemetry.speedKmh !== null ? 'OBD / CAN' : gps.speedKmh !== null ? 'GPS' : 'Нет связи';

  return (
    <section
      className={`bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl flex flex-col justify-between gap-2 h-full min-h-0 overflow-hidden ${
        size === 'full' ? 'p-4 sm:p-6' : 'p-3'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Gauge className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
          <h3
            className={`font-display font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
              size === 'full' ? 'text-xl' : 'text-sm sm:text-base'
            }`}
          >
            {size === 'compact' ? 'Скорость' : size === 'full' ? 'Бортовой компьютер и поездка' : 'Поездка'}
          </h3>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
          {size !== 'compact' && (
            <>
              <button
                type="button"
                onClick={onOpenVehicleCan}
                className={`min-h-[30px] px-2 rounded-xl text-[11px] font-medium car-transition cursor-pointer whitespace-nowrap ${
                  canStatus.connected
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800'
                }`}
              >
                {canStatus.connected ? speedSourceLabel : 'Подкл. OBD'}
              </button>
              <button
                type="button"
                onClick={onResetTrip}
                title="Сбросить счетчик поездки"
                aria-label="Сбросить счетчик поездки"
                className="min-w-[30px] min-h-[30px] rounded-xl flex items-center justify-center bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* COMPACT (1/6): Big Speed + Gear + 2 key trip metrics */}
      {size === 'compact' && (
        <>
          <div className="flex items-baseline justify-between gap-2 my-auto">
            <button
              type="button"
              onClick={onOpenSpeedScreen}
              title="Открыть экран скорости"
              className="flex items-baseline gap-1.5 text-left rounded-xl px-1 -mx-1 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 car-transition cursor-pointer"
            >
              <span className="font-mono-tabular text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                {speedValue !== null ? speedValue : '—'}
              </span>
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">км/ч</span>
            </button>

            <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 font-mono-tabular text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              {telemetry.gear ?? '—'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
            <div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Дистанция</div>
              <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.tripKm !== null ? `${telemetry.tripKm.toFixed(1)} км` : '—'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                {telemetry.rpm !== null ? 'Обороты' : 'Заряд / 12V'}
              </div>
              <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.rpm !== null
                  ? `${telemetry.rpm} rpm`
                  : telemetry.batterySoc !== null
                    ? `${telemetry.batterySoc}%`
                    : telemetry.voltage12v !== null
                      ? `${telemetry.voltage12v.toFixed(1)} В`
                      : '—'}
              </div>
            </div>
          </div>
        </>
      )}

      {/* COLUMN (1/3): Huge speed + RPM/SOC, Odometer, 12V + 3-col trip summary */}
      {size === 'column' && (
        <>
          <div className="flex-1 min-h-0 flex flex-col justify-center gap-3">
            <button
              type="button"
              onClick={onOpenSpeedScreen}
              title="Открыть экран скорости"
              className="text-center py-1 rounded-xl hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 car-transition cursor-pointer"
            >
              <div className="font-mono-tabular text-6xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                {speedValue !== null ? speedValue : '—'}
              </div>
              <div className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mt-1">
                км/ч · Селектор {telemetry.gear ?? '—'} · {speedSourceLabel}
              </div>
            </button>

            <div className="space-y-1.5">
              <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-2.5 flex items-center justify-between text-xs">
                <span className="text-zinc-500 dark:text-zinc-400">Обороты / SOC</span>
                <span className="font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100">
                  {telemetry.rpm !== null
                    ? `${telemetry.rpm} RPM`
                    : telemetry.batterySoc !== null
                      ? `${telemetry.batterySoc}% SOC`
                      : '—'}
                </span>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-2.5 flex items-center justify-between text-xs">
                <span className="text-zinc-500 dark:text-zinc-400">Одометр OBD/CAN</span>
                <span className="font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100">
                  {telemetry.odometerKm !== null ? `${telemetry.odometerKm.toLocaleString('ru-RU')} км` : '—'}
                </span>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-2.5 flex items-center justify-between text-xs">
                <span className="text-zinc-500 dark:text-zinc-400">Бортсеть 12V</span>
                <span className="font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100">
                  {telemetry.voltage12v !== null ? `${telemetry.voltage12v.toFixed(1)} В` : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
            <div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Дистанция</div>
              <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.tripKm !== null ? `${telemetry.tripKm.toFixed(1)} км` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Средняя</div>
              <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.avgSpeedKmh !== null ? `${telemetry.avgSpeedKmh} км/ч` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">В пути</div>
              <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.driveMinutes !== null ? `${telemetry.driveMinutes} мин` : '—'}
              </div>
            </div>
          </div>
        </>
      )}

      {/* FULL (6/6): Maximum trip & OBD/CAN telemetry */}
      {size === 'full' && (
        <>
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[0.85fr_1.35fr] gap-6 items-center">
            <button
              type="button"
              onClick={onOpenSpeedScreen}
              title="Открыть экран скорости"
              className="flex flex-col items-center justify-center text-center rounded-2xl py-3 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 car-transition cursor-pointer"
            >
              <div className="font-mono-tabular text-7xl sm:text-8xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                {speedValue !== null ? speedValue : '—'}
              </div>
              <div className="text-sm font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mt-1">
                км/ч · Передача {telemetry.gear ?? '—'} · {speedSourceLabel}
              </div>
            </button>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Обороты (RPM)</div>
                <div className="font-mono-tabular text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                  {telemetry.rpm !== null ? `${telemetry.rpm}` : '—'}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">об/мин</div>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Заряд (SOC)</div>
                <div className="font-mono-tabular text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                  {telemetry.batterySoc !== null ? `${telemetry.batterySoc}%` : '—'}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Тяговая АКБ</div>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Одометр</div>
                <div className="font-mono-tabular text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                  {telemetry.odometerKm !== null ? telemetry.odometerKm.toLocaleString('ru-RU') : '—'}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Пробег, км</div>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Бортсеть 12V</div>
                <div className="font-mono-tabular text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                  {telemetry.voltage12v !== null ? `${telemetry.voltage12v.toFixed(1)} В` : '—'}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Напряжение</div>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">ОЖ / Улица</div>
                <div className="font-mono-tabular text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                  {telemetry.coolantTempC !== null ? `${telemetry.coolantTempC}°` : '—'} /{' '}
                  {telemetry.outsideTempC !== null ? `${telemetry.outsideTempC}°` : '—'}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Температуры</div>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Шина CAN / DTC</div>
                <div className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100 mt-1 truncate">
                  {canStatus.dtcCount === null
                    ? '—'
                    : canStatus.dtcCount === 0
                      ? '0 кодов'
                      : canStatus.dtcCodes.join(', ')}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {canStatus.protocol || 'Не подключено'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 shrink-0">
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Дистанция</div>
              <div className="font-mono-tabular text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.tripKm !== null ? `${telemetry.tripKm.toFixed(1)} км` : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Средняя скорость</div>
              <div className="font-mono-tabular text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.avgSpeedKmh !== null ? `${telemetry.avgSpeedKmh} км/ч` : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Время в пути</div>
              <div className="font-mono-tabular text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {telemetry.driveMinutes !== null ? `${telemetry.driveMinutes} мин` : '—'}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
