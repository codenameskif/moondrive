import { SettingsChoice } from '../../../SettingsChoice';
import { FeatureHelp } from '../../../FeatureHelp';
import {RoadContext} from '../../../../hooks/useRoad'
import {useContext as useRoadContext} from 'react'
import React from 'react';
import {
  Bluetooth,
  Cable,
  Gauge,
  Info,
  Maximize2,
  Navigation,
  Play,
  PlugZap,
  Plus,
  Square,
  Trash2,
  Usb,
  Wifi,
} from 'lucide-react';
import type {
  BluetoothDevice,
  CanBusStatus,
  HardwareModules,
  LauncherSettings,
  NetworkLiveStatus,
  TpmsBridgeStatus,
} from '../../../../types/launcher';
import type {
  HardwareActionFeedback,
  HeadUnitPlatformSnapshot,
  InstalledAndroidApp,
  SystemCapabilities,
} from '../../../../types/nativeBridge';
import {
  HEAD_UNIT_SHORTCUT_IDS,
  HEAD_UNIT_SHORTCUT_META,
  resolveHeadUnitShortcut,
} from '../../../../utils/headUnitShortcuts';
import { t } from '../../../../utils/i18n';
import { getNativeBridge } from '../../../../utils/nativeBridge';
import { ToggleSwitch } from '../../../ToggleSwitch';

export interface ConnectionsTabProps {
  settings: LauncherSettings;
  sys: LauncherSettings['systemSettings'];
  network: NetworkLiveStatus;
  canStatus: CanBusStatus;
  savedBtDevices: BluetoothDevice[];
  androidPairedDevices: BluetoothDevice[];
  connectedBtDevices: BluetoothDevice[];
  capabilities: SystemCapabilities;
  isNativeAndroid: boolean;
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  hardwareFeedback?: HardwareActionFeedback | null;
  platformVendorBadge: string;
  wsUrlInput: string;
  setWsUrlInput: React.Dispatch<React.SetStateAction<string>>;
  obdWifiInput: string;
  setObdWifiInput: React.Dispatch<React.SetStateAction<string>>;
  savedBtInput: string;
  setSavedBtInput: React.Dispatch<React.SetStateAction<string>>;
  btProbeMsg: string | null;
  confirmAction: string | null;
  setConfirmAction: (key: string | null) => void;
  handleRefreshAndroidBluetooth: () => void;
  handleBtConnectionClick: (devName: string, idOrAddress: string, connect: boolean) => void;
  onSaveBtDevice: (name: string, type?: BluetoothDevice['type']) => void;
  onRemoveSavedBtDevice: (id: string) => void;
  onToggleHardware: (
    key: keyof Pick<
      HardwareModules,
      'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'
    >,
  ) => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onConnectWifiObd?: (addressOrPort?: string) => void;
  tpmsStatus?: TpmsBridgeStatus;
  onConnectBleTpms?: () => void;
  onDisconnectBleTpms?: () => void;
  onSetObdAutoReconnect?: (enabled: boolean) => void;
  onTriggerObdReconnect?: () => void;
  onSetTpmsAutoReconnect?: (enabled: boolean) => void;
  onTriggerTpmsReconnect?: () => void;
  onOpenDevicePairing?: (tab?: 'bluetooth' | 'obd' | 'tpms') => void;
  onToggleDemoObd: () => void;
  demoTripActive?: boolean;
  onToggleDemoTrip?: () => void;
  onOpenTelemetryModal: () => void;
  onConnectWsCan: (url: string) => void;
  onDisconnectCan: () => void;
  androidApps?: InstalledAndroidApp[];
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export const ConnectionsTab: React.FC<ConnectionsTabProps> = ({
  settings,
  sys,
  network,
  canStatus,
  savedBtDevices,
  androidPairedDevices,
  connectedBtDevices,
  capabilities,
  isNativeAndroid,
  headUnitPlatform,
  hardwareFeedback,
  platformVendorBadge,
  wsUrlInput,
  setWsUrlInput,
  obdWifiInput,
  setObdWifiInput,
  savedBtInput,
  setSavedBtInput,
  btProbeMsg,
  confirmAction,
  setConfirmAction,
  handleRefreshAndroidBluetooth,
  handleBtConnectionClick,
  onSaveBtDevice,
  onRemoveSavedBtDevice,
  onToggleHardware,
  onConnectSerialObd,
  onConnectBleObd,
  onConnectWifiObd,
  tpmsStatus,
  onConnectBleTpms,
  onDisconnectBleTpms,
  onSetObdAutoReconnect,
  onTriggerObdReconnect,
  onSetTpmsAutoReconnect,
  onTriggerTpmsReconnect,
  onOpenDevicePairing,
  onToggleDemoObd,
  demoTripActive = false,
  onToggleDemoTrip,
  onOpenTelemetryModal,
  onConnectWsCan,
  onDisconnectCan,
  androidApps = [],
  onUpdateSettings,
}) => {
    const {usbTyres}=useRoadContext(RoadContext)
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Подключения')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Wi-Fi, Bluetooth, OBD-II, TPMS и параметры ГУ')}
          </p>
        </div>

        <div className="space-y-5">
            {/* Wi-Fi */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Wifi className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Сеть системы и Wi-Fi')}</span>
                </div>
                {isNativeAndroid && !capabilities.canToggleWifi ? (
                  <button
                    type="button"
                    onClick={() => onToggleHardware('wifiEnabled')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    {t('Настройки Wi-Fi ОС')}
                  </button>
                ) : (
                  <ToggleSwitch
                    checked={settings.hardwareModules.wifiEnabled}
                    onChange={() => onToggleHardware('wifiEnabled')}
                    ariaLabel={t('Переключить Wi-Fi')}
                  />
                )}
              </div>
              {isNativeAndroid && !capabilities.canToggleWifi && (
                <div className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 rounded-xl px-3.5 py-2.5">
                  {t('В Android 10+ переключение Wi-Fi выполняется через системную панель или с привилегиями системного приложения.')}
                </div>
              )}
              {hardwareFeedback && hardwareFeedback.outcome !== 'success' && (
                <div
                  className={`text-xs rounded-xl px-3.5 py-2.5 ${
                    hardwareFeedback.outcome === 'unavailable'
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {hardwareFeedback.message}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#222222] ">
                  <div className="text-zinc-500 dark:text-zinc-400">{t('Текущий статус сети ОС')}</div>
                  <div className="font-mono-tabular font-semibold text-sm mt-1">
                    {network.online ? t('В сети') : t('Нет подключения')}
                    {network.effectiveType ? ` (${network.effectiveType.toUpperCase()})` : ''}
                    {network.downlinkMbps !== null && (
                      <>
                        {' · '}
                        {t('{} Мбит/с', network.downlinkMbps)}
                      </>
                    )}
                  </div>
                </div>
                <label className="p-3 rounded-xl bg-zinc-50 dark:bg-[#222222] block">
                  <span className="text-zinc-500 dark:text-zinc-400 block">{t('Имя сети (SSID)')}</span>
                  <input
                    type="text"
                    maxLength={48}
                    placeholder={t('Определяется системой или вручную')}
                    value={settings.hardwareModules.wifiSsid}
                    onChange={(e) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        hardwareModules: { ...p.hardwareModules, wifiSsid: e.target.value },
                      }))
                    }
                    className="w-full mt-1 bg-transparent text-sm font-semibold focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Bluetooth */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Bluetooth className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Bluetooth-устройства')}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenDevicePairing && (
                    <button
                      type="button"
                      onClick={() => onOpenDevicePairing('bluetooth')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {t('Мастер BT / OBD / TPMS')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRefreshAndroidBluetooth}
                    className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium cursor-pointer"
                  >
                    {t('Обновить из Android')}
                  </button>
                  {isNativeAndroid && (
                    <button
                      type="button"
                      onClick={() => getNativeBridge()?.openSystemSettings?.('bluetooth')}
                      className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium cursor-pointer"
                    >
                      {t('Настройки BT ОС')}
                    </button>
                  )}
                  {isNativeAndroid && !capabilities.canToggleBluetooth ? (
                    <button
                      type="button"
                      onClick={() => onToggleHardware('bluetoothEnabled')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                    >
                      {t('Панель BT ОС')}
                    </button>
                  ) : (
                    <ToggleSwitch
                      checked={settings.hardwareModules.bluetoothEnabled}
                      onChange={() => onToggleHardware('bluetoothEnabled')}
                      ariaLabel={t('Переключить Bluetooth')}
                    />
                  )}
                </div>
              </div>

              {isNativeAndroid && (
                <div className="px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#222222] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {t('Состояние ГУ и MCU')}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-zinc-600 dark:text-zinc-300">
                      {platformVendorBadge}
                      {headUnitPlatform?.mcuSource ? ` · ${headUnitPlatform.mcuSource}` : ''}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300 font-mono-tabular">
                    {headUnitPlatform?.sleepState === 'sleeping'
                      ? t('Сон (ACC выкл.)')
                      : headUnitPlatform?.sleepState === 'shutting_down'
                        ? t('Выключение')
                        : t('Активно (ACC)')}
                    {' · '}
                    {headUnitPlatform?.reverseGear ? t('Задний ход (R)') : t('Передний / P')}
                    {' · '}
                    {headUnitPlatform?.headlightsOn === true
                      ? t('Габариты/фары вкл.')
                      : headUnitPlatform?.headlightsOn === false
                        ? t('Фары выкл.')
                        : t('Свет: авто')}
                  </div>
                </div>
              )}

              {isNativeAndroid &&
                (headUnitPlatform?.fytMcuDetected ||
                  headUnitPlatform?.topwayBtDetected ||
                  headUnitPlatform?.mtcDetected) && (
                  <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#222222] flex items-start gap-2.5 text-xs">
                    <Info className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {t('Обнаружен OEM-модуль ГУ: {}', platformVendorBadge)}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {t('На магнитолах OEM звонки и A2DP могут управляться отдельным Bluetooth-модулем MCU, а OBD-II / BLE работают напрямую через Android.')}
                      </div>
                    </div>
                  </div>
                )}

              {btProbeMsg && (
                <div className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-[#222222] p-2.5 rounded-xl">
                  {btProbeMsg}
                </div>
              )}

              {/* 1. Подключённые */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Подключённые сейчас ({})', connectedBtDevices.length)}
                </div>
                {connectedBtDevices.length > 0 ? (
                  connectedBtDevices.map((dev) => (
                    <div
                      key={dev.id}
                      className="min-h-[56px] px-4 py-2.5 rounded-xl bg-emerald-500/10 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {dev.name}
                        </div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          {t('Подключено по Android BT')} {dev.address ? `· ${dev.address}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBtConnectionClick(dev.name, dev.address || dev.id, false)}
                        className="min-h-[40px] px-3.5 rounded-lg bg-white dark:bg-[#222222] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer shrink-0"
                      >
                        {t('Отключить')}
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#222222] text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Нет фактически подключённых Bluetooth-устройств')}
                  </div>
                )}
              </div>

              {/* 2. Спаренные в Android */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Спаренные в Android ({})', androidPairedDevices.filter((d) => !d.connected).length)}
                </div>
                {androidPairedDevices.filter((d) => !d.connected).length > 0 ? (
                  androidPairedDevices
                    .filter((d) => !d.connected)
                    .map((dev) => (
                      <div
                        key={dev.id}
                        className="min-h-[52px] px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-[#222222] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{dev.name}</div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {t('Спарено в Android')} {dev.address ? `· ${dev.address}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleBtConnectionClick(dev.name, dev.address || dev.id, true)}
                          className="min-h-[40px] px-3.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold cursor-pointer shrink-0"
                        >
                          {t('Подключить')}
                        </button>
                      </div>
                    ))
                ) : (
                  <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#222222] text-xs text-zinc-500 dark:text-zinc-400">
                    {isNativeAndroid
                      ? t('Нет спаренных устройств в Android')
                      : t('Список спаренных устройств доступен только внутри Android APK')}
                  </div>
                )}
              </div>

              {/* 3. Быстрые заметки профилей */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  {t('Сохранённые профили ({})', savedBtDevices.length)}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={40}
                    placeholder={t('Добавить профиль (напр. ELM327 или Телефон)')}
                    value={savedBtInput}
                    onChange={(e) => setSavedBtInput(e.target.value)}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#222222] text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = savedBtInput.trim();
                      if (!trimmed) return;
                      onSaveBtDevice(trimmed);
                      setSavedBtInput('');
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('Сохранить')}</span>
                  </button>
                </div>
                {savedBtDevices.length > 0 && (
                  <div className="space-y-1.5">
                    {savedBtDevices.map((dev) => (
                      <div
                        key={dev.id}
                        className="min-h-[48px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#222222] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{dev.name}</div>
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            {t('Сохранённый профиль · не подключён')}
                          </div>
                        </div>
                        {confirmAction === `del-bt:${dev.id}` ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmAction(null);
                                onRemoveSavedBtDevice(dev.id);
                              }}
                              className="min-h-[38px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {t('Удалить')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction(null)}
                              className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#1A1A1A] text-xs font-medium cursor-pointer"
                            >
                              {t('Отмена')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmAction(`del-bt:${dev.id}`)}
                            aria-label={t('Удалить профиль {}', dev.name)}
                            className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-500 hover:text-red-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* OBD-II / CAN / TPMS */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Cable className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Подключение к OBD-II / CAN-шине')}<FeatureHelp topic="obd" /></span>
                </div>
                <span
                  className={`text-xs font-mono-tabular font-bold ${
                    canStatus.connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {canStatus.connected
                    ? [canStatus.adapterName ?? t('Подключено'), canStatus.protocol ?? 'CAN'].join(' · ')
                    : t('Шина не подключена')}
                </span>
              </div>
              {!canStatus.connected && canStatus.error && (
                <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {canStatus.error}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleDemoObd}
                  className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    canStatus.source === 'demo-emu'
                      ? 'text-white'
                      : 'bg-zinc-100 dark:bg-[#333742] text-zinc-900 dark:text-zinc-100'
                  }`}
                  style={
                    canStatus.source === 'demo-emu'
                      ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                      : undefined
                  }
                >
                  {canStatus.source === 'demo-emu' ? (
                    <Square className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  {canStatus.source === 'demo-emu' ? t('Остановить демо') : t('Демо OBD-II')}
                </button>
                {onToggleDemoTrip && (
                  <button
                    type="button"
                    onClick={onToggleDemoTrip}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      demoTripActive
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-[#222222] text-zinc-900 dark:text-zinc-100'
                    }`}
                    style={
                      demoTripActive
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    {demoTripActive ? t('Остановить демо-поездку') : t('Демо-поездка (OBD + GPS)')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onConnectSerialObd}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Usb className="w-3.5 h-3.5" />
                  OBD-II USB (ELM327)
                </button>
                <button
                  type="button"
                  onClick={onConnectBleObd}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {isNativeAndroid ? 'OBD-II BT / BLE (ELM327)' : 'OBD-II BLE (ELM327)'}
                </button>
                <button
                  type="button"
                  onClick={onOpenTelemetryModal}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  {t('Консоль OBD-II')}
                </button>
                {canStatus.connected && (
                  <button
                    type="button"
                    onClick={onDisconnectCan}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium text-[var(--accent-color)] cursor-pointer"
                  >
                    {t('Отключить')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={wsUrlInput}
                  onChange={(e) => setWsUrlInput(e.target.value)}
                  placeholder="ws://127.0.0.1:8765"
                  className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#222222] font-mono-tabular text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = wsUrlInput.trim() || 'ws://127.0.0.1:8765';
                    onUpdateSettings((p) => ({ ...p, canWsUrl: trimmed }));
                    onConnectWsCan(trimmed);
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PlugZap className="w-3.5 h-3.5" />
                  CAN WebSocket
                </button>
              </div>
              {onConnectWifiObd && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={obdWifiInput}
                    onChange={(e) => setObdWifiInput(e.target.value)}
                    placeholder="192.168.0.10:35000"
                    aria-label={t('Адрес Wi-Fi ELM327 (host:port)')}
                    className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#222222] font-mono-tabular text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = obdWifiInput.trim() || '192.168.0.10:35000';
                      onUpdateSettings((p) => ({ ...p, obdWifiAddress: trimmed }));
                      onConnectWifiObd(trimmed);
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    OBD-II Wi-Fi (ELM327)
                  </button>
                </div>
              )}
              {(onConnectBleTpms || tpmsStatus) && (
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-700/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <Gauge className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                      <span><span data-setting="tpms">{t('Bluetooth TPMS (датчики шин)')}<FeatureHelp topic="tpms" /></span></span>
                    </div>
                    <div
                      className={`text-[11px] ${
                        tpmsStatus?.error
                          ? 'text-rose-600 dark:text-rose-400 font-medium'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {usbTyres>0&&<div>USB TPMS · {usbTyres}/4</div>}
                      {tpmsStatus?.error
                        ? tpmsStatus.error
                        : tpmsStatus?.connected
                          ? tpmsStatus.source === 'ble-tpms' || tpmsStatus.source === 'android-bt-tpms'
                            ? t('Подключено: {}', tpmsStatus.deviceName || 'Bluetooth TPMS')
                            : t('Данные TPMS поступают через OBD-II / CAN')
                          : t('Прямое подключение BLE TPMS-приёмника или датчиков шин')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {onOpenDevicePairing && (
                      <button
                        type="button"
                        onClick={() => onOpenDevicePairing('tpms')}
                        className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {t('Мастер TPMS')}
                      </button>
                    )}
                    {onConnectBleTpms && (
                      <button
                        type="button"
                        onClick={onConnectBleTpms}
                        className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Bluetooth className="w-3.5 h-3.5" />
                        {t('BLE TPMS (шины)')}
                      </button>
                    )}
                    {tpmsStatus?.connected &&
                      (tpmsStatus.source === 'ble-tpms' || tpmsStatus.source === 'android-bt-tpms') &&
                      onDisconnectBleTpms && (
                        <button
                          type="button"
                          onClick={onDisconnectBleTpms}
                          className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#222222] text-xs font-medium text-[var(--accent-color)] cursor-pointer whitespace-nowrap"
                        >
                          {t('Отключить TPMS')}
                        </button>
                      )}
                  </div>
                </div>
              )}

              {/* Фоновое автопереподключение OBD-II и BLE TPMS */}
              <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-700/80 space-y-2.5">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#222222] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold">{t('Автопереподключение OBD-II')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {canStatus.reconnecting
                        ? t('Восстановление связи с адаптером OBD-II...')
                        : t('Переподключает последний адаптер после сна ГУ и потери связи')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isNativeAndroid && !canStatus.connected && canStatus.lastAddress && onTriggerObdReconnect && (
                      <button
                        type="button"
                        onClick={onTriggerObdReconnect}
                        className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-zinc-700 text-xs font-semibold cursor-pointer"
                      >
                        {t('Повторить')}
                      </button>
                    )}
                    <ToggleSwitch
                      checked={sys.obdAutoReconnect !== false}
                      onChange={(v) => {
                        onUpdateSettings((p) => ({
                          ...p,
                          systemSettings: { ...p.systemSettings, obdAutoReconnect: v },
                        }));
                        onSetObdAutoReconnect?.(v);
                      }}
                      ariaLabel={t('Автопереподключение OBD-II')}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#222222] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold">{t('Автопереподключение BLE TPMS')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {tpmsStatus?.reconnecting
                        ? t('Повторное подключение к датчикам шин...')
                        : t('Автоматически восстанавливает приёмник давления в шинах')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isNativeAndroid && !tpmsStatus?.connected && tpmsStatus?.lastAddress && onTriggerTpmsReconnect && (
                      <button
                        type="button"
                        onClick={onTriggerTpmsReconnect}
                        className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-zinc-700 text-xs font-semibold cursor-pointer"
                      >
                        {t('Повторить')}
                      </button>
                    )}
                    <ToggleSwitch
                      checked={sys.tpmsAutoReconnect !== false}
                      onChange={(v) => {
                        onUpdateSettings((p) => ({
                          ...p,
                          systemSettings: { ...p.systemSettings, tpmsAutoReconnect: v },
                        }));
                        onSetTpmsAutoReconnect?.(v);
                      }}
                      ariaLabel={t('Автопереподключение BLE TPMS')}
                    />
                  </div>
                </div>
              </div>
            </div>
        </div>

        {/* Ярлыки CarPlay / Android Auto / DVR / Камеры 360° */}
        <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-3">
          <div>
            <div className="text-sm font-semibold">
              {t('Ярлыки CarPlay / Android Auto / DVR / 360°')}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Приложения определяются автоматически. При необходимости укажите пакет вручную.')}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {HEAD_UNIT_SHORTCUT_IDS.map((id) => {
              const meta = HEAD_UNIT_SHORTCUT_META[id];
              const resolved = resolveHeadUnitShortcut(id, androidApps, settings.headUnitShortcuts);
              return (
                <div
                  key={id}
                  className="p-3 rounded-xl bg-white dark:bg-[#22252D] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {t(meta.titleKey)}
                    </span>
                    <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                      {resolved.source === 'manual'
                        ? t('Вручную')
                        : resolved.source === 'auto'
                          ? t('Авто')
                          : t('Не найден')}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {resolved.matchedApp?.label || t(meta.hintKey)}
                  </div>
                  <input
                    type="text"
                    value={resolved.configuredPkg}
                    onChange={(e) => {
                      const nextPkg = e.target.value.trim();
                      onUpdateSettings((p) => {
                        const prev = p.headUnitShortcuts ?? {
                          carplay: { packageName: '' },
                          android_auto: { packageName: '' },
                          dvr: { packageName: '' },
                          cam360: { packageName: '' },
                        };
                        return {
                          ...p,
                          headUnitShortcuts: {
                            ...prev,
                            [id]: { packageName: nextPkg },
                          },
                        };
                      });
                    }}
                    placeholder={
                      resolved.matchedApp?.packageName ||
                      meta.knownPackages[0] ||
                      'com.example.app'
                    }
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-zinc-50 dark:bg-[#333742] font-mono-tabular text-[11px] text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  />
                  {androidApps.length > 0 && (
                    <SettingsChoice
                      value={resolved.configuredPkg}
                      onValue={choice=> {
                        const pkg = choice;
                        const app = androidApps.find((a) => a.packageName === pkg);
                        onUpdateSettings((p) => {
                          const prev = p.headUnitShortcuts ?? {
                            carplay: { packageName: '' },
                            android_auto: { packageName: '' },
                            dvr: { packageName: '' },
                            cam360: { packageName: '' },
                          };
                          return {
                            ...p,
                            headUnitShortcuts: {
                              ...prev,
                              [id]: pkg ? { packageName: pkg, label: app?.label } : { packageName: '' },
                            },
                          };
                        });
                      }}
                      aria-label={t('Выбрать приложение')}
                      className="w-full min-h-[34px] px-2 rounded-lg bg-zinc-50 dark:bg-[#333742] text-[11px] text-zinc-800 dark:text-zinc-200 focus:outline-none"
                    >
                      <option value="">{t('Автоопределение')}</option>
                      {androidApps.map((app) => (
                        <option key={app.packageName} value={app.packageName}>
                          {app.label} ({app.packageName})
                        </option>
                      ))}
                    </SettingsChoice>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
};
