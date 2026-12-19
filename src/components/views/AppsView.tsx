import React, { useEffect, useState } from 'react';
import {
  Activity,
  AppWindow,
  CloudSun,
  Cpu,
  HeartPulse,
  MapPinned,
  Moon,
  Music2,
  Phone,
  Pin,
  PinOff,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import {
  DEFAULT_DOCK_MAX_APPS,
  MAX_DOCK_APPS,
  MIN_DOCK_APPS,
  renderDockIconByKey,
  toAndroidDockId,
} from '../../data/dockIcons';
import type {
  ActiveScreen,
  CanBusStatus,
  CustomPidDef,
  DockItemId,
  FirstAidSettings,
  ObdDemoScenario,
  ObdDiagnosticsState,
  QuickMapAppTarget,
  ResolutionPreset,
  SafetySettings,
  TempUnit,
} from '../../types/launcher';
import type { InstalledAndroidApp } from '../../types/nativeBridge';
import { evaluateTourniquetTimer, summarizeFirstAid } from '../../utils/firstAid';
import { getNavigatorLabel } from '../../utils/navigation';
import { getNativeBridge, parseBridgePayload, subscribeNativeEvent } from '../../utils/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { ObdTelemetryConsole } from '../ObdTelemetryConsole';

type UtilityPanel = 'none' | 'obd';

interface AppsViewProps {
  resolutionPreset: ResolutionPreset;
  canStatus: CanBusStatus;
  obdState: ObdDiagnosticsState;
  demoScenario?: ObdDemoScenario;
  onChangeDemoScenario?: (scenario: ObdDemoScenario) => void;
  customPids: CustomPidDef[];
  tempUnit: TempUnit;
  thresholds: SafetySettings['obdThresholds'];
  obdAlertsEnabled: boolean;
  ramTotalGb: number | null;
  readJsHeapMb: () => { usedMb: number; limitMb: number } | null;
  activeUtility?: UtilityPanel;
  onUtilityChange?: (next: UtilityPanel) => void;
  dockApps?: DockItemId[];
  maxDockApps?: number;
  androidApps?: InstalledAndroidApp[];
  onTogglePinApp?: (id: DockItemId) => void;
  onStartDemoObd: () => void;
  onToggleDemoObd: () => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onConnectWifiObd?: () => void;
  onDisconnectCan: () => void;
  onReadDtc: () => void;
  onClearDtc: () => void;
  onReadFreezeFrame: () => void;
  onSendRawCommand: (cmd: string) => Promise<string>;
  onClearObdLog: () => void;
  onToggleShowPoll: () => void;
  onUpdateCustomPids: (updater: (prev: CustomPidDef[]) => CustomPidDef[]) => void;
  onNavigate: (screen: ActiveScreen) => void;
  quickMapApp: QuickMapAppTarget;
  onOpenMaps: () => void;
  weatherSummary?: string;
  firstAidSettings?: FirstAidSettings;
  onOpenKit?: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

export const AppsView = React.memo<AppsViewProps>(({
  resolutionPreset,
  canStatus,
  obdState,
  demoScenario,
  onChangeDemoScenario,
  customPids,
  tempUnit,
  thresholds,
  obdAlertsEnabled,
  ramTotalGb,
  readJsHeapMb,
  activeUtility,
  onUtilityChange,
  dockApps = [],
  maxDockApps = DEFAULT_DOCK_MAX_APPS,
  androidApps: androidAppsProp,
  onTogglePinApp,
  onStartDemoObd,
  onToggleDemoObd,
  onConnectSerialObd,
  onConnectBleObd,
  onConnectWifiObd,
  onDisconnectCan,
  onReadDtc,
  onClearDtc,
  onReadFreezeFrame,
  onSendRawCommand,
  onClearObdLog,
  onToggleShowPoll,
  onUpdateCustomPids,
  onNavigate,
  quickMapApp,
  onOpenMaps,
  weatherSummary,
  firstAidSettings,
  onOpenKit,
  isDark = false,
  onToggleTheme,
}) => {
  useLang();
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
  const [internalAndroidApps, setInternalAndroidApps] = useState<InstalledAndroidApp[]>(() => {
    if (androidAppsProp !== undefined) return androidAppsProp;
    const bridge = getNativeBridge();
    const list = parseBridgePayload<InstalledAndroidApp[]>(bridge?.getInstalledApps?.());
    return Array.isArray(list) ? list : [];
  });

  useEffect(() => {
    if (androidAppsProp !== undefined) return;
    const onAppsEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ apps?: InstalledAndroidApp[] } | InstalledAndroidApp[]>).detail;
      const list = Array.isArray(detail) ? detail : detail?.apps;
      if (Array.isArray(list)) {
        setInternalAndroidApps(list);
      }
    };
    return subscribeNativeEvent('apps', onAppsEvent);
  }, [androidAppsProp]);

  const androidApps = androidAppsProp ?? internalAndroidApps;

  const kitSummary = firstAidSettings ? summarizeFirstAid(firstAidSettings) : null;
  const tourniquetEval = firstAidSettings
    ? evaluateTourniquetTimer(firstAidSettings.tourniquetTimer)
    : null;
  const kitSub = kitSummary
    ? tourniquetEval?.running
      ? t('Жгут наложен · ЧС')
      : kitSummary.critCount > 0
        ? t('Просрочено: {}', kitSummary.critCount)
        : kitSummary.warnCount > 0
          ? t('До 30 дн.: {}', kitSummary.warnCount)
          : kitSummary.kitTotalCount > 0
            ? t('{} поз. · жгут и ЧС', kitSummary.kitTotalCount)
            : t('Аптечка · жгут · 112')
    : t('Аптечка · жгут · 112');

  const apps: Array<{
    id: string;
    dockId?: DockItemId;
    label: string;
    sub: string;
    icon: React.ReactNode;
    title?: string;
    ariaLabel?: string;
    ariaPressed?: boolean;
    action: () => void;
  }> = [
    {
      id: 'navi',
      dockId: 'navi',
      label: t('Карты'),
      sub: getNavigatorLabel(quickMapApp),
      icon: <MapPinned className="w-5 h-5" />,
      action: onOpenMaps,
    },
    {
      id: 'media',
      dockId: 'media',
      label: t('Мультимедиа'),
      sub: t('Плеер и эквалайзер'),
      icon: <Music2 className="w-5 h-5" />,
      action: () => onNavigate('media'),
    },
    {
      id: 'phone',
      dockId: 'phone',
      label: t('Телефон BT'),
      sub: t('Звонки и контакты'),
      icon: <Phone className="w-5 h-5" />,
      action: () => onNavigate('phone'),
    },
    {
      id: 'obd',
      dockId: 'obd',
      label: 'OBD-II CAN',
      sub:
        obdState.demo || canStatus.source === 'demo-emu'
          ? t('Демо активно · ELM327')
          : canStatus.connected
            ? canStatus.protocol ?? t('Подключено')
            : t('Демо · USB · BLE'),
      icon: <Activity className="w-5 h-5" />,
      action: () => setUtility((prev) => (prev === 'obd' ? 'none' : 'obd')),
    },
    {
      id: 'weather',
      dockId: 'weather',
      label: t('Погода'),
      sub: weatherSummary || t('Ощущения и прогноз'),
      icon: <CloudSun className="w-5 h-5" />,
      action: () => onNavigate('weather'),
    },
    {
      id: 'checklist',
      dockId: 'checklist',
      label: t('В дорогу'),
      sub: t('Чек-лист дальней поездки'),
      icon: renderDockIconByKey('road', 'w-5 h-5'),
      action: () => onNavigate('checklist'),
    },
    {
      id: 'kit',
      dockId: 'kit',
      label: t('Аптечка и ЧС'),
      sub: kitSub,
      icon: <HeartPulse className="w-5 h-5" />,
      action: () => (onOpenKit ? onOpenKit() : onNavigate('settings')),
    },
    {
      id: 'settings',
      dockId: 'settings',
      label: t('Настройки'),
      sub: t('Экран · Тема · OBD'),
      icon: <Settings className="w-5 h-5" />,
      action: () => onNavigate('settings'),
    },
    ...(onToggleTheme
      ? [
          {
            id: 'theme',
            dockId: 'theme' as DockItemId,
            label: t('Тема'),
            sub: isDark ? t('Тёмная') : t('Светлая'),
            icon: isDark ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />,
            title: isDark
              ? t('Переключить на дневной режим')
              : t('Переключить на ночной режим'),
            ariaLabel: t('Переключить тему День / Ночь'),
            ariaPressed: isDark,
            action: onToggleTheme,
          },
        ]
      : []),
  ];

  const refreshMemoryStats = () => {
    setHeapInfo(readJsHeapMb());
  };

  const dockCount = dockApps.filter((d) => d !== 'home').length;
  const effectiveMaxApps = Math.max(MIN_DOCK_APPS, Math.min(MAX_DOCK_APPS, Math.round(maxDockApps)));

  if (utility === 'obd') {
    return (
      <div className="h-full p-2 sm:p-3 overflow-hidden">
        <section className="h-full md-card p-4 sm:p-5 flex flex-col overflow-hidden">
          <ObdTelemetryConsole
              canStatus={canStatus}
              obdState={obdState}
              demoScenario={demoScenario}
              onChangeDemoScenario={onChangeDemoScenario}
              customPids={customPids}
              tempUnit={tempUnit}
              thresholds={thresholds}
              obdAlertsEnabled={obdAlertsEnabled}
              onStartDemo={onStartDemoObd}
              onToggleDemo={onToggleDemoObd}
              onConnectSerialObd={onConnectSerialObd}
              onConnectBleObd={onConnectBleObd}
              onConnectWifiObd={onConnectWifiObd}
              onDisconnectCan={onDisconnectCan}
              onReadDtc={onReadDtc}
              onClearDtc={onClearDtc}
              onReadFreezeFrame={onReadFreezeFrame}
              onSendRawCommand={onSendRawCommand}
              onClearLog={onClearObdLog}
              onToggleShowPoll={onToggleShowPoll}
              onUpdateCustomPids={onUpdateCustomPids}
              onClose={() => onNavigate('home')}
            />
        </section>
      </div>
    );
  }

  return (
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll space-y-4">
      {/* System Summary Bar */}
      <div className="md-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Cpu className="w-5 h-5 text-[var(--accent-color)]" />
          <div>
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('Приложения и модули системы')}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
              {t('Экран: {}', resolutionPreset === 'auto' ? t('Адаптивный') : resolutionPreset)} ·{' '}
              {t('ОЗУ: {}', ramTotalGb !== null ? t('{} ГБ', ramTotalGb) : t('Н/Д'))}
              {heapInfo && (
                <>
                  {' ('}
                  {t('JS: {}/{} МБ', heapInfo.usedMb, heapInfo.limitMb)}
                  {')'}
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={refreshMemoryStats}
          className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          {t('Обновить телеметрию ОЗУ')}
        </button>
      </div>

      {/* Compact App Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
        {apps.map((app) => {
          const dockId = app.dockId;
          const pinned = dockId ? dockApps.includes(dockId) : false;
          const dockFull = !pinned && dockCount >= effectiveMaxApps;
          return (
            <div
              key={app.id}
              className="relative min-h-[60px] p-2.5 sm:p-3 md-card hover:border-zinc-400 dark:hover:border-zinc-500 flex items-center gap-2.5 car-transition"
            >
              <button
                type="button"
                onClick={app.action}
                title={app.title}
                aria-label={app.ariaLabel}
                aria-pressed={app.ariaPressed}
                className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2.5 text-left cursor-pointer"
              >
                <span className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-900 dark:text-zinc-100 shrink-0">
                  {app.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {app.label}
                  </span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {app.sub}
                  </span>
                </span>
              </button>

              {dockId && onTogglePinApp && (
                <button
                  type="button"
                  disabled={dockFull || (pinned && dockCount <= 1)}
                  onClick={() => onTogglePinApp(dockId)}
                  title={
                    pinned
                      ? t('Убрать из дока')
                      : dockFull
                        ? t('Док заполнен (макс. {})', effectiveMaxApps)
                        : t('Закрепить в доке')
                  }
                  aria-label={pinned ? t('Убрать из дока') : t('Закрепить в доке')}
                  className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center car-transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
                    pinned
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-[#333742] hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Native Android Apps Grid (visible when Android Launcher bridge provides installed apps) */}
      {androidApps.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 px-1">
            {t('Установленные приложения Android ({})', androidApps.length)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {androidApps.map((nativeApp) => {
              const dockId = toAndroidDockId(nativeApp.packageName);
              const pinned = dockApps.includes(dockId);
              const dockFull = !pinned && dockCount >= effectiveMaxApps;
              return (
                <div
                  key={nativeApp.packageName}
                  className="relative min-h-[60px] p-2.5 sm:p-3 md-card hover:border-zinc-400 dark:hover:border-zinc-500 flex items-center gap-2.5 car-transition"
                >
                  <button
                    type="button"
                    onClick={() => getNativeBridge()?.launchApp?.(nativeApp.packageName)}
                    className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-[#333742] flex items-center justify-center shrink-0 overflow-hidden">
                      {nativeApp.iconDataUrl ? (
                        <img
                          src={nativeApp.iconDataUrl}
                          alt={nativeApp.label}
                          className="w-7 h-7 object-contain"
                        />
                      ) : (
                        <AppWindow className="w-5 h-5 text-zinc-700 dark:text-zinc-200" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {nativeApp.label}
                      </span>
                      <span className="block text-[11px] font-mono-tabular text-zinc-600 dark:text-zinc-400 truncate">
                        {nativeApp.packageName}
                      </span>
                    </span>
                  </button>

                  {onTogglePinApp && (
                    <button
                      type="button"
                      disabled={dockFull || (pinned && dockCount <= 1)}
                      onClick={() => onTogglePinApp(dockId)}
                      title={
                        pinned
                          ? t('Убрать из дока')
                          : dockFull
                            ? t('Док заполнен (макс. {})', effectiveMaxApps)
                            : t('Закрепить в доке')
                      }
                      aria-label={pinned ? t('Убрать из дока') : t('Закрепить в доке')}
                      className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center car-transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
                        pinned
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                          : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-[#333742] hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
