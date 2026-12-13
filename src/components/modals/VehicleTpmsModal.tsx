import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  Gauge,
  RefreshCw,
  Thermometer,
  X,
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  TempUnit,
  TpmsBridgeStatus,
  TpmsUnit,
} from '../../types/launcher';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import {
  formatTpmsValue,
  getTireSeverity,
  getWorstTireSeverity,
  hasTpmsReadings,
  tpmsUnitShort,
  type TireCornerKey,
  type TireSeverity,
} from '../../utils/tpms';
import { getAppLocale, t, useLang } from '../../utils/i18n';
import { SegmentedSwitch } from '../SegmentedSwitch';

const CarSchematicSvg = lazy(() =>
  import('../CarSchematicSvg').then((m) => ({ default: m.CarSchematicSvg })),
);

interface VehicleTpmsModalProps {
  open: boolean;
  onClose: () => void;
  vehicleName: string;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  tpmsStatus?: TpmsBridgeStatus;
  tpmsUnit: TpmsUnit;
  tempUnit: TempUnit;
  onChangeTpmsUnit: (unit: TpmsUnit) => void;
  onConnectBleTpms?: () => void;
  onDisconnectBleTpms?: () => void;
  onCalibrateTpms?: () => boolean;
  onOpenTelemetry?: () => void;
}

function getCornerMeta(corner: TireCornerKey): { code: string; title: string; axleLabel: string } {
  switch (corner) {
    case 'fl':
      return { code: t('ПЛ'), title: t('Переднее левое'), axleLabel: t('Передняя ось') };
    case 'fr':
      return { code: t('ПП'), title: t('Переднее правое'), axleLabel: t('Передняя ось') };
    case 'rl':
      return { code: t('ЗЛ'), title: t('Заднее левое'), axleLabel: t('Задняя ось') };
    case 'rr':
    default:
      return { code: t('ЗП'), title: t('Заднее правое'), axleLabel: t('Задняя ось') };
  }
}

const SCALE_MIN_BAR = 1.2;
const SCALE_MAX_BAR = 4.0;

function pressureFillPercent(bar: number | null): number {
  if (bar === null || !Number.isFinite(bar)) return 0;
  const clamped = Math.min(SCALE_MAX_BAR, Math.max(SCALE_MIN_BAR, bar));
  return Math.round(((clamped - SCALE_MIN_BAR) / (SCALE_MAX_BAR - SCALE_MIN_BAR)) * 100);
}

function getTireStatusLabel(
  tire: CarTelemetry['tiresBar'][TireCornerKey],
  sev: TireSeverity,
): string {
  if (tire.bar === null || !Number.isFinite(tire.bar)) return t('Нет данных');
  if (sev === 'crit') {
    return tire.bar < 1.6 ? t('Критично низкое') : t('Критично высокое');
  }
  if (sev === 'warn') {
    return tire.bar < 1.9 ? t('Ниже нормы') : t('Выше нормы');
  }
  return t('Норма');
}

function formatAxleSpread(
  a: number | null,
  b: number | null,
  unit: TpmsUnit,
): { text: string; warn: boolean } {
  if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) {
    return { text: '—', warn: false };
  }
  const diffBar = Math.abs(a - b);
  const warn = diffBar >= 0.3;
  if (unit === 'psi') {
    return { text: `${Math.round(diffBar * 14.5038)} psi`, warn };
  }
  return { text: `${diffBar.toFixed(1)} bar`, warn };
}

function formatSourceSummary(
  canStatus: CanBusStatus,
  tpmsStatus: TpmsBridgeStatus | undefined,
  hasData: boolean,
): string {
  const isBt =
    tpmsStatus?.connected &&
    (tpmsStatus.source === 'ble-tpms' || tpmsStatus.source === 'android-bt-tpms');

  let base = t('Ожидание датчиков');
  if (isBt) {
    base = t('Bluetooth TPMS · {}', tpmsStatus?.deviceName || t('Датчики шин'));
  } else if (canStatus.connected) {
    base = t('OBD-II / CAN · {}', canStatus.adapterName || canStatus.protocol || t('Подключено'));
  } else if (hasData) {
    base = t('Кэш последних замеров');
  }

  const ts = tpmsStatus?.lastFrameAt ?? canStatus.lastFrameAt;
  if (ts) {
    const timeStr = new Date(ts).toLocaleTimeString(getAppLocale(), {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return `${base} · ${timeStr}`;
  }
  return base;
}


const TEXT_SEV: Record<TireSeverity, string> = {
  normal: 'text-emerald-600 dark:text-emerald-400',
  warn: 'text-amber-600 dark:text-amber-400',
  crit: 'text-rose-600 dark:text-rose-400',
};

const BAR_FILL_SEV: Record<TireSeverity, string> = {
  normal: 'bg-emerald-500',
  warn: 'bg-amber-500',
  crit: 'bg-rose-500',
};

const VALUE_COLOR: Record<TireSeverity, string> = {
  normal: 'text-zinc-900 dark:text-zinc-100',
  warn: 'text-amber-600 dark:text-amber-400',
  crit: 'text-rose-600 dark:text-rose-400',
};

export const VehicleTpmsModal: React.FC<VehicleTpmsModalProps> = ({
  open,
  onClose,
  vehicleName,
  telemetry,
  canStatus,
  tpmsStatus,
  tpmsUnit,
  tempUnit,
  onChangeTpmsUnit,
  onConnectBleTpms,
  onDisconnectBleTpms,
  onCalibrateTpms,
  onOpenTelemetry,
}) => {
  useLang();
  const [confirmCalibrate, setConfirmCalibrate] = useState(false);
  const [calibrateFeedback, setCalibrateFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setConfirmCalibrate(false);
      setCalibrateFeedback(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!confirmCalibrate) return;
    const timer = window.setTimeout(() => setConfirmCalibrate(false), 6000);
    return () => window.clearTimeout(timer);
  }, [confirmCalibrate]);

  useEffect(() => {
    if (!calibrateFeedback) return;
    const timer = window.setTimeout(() => setCalibrateFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [calibrateFeedback]);

  if (!open) return null;

  const { tiresBar } = telemetry;
  const unitShort = tpmsUnitShort(tpmsUnit);
  const tempLabel = tempUnitLabel(tempUnit);
  const hasData = hasTpmsReadings(telemetry);
  const worst = getWorstTireSeverity(telemetry);
  const isBleConnected = Boolean(
    tpmsStatus?.connected &&
      (tpmsStatus.source === 'ble-tpms' || tpmsStatus.source === 'android-bt-tpms'),
  );

  const frontSpread = formatAxleSpread(tiresBar.fl.bar, tiresBar.fr.bar, tpmsUnit);
  const rearSpread = formatAxleSpread(tiresBar.rl.bar, tiresBar.rr.bar, tpmsUnit);

  const thresholdLegend =
    tpmsUnit === 'psi'
      ? t('Норма: 28–46 psi · Крит.: <23 / >52 psi')
      : t('Норма: 1.9–3.2 bar · Крит.: <1.6 / >3.6 bar');

  const handleCalibrateClick = () => {
    if (!onCalibrateTpms || !canStatus.connected) return;
    if (!confirmCalibrate) {
      setConfirmCalibrate(true);
      setCalibrateFeedback(null);
      return;
    }
    const ok = onCalibrateTpms();
    setConfirmCalibrate(false);
    setCalibrateFeedback(
      ok
        ? { type: 'ok', text: t('Команда калибровки TPMS отправлена (норма 2.2 бар)') }
        : { type: 'err', text: t('Не удалось выполнить калибровку через CAN / OBD-II') },
    );
  };

  const renderWheelCard = (corner: TireCornerKey, position: 'top' | 'bottom') => {
    const tire = tiresBar[corner];
    const meta = getCornerMeta(corner);
    const sev = getTireSeverity(tire.bar);
    const hasBar = tire.bar !== null && Number.isFinite(tire.bar);
    const statusLabel = getTireStatusLabel(tire, sev);
    const fillPct = pressureFillPercent(tire.bar);
    const displayTemp =
      tire.tempC !== null && Number.isFinite(tire.tempC)
        ? `${Math.round(convTemp(tire.tempC, tempUnit))}${tempLabel}`
        : `—${tempLabel}`;

    return (
      <div
        key={corner}
        className={`h-full flex flex-col justify-between gap-2 py-3 sm:px-3 md:px-1 ${
          position === 'top' ? 'md:pt-2 md:pb-4' : 'md:pt-4 md:pb-2'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-baseline gap-1.5 truncate">
            <span className="text-[11px] sm:text-xs font-mono-tabular font-semibold text-zinc-500 dark:text-zinc-400 shrink-0">
              {meta.code}
            </span>
            <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {meta.title}
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold shrink-0 whitespace-nowrap ${
              hasBar ? TEXT_SEV[sev] : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {hasBar ? (
              sev === 'normal' ? (
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )
            ) : null}
            <span>{statusLabel}</span>
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-mono-tabular text-2xl sm:text-3xl lg:text-4xl font-bold leading-none ${
                hasBar ? VALUE_COLOR[sev] : 'text-zinc-400 dark:text-zinc-500'
              }`}
            >
              {formatTpmsValue(tire.bar, tpmsUnit)}
            </span>
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase">
              {unitShort}
            </span>
          </div>

          <div className="inline-flex items-center gap-1 font-mono-tabular text-xs sm:text-sm lg:text-base font-medium text-zinc-700 dark:text-zinc-300">
            <Thermometer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <span>{displayTemp}</span>
          </div>
        </div>

        {/* Visual gauge against thresholds (1.2 .. 4.0 bar) */}
        <div className="relative h-2 rounded-full bg-zinc-200 dark:bg-zinc-700/80 overflow-hidden">
          {/* Normal zone band: 1.9..3.2 bar mapped across 1.2..4.0 bar -> 25%..71% */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 bg-emerald-500/18"
            style={{ left: '25%', width: '46%' }}
          />
          {hasBar && (
            <div
              className={`relative h-full rounded-full transition-all duration-200 ${BAR_FILL_SEV[sev]}`}
              style={{ width: `${Math.max(6, fillPct)}%` }}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="absolute inset-0 z-50 bg-black/70 flex items-stretch justify-stretch p-2 sm:p-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehicle-tpms-modal-title"
    >
      <div
        className="w-full h-full bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-3 sm:p-4 lg:p-5 flex flex-col gap-2.5 sm:gap-3.5 overflow-hidden shadow-2xl text-zinc-900 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 pb-2 border-b border-zinc-200 dark:border-zinc-700/80">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
              <Gauge
                className={`w-5 h-5 ${
                  worst === 'crit'
                    ? 'text-rose-500'
                    : worst === 'warn'
                      ? 'text-amber-500'
                      : 'text-[var(--accent-color)]'
                }`}
              />
            </div>
            <div className="min-w-0">
              <h2
                id="vehicle-tpms-modal-title"
                className="font-display text-base sm:text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 truncate"
              >
                {t('Давление в шинах (TPMS)')}
              </h2>
              <p className="text-[11px] sm:text-xs text-zinc-600 dark:text-zinc-400 font-mono-tabular truncate">
                {!vehicleName.trim() || vehicleName.trim() === DEFAULT_SETTINGS.vehicleName
                  ? t('Автомобиль')
                  : vehicleName.trim()}{' '}
                · {formatSourceSummary(canStatus, tpmsStatus, hasData)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SegmentedSwitch<'bar' | 'psi'>
              value={tpmsUnit}
              options={[
                { value: 'bar', label: 'BAR' },
                { value: 'psi', label: 'PSI' },
              ]}
              onChange={onChangeTpmsUnit}
              size="sm"
              className="font-mono-tabular"
              ariaLabel={t('Единицы давления в шинах')}
            />

            {onOpenTelemetry && (
              <button
                type="button"
                onClick={onOpenTelemetry}
                className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Activity className="w-4 h-4 text-[var(--accent-color)]" />
                <span>OBD / CAN</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={t('Закрыть окно TPMS')}
              title={t('Закрыть')}
              className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto car-scroll flex flex-col gap-2.5 sm:gap-3 pr-0.5">
          {tpmsStatus?.error && (
            <div className="shrink-0 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{tpmsStatus.error}</span>
            </div>
          )}

          {calibrateFeedback && (
            <div
              className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs flex items-center gap-2 ${
                calibrateFeedback.type === 'ok'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              {calibrateFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
              )}
              <span>{calibrateFeedback.text}</span>
            </div>
          )}

          {!hasData && (
            <div className="shrink-0 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300">
              <span>
                {t('Данные от датчиков шин ещё не получены. Подключите Bluetooth TPMS или OBD-II / CAN адаптер.')}
              </span>
            </div>
          )}

          {/* 4-Wheel Detailed Grid + Central Schematic */}
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(230px,0.88fr)_minmax(0,1fr)] items-stretch gap-3 md:gap-0 md:flex-1 md:min-h-0">
            {/* Left Side Wheels */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 md:grid-rows-2 divide-y sm:divide-y-0 sm:divide-x md:divide-x-0 md:divide-y divide-zinc-200 dark:divide-zinc-700/80 md:border-r md:border-zinc-200 md:dark:border-zinc-700/80 md:pr-4 min-h-0 md:h-full">
              {renderWheelCard('fl', 'top')}
              {renderWheelCard('rl', 'bottom')}
            </div>

            {/* Center Car Schematic & Axle Balance */}
            <div className="md:px-4 min-w-0 min-h-0 md:h-full flex flex-col">
              <div className="flex-1 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]/55 px-3.5 py-2.5 sm:p-4 flex flex-col items-center justify-between gap-2 min-w-0 min-h-0">
                <div className="flex-1 min-h-0 flex items-center justify-center w-full py-1">
                  <Suspense fallback={null}>
                    <CarSchematicSvg
                      telemetry={telemetry}
                      tpmsUnit={tpmsUnit}
                      tempUnit={tempUnit}
                      responsive
                    />
                  </Suspense>
                </div>

                <div className="shrink-0 w-full pt-2 border-t border-zinc-200/80 dark:border-zinc-700/80 grid grid-cols-2 gap-2 text-center">
                  <div>
                    <div className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Разница перед')}
                    </div>
                    <div
                      className={`font-mono-tabular text-xs sm:text-sm font-semibold ${
                        frontSpread.warn
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      Δ {frontSpread.text}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Разница зад')}
                    </div>
                    <div
                      className={`font-mono-tabular text-xs sm:text-sm font-semibold ${
                        rearSpread.warn
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      Δ {rearSpread.text}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Side Wheels */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 md:grid-rows-2 divide-y sm:divide-y-0 sm:divide-x md:divide-x-0 md:divide-y divide-zinc-200 dark:divide-zinc-700/80 md:border-l md:border-zinc-200 md:dark:border-zinc-700/80 md:pl-4 min-h-0 md:h-full">
              {renderWheelCard('fr', 'top')}
              {renderWheelCard('rr', 'bottom')}
            </div>
          </div>
        </div>

        {/* Footer: Threshold Reference & Actions */}
        <div className="shrink-0 pt-2 border-t border-zinc-200 dark:border-zinc-700/80 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-mono-tabular text-zinc-600 dark:text-zinc-400">
            {thresholdLegend}
          </p>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onConnectBleTpms && (
              <button
                type="button"
                onClick={onConnectBleTpms}
                className="min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Bluetooth className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>{isBleConnected ? t('Переподкл. BLE TPMS') : t('BLE TPMS (шины)')}</span>
              </button>
            )}

            {isBleConnected && onDisconnectBleTpms && (
              <button
                type="button"
                onClick={onDisconnectBleTpms}
                className="min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-rose-600 dark:text-rose-400 cursor-pointer whitespace-nowrap"
              >
                {t('Отключить BLE')}
              </button>
            )}

            {onCalibrateTpms && (
              <>
                <button
                  type="button"
                  onClick={handleCalibrateClick}
                  disabled={!canStatus.connected}
                  title={
                    canStatus.connected
                      ? t('Сбросить базовые значения TPMS через шину CAN / OBD-II')
                      : t('Калибровка доступна при подключённой шине CAN / OBD-II')
                  }
                  className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                    confirmCalibrate
                      ? ''
                      : 'border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100'
                  }`}
                  style={
                    confirmCalibrate
                      ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                      : undefined
                  }
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{confirmCalibrate ? t('Подтвердить калибровку') : t('Калибровка TPMS')}</span>
                </button>
                {confirmCalibrate && (
                  <button
                    type="button"
                    onClick={() => setConfirmCalibrate(false)}
                    className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    {t('Отмена')}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
