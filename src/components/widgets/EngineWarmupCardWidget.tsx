import React from 'react';
import { CheckCircle2, Droplets, Flame, Thermometer, Wind } from 'lucide-react';
import type {
 CarTelemetry,
 HomeWidgetStyle,
 ObdDiagnosticsState,
 TempUnit,
 WidgetSize,
} from '../../types/launcher';
import {
  computeWarmupBaseTempC,
  computeWarmupPercent,
  ENGINE_WARMUP_TARGET_C,
} from '../../utils/driverBriefing';
import { t, useLang } from '../../utils/i18n';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { WidgetSizeButton } from './WidgetSizeButton';

export interface EngineWarmupCardWidgetProps {
 size: WidgetSize;
 widgetStyle?: HomeWidgetStyle;
 telemetry: CarTelemetry;
 obdState?: ObdDiagnosticsState | null;
 tempUnit?: TempUnit;
 onCycleSize: () => void;
}

const SEGMENT_DIVIDERS = [20, 40, 60, 80] as const;

function finiteNum(val: unknown): number | null {
 return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export const EngineWarmupCardWidget = React.memo<EngineWarmupCardWidgetProps>(({
 size,
 widgetStyle = 'compact',
 telemetry,
 obdState,
 tempUnit = 'c',
 onCycleSize,
}) => {
 useLang();
 const isFull = size === 'full';
 const isColumn = size === 'column';
 const isExpandedStyle = !isFull && !isColumn && widgetStyle === 'expanded';
 const unit = tempUnitLabel(tempUnit);

 const vals = obdState?.values ?? {};
 const coolantC = finiteNum(telemetry.coolantTempC) ?? finiteNum(vals.tmp);
 const oilC = finiteNum(vals.oil);
 const outsideC = finiteNum(telemetry.outsideTempC) ?? finiteNum(vals.out);

 const hasTemp = coolantC !== null;
 const isReady = hasTemp && coolantC >= ENGINE_WARMUP_TARGET_C;
 const baseTempC = hasTemp ? computeWarmupBaseTempC(coolantC, outsideC) : 0;
 const pct = !hasTemp
 ? 0
 : isReady
 ? 100
 : Math.max(
 0,
 Math.min(
 100,
 Math.round(computeWarmupPercent(coolantC, baseTempC, ENGINE_WARMUP_TARGET_C)),
 ),
 );

 const displayTemp = hasTemp ? Math.round(convTemp(coolantC, tempUnit)) : null;
 const displayTarget = Math.round(convTemp(ENGINE_WARMUP_TARGET_C, tempUnit));
 const displayOil = oilC !== null ? Math.round(convTemp(oilC, tempUnit)) : null;
 const displayOut = outsideC !== null ? Math.round(convTemp(outsideC, tempUnit)) : null;

 const toneBar = isReady
 ? 'bg-emerald-500'
 : !hasTemp
 ? 'bg-zinc-400/60 dark:bg-zinc-500/60'
 : pct < 50
 ? 'bg-amber-500'
 : 'bg-orange-500';
 const toneIconBg = isReady
 ? 'bg-emerald-500/[0.14] text-emerald-600 dark:text-emerald-400'
 : !hasTemp
 ? 'bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400'
 : pct < 50
 ? 'bg-amber-500/[0.14] text-amber-600 dark:text-amber-400'
 : 'bg-orange-500/[0.14] text-orange-600 dark:text-orange-400';

 const statusText = !hasTemp
 ? t('Нет данных')
 : isReady
 ? t('Можно ехать')
 : t('Прогрев');

 return (
 <section
 aria-label={t('Прогрев двигателя')}
 className={`h-full md-card overflow-hidden flex flex-col select-none min-h-[144px] md:min-h-0 ${
 isFull
 ? 'p-5 sm:p-6 gap-5'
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
 className={`shrink-0 flex items-center justify-center rounded-xl ${toneIconBg} ${
 isFull ? 'w-10 h-10' : 'w-8 h-8'
 }`}
 >
 {isReady ? (
 <CheckCircle2 className={isFull ? 'w-5 h-5' : 'w-4 h-4'} />
 ) : (
 <Thermometer className={isFull ? 'w-5 h-5' : 'w-4 h-4'} />
 )}
 </span>
 <div className="min-w-0">
 <div
 className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
 isFull ? 'text-lg sm:text-xl' : 'text-xs sm:text-sm'
 }`}
 >
 {t('Прогрев двигателя')}
 </div>
 {(isFull || (isColumn && hasTemp)) && (
 <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
 {!hasTemp
 ? t('Ожидание датчика ОЖ')
 : isReady
 ? t('Двигатель вышел на рабочую температуру')
 : t('Рекомендуется плавный ход')}
 </div>
 )}
 </div>
 </div>
 <div className="flex items-center gap-1.5 shrink-0">
 {(isFull || hasTemp) && <span
 className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold uppercase tracking-wider ${toneIconBg}`}
 >
 {statusText}
 </span>}
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>
 </div>

      {/* Main readout & horizontal layout in full mode */}
      {isFull ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(240px,0.9fr)] items-center gap-5 sm:gap-6">
          <div className="flex flex-col justify-center gap-3.5 min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-mono-tabular font-bold leading-none text-zinc-900 dark:text-zinc-100 text-6xl sm:text-7xl">
                  {displayTemp !== null ? displayTemp : '—'}
                </span>
                <span className="font-medium text-zinc-500 dark:text-zinc-400 text-2xl">
                  {unit}
                </span>
                <span className="font-mono-tabular text-zinc-400 dark:text-zinc-500 ml-1.5 text-lg">
                  / {displayTarget}
                  {unit}
                </span>
              </div>
              <span
                className={`font-mono-tabular font-bold leading-none text-3xl sm:text-4xl ${
                  isReady
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-800 dark:text-zinc-100'
                }`}
              >
                {hasTemp ? `${pct}%` : '—'}
              </span>
            </div>

            <div
              className="relative w-full h-4 rounded-full overflow-hidden bg-zinc-200/80 dark:bg-white/[0.08]"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full car-transition ${toneBar}`}
                style={{ width: `${pct}%` }}
              />
              {SEGMENT_DIVIDERS.map((pos) => (
                <span
                  key={pos}
                  aria-hidden="true"
                  className="absolute inset-y-0 w-[2px] bg-white/80 dark:bg-[#1A1A1A]/85"
                  style={{ left: `${pos}%` }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 md:grid-cols-1 gap-2.5">
            <div className="rounded-2xl bg-amber-500/[0.12] dark:bg-orange-400/[0.13] px-4 py-3 flex items-center gap-3 min-w-0">
              <Flame className="w-5 h-5 text-amber-600 dark:text-orange-400 shrink-0" fill="currentColor" />
              <div className="min-w-0 flex-1 flex md:flex-row flex-col md:items-baseline md:justify-between gap-0.5">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-zinc-600 dark:text-zinc-400 truncate">
                  {t('Масло')}
                </div>
                <div className="font-mono-tabular text-lg sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                  {displayOil !== null ? `${displayOil} ${unit}` : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-blue-500/[0.12] dark:bg-sky-400/[0.13] px-4 py-3 flex items-center gap-3 min-w-0">
              <Wind className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0" />
              <div className="min-w-0 flex-1 flex md:flex-row flex-col md:items-baseline md:justify-between gap-0.5">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-zinc-600 dark:text-zinc-400 truncate">
                  {t('Улица')}
                </div>
                <div className="font-mono-tabular text-lg sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                  {displayOut !== null ? `${displayOut} ${unit}` : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-cyan-500/[0.12] dark:bg-cyan-400/[0.13] px-4 py-3 flex items-center gap-3 min-w-0">
              <Droplets className="w-5 h-5 text-cyan-600 dark:text-cyan-300 shrink-0" fill="currentColor" />
              <div className="min-w-0 flex-1 flex md:flex-row flex-col md:items-baseline md:justify-between gap-0.5">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-zinc-600 dark:text-zinc-400 truncate">
                  {t('ОЖ')}
                </div>
                <div className="font-mono-tabular text-lg sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                  {displayTarget} {unit}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {!hasTemp ? (
            <div className="flex flex-col flex-1 min-h-0 justify-center items-center gap-1 text-center">
              {isColumn && <Thermometer size={36} className="mb-1 text-zinc-400" />}
              <strong className="text-2xl font-semibold">{statusText}</strong>
              <span className="text-sm text-zinc-600 dark:text-zinc-300">{t('Ожидание датчика ОЖ')}</span>
            </div>
          ) : <div className="flex-1 min-h-0 flex flex-col justify-center gap-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1 min-w-0">
                <span
                  className={`font-mono-tabular font-bold leading-none text-zinc-900 dark:text-zinc-100 ${
                    isColumn || isExpandedStyle ? 'text-[42px] sm:text-5xl' : 'text-4xl'
                  }`}
                >
                  {displayTemp !== null ? displayTemp : '—'}
                </span>
                <span className="font-medium text-zinc-500 dark:text-zinc-400 text-base">
                  {unit}
                </span>
                <span className="font-mono-tabular text-zinc-400 dark:text-zinc-500 ml-1 text-xs">
                  / {displayTarget}
                  {unit}
                </span>
              </div>
              <span
                className={`font-mono-tabular font-bold leading-none text-base sm:text-lg ${
                  isReady
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-800 dark:text-zinc-100'
                }`}
              >
                {hasTemp ? `${pct}%` : '—'}
              </span>
            </div>

            <div
              className="relative w-full h-2.5 rounded-full overflow-hidden bg-zinc-200/80 dark:bg-white/[0.08]"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full car-transition ${toneBar}`}
                style={{ width: `${pct}%` }}
              />
              {SEGMENT_DIVIDERS.map((pos) => (
                <span
                  key={pos}
                  aria-hidden="true"
                  className="absolute inset-y-0 w-[2px] bg-white/80 dark:bg-[#1A1A1A]/85"
                  style={{ left: `${pos}%` }}
                />
              ))}
            </div>
          </div>}

          {isColumn && (oilC !== null || outsideC !== null) && (
            <div className={`grid gap-2 shrink-0 ${oilC !== null && outsideC !== null ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {displayOil !== null && <div className="rounded-2xl bg-amber-500/[0.12] dark:bg-orange-400/[0.13] px-3 py-2 flex items-center gap-2.5 min-w-0">
                <Flame className="w-4 h-4 text-amber-600 dark:text-orange-400 shrink-0" fill="currentColor" />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-zinc-600 dark:text-zinc-400 truncate">
                    {t('Масло')}
                  </div>
                  <div className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100">
                    {displayOil !== null ? `${displayOil} ${unit}` : '—'}
                  </div>
                </div>
              </div>}

              {displayOut !== null && <div className="rounded-2xl bg-blue-500/[0.12] dark:bg-sky-400/[0.13] px-3 py-2 flex items-center gap-2.5 min-w-0">
                <Wind className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-zinc-600 dark:text-zinc-400 truncate">
                    {t('Улица')}
                  </div>
                  <div className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100">
                    {displayOut !== null ? `${displayOut} ${unit}` : '—'}
                  </div>
                </div>
              </div>}
            </div>
          )}
        </>
      )}
    </section>
 );
});
