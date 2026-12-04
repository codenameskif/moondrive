import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bluetooth,
  Camera,
  Car,
  Compass,
  Cpu,
  Music2,
  Phone,
  Pin,
  PinOff,
  Radio,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Usb,
  VideoOff,
  Wifi,
} from 'lucide-react';
import { MAX_DOCK_APPS } from '../../data/dockIcons';
import type {
  ActiveScreen,
  AndroidTarget,
  CanBusStatus,
  CarTelemetry,
  DockItemId,
  GpsReading,
  ResolutionPreset,
} from '../../types/launcher';

type UtilityPanel = 'none' | 'obd' | 'dvr' | 'compass';

interface AppsViewProps {
  androidTarget: AndroidTarget;
  resolutionPreset: ResolutionPreset;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  gps: GpsReading;
  ramTotalGb: number | null;
  readJsHeapMb: () => { usedMb: number; limitMb: number } | null;
  activeUtility?: UtilityPanel;
  onUtilityChange?: (next: UtilityPanel) => void;
  dockApps?: DockItemId[];
  onTogglePinApp?: (id: DockItemId) => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onNavigate: (screen: ActiveScreen) => void;
  onOpenControlCenter: () => void;
  onOpenWidgets: () => void;
}

export const AppsView: React.FC<AppsViewProps> = ({
  androidTarget,
  resolutionPreset,
  telemetry,
  canStatus,
  gps,
  ramTotalGb,
  readJsHeapMb,
  activeUtility,
  onUtilityChange,
  dockApps = [],
  onTogglePinApp,
  onConnectSerialObd,
  onConnectBleObd,
  onNavigate,
  onOpenControlCenter,
  onOpenWidgets,
}) => {
  const [internalUtility, setInternalUtility] = useState<UtilityPanel>('none');
  const utility = activeUtility ?? internalUtility;
  const setUtility = (
    updater: UtilityPanel | ((prev: UtilityPanel) => UtilityPanel),
  ) => {
    const next = typeof updater === 'function' ? updater(utility) : updater;
    if (onUtilityChange) {
      onUtilityChange(next);
    } else {
      setInternalUtility(next);
    }
  };
  const [heapInfo, setHeapInfo] = useState<{ usedMb: number; limitMb: number } | null>(() =>
    readJsHeapMb(),
  );
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [dvrActive, setDvrActive] = useState<boolean>(false);
  const [dvrError, setDvrError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setDvrActive(false);
  };

  useEffect(() => {
    if (utility !== 'dvr') {
      stopCameraStream();
      return;
    }
    if (!navigator.mediaDevices?.enumerateDevices) {
      setDvrError('MediaDevices API недоступен в текущем браузере.');
      return;
    }
    void navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        setCameras(list.filter((d) => d.kind === 'videoinput'));
      })
      .catch(() => {
        setCameras([]);
      });
  }, [utility]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const toggleDvrCamera = async () => {
    if (dvrActive) {
      stopCameraStream();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setDvrError('Доступ к камере не поддерживается окружением.');
      return;
    }
    setDvrError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setDvrActive(true);
      const list = await navigator.mediaDevices.enumerateDevices();
      setCameras(list.filter((d) => d.kind === 'videoinput'));
    } catch (err) {
      setDvrError(
        err instanceof Error ? err.message : 'Камера не найдена или доступ отклонен.',
      );
      setDvrActive(false);
    }
  };

  const apps: Array<{
    id: string;
    dockId: DockItemId;
    label: string;
    sub: string;
    icon: React.ReactNode;
    action: () => void;
  }> = [
    {
      id: 'media',
      dockId: 'media',
      label: 'Мультимедиа',
      sub: 'Локально · BT · USB',
      icon: <Music2 className="w-6 h-6" />,
      action: () => onNavigate('media'),
    },
    {
      id: 'fm',
      dockId: 'radio',
      label: 'FM Радио',
      sub: 'Тюнер RDS',
      icon: <Radio className="w-6 h-6" />,
      action: () => onNavigate('media'),
    },
    {
      id: 'vehicle',
      dockId: 'vehicle',
      label: 'Автомобиль',
      sub: 'OBD · CAN · Климат',
      icon: <Car className="w-6 h-6" />,
      action: () => onNavigate('vehicle'),
    },
    {
      id: 'phone',
      dockId: 'phone',
      label: 'Телефон BT',
      sub: 'Hands-Free HFP',
      icon: <Phone className="w-6 h-6" />,
      action: () => onNavigate('phone'),
    },
    {
      id: 'connectivity',
      dockId: 'connectivity',
      label: 'Связь и Модем',
      sub: 'Wi-Fi · BT · 4G',
      icon: <Wifi className="w-6 h-6" />,
      action: onOpenControlCenter,
    },
    {
      id: 'obd',
      dockId: 'obd',
      label: 'OBD-II CAN',
      sub: canStatus.connected ? canStatus.protocol ?? 'Подключено' : 'Не подключено',
      icon: <Activity className="w-6 h-6" />,
      action: () => setUtility((prev) => (prev === 'obd' ? 'none' : 'obd')),
    },
    {
      id: 'dvr',
      dockId: 'dvr',
      label: 'Видеорегистратор',
      sub: dvrActive ? 'Камера активна' : 'USB UVC / Камера',
      icon: <Camera className="w-6 h-6" />,
      action: () => setUtility((prev) => (prev === 'dvr' ? 'none' : 'dvr')),
    },
    {
      id: 'compass',
      dockId: 'compass',
      label: 'Компас / GPS',
      sub: gps.available ? 'GPS активен' : 'Нет сигнала GPS',
      icon: <Compass className="w-6 h-6" />,
      action: () => setUtility((prev) => (prev === 'compass' ? 'none' : 'compass')),
    },
    {
      id: 'widgets',
      dockId: 'widgets',
      label: 'Виджеты',
      sub: 'Конструктор экрана',
      icon: <SlidersHorizontal className="w-6 h-6" />,
      action: onOpenWidgets,
    },
    {
      id: 'settings',
      dockId: 'settings',
      label: 'Настройки',
      sub: 'Профиль · Экран · ОЗУ',
      icon: <Settings className="w-6 h-6" />,
      action: () => onNavigate('settings'),
    },
  ];

  const refreshMemoryStats = () => {
    setHeapInfo(readJsHeapMb());
  };

  const dockCount = dockApps.filter((d) => d !== 'home').length;

  return (
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll space-y-4">
      {/* Real Hardware Summary Bar */}
      <div className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Cpu className="w-5 h-5 text-[var(--accent-color)]" />
          <div>
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Приложения и модули системы
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
              {androidTarget === 'android-6' ? 'Android 6.0 (API 23)' : 'Android 7.1+ (API 25+)'} · Экран:{' '}
              {resolutionPreset === 'auto' ? 'Адаптивный' : resolutionPreset} · ОЗУ:{' '}
              {ramTotalGb !== null ? `${ramTotalGb} ГБ` : 'Н/Д'}
              {heapInfo ? ` (JS: ${heapInfo.usedMb}/${heapInfo.limitMb} МБ)` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={refreshMemoryStats}
          className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Обновить телеметрию ОЗУ
        </button>
      </div>

      {/* App Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        {apps.map((app) => {
          const pinned = dockApps.includes(app.dockId);
          const dockFull = !pinned && dockCount >= MAX_DOCK_APPS;
          return (
            <div
              key={app.id}
              className="relative min-h-[112px] p-4 rounded-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex flex-col justify-between gap-3 car-transition"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={app.action}
                  className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-900 dark:text-zinc-100 cursor-pointer shrink-0"
                >
                  {app.icon}
                </button>
                {onTogglePinApp && (
                  <button
                    type="button"
                    disabled={dockFull || (pinned && dockCount <= 1)}
                    onClick={() => onTogglePinApp(app.dockId)}
                    title={
                      pinned
                        ? 'Убрать из дока'
                        : dockFull
                          ? `Док заполнен (макс. ${MAX_DOCK_APPS})`
                          : 'Закрепить в доке'
                    }
                    aria-label={pinned ? 'Убрать из дока' : 'Закрепить в доке'}
                    className={`min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center car-transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      pinned
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                        : 'text-zinc-400 dark:text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={app.action}
                className="min-w-0 w-full text-left cursor-pointer"
              >
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {app.label}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {app.sub}
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {/* Inline Utility Drawer when OBD / DVR / Compass selected */}
      {utility !== 'none' && (
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {utility === 'obd'
                ? 'OBD-II / CAN Телеметрия'
                : utility === 'dvr'
                  ? 'Камера видеорегистратора'
                  : 'Компас и GPS приемник'}
            </h3>
            <button
              type="button"
              onClick={() => setUtility('none')}
              className="min-h-[36px] px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 text-xs font-medium cursor-pointer"
            >
              Свернуть
            </button>
          </div>

          {utility === 'obd' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tabular text-xs">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                  <div className="text-zinc-500">Бортсеть</div>
                  <div className="text-base font-semibold mt-1">
                    {telemetry.voltage12v !== null ? `${telemetry.voltage12v.toFixed(1)} В` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                  <div className="text-zinc-500">Обороты / АКБ</div>
                  <div className="text-base font-semibold mt-1">
                    {telemetry.rpm !== null
                      ? `${telemetry.rpm} rpm`
                      : telemetry.batterySoc !== null
                        ? `${telemetry.batterySoc}%`
                        : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                  <div className="text-zinc-500">Ошибки DTC</div>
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
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                  <div className="text-zinc-500">Протокол / CAN</div>
                  <div className="text-sm font-semibold mt-1 truncate">
                    {canStatus.connected
                      ? `${canStatus.protocol ?? 'OBD/CAN'}${
                          canStatus.baudRate ? ` · ${Math.round(canStatus.baudRate / 1000)} kbps` : ''
                        }`
                      : 'Не подключено'}
                  </div>
                </div>
              </div>

              {!canStatus.connected && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onConnectSerialObd}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Usb className="w-3.5 h-3.5" />
                    Подключить OBD-II USB
                  </button>
                  <button
                    type="button"
                    onClick={onConnectBleObd}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Bluetooth className="w-3.5 h-3.5" />
                    Подключить OBD-II BLE
                  </button>
                  {canStatus.error && (
                    <span className="text-xs text-[var(--accent-color)]">{canStatus.error}</span>
                  )}
                </div>
              )}
            </div>
          )}

          {utility === 'dvr' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                <span>
                  Обнаружено камер: {cameras.length}
                  {cameras[0]?.label ? ` (${cameras[0].label})` : ''}
                </span>
                <button
                  type="button"
                  onClick={toggleDvrCamera}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {dvrActive ? <VideoOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                  {dvrActive ? 'Остановить видеопоток' : 'Включить камеру'}
                </button>
              </div>
              {dvrError && <div className="text-xs text-[var(--accent-color)]">{dvrError}</div>}
              {dvrActive && (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full max-h-64 rounded-xl bg-black object-cover"
                />
              )}
            </div>
          )}

          {utility === 'compass' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tabular text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Координаты</div>
                <div className="text-sm font-semibold mt-1">
                  {gps.latitude !== null && gps.longitude !== null
                    ? `${gps.latitude}, ${gps.longitude}`
                    : gps.error ?? 'Нет сигнала'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Курс</div>
                <div className="text-sm font-semibold mt-1">
                  {gps.headingDeg !== null ? `${gps.headingDeg}°` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Высота / Точность</div>
                <div className="text-sm font-semibold mt-1">
                  {gps.altitudeM !== null ? `${gps.altitudeM} м` : '—'} ·{' '}
                  {gps.accuracyM !== null ? `±${gps.accuracyM} м` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Скорость GPS</div>
                <div className="text-sm font-semibold mt-1">
                  {gps.speedKmh !== null ? `${gps.speedKmh} км/ч` : '—'}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
