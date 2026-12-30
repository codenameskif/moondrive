import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
 Activity,
 Armchair,
 BatteryCharging,
 BatteryFull,
 Car,
 CheckCircle2,
 Droplets,
 Flame,
 Gauge,
 Sliders,
 Thermometer,
 Wind,
 X,
 Zap,
} from 'lucide-react';
import { FuelSolid } from '../icons/SolidIcons';
import { DEFAULT_OBD_THRESHOLDS, DEFAULT_VEHICLE_WIDGET_METRICS } from '../../data/defaults';
import type {
 CarTelemetry,
 HomeWidgetStyle,
 LanguageCode,
 MaintenanceSettings,
 ObdDiagnosticsState,
 SafetySettings,
 TempUnit,
 VehicleMetricKey,
 VehicleSettings,
 WidgetSize,
} from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import {
 convTemp,
 evaluateObdMetricLevel,
 tempUnitLabel,
} from '../../utils/obdDiagnostics';
import { convertDistanceValue, distanceUnitLabel } from '../../utils/units';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { WidgetSizeButton } from './WidgetSizeButton';

export const ALL_VEHICLE_METRIC_KEYS: readonly VehicleMetricKey[] = [
 'range',
 'fuelLiters',
 'fuelPct',
 'voltage',
 'oilTemp',
 'oilPressure',
 'coolant',
 'cabinTemp',
 'outsideTemp',
 'rpm',
 'cons',
 'load',
 'iat',
 'throttle',
 'batterySoc',
];

type TileTone = 'blue' | 'amber' | 'cyan' | 'rose' | 'emerald';

interface MetricMeta {
 key: VehicleMetricKey;
 label: string;
 pickerTitle: string;
 defaultTone: TileTone;
 renderIcon: (className: string) => React.ReactNode;
}

const TONE_CLASSES: Record<
 TileTone,
 { bg: string; icon: string; valueAccent: string }
> = {
 blue: {
 bg: 'bg-blue-500/[0.11] dark:bg-sky-400/[0.13] hover:bg-blue-500/[0.17] dark:hover:bg-sky-400/[0.19]',
 icon: 'text-blue-600 dark:text-sky-400',
 valueAccent: 'text-blue-600 dark:text-sky-400',
 },
 amber: {
 bg: 'bg-amber-500/[0.12] dark:bg-orange-400/[0.13] hover:bg-amber-500/[0.18] dark:hover:bg-orange-400/[0.19]',
 icon: 'text-amber-600 dark:text-orange-400',
 valueAccent: 'text-amber-600 dark:text-orange-400',
 },
 cyan: {
 bg: 'bg-cyan-500/[0.12] dark:bg-cyan-400/[0.13] hover:bg-cyan-500/[0.18] dark:hover:bg-cyan-400/[0.19]',
 icon: 'text-cyan-600 dark:text-cyan-300',
 valueAccent: 'text-cyan-600 dark:text-cyan-300',
 },
 rose: {
 bg: 'bg-rose-500/[0.12] dark:bg-rose-400/[0.14] hover:bg-rose-500/[0.18] dark:hover:bg-rose-400/[0.20]',
 icon: 'text-rose-600 dark:text-rose-400',
 valueAccent: 'text-rose-600 dark:text-rose-400',
 },
 emerald: {
 bg: 'bg-emerald-500/[0.12] dark:bg-emerald-400/[0.13] hover:bg-emerald-500/[0.18] dark:hover:bg-emerald-400/[0.19]',
 icon: 'text-emerald-600 dark:text-emerald-400',
 valueAccent: 'text-emerald-600 dark:text-emerald-400',
 },
};

function getMetricMeta(key: VehicleMetricKey): MetricMeta {
 switch (key) {
 case 'range':
 return {
 key,
 label: t('Запас хода'),
 pickerTitle: t('Запас хода'),
 defaultTone: 'blue',
 renderIcon: (cls) => <Car className={cls} />,
 };
 case 'fuelLiters':
 return {
 key,
 label: t('Топливо'),
 pickerTitle: t('Уровень топлива (л)'),
 defaultTone: 'amber',
 renderIcon: (cls) => <FuelSolid className={cls} />,
 };
 case 'fuelPct':
 return {
 key,
 label: t('Бак'),
 pickerTitle: t('Уровень топлива (%)'),
 defaultTone: 'amber',
 renderIcon: (cls) => <FuelSolid className={cls} />,
 };
 case 'voltage':
 return {
 key,
 label: t('АКБ 12В'),
 pickerTitle: t('Аккумулятор (12 В)'),
 defaultTone: 'emerald',
 renderIcon: (cls) => <BatteryCharging className={cls} />,
 };
 case 'oilTemp':
 return {
 key,
 label: t('Масло'),
 pickerTitle: t('Температура масла'),
 defaultTone: 'amber',
 renderIcon: (cls) => <Flame className={cls} fill="currentColor" />,
 };
 case 'oilPressure':
 return {
 key,
 label: t('Давл. масла'),
 pickerTitle: t('Давление масла'),
 defaultTone: 'rose',
 renderIcon: (cls) => <Droplets className={cls} fill="currentColor" />,
 };
 case 'coolant':
 return {
 key,
 label: t('ОЖ'),
 pickerTitle: t('Температура ОЖ'),
 defaultTone: 'cyan',
 renderIcon: (cls) => <Thermometer className={cls} />,
 };
 case 'cabinTemp':
 return {
 key,
 label: t('Салон'),
 pickerTitle: t('Температура в салоне'),
 defaultTone: 'cyan',
 renderIcon: (cls) => <Armchair className={cls} />,
 };
 case 'outsideTemp':
 return {
 key,
 label: t('Улица'),
 pickerTitle: t('Температура на улице'),
 defaultTone: 'blue',
 renderIcon: (cls) => <Thermometer className={cls} />,
 };
 case 'rpm':
 return {
 key,
 label: t('Обороты'),
 pickerTitle: t('Обороты двигателя'),
 defaultTone: 'blue',
 renderIcon: (cls) => <Gauge className={cls} />,
 };
 case 'cons':
 return {
 key,
 label: t('Расход'),
 pickerTitle: t('Расход топлива'),
 defaultTone: 'amber',
 renderIcon: (cls) => <Droplets className={cls} fill="currentColor" />,
 };
 case 'load':
 return {
 key,
 label: t('Нагрузка'),
 pickerTitle: t('Нагрузка двигателя'),
 defaultTone: 'blue',
 renderIcon: (cls) => <Activity className={cls} />,
 };
 case 'iat':
 return {
 key,
 label: t('Впуск'),
 pickerTitle: t('Температура впуска (IAT)'),
 defaultTone: 'cyan',
 renderIcon: (cls) => <Wind className={cls} />,
 };
 case 'throttle':
 return {
 key,
 label: t('Дроссель'),
 pickerTitle: t('Положение дросселя'),
 defaultTone: 'emerald',
 renderIcon: (cls) => <Zap className={cls} fill="currentColor" />,
 };
 case 'batterySoc':
 return {
 key,
 label: t('Батарея'),
 pickerTitle: t('Заряд тяговой АКБ'),
 defaultTone: 'emerald',
 renderIcon: (cls) => <BatteryFull className={cls} />,
 };
 }
}

function finiteNum(val: number | null | undefined): number | null {
 return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

interface ResolvedMetricValue {
 value: string;
 unit?: string;
 tone: TileTone;
 emphasizeValue?: boolean;
 alertLevel?: 'ok' | 'warn' | 'bad';
}

interface VehicleMetricsWidgetProps {
 size: WidgetSize;
 widgetStyle?: HomeWidgetStyle;
 metrics?: VehicleMetricKey[];
 telemetry: CarTelemetry;
 obdState?: ObdDiagnosticsState;
 vehicleSettings: VehicleSettings;
 maintenanceSettings?: MaintenanceSettings;
 safetySettings?: SafetySettings;
 tempUnit?: TempUnit;
 language?: LanguageCode;
 onUpdateMetrics?: (next: VehicleMetricKey[]) => void;
 onCycleSize: () => void;
}

export const VehicleMetricsWidget = React.memo<VehicleMetricsWidgetProps>(({
 size,
 widgetStyle = 'compact',
 metrics,
 telemetry,
 obdState,
 vehicleSettings,
 maintenanceSettings,
 safetySettings,
 tempUnit = 'c',
 language = 'auto',
 onUpdateMetrics,
 onCycleSize,
}) => {
 useLang();
 const { modalHostEl } = useLauncherOverlay();
 const isFull = size === 'full';
 const isColumn = size === 'column';
 const isExpandedStyle = widgetStyle === 'expanded';

 const [pickerSlot, setPickerSlot] = useState<number | null>(null);

 useEffect(() => {
 if (pickerSlot === null) return;
 const onKey = (e: KeyboardEvent) => {
 if (e.key === 'Escape') setPickerSlot(null);
 };
 window.addEventListener('keydown', onKey);
 return () => window.removeEventListener('keydown', onKey);
 }, [pickerSlot]);

 const activeMetrics = useMemo<VehicleMetricKey[]>(() => {
 const src = metrics && metrics.length > 0 ? metrics : DEFAULT_VEHICLE_WIDGET_METRICS;
 const out: VehicleMetricKey[] = [];
 for (const key of src) {
 if (ALL_VEHICLE_METRIC_KEYS.includes(key) && !out.includes(key)) {
 out.push(key);
 }
 if (out.length >= 4) break;
 }
 for (const fallback of [...DEFAULT_VEHICLE_WIDGET_METRICS, ...ALL_VEHICLE_METRIC_KEYS]) {
 if (out.length >= 4) break;
 if (!out.includes(fallback)) out.push(fallback);
 }
 return out;
 }, [metrics]);

 const thresholds = safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;
 const alertsEnabled = safetySettings?.obdAlertsEnabled ?? true;
 const tankLiters = maintenanceSettings?.tankLiters ?? 55;
 const tUnit = tempUnitLabel(tempUnit);
 const dUnit = distanceUnitLabel(vehicleSettings.distanceUnit, vehicleSettings.speedUnit, language);

 const resolveMetric = (key: VehicleMetricKey): ResolvedMetricValue => {
 const vals = obdState?.values ?? {};
 const fuelPct = finiteNum(telemetry.fuelLevelPct) ?? finiteNum(vals.fuel);
 const cons = finiteNum(vals.recentCons) ?? finiteNum(vals.cons);

 switch (key) {
 case 'range': {
 if (fuelPct === null) return { value: '—', unit: dUnit, tone: 'blue' };
 const litersLeft = (Math.max(0, Math.min(100, fuelPct)) / 100) * tankLiters;
 const estCons = cons !== null && cons >= 2 && cons <= 40 ? cons : 8.5;
 const rangeKm = (litersLeft / estCons) * 100;
 const converted = convertDistanceValue(
 rangeKm,
 vehicleSettings.distanceUnit,
 vehicleSettings.speedUnit,
 language,
 );
 return {
 value: converted !== null ? String(Math.round(converted)) : '—',
 unit: dUnit,
 tone: rangeKm < 60 ? 'rose' : rangeKm < 120 ? 'amber' : 'blue',
 alertLevel: rangeKm < 60 ? 'bad' : rangeKm < 120 ? 'warn' : 'ok',
 };
 }
 case 'fuelLiters': {
 if (fuelPct === null) return { value: '—', unit: t('л'), tone: 'amber' };
 const liters = Math.round((Math.max(0, Math.min(100, fuelPct)) / 100) * tankLiters);
 const lvl = evaluateObdMetricLevel('fuel', fuelPct, thresholds, alertsEnabled);
 return {
 value: String(liters),
 unit: t('л'),
 tone: lvl === 'bad' ? 'rose' : 'amber',
 alertLevel: lvl,
 };
 }
 case 'fuelPct': {
 if (fuelPct === null) return { value: '—', unit: '%', tone: 'amber' };
 const lvl = evaluateObdMetricLevel('fuel', fuelPct, thresholds, alertsEnabled);
 return {
 value: String(Math.round(fuelPct)),
 unit: '%',
 tone: lvl === 'bad' ? 'rose' : 'amber',
 alertLevel: lvl,
 };
 }
 case 'voltage': {
 const v = finiteNum(telemetry.voltage12v) ?? finiteNum(vals.volt);
 if (v === null) return { value: '—', unit: t('В'), tone: 'emerald' };
 const lvl = evaluateObdMetricLevel('voltage', v, thresholds, alertsEnabled);
 return {
 value: v.toFixed(1),
 unit: t('В'),
 tone: lvl === 'bad' ? 'rose' : lvl === 'warn' ? 'amber' : 'emerald',
 alertLevel: lvl,
 };
 }
 case 'oilTemp': {
 const oil = finiteNum(vals.oil);
 if (oil === null) return { value: '—', unit: tUnit, tone: 'amber' };
 const lvl = evaluateObdMetricLevel('oil', oil, thresholds, alertsEnabled);
 return {
 value: String(Math.round(convTemp(oil, tempUnit))),
 unit: tUnit,
 tone: lvl === 'bad' ? 'rose' : 'amber',
 alertLevel: lvl,
 };
 }
 case 'oilPressure': {
 const p = finiteNum(vals.oilp);
 if (p === null) return { value: '—', unit: t('бар'), tone: 'rose' };
 return {
 value: p.toFixed(1),
 unit: t('бар'),
 tone: p < 0.8 ? 'rose' : 'emerald',
 alertLevel: p < 0.8 ? 'bad' : 'ok',
 };
 }
 case 'coolant': {
 const c = finiteNum(telemetry.coolantTempC) ?? finiteNum(vals.tmp);
 if (c === null) return { value: '—', unit: tUnit, tone: 'cyan' };
 const lvl = evaluateObdMetricLevel('coolant', c, thresholds, alertsEnabled);
 return {
 value: String(Math.round(convTemp(c, tempUnit))),
 unit: tUnit,
 tone: lvl === 'bad' ? 'rose' : lvl === 'warn' ? 'amber' : 'cyan',
 alertLevel: lvl,
 };
 }
 case 'cabinTemp': {
 const cabin = finiteNum(telemetry.cabinTempC);
 if (cabin === null) return { value: '—', unit: tUnit, tone: 'cyan' };
 return {
 value: String(Math.round(convTemp(cabin, tempUnit))),
 unit: tUnit,
 tone: 'cyan',
 };
 }
 case 'outsideTemp': {
 const out = finiteNum(telemetry.outsideTempC) ?? finiteNum(vals.out);
 if (out === null) return { value: '—', unit: tUnit, tone: 'blue' };
 return {
 value: String(Math.round(convTemp(out, tempUnit))),
 unit: tUnit,
 tone: 'blue',
 };
 }
 case 'rpm': {
 const rpm = finiteNum(telemetry.rpm) ?? finiteNum(vals.rpm);
 if (rpm === null) return { value: '—', unit: t('об/м'), tone: 'blue' };
 const lvl = evaluateObdMetricLevel('rpm', rpm, thresholds, alertsEnabled);
 return {
 value: String(Math.round(rpm)),
 unit: t('об/м'),
 tone: lvl === 'bad' ? 'rose' : lvl === 'warn' ? 'amber' : 'blue',
 alertLevel: lvl,
 };
 }
 case 'cons': {
 if (cons === null) return { value: '—', unit: t('л/100'), tone: 'amber' };
 return {
 value: cons.toFixed(1),
 unit: t('л/100'),
 tone: 'amber',
 };
 }
 case 'load': {
 const load = finiteNum(vals.load);
 if (load === null) return { value: '—', unit: '%', tone: 'blue' };
 const lvl = evaluateObdMetricLevel('load', load, thresholds, alertsEnabled);
 return {
 value: String(Math.round(load)),
 unit: '%',
 tone: lvl === 'bad' ? 'rose' : lvl === 'warn' ? 'amber' : 'blue',
 alertLevel: lvl,
 };
 }
 case 'iat': {
 const iat = finiteNum(vals.iat);
 if (iat === null) return { value: '—', unit: tUnit, tone: 'cyan' };
 const lvl = evaluateObdMetricLevel('iat', iat, thresholds, alertsEnabled);
 return {
 value: String(Math.round(convTemp(iat, tempUnit))),
 unit: tUnit,
 tone: lvl === 'bad' ? 'rose' : lvl === 'warn' ? 'amber' : 'cyan',
 alertLevel: lvl,
 };
 }
 case 'throttle': {
 const thr = finiteNum(vals.thr);
 if (thr === null) return { value: '—', unit: '%', tone: 'emerald' };
 return {
 value: String(Math.round(thr)),
 unit: '%',
 tone: 'emerald',
 };
 }
 case 'batterySoc': {
 const soc = finiteNum(telemetry.batterySoc);
 if (soc === null) return { value: '—', unit: '%', tone: 'emerald' };
 return {
 value: String(Math.round(soc)),
 unit: '%',
 tone: soc < 20 ? 'rose' : soc < 35 ? 'amber' : 'emerald',
 };
 }
 }
 };

 const handleSelectMetric = (slot: number, nextKey: VehicleMetricKey) => {
 if (!onUpdateMetrics) {
 setPickerSlot(null);
 return;
 }
 const next = [...activeMetrics];
 const existingIdx = next.indexOf(nextKey);
 if (existingIdx !== -1 && existingIdx !== slot) {
 [next[slot], next[existingIdx]] = [next[existingIdx], next[slot]];
 } else {
 next[slot] = nextKey;
 }
 onUpdateMetrics(next);
 setPickerSlot(null);
 };

  const gridClass = isFull
    ? 'grid-cols-2 grid-rows-2 lg:grid-cols-4 lg:grid-rows-1'
    : 'grid-cols-2 grid-rows-2';

 return (
 <section
 aria-label={t('Показатели авто')}
 className={`h-full md-card overflow-hidden flex flex-col select-none ${
        isFull
          ? 'p-4 sm:p-5 gap-3'
          : isColumn
            ? 'p-3.5 gap-2.5'
            : isExpandedStyle
              ? 'min-h-[172px] md:min-h-0 p-3.5 lg:p-4 gap-2'
              : 'min-h-[144px] md:min-h-0 p-3 lg:p-3.5 gap-1.5'
      }`}
 >
 {(isFull || isColumn) && (
 <div className="flex items-center justify-between gap-2 shrink-0 min-h-[26px]">
 <span
 className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
 isFull ? 'text-base sm:text-lg' : 'text-xs'
 }`}
 >
 {t('Показатели авто')}
 </span>
 <div className="flex items-center gap-1 shrink-0">
 {onUpdateMetrics && isFull && (
 <button
 type="button"
 onClick={() => setPickerSlot(0)}
                  className="h-8 px-2.5 rounded-xl bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200/80 dark:hover:bg-white/[0.11] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
 >
 <Sliders className="w-3.5 h-3.5"/>
 {t('Настроить')}
 </button>
 )}
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>
 </div>
 )}

 <div
 className={`flex-1 min-h-0 grid ${gridClass} ${
 isFull ? 'gap-3 sm:gap-4' : isColumn || isExpandedStyle ? 'gap-2' : 'gap-1.5'
 }`}
 >
 {activeMetrics.map((metricKey, slotIdx) => {
 const meta = getMetricMeta(metricKey);
 const resolved = resolveMetric(metricKey);
 const toneStyle = TONE_CLASSES[resolved.tone];
 const isAlert = resolved.alertLevel === 'bad' || resolved.alertLevel === 'warn';
 const isInteractive = Boolean(onUpdateMetrics);

 return (
 <button
 key={`${metricKey}-${slotIdx}`}
 type="button"
 data-widget-longpress-ignore="true"
 onClick={isInteractive ? () => setPickerSlot(slotIdx) : undefined}
 disabled={!isInteractive}
 aria-label={`${meta.pickerTitle}: ${resolved.value}${resolved.unit ? ` ${resolved.unit}` : ''}`}
 className={`min-w-0 min-h-0 flex flex-col justify-between text-left car-transition ${
 toneStyle.bg
 } ${
 isInteractive ? 'cursor-pointer active:scale-[0.97]' : 'cursor-default'
 } ${
 isFull
 ? 'rounded-3xl p-5 sm:p-6'
 : isColumn
 ? 'rounded-2xl px-3.5 py-2.5'
 : isExpandedStyle
 ? 'rounded-2xl px-3 py-2.5'
 : 'rounded-2xl px-2.5 py-2'
 }`}
 >
 <div className="flex items-center gap-1.5 min-w-0">
 <span className={`${toneStyle.icon} shrink-0 flex items-center justify-center`}>
 {meta.renderIcon(
 isFull
 ? 'w-5 h-5'
 : isColumn || isExpandedStyle
 ? 'w-4 h-4'
 : 'w-3.5 h-3.5',
 )}
 </span>
 <span
 className={`uppercase tracking-wider font-semibold text-zinc-500 dark:text-zinc-400 truncate ${
 isFull
 ? 'text-xs sm:text-sm'
 : isColumn || isExpandedStyle
 ? 'text-[10px]'
 : 'text-[9.5px]'
 }`}
 >
 {meta.label}
 </span>
 </div>

 <div className="flex items-baseline gap-1 min-w-0">
                  <span
                    className={`font-mono-tabular font-bold leading-none truncate ${
                      resolved.emphasizeValue || isAlert
                        ? toneStyle.valueAccent
                        : 'text-zinc-900 dark:text-zinc-100'
                    } ${
                      isFull
                        ? resolved.emphasizeValue
                          ? 'text-3xl sm:text-5xl'
                          : 'text-4xl sm:text-5xl xl:text-6xl'
                        : resolved.emphasizeValue
                          ? isColumn || isExpandedStyle
                            ? 'text-xl sm:text-2xl'
                            : 'text-lg sm:text-xl'
                          : isColumn || isExpandedStyle
                            ? 'text-3xl sm:text-[34px]'
                            : 'text-2xl sm:text-[28px]'
                    }`}
                  >
                    {resolved.value}
                  </span>
 {resolved.unit && (
 <span
 className={`font-medium text-zinc-500 dark:text-zinc-400 shrink-0 ${
 isFull ? 'text-base sm:text-lg' : 'text-[11px]'
 }`}
 >
 {resolved.unit}
 </span>
 )}
 </div>
 </button>
 );
 })}
 </div>

 {pickerSlot !== null &&
 typeof document !== 'undefined' &&
 createPortal(
 <div
 className={`${
 modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
 } inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4`}
 onClick={(e) => {
 if (e.target === e.currentTarget) setPickerSlot(null);
 }}
 >
 <div
 role="dialog"
 aria-modal="true"
 aria-label={t('Выбор параметра')}
 className="w-full max-w-3xl max-h-full p-4 sm:p-5 md-card-lg shadow-2xl flex flex-col gap-3.5 overflow-hidden"
 >
 <div className="flex items-start justify-between gap-3 shrink-0">
 <div className="min-w-0">
 <h4 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
 {t('Выбор параметра')}
 </h4>
 <p className="text-xs text-zinc-500 dark:text-zinc-400">
 {t('Плитка {} из 4', pickerSlot + 1)}
 </p>
 </div>
 <button
 type="button"
 onClick={() => setPickerSlot(null)}
 aria-label={t('Закрыть')}
 title={t('Закрыть')}
 className="min-w-[40px] min-h-[40px] rounded-xl bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.12] text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer car-transition"
 >
 <X className="w-5 h-5"/>
 </button>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 overflow-y-auto car-scroll min-h-0 pr-0.5">
 {ALL_VEHICLE_METRIC_KEYS.map((key) => {
 const meta = getMetricMeta(key);
 const resolved = resolveMetric(key);
 const toneStyle = TONE_CLASSES[resolved.tone];
 const isCurrent = activeMetrics[pickerSlot] === key;
 const usedElsewhere = activeMetrics.includes(key) && !isCurrent;
 const isInstalled = isCurrent || usedElsewhere;

 return (
 <button
 key={key}
 type="button"
 aria-current={isCurrent ? 'true' : undefined}
 onClick={() => handleSelectMetric(pickerSlot, key)}
 className={`flex items-center gap-3 p-3 rounded-2xl text-left car-transition cursor-pointer ${
                        isCurrent
                          ? toneStyle.bg
                          : 'bg-zinc-100/85 dark:bg-white/[0.05] hover:bg-zinc-200/70 dark:hover:bg-white/[0.1]'
 }`}
 >
 <span
 className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${toneStyle.bg} ${toneStyle.icon}`}
 >
 {meta.renderIcon('w-4 h-4')}
 </span>
 <div className="flex-1 min-w-0">
 <b className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
 {meta.pickerTitle}
 </b>
 <small className="block text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
 {resolved.value}
 {resolved.unit ? ` ${resolved.unit}` : ''}
 {usedElsewhere && (
 <>
 {' · '}
 {t('поменяется местами')}
 </>
 )}
 </small>
 </div>
 {isInstalled && (
 <span
 title={t('Выбран')}
 aria-label={t('Выбран')}
 className="inline-flex items-center justify-center text-[var(--accent-color)] shrink-0"
 >
 <CheckCircle2 className="w-5 h-5"/>
 </span>
 )}
 </button>
 );
 })}
 </div>
 </div>
 </div>,
 modalHostEl ?? document.body,
 )}
 </section>
 );
});
