import React, { useState } from 'react';
import {
  Activity,
  Bluetooth,
  Cable,
  DoorOpen,
  Lightbulb,
  Lock,
  PlugZap,
  RefreshCw,
  Unlock,
  Usb,
} from 'lucide-react';
import type {
  CanBusStatus,
  CarTelemetry,
  VehicleSettings,
} from '../../types/launcher';
import { CarSchematicSvg } from '../CarSchematicSvg';
import { SegmentedSwitch } from '../SegmentedSwitch';
import { useTimedConfirm } from '../../hooks/useTimedConfirm';

interface VehicleViewProps {
  vehicleName: string;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  canWsUrl: string;
  vehicleSettings: VehicleSettings;
  onUpdateVehicleSettings: (patch: Partial<VehicleSettings>) => void;
  onUpdateCanWsUrl: (url: string) => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  onToggleLock: () => void;
  onToggleTrunk: () => void;
  onToggleHeadlights: () => void;
  onCalibrateTpms: () => void;
}

export const VehicleView: React.FC<VehicleViewProps> = ({
  vehicleName,
  telemetry,
  canStatus,
  canWsUrl,
  vehicleSettings,
  onUpdateVehicleSettings,
  onUpdateCanWsUrl,
  onConnectSerialObd,
  onConnectBleObd,
  onConnectWsCan,
  onDisconnectCan,
  onToggleLock,
  onToggleTrunk,
  onToggleHeadlights,
  onCalibrateTpms,
}) => {
  const [wsInput, setWsInput] = useState(canWsUrl);
  const [confirmTpmsReset, setConfirmTpmsReset] = useTimedConfirm<boolean>();

  return (
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 h-full">
        {/* Left: Car Schematic, TPMS, Doors & Optics */}
        <section className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {vehicleName.trim() || 'Автомобиль'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                Пробег{' '}
                {telemetry.odometerKm !== null
                  ? `${telemetry.odometerKm.toLocaleString('ru-RU')} км`
                  : '— км'}{' '}
                · АКБ{' '}
                {telemetry.voltage12v !== null ? `${telemetry.voltage12v.toFixed(1)} В` : '— В'}
              </p>
            </div>

            <SegmentedSwitch<'bar' | 'psi'>
              value={vehicleSettings.tpmsUnit}
              options={[
                { value: 'bar', label: 'BAR' },
                { value: 'psi', label: 'PSI' },
              ]}
              onChange={(tpmsUnit) => onUpdateVehicleSettings({ tpmsUnit })}
              size="sm"
              className="font-mono-tabular"
              ariaLabel="Единицы давления в шинах"
            />
          </div>

          <div className="flex-1 flex items-center justify-center py-2">
            <CarSchematicSvg telemetry={telemetry} tpmsUnit={vehicleSettings.tpmsUnit} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-700">
            <button
              type="button"
              onClick={onToggleLock}
              disabled={!canStatus.connected}
              className={`min-h-[46px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-45 ${
                telemetry.doorsLocked === false
                  ? ''
                  : 'bg-zinc-100 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200'
              }`}
              style={
                telemetry.doorsLocked === false
                  ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                  : undefined
              }
            >
              {telemetry.doorsLocked === false ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              {telemetry.doorsLocked === null ? 'Замки' : telemetry.doorsLocked ? 'Закрыты' : 'Открыты'}
            </button>

            <button
              type="button"
              onClick={onToggleTrunk}
              disabled={!canStatus.connected}
              className={`min-h-[46px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-45 ${
                telemetry.trunkOpen
                  ? ''
                  : 'bg-zinc-100 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200'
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
              disabled={!canStatus.connected}
              className={`min-h-[46px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-45 ${
                telemetry.headlightsOn
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                  : 'bg-zinc-100 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200'
              }`}
            >
              <Lightbulb className="w-4 h-4" />
              Фары
            </button>

            {confirmTpmsReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmTpmsReset(null);
                    onCalibrateTpms();
                  }}
                  disabled={!canStatus.connected}
                  className="flex-1 min-h-[46px] px-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  Подтвердить
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmTpmsReset(null)}
                  className="min-h-[46px] px-2.5 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmTpmsReset(true)}
                disabled={!canStatus.connected}
                className="min-h-[46px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium bg-zinc-100 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-45 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Сброс TPMS
              </button>
            )}
          </div>
        </section>

        {/* Right: OBD-II / CAN-Bus Connection & Live Diagnostics */}
        <section className="bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Cable className="w-4 h-4 text-[var(--accent-color)]" />
                {canStatus.connected
                  ? `${canStatus.adapterName} (${canStatus.protocol || 'CAN'})`
                  : 'Подключение к OBD-II / CAN-шине'}
              </h3>
              {canStatus.connected && (
                <button
                  type="button"
                  onClick={onDisconnectCan}
                  className="min-h-[34px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-[var(--accent-color)] cursor-pointer"
                >
                  Отключить
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onConnectSerialObd}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Usb className="w-4 h-4" />
                OBD-II USB (ELM327)
              </button>
              <button
                type="button"
                onClick={onConnectBleObd}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bluetooth className="w-4 h-4" />
                OBD-II BLE (ELM327)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={wsInput}
                onChange={(e) => setWsInput(e.target.value)}
                placeholder="ws://127.0.0.1:8765"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  onUpdateCanWsUrl(wsInput);
                  onConnectWsCan(wsInput);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <PlugZap className="w-4 h-4" />
                CAN WebSocket
              </button>
            </div>

            {canStatus.error && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
                {canStatus.error}
              </div>
            )}
          </div>

          <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300">
                <Activity className="w-4 h-4 text-[var(--accent-color)]" />
                Телеметрия OBD-II / CAN в реальном времени
              </span>
              <span className="font-mono-tabular">
                {canStatus.baudRate ? `${Math.round(canStatus.baudRate / 1000)} kbps` : '—'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono-tabular text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742]">
                <div className="text-zinc-500 dark:text-zinc-400">Скорость</div>
                <div className="text-base font-semibold mt-1">
                  {telemetry.speedKmh !== null ? `${telemetry.speedKmh} км/ч` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742]">
                <div className="text-zinc-500 dark:text-zinc-400">Обороты (RPM)</div>
                <div className="text-base font-semibold mt-1">
                  {telemetry.rpm !== null ? `${telemetry.rpm}` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742]">
                <div className="text-zinc-500 dark:text-zinc-400">ОЖ / Улица</div>
                <div className="text-base font-semibold mt-1">
                  {telemetry.coolantTempC !== null ? `${telemetry.coolantTempC}°` : '—'} /{' '}
                  {telemetry.outsideTempC !== null ? `${telemetry.outsideTempC}°` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742]">
                <div className="text-zinc-500 dark:text-zinc-400">Бортсеть 12V</div>
                <div className="text-base font-semibold mt-1">
                  {telemetry.voltage12v !== null ? `${telemetry.voltage12v.toFixed(1)} В` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742]">
                <div className="text-zinc-500 dark:text-zinc-400">Заряд / SOC</div>
                <div className="text-base font-semibold mt-1">
                  {telemetry.batterySoc !== null ? `${telemetry.batterySoc}%` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742]">
                <div className="text-zinc-500 dark:text-zinc-400">Ошибки DTC</div>
                <div
                  className={`text-base font-semibold mt-1 ${
                    canStatus.dtcCount === 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : canStatus.dtcCount && canStatus.dtcCount > 0
                        ? 'text-[var(--accent-color)]'
                        : ''
                  }`}
                >
                  {canStatus.dtcCount === null
                    ? '—'
                    : canStatus.dtcCount === 0
                      ? '0 кодов'
                      : canStatus.dtcCodes.join(', ')}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
