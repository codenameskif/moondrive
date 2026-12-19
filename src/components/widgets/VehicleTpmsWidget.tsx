import React from 'react';
import { Activity, BatteryCharging, ChevronRight, Gauge } from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  HomeWidgetStyle,
  TempUnit,
  TpmsUnit,
  WidgetSize,
} from '../../types/launcher';
import { formatNumber, t, useLang } from '../../utils/i18n';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { CarSchematicSvg } from '../CarSchematicSvg';
import { WidgetSizeButton } from './WidgetSizeButton';

interface VehicleTpmsWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  tpmsUnit: TpmsUnit;
  tempUnit?: TempUnit;
  vehicleName: string;
  onOpenVehicleView: () => void;
  onCycleSize: () => void;
}

export const VehicleTpmsWidget: React.FC<VehicleTpmsWidgetProps> = ({
  size,
  widgetStyle = 'compact',
  telemetry,
  canStatus,
  tpmsUnit,
  tempUnit = 'c',
  vehicleName,
  onOpenVehicleView,
  onCycleSize,
}) => {
  useLang();
  const isExpandedStyle = widgetStyle === 'expanded';
  const protocolLabel = canStatus.protocol || t('Подключено');
  const chargeLabel = t(
    'Заряд {}',
    telemetry.batterySoc !== null ? `${telemetry.batterySoc}%` : '—',
  );
  const statusSubtitle = canStatus.connected
    ? `CAN: ${protocolLabel} · ${chargeLabel}`
    : t('CAN / OBD-II не подключен');

  return (
    <section
      className={`md-card flex flex-col justify-between h-full min-h-0 overflow-hidden ${
        isExpandedStyle ? 'gap-2' : 'gap-1.5'
      } ${
        size === 'full'
          ? 'p-4 sm:p-6'
          : size === 'compact'
            ? isExpandedStyle
              ? 'p-3.5'
              : 'p-2.5'
            : isExpandedStyle
              ? 'p-4'
              : 'p-3'
      }`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3
            className={`font-display font-bold text-zinc-900 dark:text-zinc-100 truncate ${
              size === 'full' ? 'text-xl' : 'text-sm sm:text-base'
            }`}
          >
            {!vehicleName.trim() || vehicleName.trim() === DEFAULT_SETTINGS.vehicleName
              ? t(DEFAULT_SETTINGS.vehicleName)
              : vehicleName.trim()}
          </h3>
          {(size !== 'compact' || isExpandedStyle) && (
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono-tabular truncate">
              {statusSubtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
          {(size !== 'compact' || isExpandedStyle) && (
            <button
              type="button"
              onClick={onOpenVehicleView}
              className="min-h-[32px] px-2.5 rounded-xl text-[11px] font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              OBD/CAN
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* COMPACT (1/6): Mini Schematic + Tire pressures only */}
      {size === 'compact' && (
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
          <CarSchematicSvg telemetry={telemetry} tpmsUnit={tpmsUnit} tempUnit={tempUnit} mini />
        </div>
      )}

      {/* COLUMN (1/3): Schematic with temps + SOC / 12V + Doors/Lights summary */}
      {size === 'column' && (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-between gap-2 overflow-hidden">
          <div className="flex-1 min-h-0 flex items-center justify-center w-full">
            <CarSchematicSvg telemetry={telemetry} tpmsUnit={tpmsUnit} tempUnit={tempUnit} compact={false} />
          </div>

          <div className="grid grid-cols-2 gap-1.5 w-full shrink-0">
            <div className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-2 text-left">
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{t('Заряд / Обороты')}</div>
              <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {telemetry.batterySoc !== null
                  ? `${telemetry.batterySoc}%`
                  : telemetry.rpm !== null
                    ? `${telemetry.rpm} rpm`
                    : '—'}
              </div>
            </div>
            <div className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-2 text-left">
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{t('Сеть 12V')}</div>
              <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {telemetry.voltage12v !== null ? t('{} В', telemetry.voltage12v.toFixed(1)) : t('— В')}
              </div>
            </div>
            <div className="col-span-2 bg-zinc-50 dark:bg-[#333742] rounded-xl px-2.5 py-1.5 flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
              <span>
                {t('Двери')}:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {telemetry.doorsLocked === null ? '—' : telemetry.doorsLocked ? t('Закрыты') : t('Открыты')}
                </strong>
              </span>
              <span>
                {t('Свет')}:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {telemetry.headlightsOn === null ? '—' : telemetry.headlightsOn ? t('Вкл') : t('Выкл')}
                </strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* FULL (6/6): Complete Vehicle & CAN Diagnostic Dashboard */}
      {size === 'full' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-6 py-2">
          <div className="grid grid-cols-2 md:grid-cols-1 gap-2.5">
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <BatteryCharging className="w-4 h-4 text-[var(--accent-color)]" />
                {t('Батарея / Заряд')}
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                {telemetry.batterySoc !== null ? `${telemetry.batterySoc}%` : '—'}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {t('Бортсеть 12V')}: {telemetry.voltage12v !== null ? t('{} В', telemetry.voltage12v.toFixed(1)) : t('— В')}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <Activity className="w-4 h-4 text-[var(--accent-color)]" />
                {t('Шина CAN / OBD-II')}
              </div>
              <div className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100 mt-1 truncate">
                {canStatus.connected ? canStatus.adapterName : t('Не подключено')}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                DTC:{' '}
                {canStatus.dtcCount === null
                  ? '—'
                  : canStatus.dtcCount === 0
                    ? t('0 ошибок')
                    : canStatus.dtcCodes.join(', ')}{' '}
                · {t('Одометр')}:{' '}
                {telemetry.odometerKm !== null
                  ? t('{} км', formatNumber(telemetry.odometerKm))
                  : '—'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center">
            <CarSchematicSvg telemetry={telemetry} tpmsUnit={tpmsUnit} tempUnit={tempUnit} compact={false} />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-1 gap-2.5">
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <Gauge className="w-4 h-4 text-[var(--accent-color)]" />
                {t('Трансмиссия и температуры')}
              </div>
              <div className="font-mono-tabular text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                {t('Селектор')}: {telemetry.gear ?? '—'} ·{' '}
                {telemetry.rpm !== null ? `${telemetry.rpm} rpm` : '— rpm'}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {t('ОЖ')}: {telemetry.coolantTempC !== null ? `${Math.round(convTemp(telemetry.coolantTempC, tempUnit))}${tempUnitLabel(tempUnit)}` : '—'} · {t('Улица')}:{' '}
                {telemetry.outsideTempC !== null ? `${Math.round(convTemp(telemetry.outsideTempC, tempUnit))}${tempUnitLabel(tempUnit)}` : '—'} · {t('Салон')}:{' '}
                {telemetry.cabinTempC !== null ? `${Math.round(convTemp(telemetry.cabinTempC, tempUnit))}${tempUnitLabel(tempUnit)}` : '—'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Периметр и оптика CAN')}</div>
              <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                {t('Двери')}:{' '}
                {telemetry.doorsLocked === null
                  ? '—'
                  : telemetry.doorsLocked
                    ? t('Закрыты')
                    : t('Открыты')}{' '}
                · {t('Багажник')}:{' '}
                {telemetry.trunkOpen === null ? '—' : telemetry.trunkOpen ? t('Открыт') : t('Закрыт')}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {t('Фары')}:{' '}
                {telemetry.headlightsOn === null
                  ? '—'
                  : telemetry.headlightsOn
                    ? t('Включены')
                    : t('Выключены')}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
