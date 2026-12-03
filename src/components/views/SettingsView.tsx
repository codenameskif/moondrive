import React, { useState } from 'react';
import {
  Bluetooth,
  Check,
  LayoutGrid,
  Monitor,
  Moon,
  RotateCcw,
  Signal,
  Sliders,
  Sun,
  Volume2,
  Wifi,
} from 'lucide-react';
import { INITIAL_BT_DEVICES, INITIAL_WIFI_NETWORKS } from '../../data/defaults';
import type {
  AccentColor,
  AndroidTarget,
  LauncherSettings,
  ResolutionPreset,
  ThemeMode,
} from '../../types/launcher';

interface SettingsViewProps {
  settings: LauncherSettings;
  isDark: boolean;
  nightReason: string;
  currentLux: number;
  sensorAvailable: boolean;
  onSetSimulatedLux: (lux: number) => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
  onOpenWidgetCustomizer: () => void;
}

type SettingsTab = 'wireless' | 'display' | 'launcher' | 'sound';

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  isDark,
  nightReason,
  currentLux,
  sensorAvailable,
  onSetSimulatedLux,
  onUpdateSettings,
  onResetDefaults,
  onOpenWidgetCustomizer,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('wireless');
  const [btProbeMsg, setBtProbeMsg] = useState<string | null>(null);
  const [btDevices, setBtDevices] = useState(INITIAL_BT_DEVICES);

  const probeWebBluetooth = async () => {
    const nav = navigator as Navigator & { bluetooth?: { getAvailability?: () => Promise<boolean> } };
    if (!nav.bluetooth) {
      setBtProbeMsg('Системный Bluetooth-модуль управляется через Android BT HAL (Web Bluetooth недоступен в текущем браузере).');
      return;
    }
    try {
      const avail = nav.bluetooth.getAvailability ? await nav.bluetooth.getAvailability() : true;
      setBtProbeMsg(
        avail
          ? 'Аппаратный адаптер Bluetooth обнаружен и готов к сопряжению.'
          : 'Аппаратный адаптер Bluetooth не найден или отключен в системе.',
      );
    } catch {
      setBtProbeMsg('Доступ к Bluetooth ограничен политикой окружения.');
    }
  };

  const toggleBtDevice = (id: string, name: string) => {
    setBtDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, connected: !d.connected } : d)),
    );
    onUpdateSettings((p) => ({
      ...p,
      hardwareModules: {
        ...p.hardwareModules,
        bluetoothEnabled: true,
        bluetoothDevice: name,
      },
    }));
  };

  const sidebarItems: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'wireless', label: 'Связь и GSM', icon: <Wifi className="w-4 h-4" /> },
    { id: 'display', label: 'Экран и ночь', icon: isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" /> },
    { id: 'launcher', label: 'Лаунчер и ГУ', icon: <Monitor className="w-4 h-4" /> },
    { id: 'sound', label: 'Звук и авто', icon: <Volume2 className="w-4 h-4" /> },
  ];

  return (
    <div className="h-full p-3 sm:p-5 overflow-hidden">
      <div className="h-full grid grid-cols-1 md:grid-cols-[230px_1fr] gap-4">
        {/* Left Navigation Sidebar (DUDU OS style) */}
        <aside className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-2.5 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto car-scroll shrink-0">
          {sidebarItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-left text-xs sm:text-sm font-medium car-transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6 overflow-y-auto car-scroll space-y-6">
          {activeTab === 'wireless' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Беспроводные модули: Wi-Fi, Bluetooth и GSM
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Управление аппаратным адаптером головного устройства
                </p>
              </div>

              {/* Wi-Fi Networks */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Wifi className="w-4 h-4 text-[var(--accent-color)]" />
                    <span>Wi-Fi сети</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        hardwareModules: {
                          ...p.hardwareModules,
                          wifiEnabled: !p.hardwareModules.wifiEnabled,
                        },
                      }))
                    }
                    className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                      settings.hardwareModules.wifiEnabled
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                    }`}
                    style={
                      settings.hardwareModules.wifiEnabled
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {settings.hardwareModules.wifiEnabled ? 'Wi-Fi Вкл' : 'Wi-Fi Выкл'}
                  </button>
                </div>

                {settings.hardwareModules.wifiEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {INITIAL_WIFI_NETWORKS.map((net) => {
                      const connected = settings.hardwareModules.wifiSsid === net.ssid;
                      return (
                        <button
                          key={net.ssid}
                          type="button"
                          onClick={() =>
                            onUpdateSettings((p) => ({
                              ...p,
                              hardwareModules: { ...p.hardwareModules, wifiSsid: net.ssid },
                            }))
                          }
                          className={`min-h-[54px] px-3.5 rounded-xl border flex items-center justify-between text-left cursor-pointer ${
                            connected
                              ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                              : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-semibold">{net.ssid}</div>
                            <div className="text-[11px] opacity-70">
                              {net.band} · {net.signal}%
                            </div>
                          </div>
                          {connected && <Check className="w-4 h-4" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Bluetooth Devices */}
              <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Bluetooth className="w-4 h-4 text-[var(--accent-color)]" />
                    <span>Устройства Bluetooth (A2DP / HFP / OBD)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={probeWebBluetooth}
                      className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium cursor-pointer"
                    >
                      Проверить BT адаптер
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          hardwareModules: {
                            ...p.hardwareModules,
                            bluetoothEnabled: !p.hardwareModules.bluetoothEnabled,
                          },
                        }))
                      }
                      className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                        settings.hardwareModules.bluetoothEnabled
                          ? 'text-white'
                          : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                      }`}
                      style={
                        settings.hardwareModules.bluetoothEnabled
                          ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                          : undefined
                      }
                    >
                      {settings.hardwareModules.bluetoothEnabled ? 'BT Вкл' : 'BT Выкл'}
                    </button>
                  </div>
                </div>

                {btProbeMsg && (
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900 p-2.5 rounded-xl">
                    {btProbeMsg}
                  </div>
                )}

                <div className="space-y-2">
                  {btDevices.map((dev) => (
                    <button
                      key={dev.id}
                      type="button"
                      onClick={() => toggleBtDevice(dev.id, dev.name)}
                      className="w-full min-h-[54px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {dev.name}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {dev.profiles}
                          {dev.battery ? ` · Батарея ${dev.battery}%` : ''}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          dev.connected
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-zinc-400'
                        }`}
                      >
                        {dev.connected ? 'Подключено' : 'Подключить'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* GSM / 4G LTE Modem */}
              <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Signal className="w-4 h-4 text-[var(--accent-color)]" />
                    <span>Встроенный GSM / 4G LTE модем</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        hardwareModules: {
                          ...p.hardwareModules,
                          gsmEnabled: !p.hardwareModules.gsmEnabled,
                        },
                      }))
                    }
                    className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                      settings.hardwareModules.gsmEnabled
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                    }`}
                    style={
                      settings.hardwareModules.gsmEnabled
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {settings.hardwareModules.gsmEnabled ? 'Передача данных Вкл' : 'Выкл'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900">
                    <div className="text-zinc-500 dark:text-zinc-400">Оператор и сеть</div>
                    <div className="font-mono-tabular font-semibold text-sm mt-1">
                      {settings.hardwareModules.gsmOperator} · -78 dBm
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 flex items-center justify-between">
                    <div>
                      <div className="text-zinc-500 dark:text-zinc-400">Точка доступа (Hotspot)</div>
                      <div className="font-semibold text-sm mt-1">
                        {settings.hardwareModules.hotspotEnabled ? 'Раздача 5 ГГц активна' : 'Отключена'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          hardwareModules: {
                            ...p.hardwareModules,
                            hotspotEnabled: !p.hardwareModules.hotspotEnabled,
                          },
                        }))
                      }
                      className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-medium cursor-pointer"
                    >
                      {settings.hardwareModules.hotspotEnabled ? 'Выкл' : 'Вкл'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'display' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Ночной режим, датчик освещенности и стиль
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{nightReason}</p>
              </div>

              {/* Auto Switch Mode */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Логика переключения День / Ночь
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'auto-sensor', label: 'По датчику света' },
                      { id: 'auto-time', label: 'По времени суток' },
                      { id: 'light', label: 'Всегда день' },
                      { id: 'dark', label: 'Всегда ночь' },
                    ] as { id: ThemeMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          themeSettings: { ...p.themeSettings, mode: m.id },
                        }))
                      }
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                        settings.themeSettings.mode === m.id
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sensor or Time Schedule Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      Порог датчика света (lx)
                    </span>
                    <span className="font-mono-tabular font-semibold">
                      {settings.themeSettings.luxThreshold} lx
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={500}
                    value={settings.themeSettings.luxThreshold}
                    onChange={(e) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        themeSettings: {
                          ...p.themeSettings,
                          luxThreshold: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full accent-[var(--accent-color)] cursor-pointer"
                  />

                  <div className="flex items-center justify-between text-xs pt-2">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {sensorAvailable ? 'Аппаратный датчик:' : 'Тест освещенности:'}
                    </span>
                    <span className="font-mono-tabular font-semibold">{currentLux} lx</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={600}
                    value={currentLux}
                    onChange={(e) => onSetSimulatedLux(Number(e.target.value))}
                    disabled={sensorAvailable}
                    className="w-full accent-[var(--accent-color)] cursor-pointer disabled:opacity-50"
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">Начало дня</span>
                    <select
                      value={settings.themeSettings.dayStartHour}
                      onChange={(e) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          themeSettings: {
                            ...p.themeSettings,
                            dayStartHour: Number(e.target.value),
                          },
                        }))
                      }
                      className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs"
                    >
                      {[5, 6, 7, 8, 9, 10].map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}:00
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">Начало ночи</span>
                    <select
                      value={settings.themeSettings.nightStartHour}
                      onChange={(e) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          themeSettings: {
                            ...p.themeSettings,
                            nightStartHour: Number(e.target.value),
                          },
                        }))
                      }
                      className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs"
                    >
                      {[17, 18, 19, 20, 21, 22].map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}:00
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Nothing OS Accent Color */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Цветовой акцент интерфейса
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'nothing-red', label: 'Nothing Red', color: '#D71921' },
                      { id: 'amber-signal', label: 'Янтарь', color: '#D97706' },
                      { id: 'ice-blue', label: 'Холодный синий', color: '#2563EB' },
                      { id: 'pure-mono', label: 'Монохром', color: '#27272A' },
                    ] as { id: AccentColor; label: string; color: string }[]
                  ).map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          themeSettings: { ...p.themeSettings, accentColor: acc.id },
                        }))
                      }
                      className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-2 text-xs font-medium cursor-pointer ${
                        settings.themeSettings.accentColor === acc.id
                          ? 'border-zinc-900 dark:border-white bg-zinc-50 dark:bg-zinc-900'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: acc.color }}
                      />
                      <span className="truncate">{acc.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Zero-Animation / Reduce Motion for 2GB RAM */}
              <div className="flex items-center justify-between gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Максимальное быстродействие (без анимаций)
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Отключает переходы для плавной работы на Android 6 / 2 ГБ ОЗУ
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings((p) => ({
                      ...p,
                      themeSettings: {
                        ...p.themeSettings,
                        reduceMotion: !p.themeSettings.reduceMotion,
                      },
                    }))
                  }
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                    settings.themeSettings.reduceMotion
                      ? 'text-white'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                  }`}
                  style={
                    settings.themeSettings.reduceMotion
                      ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                      : undefined
                  }
                >
                  {settings.themeSettings.reduceMotion ? 'Включено' : 'Выключено'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'launcher' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Разрешение экрана, Android и виджеты
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Оптимизация сетки под экраны головных устройств от 1024×600 до 2000×1200
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Профиль разрешения (масштаб сетки)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Авто (100%)' },
                      { id: '1024x600', label: '1024 × 600' },
                      { id: '1280x720', label: '1280 × 720 HD' },
                      { id: '2000x1200', label: '2000 × 1200 2K' },
                    ] as { id: ResolutionPreset; label: string }[]
                  ).map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          launcherLayout: { ...p.launcherLayout, resolutionPreset: res.id },
                        }))
                      }
                      className={`min-h-[44px] px-3 rounded-xl border font-mono-tabular text-xs font-medium cursor-pointer ${
                        settings.launcherLayout.resolutionPreset === res.id
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {res.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Целевая версия Android ГУ
                </div>
                <div className="grid grid-cols-2 gap-2 max-w-md">
                  {(
                    [
                      { id: 'android-6', label: 'Android 6.0 (2 ГБ ОЗУ)' },
                      { id: 'android-7+', label: 'Android 7.1+ (2–4 ГБ ОЗУ)' },
                    ] as { id: AndroidTarget; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          launcherLayout: { ...p.launcherLayout, androidTarget: t.id },
                        }))
                      }
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                        settings.launcherLayout.androidTarget === t.id
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Виджеты и панель быстрого запуска
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Активных виджетов: {settings.launcherLayout.homeWidgets.length} · Кнопок в доке:{' '}
                    {settings.launcherLayout.dockApps.length}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenWidgetCustomizer}
                  className="min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
                >
                  <LayoutGrid className="w-4 h-4" />
                  Настроить виджеты
                </button>
              </div>

              <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-end justify-between gap-4">
                <label className="space-y-1.5 block flex-1 min-w-[220px] max-w-sm">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Модель автомобиля (отображается на виджете)
                  </span>
                  <input
                    type="text"
                    maxLength={64}
                    value={settings.vehicleName}
                    onChange={(e) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        vehicleName: e.target.value || 'MonoDrive EV',
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={onResetDefaults}
                  className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Сбросить локальные настройки
                </button>
              </div>
            </div>
          )}

          {activeTab === 'sound' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Звук и параметры автомобиля
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Общие системные параметры аудио и CAN-шины
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">
                    Мастер-громкость
                  </span>
                  <div className="flex items-center gap-3 w-64">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings.audioSettings.volume}
                      onChange={(e) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          audioSettings: { ...p.audioSettings, volume: Number(e.target.value) },
                        }))
                      }
                      className="flex-1 accent-[var(--accent-color)] cursor-pointer"
                    />
                    <span className="font-mono-tabular text-xs font-semibold w-10 text-right">
                      {settings.audioSettings.volume}%
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">
                    Компенсация громкости от скорости
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        audioSettings: {
                          ...p.audioSettings,
                          speedVolumeComp: !p.audioSettings.speedVolumeComp,
                        },
                      }))
                    }
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                      settings.audioSettings.speedVolumeComp
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                    }`}
                    style={
                      settings.audioSettings.speedVolumeComp
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {settings.audioSettings.speedVolumeComp ? 'Вкл' : 'Выкл'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">
                    Единицы давления в шинах (TPMS)
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl">
                    {(['bar', 'psi'] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() =>
                          onUpdateSettings((p) => ({
                            ...p,
                            vehicleSettings: { ...p.vehicleSettings, tpmsUnit: unit },
                          }))
                        }
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-mono-tabular uppercase cursor-pointer ${
                          settings.vehicleSettings.tpmsUnit === unit
                            ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">
                    Автоматическое управление фарами
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        vehicleSettings: {
                          ...p.vehicleSettings,
                          autoHeadlights: !p.vehicleSettings.autoHeadlights,
                        },
                      }))
                    }
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      settings.vehicleSettings.autoHeadlights
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                    }`}
                    style={
                      settings.vehicleSettings.autoHeadlights
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    {settings.vehicleSettings.autoHeadlights ? 'Вкл' : 'Выкл'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
