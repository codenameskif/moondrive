import React from 'react';
import { AlertTriangle, BatteryCharging, Camera, Gauge, Navigation, Thermometer } from 'lucide-react';
import { DEFAULT_OBD_THRESHOLDS } from '../../data/defaults';
import { CURRENCY_OPTIONS } from '../../data/settingsCatalog';
import type {
 CanBusStatus,
 CarTelemetry,
 DistanceUnitMode,
 EcoScoreSummary,
 FatigueStatus,
 GpsReading,
 HomeWidgetStyle,
 InterfaceTheme,
 LanguageCode,
 MaintenanceSettings,
 ObdDiagnosticsState,
 OsmHazardAlert,
 OsmRoadMatch,
 SafetySettings,
 SpeedUnitMode,
 TempUnit,
 WidgetSize,
} from '../../types/launcher';
import { formatDriveDurationShort, getEcoStyleLabel } from '../../utils/longTripAssistant';
import { convTemp, evaluateObdMetricLevel, tempUnitLabel } from '../../utils/obdDiagnostics';
import { formatNumber, t, useLang } from '../../utils/i18n';
import {
 convertDistanceValue,
 convertSpeedValue,
 distanceUnitLabel,
 formatDistanceValue,
 speedUnitLabel,
} from '../../utils/units';
import { WidgetSizeButton } from './WidgetSizeButton';
import { TaxiParkingTimerCard } from './TaxiParkingTimerCard';

function formatHazardLabel(hz: OsmHazardAlert): string {
 const distText =
 hz.distanceM >= 1000
 ? t('{} км', (hz.distanceM / 1000).toFixed(1))
 : t('{} м', hz.distanceM);
 if (hz.kind === 'camera') {
 return hz.maxspeed
 ? t('Камера {} · {}', hz.maxspeed, distText)
 : t('Камера · {}', distText);
 }
 if (hz.kind === 'crossing') {
 return t('Переезд · {}', distText);
 }
 return t('Тоннель · {}', distText);
}

interface SpeedTripWidgetProps {
 size: WidgetSize;
 widgetStyle?: HomeWidgetStyle;
 compactPresentation?: InterfaceTheme;
 taxiMode?: boolean;
 tempUnit?: TempUnit;
 telemetry: CarTelemetry;
 canStatus: CanBusStatus;
 obdState?: ObdDiagnosticsState;
 gps: GpsReading;
 osmRoadInfo?: OsmRoadMatch;
 maintenanceSettings?: MaintenanceSettings;
 safetySettings?: SafetySettings;
 ecoSummary?: EcoScoreSummary;
 fatigueStatus?: FatigueStatus;
 onMarkRested?: () => void;
 speedUnit?: SpeedUnitMode;
 distanceUnit?: DistanceUnitMode;
 language?: LanguageCode;
 onCycleSize: () => void;
 onOpenParking?: () => void;
}

export const SpeedTripWidget = React.memo<SpeedTripWidgetProps>(({
 size,
 widgetStyle = 'compact',
 compactPresentation,
 taxiMode = false,
 tempUnit = 'c',
 telemetry,
 canStatus,
 obdState,
 gps,
 osmRoadInfo,
 maintenanceSettings,
 safetySettings,
 ecoSummary,
 fatigueStatus,
 onMarkRested,
 speedUnit = 'auto',
 distanceUnit = 'same',
 language = 'auto',
 onCycleSize,
 onOpenParking,
}) => {
 useLang();
 const isExpandedStyle = widgetStyle === 'expanded';
 const rawSpeedKmh = telemetry.speedKmh ?? gps.speedKmh;
 const speedValue = convertSpeedValue(rawSpeedKmh, speedUnit, language);
 const speedLabel = speedUnitLabel(speedUnit, language);
 const distLabel = distanceUnitLabel(distanceUnit, speedUnit, language);
 const speedSourceLabel =
 telemetry.speedKmh !== null ? 'OBD / CAN' : gps.speedKmh !== null ? 'GPS' : t('Нет связи');
 const compactSpeedSource =
 telemetry.speedKmh !== null ? 'OBD' : gps.speedKmh !== null ? 'GPS' : null;

 const roadAssistEnabled = safetySettings?.osmRoadAssistEnabled ?? true;
 const useRoadLimit = safetySettings?.osmUseRoadLimit ?? true;
 const speedLimitAlert = safetySettings?.speedLimitAlert ?? true;
 const liveRoadLimitKmh = roadAssistEnabled ? (osmRoadInfo?.speedLimitKmh ?? null) : null;
 const lastKnownLimitKmh = roadAssistEnabled
 ? (osmRoadInfo?.lastKnownSpeedLimitKmh ?? null)
 : null;
 const manualLimitKmh =
 roadAssistEnabled && speedLimitAlert ? (safetySettings?.speedLimitKmh ?? null) : null;

 const limitSource: 'osm' | 'last' | 'manual' | null =
 liveRoadLimitKmh !== null
 ? 'osm'
 : lastKnownLimitKmh !== null
 ? 'last'
 : manualLimitKmh !== null
 ? 'manual'
 : null;
 const activeRoadLimitKmh =
 limitSource === 'osm'
 ? liveRoadLimitKmh
 : limitSource === 'last'
 ? lastKnownLimitKmh
 : manualLimitKmh;
 const roadLimitDisplay =
 activeRoadLimitKmh !== null ? convertSpeedValue(activeRoadLimitKmh, speedUnit, language) : null;
 const roadLimitTitle =
 roadLimitDisplay === null
 ? undefined
 : limitSource === 'osm'
 ? t('Ограничение скорости: {}', roadLimitDisplay)
 : limitSource === 'last'
 ? t('Последний известный лимит: {}', roadLimitDisplay)
 : t('Заданный вручную лимит: {}', roadLimitDisplay);
 const roadLimitRingClass =
 limitSource === 'osm'
 ? 'border-red-600 bg-white text-zinc-900'
 : limitSource === 'last'
 ? 'border-red-500/75 bg-white/95 text-zinc-800'
        : 'border-red-500/60 border-dashed bg-white/90 text-zinc-700';

 const roadStreetName = roadAssistEnabled ? (osmRoadInfo?.streetName ?? null) : null;
 const roadInTunnel = roadAssistEnabled && Boolean(osmRoadInfo?.inTunnel);
 const roadHazard =
 roadAssistEnabled && (safetySettings?.osmHazardAlertsEnabled ?? true)
 ? (osmRoadInfo?.upcomingHazard ?? null)
 : null;
 const speedTolerance = safetySettings?.osmSpeedToleranceKmh ?? 10;
 const effectiveThresholdKmh =
 roadAssistEnabled && useRoadLimit && (liveRoadLimitKmh ?? lastKnownLimitKmh) !== null
 ? (liveRoadLimitKmh ?? lastKnownLimitKmh)! + speedTolerance
 : speedLimitAlert && safetySettings?.speedLimitKmh
 ? safetySettings.speedLimitKmh
 : null;
 const isOverRoadLimit =
 effectiveThresholdKmh !== null &&
 rawSpeedKmh !== null &&
 rawSpeedKmh > effectiveThresholdKmh;

 const rpmValue =
 telemetry.rpm ??
 (typeof obdState?.values.rpm === 'number' && Number.isFinite(obdState.values.rpm)
 ? Math.round(obdState.values.rpm)
 : null);

 const fuelPct =
 telemetry.fuelLevelPct ??
 (typeof obdState?.values.fuel === 'number' && Number.isFinite(obdState.values.fuel)
 ? Math.round(obdState.values.fuel)
 : null);

 const consL100 =
 typeof obdState?.values.cons === 'number' && Number.isFinite(obdState.values.cons)
 ? obdState.values.cons
 : null;

 const fuelPrice = maintenanceSettings?.fuelPrice ?? 205;
 const currencySymbol = t(
 CURRENCY_OPTIONS.find((c) => c.code === maintenanceSettings?.currency)?.symbol ?? '₸',
 );

 const fuelSpentCost =
 telemetry.tripFuelLiters !== null && Number.isFinite(telemetry.tripFuelLiters)
 ? telemetry.tripFuelLiters * fuelPrice
 : null;

 const fuelCostText =
 fuelSpentCost === null
 ? '—'
 : fuelSpentCost < 100
 ? `${fuelSpentCost.toFixed(1)} ${currencySymbol}`
 : `${formatNumber(Math.round(fuelSpentCost))} ${currencySymbol}`;

 const fuelPctText = fuelPct !== null ? `${Math.round(fuelPct)}%` : '—';
 const tripKmText =
 telemetry.tripKm !== null
 ? formatDistanceValue(telemetry.tripKm, distanceUnit, speedUnit, language, 1)
 : '—';
 const odoConverted = convertDistanceValue(telemetry.odometerKm, distanceUnit, speedUnit, language);
 const avgSpeedConverted = convertSpeedValue(telemetry.avgSpeedKmh, speedUnit, language);

 const alertsEnabled = safetySettings?.obdAlertsEnabled ?? true;
 const thresholds = safetySettings?.obdThresholds ?? DEFAULT_OBD_THRESHOLDS;
 const voltVal = telemetry.voltage12v ?? obdState?.values.volt ?? null;
 const coolantValC =
 typeof telemetry.coolantTempC === 'number' && Number.isFinite(telemetry.coolantTempC)
 ? telemetry.coolantTempC
 : typeof obdState?.values.coolant === 'number' && Number.isFinite(obdState.values.coolant)
 ? obdState.values.coolant
 : null;
 const coolantDisplay =
 coolantValC !== null ? `${Math.round(convTemp(coolantValC, tempUnit))}` : '—';
 const rpmLevel = evaluateObdMetricLevel('rpm', rpmValue, thresholds, alertsEnabled);
 const fuelLevel = evaluateObdMetricLevel('fuel', fuelPct, thresholds, alertsEnabled);
 const voltLevel = evaluateObdMetricLevel('voltage', voltVal, thresholds, alertsEnabled);
 const coolantLevel = evaluateObdMetricLevel('coolant', coolantValC, thresholds, alertsEnabled);
 const textTone = (lvl: 'ok' | 'warn' | 'bad') =>
 lvl === 'bad'
 ? 'text-red-500'
 : lvl === 'warn'
 ? 'text-amber-500'
 : 'text-zinc-900 dark:text-zinc-100';

 const ecoEnabled = safetySettings?.ecoScoreEnabled ?? true;
 const ecoToneClass =
 !ecoSummary || ecoSummary.sampleCount === 0
 ? 'text-zinc-500 dark:text-zinc-400'
 : ecoSummary.style === 'smooth'
 ? 'text-emerald-600 dark:text-emerald-400'
 : ecoSummary.style === 'moderate'
 ? 'text-amber-600 dark:text-amber-400'
 : 'text-red-600 dark:text-red-400';
 const ecoLabelText =
 ecoSummary && ecoSummary.sampleCount > 0
 ? getEcoStyleLabel(ecoSummary.style)
 : t('Ожидание');
 const fatigueActive = Boolean(fatigueStatus?.enabled);
 const fatigueLabelText = fatigueStatus?.due
 ? t('Пора отдохнуть')
 : fatigueStatus && fatigueStatus.drivingMinutes > 0
 ? t('Отдых через {}', formatDriveDurationShort(fatigueStatus.remainingMinutes))
 : t('Отдых через {}', formatDriveDurationShort(fatigueStatus?.limitMinutes ?? 120));

 // The main speed readout lives in the Signature hero. Keep all trip data
 // in this same expandable widget; its full view is still the original widget.
 if (size === 'compact' && (compactPresentation === 'signature' || compactPresentation === 'obsidian')) {
   const metrics = [
     { label: t('ОЖ'), value: coolantValC === null ? '—' : coolantDisplay + tempUnitLabel(tempUnit), icon: Thermometer, level: coolantLevel },
     { label: t('АКБ 12В'), value: voltVal === null || !Number.isFinite(voltVal) ? '—' : t('{} В', voltVal.toFixed(1)), icon: BatteryCharging, level: voltLevel },
     { label: t('Проехал'), value: tripKmText, icon: Navigation, level: 'ok' as const },
     { label: t('Потрачено'), value: fuelCostText, icon: null, level: 'ok' as const },
   ];
   return <section className="md-card signature-trip-card" data-signature-trip={compactPresentation} data-gesture-ignore="true">
     <div className="signature-trip-heading">
       <span><Gauge size={17} />{t('Поездка и скорость')}</span>
       {roadLimitDisplay !== null && <span title={roadLimitTitle} className={`signature-trip-limit rounded-full border-[2.5px] font-mono-tabular font-bold flex items-center justify-center shrink-0 ${roadLimitRingClass}`}>{roadLimitDisplay}</span>}
       <WidgetSizeButton size={size} onCycle={onCycleSize} />
     </div>
     <div className="signature-trip-metrics">
       {metrics.map(metric => <div key={metric.label} className="signature-trip-metric" data-level={metric.level}>
         <span>{metric.icon && <metric.icon size={14} aria-hidden="true"/>}{metric.label}</span>
         <strong className="font-mono-tabular">{metric.value}</strong>
       </div>)}
     </div>
     <div className="signature-trip-secondary">
       <span>{t('Топливо')} <strong className={textTone(fuelLevel)}>{fuelPctText}</strong></span>
       <span>{t('Обороты')} <strong className={textTone(rpmLevel)}>{rpmValue ?? '—'}</strong></span>
       {isExpandedStyle && <span>{t('Средняя')} <strong>{avgSpeedConverted === null ? '—' : avgSpeedConverted + ' ' + speedLabel}</strong></span>}
       {ecoEnabled && ecoSummary && ecoSummary.sampleCount > 0 && <span className={ecoToneClass}>{t('Eco {}', ecoSummary.score)}</span>}
     </div>
     {(roadHazard || roadInTunnel || roadStreetName || fatigueStatus?.due) && <div className="signature-trip-road" data-warning={Boolean(roadHazard || roadInTunnel || fatigueStatus?.due)}>
       {(roadHazard || roadInTunnel || fatigueStatus?.due) ? <AlertTriangle size={14}/> : <Navigation size={14}/>}
       <span>{roadHazard ? formatHazardLabel(roadHazard) : fatigueStatus?.due ? t('Пора отдохнуть') : roadInTunnel ? t('В тоннеле') : roadStreetName}</span>
     </div>}
   </section>;
 }
 if (size === 'column' && taxiMode) {
 return (
 <div className="taxi-speed-stack flex flex-col gap-2.5 h-full min-h-0">
 <TaxiParkingTimerCard size={size} onCycleSize={onCycleSize} onOpenParking={onOpenParking} />

 <section
 data-taxi-speed-card="true"
 data-gesture-ignore="true"
 className={`taxi-speed-card md-card flex-1 min-h-0 flex flex-col overflow-y-auto overflow-x-hidden gap-2 car-scroll ${
 isExpandedStyle ? 'p-4' : 'p-3.5 sm:p-4'
 }`}
 >
 <div className="taxi-speed-readout flex flex-col justify-center items-center text-center" data-taxi-speed-readout="true">
 <div className="taxi-speed-line flex items-baseline justify-center gap-2.5 min-w-0">
 <span
 className={`taxi-speed-value font-mono-tabular font-bold tracking-tighter shrink-0 ${
 isOverRoadLimit
 ? 'text-red-500 dark:text-red-400'
 : 'text-zinc-900 dark:text-zinc-100'
 }`}
 >
 {speedValue !== null ? speedValue : '—'}
 </span>
 <span className="taxi-speed-unit text-base sm:text-lg font-semibold text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
 {speedLabel}
 </span>
 </div>
 {(roadStreetName || roadHazard || roadInTunnel) && (
 <div className="mt-2 flex flex-col gap-0.5 min-w-0 max-w-full">
 {roadStreetName && (
 <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
 {roadStreetName}
 </div>
 )}
 {(roadHazard || roadInTunnel) && (
 <div className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 min-w-0 max-w-full">
 {roadHazard?.kind === 'camera' ? (
 <Camera className="w-3.5 h-3.5 shrink-0"/>
 ) : (
 <AlertTriangle className="w-3.5 h-3.5 shrink-0"/>
 )}
 <span className="truncate">
 {roadHazard ? formatHazardLabel(roadHazard) : t('В тоннеле')}
 </span>
 </div>
 )}
 </div>
 )}
 </div>

 <div className="taxi-speed-metrics shrink-0 grid grid-cols-2 gap-2" data-taxi-speed-metrics="true">
 <div className="taxi-speed-metric rounded-2xl px-3.5 py-2.5 bg-cyan-500/[0.08] dark:bg-cyan-500/[0.11] min-w-0 flex flex-col justify-between gap-2">
 <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
 <Thermometer className="w-4 h-4 shrink-0" />
 <span className="truncate">{t('ОЖ')}</span>
 </div>
 <div className={`flex items-baseline gap-1 font-mono-tabular font-bold leading-none ${coolantLevel === 'bad' ? 'text-red-500' : coolantLevel === 'warn' ? 'text-amber-500' : 'text-zinc-900 dark:text-zinc-100'}`}>
 <span className="text-xl sm:text-2xl truncate">{coolantDisplay}</span>
 <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0">{tempUnitLabel(tempUnit)}</span>
 </div>
 </div>

 <div className="taxi-speed-metric rounded-2xl px-3.5 py-2.5 bg-emerald-500/[0.08] dark:bg-emerald-500/[0.11] min-w-0 flex flex-col justify-between gap-2">
 <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
 <BatteryCharging className="w-4 h-4 shrink-0" />
 <span className="truncate">{t('АКБ 12В')}</span>
 </div>
 <div className={`flex items-baseline gap-1 font-mono-tabular font-bold leading-none ${voltLevel === 'bad' ? 'text-red-500' : voltLevel === 'warn' ? 'text-amber-500' : 'text-zinc-900 dark:text-zinc-100'}`}>
 <span className="text-xl sm:text-2xl truncate">{voltVal !== null ? voltVal.toFixed(1) : '—'}</span>
 <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0">{t('В')}</span>
 </div>
 </div>

 <div className="taxi-speed-metric rounded-2xl px-3.5 py-2.5 bg-zinc-100/85 dark:bg-white/[0.05] min-w-0 flex flex-col justify-between gap-2">
 <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
 {t('Проехал')}
 </div>
 <div className="taxi-speed-metric-value font-mono-tabular text-lg sm:text-[21px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
 {tripKmText}
 </div>
 </div>

 <div className="taxi-speed-metric rounded-2xl px-3.5 py-2.5 bg-zinc-100/85 dark:bg-white/[0.05] min-w-0 flex flex-col justify-between gap-2">
 <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
 {t('Потрачено')}
 </div>
 <div className="taxi-speed-metric-value font-mono-tabular text-lg sm:text-[21px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
 {fuelCostText}
 </div>
 </div>
 </div>
 </section>
 </div>
 );
 }

 return (
 <section
 className={`md-card flex flex-col justify-between h-full min-h-0 overflow-hidden ${
 isExpandedStyle ? 'gap-2' : 'gap-1'
 } ${
 size === 'full'
 ? 'p-4 sm:p-6'
 : size === 'compact'
 ? isExpandedStyle
 ? 'p-3.5 lg:p-4'
 : 'p-3 lg:p-3.5'
 : isExpandedStyle
 ? 'p-4'
 : 'p-3.5 sm:p-4'
 }`}
 >
 {/* Compact trip card */}
 {size === 'compact' && (
 <>
 <div className="vision-trip-label"><Gauge size={18} /> {t('Поездка и скорость')}</div>
 <div className="vision-trip-speed flex-1 min-h-0 flex items-stretch justify-between gap-2">
 <div className="flex-1 min-w-0 flex items-center overflow-hidden">
 <div className="flex items-end gap-1.5 min-w-0">
 <span
 className={`font-mono-tabular font-bold leading-[0.82] tracking-tighter ${
 isOverRoadLimit
 ? 'text-red-500 dark:text-red-400'
 : 'text-zinc-900 dark:text-zinc-100'
 } ${
 speedValue !== null && String(speedValue).length >= 3
 ? 'text-[60px] sm:text-[70px] lg:text-[80px] xl:text-[90px]'
 : 'text-[68px] sm:text-[78px] lg:text-[88px] xl:text-[98px]'
 }`}
 >
 {speedValue !== null ? speedValue : '—'}
 </span>
 <div className="flex flex-col items-start justify-end leading-none pb-0.5 shrink-0">
 {compactSpeedSource && (
 <span className="font-mono-tabular text-[10px] font-semibold tracking-wider px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.08] text-zinc-500 dark:text-zinc-300 leading-none mb-1">
 {compactSpeedSource}
 </span>
 )}
 <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 leading-none">
 {speedLabel}
 </span>
 </div>
 </div>
 </div>

 <div className="flex flex-col items-end justify-between shrink-0">
 <div className="flex items-center gap-1.5">
 {roadLimitDisplay !== null && (
 <span
 title={roadLimitTitle}
 className={`w-8 h-8 rounded-full border-[2.5px] font-mono-tabular text-xs font-bold flex items-center justify-center leading-none shrink-0 shadow-sm ${roadLimitRingClass}`}
 >
 {roadLimitDisplay}
 </span>
 )}
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>

 <div className="text-right">
 <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-none">
 {t('Обороты')}
 </div>
 <div className={`font-mono-tabular text-xs sm:text-sm font-bold leading-none whitespace-nowrap mt-0.5 ${textTone(rpmLevel)}`}>
 {rpmValue !== null ? (
 <>
 {rpmValue}{' '}
 <span className="text-[10px] font-normal text-zinc-500 dark:text-zinc-400">
 rpm
 </span>
 </>
 ) : (
 '—'
 )}
 </div>
 {ecoEnabled && ecoSummary && ecoSummary.sampleCount > 0 && (
 <div className={`font-mono-tabular text-[10px] font-semibold leading-none mt-1 whitespace-nowrap ${ecoToneClass}`}>
 {t('Eco {}', ecoSummary.score)}
 </div>
 )}
 </div>
 </div>
 </div>

 {(roadHazard || roadInTunnel || roadStreetName || fatigueStatus?.due) && (
 <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] leading-none py-0.5 min-w-0 shrink-0">
 {roadHazard ? (
 <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400 min-w-0">
 {roadHazard.kind === 'camera' ? (
 <Camera className="w-3 h-3 shrink-0"/>
 ) : (
 <AlertTriangle className="w-3 h-3 shrink-0"/>
 )}
 <span className="truncate">{formatHazardLabel(roadHazard)}</span>
 </span>
 ) : fatigueStatus?.due ? (
 <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400 min-w-0">
 <AlertTriangle className="w-3 h-3 shrink-0"/>
 <span className="truncate">{t('Пора отдохнуть · {}', formatDriveDurationShort(fatigueStatus.drivingMinutes))}</span>
 </span>
 ) : roadInTunnel ? (
 <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400 min-w-0">
 <AlertTriangle className="w-3 h-3 shrink-0"/>
 <span className="truncate">{t('В тоннеле')}</span>
 </span>
 ) : (
 <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 min-w-0">
 <Navigation className="w-2.5 h-2.5 shrink-0 opacity-70" fill="currentColor"/>
 <span className="truncate">{roadStreetName}</span>
 </span>
 )}
 {(roadHazard || roadInTunnel || fatigueStatus?.due) && roadStreetName && (
 <span className="text-zinc-400 dark:text-zinc-500 truncate max-w-[45%]">
 {roadStreetName}
 </span>
 )}
 </div>
 )}

 <div
            className={`grid gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-100/80 dark:bg-white/[0.05] shrink-0 ${
 isExpandedStyle ? 'grid-cols-4' : 'grid-cols-3'
 }`}
 >
 <div className="min-w-0">
 <div className="text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 leading-none truncate">
 {t('Топливо')}
 </div>
 <div className={`font-mono-tabular text-sm sm:text-[15px] font-bold leading-tight mt-0.5 truncate ${textTone(fuelLevel)}`}>
 {fuelPctText}
 </div>
 </div>
 <div className="min-w-0 text-center">
 <div className="text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 leading-none truncate">
 {t('Проехал')}
 </div>
 <div className="font-mono-tabular text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight mt-0.5 truncate">
 {tripKmText}
 </div>
 </div>
 {isExpandedStyle && (
 <div className="min-w-0 text-center">
 <div className="text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 leading-none truncate">
 {t('Средняя')}
 </div>
 <div className="font-mono-tabular text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight mt-0.5 truncate">
 {avgSpeedConverted !== null ? `${avgSpeedConverted} ${speedLabel}` : '—'}
 </div>
 </div>
 )}
 <div className="min-w-0 text-right">
 <div className="text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 leading-none truncate">
 {t('Потрачено')}
 </div>
 <div className="font-mono-tabular text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight mt-0.5 truncate">
 {fuelCostText}
 </div>
 </div>
 </div>
 </>
 )}


 {size === 'column' && !taxiMode && (
 <>
 <div className="flex items-start justify-between gap-2 shrink-0">
 <div className="flex-1 min-w-0">
 <div className="flex items-baseline gap-2">
 <span
 className={`font-mono-tabular text-[5.25rem] sm:text-8xl font-bold leading-[0.82] tracking-tighter ${
 isOverRoadLimit
 ? 'text-red-500 dark:text-red-400'
 : 'text-zinc-900 dark:text-zinc-100'
 }`}
 >
 {speedValue !== null ? speedValue : '—'}
 </span>
 <span className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">
 {speedLabel}
 </span>
 </div>
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 truncate">
 {speedSourceLabel}
 {roadStreetName ? ` · ${roadStreetName}` : ''}
 </div>
 {(roadHazard || roadInTunnel) && (
 <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 min-w-0 max-w-full">
 {roadHazard?.kind === 'camera' ? (
 <Camera className="w-3.5 h-3.5 shrink-0"/>
 ) : (
 <AlertTriangle className="w-3.5 h-3.5 shrink-0"/>
 )}
 <span className="truncate">
 {roadHazard ? formatHazardLabel(roadHazard) : t('В тоннеле')}
 </span>
 </div>
 )}
 </div>

 <div className="flex items-center gap-2 shrink-0">
 {roadLimitDisplay !== null && (
 <span
 title={roadLimitTitle}
 className={`w-10 h-10 rounded-full border-[3px] font-mono-tabular text-base font-bold flex items-center justify-center leading-none shrink-0 ${roadLimitRingClass}`}
 >
 {roadLimitDisplay}
 </span>
 )}
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>
 </div>

 <div className="flex-1 min-h-0 flex items-center">
 <div className="w-full grid grid-cols-2 gap-0">
              <div className="px-3 py-3 sm:px-3.5 sm:py-3.5 border-b border-r border-zinc-200/80 dark:border-zinc-700/80 min-w-0">
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
 {t('Обороты')}
 </div>
 <div className={`font-mono-tabular text-lg sm:text-xl font-bold mt-0.5 truncate ${textTone(rpmLevel)}`}>
 {rpmValue !== null ? rpmValue : '—'}
 </div>
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">rpm</div>
 </div>

              <div className="px-3 py-3 sm:px-3.5 sm:py-3.5 border-b border-zinc-200/80 dark:border-zinc-700/80 min-w-0">
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
 {t('Расход / Заряд')}
 </div>
 <div className="font-mono-tabular text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
 {consL100 !== null
 ? consL100.toFixed(1)
 : telemetry.batterySoc !== null
 ? `${telemetry.batterySoc}%`
 : '—'}
 </div>
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
 {consL100 !== null
 ? t('л/100 км')
 : telemetry.batterySoc !== null
 ? t('заряд (SOC)')
 : t('л/100 · SOC')}
 </div>
 </div>

              <div className="px-3 py-3 sm:px-3.5 sm:py-3.5 border-r border-zinc-200/80 dark:border-zinc-700/80 min-w-0">
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
 {t('Одометр OBD/CAN')}
 </div>
 <div className="font-mono-tabular text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
 {odoConverted !== null ? formatNumber(Math.round(odoConverted)) : '—'}
 </div>
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
 {t('Пробег, {}', distLabel)}
 </div>
 </div>

 <div className="px-3 py-3 sm:px-3.5 sm:py-3.5 min-w-0">
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
 {t('Бортсеть 12V')}
 </div>
 <div className={`font-mono-tabular text-lg sm:text-xl font-bold mt-0.5 truncate ${textTone(voltLevel)}`}>
 {voltVal !== null ? t('{} В', voltVal.toFixed(1)) : '—'}
 </div>
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
 {t('Напряжение')}
 </div>
 </div>
 </div>
 </div>

 {(ecoEnabled || fatigueActive) && (
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-700/80 text-[11px] shrink-0 min-w-0">
 {ecoEnabled && ecoSummary ? (
 <span className="truncate min-w-0">
 <span className="text-zinc-500 dark:text-zinc-400">{t('Eco-стиль')}: </span>
 <span className={`font-mono-tabular font-bold ${ecoToneClass}`}>
 {ecoSummary.sampleCount > 0 ? `${ecoSummary.score} · ${ecoLabelText}` : ecoLabelText}
 </span>
 </span>
 ) : (
 <span />
 )}
 {fatigueActive && fatigueStatus && (
 <span
 className={`font-mono-tabular truncate shrink-0 ${
 fatigueStatus.due
 ? 'font-bold text-amber-600 dark:text-amber-400'
 : 'text-zinc-500 dark:text-zinc-400'
 }`}
 >
 {fatigueStatus.drivingMinutes > 0 ? (
 <>
 {t('За рулём {}', formatDriveDurationShort(fatigueStatus.drivingMinutes))}
 {' · '}
 {fatigueLabelText}
 </>
 ) : (
 fatigueLabelText
 )}
 </span>
 )}
 </div>
 )}

          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-zinc-100 dark:border-zinc-700/80 shrink-0">
 <div className="min-w-0">
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{t('Топливо')}</div>
 <div className={`font-mono-tabular text-xs sm:text-sm font-bold truncate ${textTone(fuelLevel)}`}>
 {fuelPctText}
 </div>
 </div>
 <div className="min-w-0 text-center">
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{t('Проехал')}</div>
 <div className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
 {tripKmText}
 </div>
 </div>
 <div className="min-w-0 text-right">
 <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{t('Потрачено')}</div>
 <div className="font-mono-tabular text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
 {fuelCostText}
 </div>
 </div>
 </div>
 </>
 )}

 {/* FULL (6/6): Maximum trip & OBD/CAN telemetry */}
 {size === 'full' && (
 <>
 <div className="flex items-center justify-end gap-1.5 shrink-0">
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>

 <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[0.85fr_1.35fr] gap-6 items-center">
 <div className="flex flex-col items-center justify-center text-center py-3">
 <div
 className={`font-mono-tabular text-8xl sm:text-[7.5rem] font-bold leading-none tracking-tight ${
 isOverRoadLimit
 ? 'text-red-500 dark:text-red-400'
 : 'text-zinc-900 dark:text-zinc-100'
 }`}
 >
 {speedValue !== null ? speedValue : '—'}
 </div>
 <div className="text-sm font-semibold text-zinc-600 dark:text-zinc-400 mt-2">
 {speedLabel} · {speedSourceLabel}
 </div>
 {(roadLimitDisplay !== null || roadStreetName || roadHazard || roadInTunnel) && (
 <div className="mt-3 flex flex-wrap items-center justify-center gap-2 max-w-full">
 {roadLimitDisplay !== null && (
 <span
 title={roadLimitTitle}
 className={`w-10 h-10 rounded-full border-[3px] font-mono-tabular text-base font-bold flex items-center justify-center leading-none shrink-0 ${roadLimitRingClass}`}
 >
 {roadLimitDisplay}
 </span>
 )}
 {roadStreetName && (
 <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-[220px]">
 {roadStreetName}
 </span>
 )}
 {(roadHazard || roadInTunnel) && (
 <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-semibold">
 {roadHazard?.kind === 'camera' ? (
 <Camera className="w-3.5 h-3.5 shrink-0"/>
 ) : (
 <AlertTriangle className="w-3.5 h-3.5 shrink-0"/>
 )}
 <span>{roadHazard ? formatHazardLabel(roadHazard) : t('В тоннеле')}</span>
 </span>
 )}
 </div>
 )}
 </div>

 <div className="grid grid-cols-2 sm:grid-cols-3 gap-0">
              <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-r border-zinc-200/80 dark:border-zinc-700/80">
 <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Обороты (RPM)')}</div>
 <div className={`font-mono-tabular text-2xl sm:text-[1.75rem] font-bold mt-1 ${textTone(rpmLevel)}`}>
 {rpmValue !== null ? `${rpmValue}` : '—'}
 </div>
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400">rpm</div>
 </div>

              <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b sm:border-r border-zinc-200/80 dark:border-zinc-700/80">
 <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Расход / Топливо')}</div>
 <div className={`font-mono-tabular text-2xl sm:text-[1.75rem] font-bold mt-1 ${consL100 !== null ? 'text-zinc-900 dark:text-zinc-100' : textTone(fuelLevel)}`}>
 {consL100 !== null ? `${consL100.toFixed(1)}` : fuelPctText}
 </div>
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
 {consL100 !== null ? t('л/100 км') : t('Уровень бака')}
 </div>
 </div>

              <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-r sm:border-r-0 border-zinc-200/80 dark:border-zinc-700/80">
 <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Одометр')}</div>
 <div className="font-mono-tabular text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
 {odoConverted !== null ? formatNumber(Math.round(odoConverted)) : '—'}
 </div>
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{t('Пробег, {}', distLabel)}</div>
 </div>

              <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b sm:border-b-0 sm:border-r border-zinc-200/80 dark:border-zinc-700/80">
 <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Бортсеть 12V')}</div>
 <div className={`font-mono-tabular text-xl font-bold mt-1 ${textTone(voltLevel)}`}>
 {voltVal !== null ? t('{} В', voltVal.toFixed(1)) : '—'}
 </div>
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{t('Напряжение')}</div>
 </div>

              <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-r border-zinc-200/80 dark:border-zinc-700/80">
 <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Ср. скорость / В пути')}</div>
 <div className="font-mono-tabular text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
 {avgSpeedConverted !== null ? `${avgSpeedConverted}` : '—'} /{' '}
 {telemetry.driveMinutes !== null ? t('{}м', telemetry.driveMinutes) : '—'}
 </div>
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{t('{} · время', speedLabel)}</div>
 </div>

 <div className="px-4 py-3.5 sm:px-5 sm:py-4">
 <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Шина CAN / DTC')}</div>
 <div className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100 mt-1 truncate">
 {canStatus.dtcCount === null
 ? '—'
 : canStatus.dtcCount === 0
 ? t('0 кодов')
 : canStatus.dtcCodes.join(', ')}
 </div>
 <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
 {canStatus.protocol || t('Не подключено')}
 </div>
 </div>
 </div>
 </div>

 {(ecoEnabled || fatigueActive) && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-700/80 text-xs shrink-0">
 {ecoEnabled && ecoSummary && (
 <div className="flex items-center gap-2 min-w-0">
 <span className="text-zinc-500 dark:text-zinc-400">{t('Плавность (Eco-score)')}:</span>
 <span className={`font-mono-tabular font-bold ${ecoToneClass}`}>
 {ecoSummary.sampleCount > 0 ? `${ecoSummary.score} / 100 · ${ecoLabelText}` : ecoLabelText}
 </span>
 </div>
 )}
 {fatigueActive && fatigueStatus && (
 <div className="flex items-center gap-2.5 ml-auto">
 <span
 className={`font-mono-tabular ${
 fatigueStatus.due
 ? 'font-bold text-amber-600 dark:text-amber-400'
 : 'text-zinc-600 dark:text-zinc-300'
 }`}
 >
 {fatigueStatus.drivingMinutes > 0 ? (
 <>
 {t('За рулём {}', formatDriveDurationShort(fatigueStatus.drivingMinutes))}
 {' · '}
 {fatigueLabelText}
 </>
 ) : (
 fatigueLabelText
 )}
 </span>
 {fatigueStatus.drivingMinutes > 0 && onMarkRested && (
 <button
 type="button"
 onClick={onMarkRested}
 className="min-h-[30px] px-2.5 rounded-lg bg-zinc-100 dark:bg-[#222222] hover:bg-zinc-200 dark:hover:bg-[#2A2A2A] text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 cursor-pointer"
 >
 {t('Я отдохнул')}
 </button>
 )}
 </div>
 )}
 </div>
 )}

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-700/80 shrink-0">
 <div>
 <div className="text-xs text-zinc-500 dark:text-zinc-400">{t('Топливо')}</div>
 <div className={`font-mono-tabular text-lg font-bold ${textTone(fuelLevel)}`}>
 {fuelPctText}
 </div>
 </div>
 <div className="text-center">
 <div className="text-xs text-zinc-500 dark:text-zinc-400">{t('Проехал')}</div>
 <div className="font-mono-tabular text-lg font-bold text-zinc-900 dark:text-zinc-100">
 {tripKmText}
 </div>
 </div>
 <div className="text-right">
 <div className="text-xs text-zinc-500 dark:text-zinc-400">
 {t('Потрачено')}
 {telemetry.tripFuelLiters !== null && (
 <span className="ml-1 text-[11px] text-zinc-400 dark:text-zinc-400">
 {t('({} л)', telemetry.tripFuelLiters.toFixed(2))}
 </span>
 )}
 </div>
 <div className="font-mono-tabular text-lg font-bold text-zinc-900 dark:text-zinc-100">
 {fuelCostText}
 </div>
 </div>
 </div>
 </>
 )}
 </section>
 );
});
