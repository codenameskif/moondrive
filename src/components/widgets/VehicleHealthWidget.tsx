import React, { useMemo } from 'react';
import { ChevronRight, HeartPulse, ShieldAlert } from 'lucide-react';
import { useVehicleBusSnapshot } from '../../contexts/VehicleBusContext';
import type {
  CarTelemetry,
  HomeWidgetStyle,
  ObdDiagnosticsState,
  SafetySettings,
  TempUnit,
  WidgetSize,
} from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import { computeVehicleHealth } from '../../utils/vehicleHealth';
import { getHealthPalette, HealthScoreRing } from '../VehicleHealthCard';
import { WidgetSizeButton } from './WidgetSizeButton';

export interface VehicleHealthWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  telemetry: CarTelemetry;
  obdState?: ObdDiagnosticsState;
  safetySettings?: SafetySettings;
  tempUnit?: TempUnit;
  onOpenObd?: () => void;
  onCycleSize: () => void;
}

export const VehicleHealthWidget = React.memo<VehicleHealthWidgetProps>(({
  size,
  widgetStyle = 'compact',
  telemetry,
  obdState,
  safetySettings,
  tempUnit = 'c',
  onOpenObd,
  onCycleSize,
}) => {
  const activeLang = useLang();
  const busSnapshot = useVehicleBusSnapshot();

  const isFull = size === 'full';
  const isColumn = size === 'column';
  const isExpandedStyle = !isFull && !isColumn && widgetStyle === 'expanded';

  const report = useMemo(
    () =>
      computeVehicleHealth({
        busSnapshot,
        obdState,
        telemetry,
        thresholds: safetySettings?.obdThresholds,
        alertsEnabled: safetySettings?.obdAlertsEnabled ?? true,
        tempUnit,
      }),
    [busSnapshot, obdState, telemetry, safetySettings, tempUnit, activeLang],
  );

  const palette = getHealthPalette(report.status);
  const openConsole = () => onOpenObd?.();

  return (
    <section
      aria-label={t('Здоровье авто')}
      className={`h-full md-card overflow-hidden flex flex-col select-none min-h-[144px] md:min-h-0 ${
        isFull
          ? 'p-5 sm:p-6 gap-4'
          : isColumn
            ? 'p-3.5 sm:p-4 gap-3'
            : isExpandedStyle
              ? 'p-3.5 lg:p-4 gap-2.5'
              : 'p-3 lg:p-3.5 gap-2'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`shrink-0 flex items-center justify-center rounded-xl ${palette.badge} ${
              isFull ? 'w-10 h-10' : 'w-8 h-8'
            }`}
          >
            <HeartPulse className={isFull ? 'w-5 h-5' : 'w-4 h-4'} />
          </span>
          <span
            className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
              isFull ? 'text-lg sm:text-xl' : 'text-xs sm:text-sm'
            }`}
          >
            {t('Здоровье авто')}
          </span>
        </div>
        <WidgetSizeButton size={size} onCycle={onCycleSize} />
      </div>

      {isFull ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(250px,38%)_minmax(0,1fr)] gap-4 items-stretch">
          <button
            type="button"
            data-widget-longpress-ignore="true"
            onClick={openConsole}
            className="w-full h-full text-left rounded-3xl bg-zinc-100/85 hover:bg-zinc-200/70 dark:bg-white/[0.05] dark:hover:bg-white/[0.08] car-transition cursor-pointer p-5 sm:p-6 flex flex-col items-center justify-center gap-4 text-center"
          >
            <HealthScoreRing score={report.score} status={report.status} size={132} strokeWidth={10} />
            <div className="space-y-1.5 min-w-0">
              <div className={`text-sm font-bold uppercase tracking-wide ${palette.text}`}>
                {report.statusLabel}
              </div>
              <div className="text-xl font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                {report.headline}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {report.subline}
              </div>
            </div>
            <span className="mt-1 px-3.5 py-2 rounded-xl bg-white dark:bg-[#262626] text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 shadow-sm">
              <ShieldAlert className="w-3.5 h-3.5" />
              {t('Открыть диагностику')}
            </span>
          </button>

          <div className="flex-1 min-h-0 overflow-y-auto car-scroll grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start pr-0.5">
            {report.checks.map((check) => {
              const tone = getHealthPalette(check.status);
              return (
                <div
                  key={check.id}
                  className="p-3.5 rounded-2xl bg-zinc-100/85 dark:bg-white/[0.05] flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${tone.dot}`} />
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {check.label}
                      </span>
                    </span>
                    {check.sourceLabel && (
                      <span className="text-[10px] font-mono-tabular font-semibold text-zinc-400 shrink-0">
                        {check.sourceLabel}
                      </span>
                    )}
                  </div>
                  <div className={`text-lg font-mono-tabular font-bold ${check.status === 'no_data' ? 'text-zinc-400' : 'text-zinc-900 dark:text-zinc-50'}`}>
                    {check.valueText}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {check.detail}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            data-widget-longpress-ignore="true"
            onClick={openConsole}
            className={`w-full text-left rounded-2xl bg-zinc-100/85 hover:bg-zinc-200/70 dark:bg-white/[0.05] dark:hover:bg-white/[0.08] car-transition cursor-pointer active:scale-[0.98] flex items-center gap-3 ${
              isColumn ? 'p-3' : 'flex-1 min-h-0 p-2.5'
            }`}
          >
            <HealthScoreRing
              score={report.score}
              status={report.status}
              size={isColumn || isExpandedStyle ? 64 : 54}
              strokeWidth={5.5}
            />
            <div className="min-w-0 flex-1">
              <div className={`text-[11px] font-bold uppercase tracking-wide ${palette.text}`}>
                {report.statusLabel}
              </div>
              <div
                className={`font-bold text-zinc-900 dark:text-zinc-100 truncate ${
                  isColumn || isExpandedStyle ? 'text-sm' : 'text-xs'
                }`}
              >
                {report.headline}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                {report.subline}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>

          {isColumn && (
            <div className="flex-1 min-h-0 overflow-y-auto car-scroll flex flex-col gap-1.5">
              {report.checks.map((check) => {
                const tone = getHealthPalette(check.status);
                return (
                  <div
                    key={check.id}
                    className="rounded-xl px-3 py-2 bg-zinc-100/80 dark:bg-white/[0.04] flex items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`} />
                      <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                        {check.label}
                      </span>
                    </span>
                    <span
                      className={`text-xs font-bold font-mono-tabular shrink-0 ${
                        check.status === 'no_data' ? 'text-zinc-400' : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {check.valueText}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
});
