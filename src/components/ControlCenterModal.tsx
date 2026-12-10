import React, { useRef, useState } from 'react';
import {
  Bluetooth,
  MonitorOff,
  Moon,
  Plane,
  Power,
  Radio,
  RotateCw,
  Settings,
  Signal,
  Sun,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import type {
  AudioSettings,
  HardwareModules,
  NetworkLiveStatus,
  ThemeMode,
} from '../types/launcher';
import type { HardwareActionFeedback, SystemCapabilities } from '../types/nativeBridge';

interface ControlCenterModalProps {
  open: boolean;
  onClose: () => void;
  hardware: HardwareModules;
  network: NetworkLiveStatus;
  ramTotalGb: number | null;
  audio: AudioSettings;
  themeMode: ThemeMode;
  isDark: boolean;
  currentLux: number | null;
  isNativeAndroid?: boolean;
  capabilities?: SystemCapabilities;
  hardwareFeedback?: HardwareActionFeedback | null;
  onOpenPermissionSettings?: (key: string) => boolean;
  onToggleHardware: (
    key: keyof Pick<HardwareModules, 'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'>,
  ) => void;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onDisplayOff: () => void;
  onOpenSettings: () => void;
  onReboot: () => void;
  onPowerOff: () => void;
}

interface WideSliderRowProps {
  icon: React.ReactNode;
  value: number;
  min: number;
  max: number;
  ariaLabel: string;
  onChange: (nextVal: number) => void;
}

const WideSliderRow: React.FC<WideSliderRowProps> = ({
  icon,
  value,
  min,
  max,
  ariaLabel,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const activeVal = dragValue ?? value;
  const clamped = Math.min(max, Math.max(min, activeVal));
  const pct = ((clamped - min) / Math.max(1, max - min)) * 100;

  const updateFromPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const next = Math.round(min + ratio * (max - min));
    setDragValue(next);
    onChange(next);
  };

  return (
    <div className="flex items-center gap-2.5">
      <div className="w-20 sm:w-22 h-13 shrink-0 flex items-center justify-start gap-2.5 pl-1 text-zinc-900 dark:text-zinc-100">
        {icon}
        <span className="font-mono-tabular text-base font-semibold">{clamped}</span>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            updateFromPointer(e.clientX);
          }
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setDragValue(null);
        }}
        onPointerCancel={() => setDragValue(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(max, clamped + 5));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(min, clamped - 5));
          }
        }}
        className="relative flex-1 h-13 rounded-2xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 overflow-hidden cursor-pointer touch-none select-none focus:outline-none"
      >
        <div
          className="h-full bg-zinc-900 dark:bg-white transition-[width] duration-75"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export const ControlCenterModal: React.FC<ControlCenterModalProps> = ({
  open,
  onClose,
  hardware,
  network,
  ramTotalGb,
  audio,
  themeMode,
  isDark,
  isNativeAndroid = false,
  capabilities,
  hardwareFeedback,
  onOpenPermissionSettings,
  onToggleHardware,
  onAudioChange,
  onThemeModeChange,
  onDisplayOff,
  onOpenSettings,
  onReboot,
  onPowerOff,
}) => {
  const [pendingPowerAction, setPendingPowerAction] = useState<'reboot' | 'shutdown' | null>(null);

  if (!open) return null;

  const cycleThemeMode = () => {
    const next: ThemeMode =
      themeMode === 'auto-time' ? 'light' : themeMode === 'light' ? 'dark' : 'auto-time';
    onThemeModeChange(next);
  };

  const themeLabel =
    themeMode === 'auto-time' ? 'Авто тема' : themeMode === 'light' ? 'День' : 'Ночь';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-3 sm:p-6 pt-12 sm:pt-14"
      onClick={() => {
        setPendingPowerAction(null);
        onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-3xl p-4 sm:p-5 shadow-xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Nothing OS Header */}
        <div className="flex items-center justify-between gap-3 px-0.5">
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Центр управления
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setPendingPowerAction(null);
              onClose();
            }}
            aria-label="Закрыть центр управления"
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Row 1: 5 Connectivity Module Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            {
              key: 'airplaneMode' as const,
              label: 'В самолете',
              active: hardware.airplaneMode,
              opensSettings: isNativeAndroid,
              icon: <Plane className="w-5 h-5" />,
            },
            {
              key: 'wifiEnabled' as const,
              label: hardware.wifiSsid || 'Wi-Fi',
              active: hardware.wifiEnabled && !hardware.airplaneMode && network.online,
              opensSettings: isNativeAndroid && !capabilities?.canToggleWifi,
              icon: <Wifi className="w-5 h-5" />,
            },
            {
              key: 'hotspotEnabled' as const,
              label: 'Точка доступа',
              active: hardware.hotspotEnabled && !hardware.airplaneMode,
              opensSettings: isNativeAndroid && !capabilities?.canToggleHotspot,
              icon: <Radio className="w-5 h-5" />,
            },
            {
              key: 'gsmEnabled' as const,
              label: network.effectiveType ? network.effectiveType.toUpperCase() : 'Сеть 4G',
              active: hardware.gsmEnabled && !hardware.airplaneMode && network.online,
              opensSettings: isNativeAndroid && !capabilities?.canToggleMobileData,
              icon: <Signal className="w-5 h-5" />,
            },
            {
              key: 'bluetoothEnabled' as const,
              label: hardware.bluetoothDevice || 'Bluetooth',
              active: hardware.bluetoothEnabled && !hardware.airplaneMode,
              opensSettings: isNativeAndroid && !capabilities?.canToggleBluetooth,
              icon: <Bluetooth className="w-5 h-5" />,
            },
          ].map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={() => onToggleHardware(tile.key)}
              title={tile.opensSettings ? 'Откроет системные настройки Android' : undefined}
              className={`min-h-[84px] sm:min-h-0 sm:aspect-square p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-center car-transition cursor-pointer ${
                tile.active
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-zinc-100/90 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
              }`}
            >
              {tile.icon}
              <span className="text-[11px] font-medium truncate max-w-full">{tile.label}</span>
              {tile.opensSettings && (
                <span className="text-[9px] opacity-65 leading-none">Настройки ОС</span>
              )}
            </button>
          ))}
        </div>

        {hardwareFeedback && hardwareFeedback.outcome !== 'success' && (
          <div
            className={`px-3 py-2 rounded-xl border text-xs ${
              hardwareFeedback.outcome === 'unavailable'
                ? 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
            }`}
          >
            {hardwareFeedback.message}
          </div>
        )}

        {/* Row 2 & 3: Wide Volume & Brightness Sliders */}
        <div className="space-y-2.5">
          <WideSliderRow
            icon={<Volume2 className="w-5 h-5" />}
            value={audio.volume}
            min={0}
            max={100}
            ariaLabel="Громкость мультимедиа"
            onChange={(nextVal) => onAudioChange({ volume: nextVal })}
          />

          <WideSliderRow
            icon={<Sun className="w-5 h-5" />}
            value={audio.brightness}
            min={5}
            max={100}
            ariaLabel="Яркость экрана"
            onChange={(nextVal) => onAudioChange({ brightness: nextVal })}
          />

          {isNativeAndroid && capabilities && !capabilities.canWriteSettings && (
            <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span>Яркость работает в пределах окна приложения</span>
              {onOpenPermissionSettings && (
                <button
                  type="button"
                  onClick={() => onOpenPermissionSettings('write_settings')}
                  className="font-medium text-zinc-800 dark:text-zinc-200 underline underline-offset-2 cursor-pointer shrink-0"
                >
                  Разрешить системную
                </button>
              )}
            </div>
          )}
        </div>

        {/* Row 4: 5 System Action Tiles (Display Off, Theme, Settings, Reboot, Power Off) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setPendingPowerAction(null);
              onClose();
              onDisplayOff();
            }}
            className="min-h-[84px] sm:min-h-0 sm:aspect-square p-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer"
          >
            <MonitorOff className="w-5 h-5" />
            <span className="text-[11px] font-medium truncate max-w-full">Экран выкл.</span>
          </button>

          <button
            type="button"
            onClick={cycleThemeMode}
            className={`min-h-[84px] sm:min-h-0 sm:aspect-square p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer ${
              isDark
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                : 'bg-zinc-100/90 dark:bg-[#333742] text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
            }`}
          >
            {isDark ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            <span className="text-[11px] font-medium truncate max-w-full">{themeLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPendingPowerAction(null);
              onClose();
              onOpenSettings();
            }}
            className="min-h-[84px] sm:min-h-0 sm:aspect-square p-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer"
          >
            <Settings className="w-5 h-5" />
            <span className="text-[11px] font-medium truncate max-w-full">Настройки</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setPendingPowerAction((prev) => (prev === 'reboot' ? null : 'reboot'))
            }
            className={`min-h-[84px] sm:min-h-0 sm:aspect-square p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer ${
              pendingPowerAction === 'reboot'
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                : 'bg-zinc-100/90 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200'
            }`}
          >
            <RotateCw className="w-5 h-5" />
            <span className="text-[11px] font-medium truncate max-w-full">Перезагрузка</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setPendingPowerAction((prev) => (prev === 'shutdown' ? null : 'shutdown'))
            }
            className={`min-h-[84px] sm:min-h-0 sm:aspect-square p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center car-transition cursor-pointer col-span-2 sm:col-span-1 ${
              pendingPowerAction === 'shutdown'
                ? ''
                : 'bg-zinc-100/90 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
            }`}
            style={
              pendingPowerAction === 'shutdown'
                ? {
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-contrast)',
                    borderColor: 'var(--accent-color)',
                  }
                : undefined
            }
          >
            <Power
              className={`w-5 h-5 ${
                pendingPowerAction === 'shutdown' ? '' : 'text-[#D71921]'
              }`}
            />
            <span
              className={`text-[11px] font-medium truncate max-w-full ${
                pendingPowerAction === 'shutdown'
                  ? ''
                  : 'text-zinc-800 dark:text-zinc-200'
              }`}
            >
              Выключение
            </span>
          </button>
        </div>

        {/* Inline Safe Confirmation for Reboot / Shutdown */}
        {pendingPowerAction && (
          <div className="p-3 rounded-2xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {pendingPowerAction === 'reboot'
                ? 'Перезагрузить головное устройство?'
                : 'Выключить головное устройство?'}
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setPendingPowerAction(null)}
                className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingPowerAction;
                  setPendingPowerAction(null);
                  onClose();
                  if (action === 'reboot') {
                    onReboot();
                  } else {
                    onPowerOff();
                  }
                }}
                className="min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-contrast)',
                }}
              >
                {pendingPowerAction === 'reboot' ? 'Перезагрузить' : 'Выключить'}
              </button>
            </div>
          </div>
        )}

        {/* Footer Info */}
        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 pt-1">
          <span className="inline-flex items-center gap-1.5">
            {isDark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            Активная тема: {isDark ? 'Ночной режим' : 'Дневной режим'}
          </span>
          <span>ОЗУ устройства: {ramTotalGb !== null ? `${ramTotalGb} ГБ` : 'Н/Д'}</span>
        </div>
      </div>
    </div>
  );
};
