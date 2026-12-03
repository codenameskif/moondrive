import React, { useState } from 'react';
import {
  Activity,
  Camera,
  Car,
  Compass,
  Cpu,
  Music2,
  Phone,
  Radio,
  Settings,
  SlidersHorizontal,
  Trash2,
  Wifi,
} from 'lucide-react';
import type { ActiveScreen, AndroidTarget, CarTelemetry, ResolutionPreset } from '../../types/launcher';

interface AppsViewProps {
  androidTarget: AndroidTarget;
  resolutionPreset: ResolutionPreset;
  telemetry: CarTelemetry;
  onNavigate: (screen: ActiveScreen) => void;
  onOpenControlCenter: () => void;
  onOpenWidgets: () => void;
}

type UtilityPanel = 'none' | 'obd' | 'dvr' | 'compass';

export const AppsView: React.FC<AppsViewProps> = ({
  androidTarget,
  resolutionPreset,
  telemetry,
  onNavigate,
  onOpenControlCenter,
  onOpenWidgets,
}) => {
  const [utility, setUtility] = useState<UtilityPanel>('none');
  const [ramFreedMsg, setRamFreedMsg] = useState<string | null>(null);

  const apps = [
    {
      id: 'media',
      label: 'Мультимедиа',
      sub: 'Локально · BT · USB',
      icon: <Music2 className="w-6 h-6" />,
      action: () => onNavigate('media'),
    },
    {
      id: 'fm',
      label: 'FM Радио',
      sub: 'Тюнер RDS',
      icon: <Radio className="w-6 h-6" />,
      action: () => onNavigate('media'),
    },
    {
      id: 'vehicle',
      label: 'Автомобиль',
      sub: 'TPMS · Климат · Режимы',
      icon: <Car className="w-6 h-6" />,
      action: () => onNavigate('vehicle'),
    },
    {
      id: 'phone',
      label: 'Телефон BT',
      sub: 'Hands-Free HFP',
      icon: <Phone className="w-6 h-6" />,
      action: () => onNavigate('phone'),
    },
    {
      id: 'connectivity',
      label: 'Связь и Модем',
      sub: 'Wi-Fi · BT · 4G',
      icon: <Wifi className="w-6 h-6" />,
      action: onOpenControlCenter,
    },
    {
      id: 'obd',
      label: 'OBD-II CAN',
      sub: 'Диагностика узлов',
      icon: <Activity className="w-6 h-6" />,
      action: () => setUtility((prev) => (prev === 'obd' ? 'none' : 'obd')),
    },
    {
      id: 'dvr',
      label: 'Видеорегистратор',
      sub: 'Передняя камера 1080p',
      icon: <Camera className="w-6 h-6" />,
      action: () => setUtility((prev) => (prev === 'dvr' ? 'none' : 'dvr')),
    },
    {
      id: 'compass',
      label: 'Компас / GPS',
      sub: 'Вторичный модуль',
      icon: <Compass className="w-6 h-6" />,
      action: () => setUtility((prev) => (prev === 'compass' ? 'none' : 'compass')),
    },
    {
      id: 'widgets',
      label: 'Виджеты',
      sub: 'Конструктор экрана',
      icon: <SlidersHorizontal className="w-6 h-6" />,
      action: onOpenWidgets,
    },
    {
      id: 'settings',
      label: 'Настройки',
      sub: 'Профиль · Экран · ОЗУ',
      icon: <Settings className="w-6 h-6" />,
      action: () => onNavigate('settings'),
    },
  ];

  const handleCleanup = () => {
    setRamFreedMsg('ОЗУ оптимизировано: занято 1.05 ГБ из 2–4 ГБ');
    window.setTimeout(() => setRamFreedMsg(null), 2500);
  };

  return (
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll space-y-4">
      {/* Lightweight Hardware Summary Bar */}
      <div className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Cpu className="w-5 h-5 text-[var(--accent-color)]" />
          <div>
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Приложения и модули системы
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
              {androidTarget === 'android-6' ? 'Android 6.0 (API 23)' : 'Android 7.1+ (API 25+)'} · Профиль экрана:{' '}
              {resolutionPreset === 'auto' ? 'Адаптивный' : resolutionPreset}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCleanup}
          className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          Очистка памяти
        </button>
      </div>

      {ramFreedMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {ramFreedMsg}
        </div>
      )}

      {/* App Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        {apps.map((app) => (
          <button
            key={app.id}
            type="button"
            onClick={app.action}
            className="min-h-[112px] p-4 rounded-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex flex-col items-start justify-between gap-3 text-left car-transition cursor-pointer"
          >
            <span className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-900 dark:text-zinc-100">
              {app.icon}
            </span>
            <div className="min-w-0 w-full">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {app.label}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {app.sub}
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Inline Utility Drawer when OBD / DVR / Compass selected */}
      {utility !== 'none' && (
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {utility === 'obd'
                ? 'OBD-II CAN Телеметрия'
                : utility === 'dvr'
                  ? 'Статус видеорегистратора'
                  : 'Компас и GPS спутники'}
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tabular text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Бортсеть</div>
                <div className="text-base font-semibold mt-1">{telemetry.voltage12v.toFixed(1)} В</div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Тяговая АКБ</div>
                <div className="text-base font-semibold mt-1">{telemetry.batterySoc}%</div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Ошибки DTC</div>
                <div className="text-base font-semibold mt-1 text-emerald-600 dark:text-emerald-400">
                  0 кодов
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                <div className="text-zinc-500">Шина CAN</div>
                <div className="text-base font-semibold mt-1">500 kbps</div>
              </div>
            </div>
          )}

          {utility === 'dvr' && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
              <span>Камера: Передняя USB UVC · 1920×1080 · 30 fps · Циклическая запись 3 мин</span>
              <span className="font-mono-tabular font-semibold text-[var(--accent-color)]">
                REC · Карта 42 / 64 ГБ
              </span>
            </div>
          )}

          {utility === 'compass' && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400 font-mono-tabular">
              <span>Направление: СВ 42° · Высота: 148 м · Спутники: 14 / 18 (GLONASS + GPS)</span>
              <span>Карта отключена для экономии ОЗУ</span>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
