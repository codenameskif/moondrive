import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppWindow,
  Pin,
  PinOff,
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
  HeadUnitShortcutId,
  HeadUnitShortcutsSettings,
  ObdDemoScenario,
  ObdDiagnosticsState,
  QuickMapAppTarget,
  SafetySettings,
  TempUnit,
} from '../../types/launcher';
import type { InstalledAndroidApp } from '../../types/nativeBridge';
import { evaluateTourniquetTimer, summarizeFirstAid } from '../../utils/firstAid';
import {
  HEAD_UNIT_SHORTCUT_IDS,
  HEAD_UNIT_SHORTCUT_META,
  launchHeadUnitShortcut,
  resolveHeadUnitShortcut,
} from '../../utils/headUnitShortcuts';
import { getNavigatorLabel } from '../../utils/navigation';
import { getNativeBridge, parseBridgePayload, subscribeNativeEvent } from '../../utils/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { ObdTelemetryConsole } from '../ObdTelemetryConsole';

type UtilityPanel = 'none' | 'obd';

interface AppsViewProps {
  canStatus: CanBusStatus;
  obdState: ObdDiagnosticsState;
  demoScenario?: ObdDemoScenario;
  onChangeDemoScenario?: (scenario: ObdDemoScenario) => void;
  customPids: CustomPidDef[];
  tempUnit: TempUnit;
  thresholds: SafetySettings['obdThresholds'];
  obdAlertsEnabled: boolean;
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
  headUnitShortcuts?: HeadUnitShortcutsSettings;
  onLaunchShortcut?: (id: HeadUnitShortcutId) => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

interface AndroidAppCardProps {
  nativeApp: InstalledAndroidApp;
  dockId: DockItemId;
  pinned: boolean;
  dockFull: boolean;
  dockCount: number;
  effectiveMaxApps: number;
  onTogglePinApp?: (id: DockItemId) => void;
}

const AndroidAppCard = React.memo<AndroidAppCardProps>(({
  nativeApp,
  dockId,
  pinned,
  dockFull,
  dockCount,
  effectiveMaxApps,
  onTogglePinApp,
}) => (
  <div className="relative min-h-[72px] p-3 sm:p-3.5 md-card hover:bg-zinc-50 dark:hover:bg-[#333742]/80 flex items-center gap-3 car-transition">
    <button
      type="button"
      onClick={() => getNativeBridge()?.launchApp?.(nativeApp.packageName)}
      className="flex-1 min-w-0 min-h-[48px] flex items-center gap-3 text-left cursor-pointer"
    >
      <span className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center shrink-0 overflow-hidden">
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
        <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
          {nativeApp.label}
        </span>
        <span className="block text-[11px] font-mono-tabular text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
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
        className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center car-transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
          pinned
            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
            : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] hover:text-zinc-800 dark:hover:text-zinc-200'
        }`}
      >
        {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
      </button>
    )}
  </div>
));

export const AppsView = React.memo<AppsViewProps>(({
  canStatus,
  obdState,
  demoScenario,
  onChangeDemoScenario,
  customPids,
  tempUnit,
  thresholds,
  obdAlertsEnabled,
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
  headUnitShortcuts,
  onLaunchShortcut,
  isDark = false,
  onToggleTheme,
}) => {
  useLang();
  const [internalUtility, setInternalUtility] = useState<UtilityPanel>('none');
  const utility = activeUtility ?? internalUtility;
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

  const setUtilityStable = useCallback(
    (updater: UtilityPanel | ((prev: UtilityPanel) => UtilityPanel)) => {
      const next = typeof updater === 'function' ? updater(utility) : updater;
      if (onUtilityChange) {
        onUtilityChange(next);
      } else {
        setInternalUtility(next);
      }
    },
    [onUtilityChange, utility],
  );

  const kitSub = useMemo(() => {
    if (!firstAidSettings) return t('Аптечка · жгут · 112');
    const kitSummary = summarizeFirstAid(firstAidSettings);
    const tourniquetEval = evaluateTourniquetTimer(firstAidSettings.tourniquetTimer);
    return tourniquetEval.running
      ? t('Жгут наложен · ЧС')
      : kitSummary.critCount > 0
        ? t('Просрочено: {}', kitSummary.critCount)
        : kitSummary.warnCount > 0
          ? t('До 30 дн.: {}', kitSummary.warnCount)
          : kitSummary.kitTotalCount > 0
            ? t('{} поз. · жгут и ЧС', kitSummary.kitTotalCount)
            : t('Аптечка · жгут · 112');
  }, [firstAidSettings]);

  const apps = useMemo<
    Array<{
      id: string;
      dockId?: DockItemId;
      label: string;
      sub: string;
      icon: React.ReactNode;
      title?: string;
      ariaLabel?: string;
      ariaPressed?: boolean;
      action: () => void;
    }>
  >(
    () => [
      {
        id: 'navi',
        dockId: 'navi',
        label: t('Карты'),
        sub: getNavigatorLabel(quickMapApp),
        icon: renderDockIconByKey('map-pinned', 'w-5 h-5', true),
        action: onOpenMaps,
      },
      {
        id: 'media',
        dockId: 'media',
        label: t('Мультимедиа'),
        sub: t('Плеер и эквалайзер'),
        icon: renderDockIconByKey('music', 'w-5 h-5', true),
        action: () => onNavigate('media'),
      },
      {
        id: 'phone',
        dockId: 'phone',
        label: t('Телефон BT'),
        sub: t('Звонки и контакты'),
        icon: renderDockIconByKey('phone', 'w-5 h-5', true),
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
        icon: renderDockIconByKey('activity', 'w-5 h-5', true),
        action: () => setUtilityStable((prev) => (prev === 'obd' ? 'none' : 'obd')),
      },
      {
        id: 'weather',
        dockId: 'weather',
        label: t('Погода'),
        sub: weatherSummary || t('Ощущения и прогноз'),
        icon: renderDockIconByKey('cloud-sun', 'w-5 h-5', true),
        action: () => onNavigate('weather'),
      },
      {
        id: 'checklist',
        dockId: 'checklist',
        label: t('В дорогу'),
        sub: t('Чек-лист дальней поездки'),
        icon: renderDockIconByKey('road', 'w-5 h-5', true),
        action: () => onNavigate('checklist'),
      },
      {
        id: 'kit',
        dockId: 'kit',
        label: t('Аптечка и ЧС'),
        sub: kitSub,
        icon: renderDockIconByKey('heart-pulse', 'w-5 h-5', true),
        action: () => (onOpenKit ? onOpenKit() : onNavigate('settings')),
      },
      {
        id: 'settings',
        dockId: 'settings',
        label: t('Настройки'),
        sub: t('Экран · Тема · OBD'),
        icon: renderDockIconByKey('settings', 'w-5 h-5', true),
        action: () => onNavigate('settings'),
      },
      ...(onToggleTheme
        ? [
            {
              id: 'theme',
              dockId: 'theme' as DockItemId,
              label: t('Тема'),
              sub: isDark ? t('Тёмная') : t('Светлая'),
              icon: renderDockIconByKey(isDark ? 'moon' : 'sun', 'w-5 h-5', true),
              title: isDark
                ? t('Переключить на дневной режим')
                : t('Переключить на ночной режим'),
              ariaLabel: t('Переключить тему День / Ночь'),
              ariaPressed: isDark,
              action: onToggleTheme,
            },
          ]
        : []),
    ],
    [
      canStatus.connected,
      canStatus.protocol,
      canStatus.source,
      isDark,
      kitSub,
      obdState.demo,
      onNavigate,
      onOpenKit,
      onOpenMaps,
      onToggleTheme,
      quickMapApp,
      setUtilityStable,
      weatherSummary,
    ],
  );

  const quickShortcuts = useMemo(
    () =>
      HEAD_UNIT_SHORTCUT_IDS.map((id) => {
        const meta = HEAD_UNIT_SHORTCUT_META[id];
        const resolved = resolveHeadUnitShortcut(id, androidApps, headUnitShortcuts);
        const iconKey =
          id === 'carplay'
            ? 'smartphone'
            : id === 'android_auto'
              ? 'layers'
              : id === 'dvr'
                ? 'video'
                : 'cam360';
        const sub = resolved.matchedApp?.label
          ? resolved.matchedApp.label
          : resolved.configuredPkg
            ? resolved.configuredPkg
            : t('Не найден · настроить');
        return {
          id,
          dockId: id as DockItemId,
          label: t(meta.titleKey),
          sub,
          ready: Boolean(resolved.resolvedPkg),
          icon: renderDockIconByKey(iconKey, 'w-5 h-5', true),
          action: () => {
            if (onLaunchShortcut) {
              onLaunchShortcut(id);
            } else {
              launchHeadUnitShortcut(id, androidApps, headUnitShortcuts);
            }
          },
        };
      }),
    [androidApps, headUnitShortcuts, onLaunchShortcut],
  );

  const pinnedSet = useMemo(() => new Set(dockApps), [dockApps]);
  const dockCount = useMemo(
    () => dockApps.filter((d) => d !== 'home').length,
    [dockApps],
  );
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
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll space-y-5">
      {/* Head-unit quick tiles: CarPlay / Android Auto / DVR / 360 Camera */}
      <div className="space-y-2.5">
        <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 px-1">
          {t('Модули автомобиля')}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {quickShortcuts.map((item) => {
            const pinned = pinnedSet.has(item.dockId);
            const dockFull = !pinned && dockCount >= effectiveMaxApps;
            return (
              <div
                key={item.id}
                className="relative min-h-[72px] p-3 sm:p-3.5 md-card hover:bg-zinc-50 dark:hover:bg-[#333742]/80 flex items-center gap-3 car-transition"
              >
                <button
                  type="button"
                  onClick={item.action}
                  className="flex-1 min-w-0 min-h-[48px] flex items-center gap-3 text-left cursor-pointer"
                >
                  <span
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      item.ready
                        ? 'bg-[color-mix(in_srgb,var(--accent-color)_16%,transparent)] text-[var(--accent-color)]'
                        : 'bg-zinc-100 dark:bg-[#333742] text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {item.label}
                    </span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {item.sub}
                    </span>
                  </span>
                </button>

                {onTogglePinApp && (
                  <button
                    type="button"
                    disabled={dockFull || (pinned && dockCount <= 1)}
                    onClick={() => onTogglePinApp(item.dockId)}
                    title={
                      pinned
                        ? t('Убрать из дока')
                        : dockFull
                          ? t('Док заполнен (макс. {})', effectiveMaxApps)
                          : t('Закрепить в доке')
                    }
                    aria-label={pinned ? t('Убрать из дока') : t('Закрепить в доке')}
                    className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center car-transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
                      pinned
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                        : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* App Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {apps.map((app) => {
          const dockId = app.dockId;
          const pinned = dockId ? pinnedSet.has(dockId) : false;
          const dockFull = !pinned && dockCount >= effectiveMaxApps;
          return (
            <div
              key={app.id}
              className="relative min-h-[72px] p-3 sm:p-3.5 md-card hover:bg-zinc-50 dark:hover:bg-[#333742]/80 flex items-center gap-3 car-transition"
            >
              <button
                type="button"
                onClick={app.action}
                title={app.title}
                aria-label={app.ariaLabel}
                aria-pressed={app.ariaPressed}
                className="flex-1 min-w-0 min-h-[48px] flex items-center gap-3 text-left cursor-pointer"
              >
                <span className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-900 dark:text-zinc-100 shrink-0">
                  {app.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {app.label}
                  </span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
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
                  className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center car-transition cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
                    pinned
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Native Android Apps Grid (visible when Android Launcher bridge provides installed apps) */}
      {androidApps.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
          <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 px-1 pt-2">
            {t('Установленные приложения Android ({})', androidApps.length)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {androidApps.map((nativeApp) => {
              const dockId = toAndroidDockId(nativeApp.packageName);
              const pinned = pinnedSet.has(dockId);
              const dockFull = !pinned && dockCount >= effectiveMaxApps;
              return (
                <AndroidAppCard
                  key={nativeApp.packageName}
                  nativeApp={nativeApp}
                  dockId={dockId}
                  pinned={pinned}
                  dockFull={dockFull}
                  dockCount={dockCount}
                  effectiveMaxApps={effectiveMaxApps}
                  onTogglePinApp={onTogglePinApp}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
