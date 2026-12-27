import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowUpDown,
  Bell,
  Contrast,
  GripVertical,
  RotateCcw,
  Signal,
  Thermometer,
  ThermometerSnowflake,
  Wind,
} from "lucide-react";
import {
  BluetoothSolid,
  CloudSunSolid,
  CpuSolid,
  DropletSolid,
  FlameSolid,
  FuelSolid,
  GaugeSolid,
  MapPinSolid,
  RadioSolid,
  WifiSolid,
  WrenchSolid,
} from "../../../icons/SolidIcons";
import {
  DEFAULT_STATUS_BAR_HIDDEN_ICONS,
  DEFAULT_STATUS_BAR_ICON_ORDER,
} from "../../../../data/defaults";
import { STATUS_ICON_CATALOG } from "../../../../data/settingsCatalog";
import { useTimedConfirm } from "../../../../hooks/useTimedConfirm";
import type {
  DateDisplayMode,
  LauncherSettings,
  StatusBarIconId,
  StatusBarStyle,
  TimeFormatMode,
} from "../../../../types/launcher";
import { t, useLang } from "../../../../utils/i18n";
import { SegmentedSwitch } from "../../../SegmentedSwitch";
import { ToggleCard } from "../secondary/ToggleCard";

const STATUS_ICONS: Record<StatusBarIconId, React.ReactNode> = {
  fuel: <FuelSolid className="w-4 h-4 shrink-0" />,
  coolant: <Thermometer className="w-4 h-4 shrink-0" />,
  voltage: <Activity className="w-4 h-4 shrink-0" />,
  rpm: <GaugeSolid className="w-4 h-4 shrink-0" />,
  speed: <GaugeSolid className="w-4 h-4 shrink-0" />,
  oilTemp: <DropletSolid className="w-4 h-4 shrink-0" />,
  oilPress: <Activity className="w-4 h-4 shrink-0" />,
  cons: <FlameSolid className="w-4 h-4 shrink-0" />,
  load: <CpuSolid className="w-4 h-4 shrink-0" />,
  iat: <Wind className="w-4 h-4 shrink-0" />,
  outTemp: <ThermometerSnowflake className="w-4 h-4 shrink-0" />,
  weather: <CloudSunSolid className="w-4 h-4 shrink-0" />,
  maint: <WrenchSolid className="w-4 h-4 shrink-0" />,
  data: <ArrowUpDown className="w-4 h-4 shrink-0" />,
  gsm: <Signal className="w-4 h-4 shrink-0" />,
  wifi: <WifiSolid className="w-4 h-4 shrink-0" />,
  bt: <BluetoothSolid className="w-4 h-4 shrink-0" />,
  gps: <MapPinSolid className="w-4 h-4 shrink-0" />,
  hotspot: <RadioSolid className="w-4 h-4 shrink-0" />,
  alerts: <Bell className="w-4 h-4 shrink-0" fill="currentColor" />,
  theme: <Contrast className="w-4 h-4 shrink-0" />,
};

export interface StatusBarTabProps {
  settings: LauncherSettings;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onScrollTop?: () => void;
}

export const StatusBarTab = React.memo<StatusBarTabProps>(({
  settings,
  onUpdateSettings,
  onScrollTop,
}) => {
  useLang();
  const [barSubTab, setBarSubTab] = useState<"general" | "icons">("general");
  const [iconEditMode, setIconEditMode] = useState<boolean>(false);
  const [draggingIconId, setDraggingIconId] = useState<StatusBarIconId | null>(null);
  const [confirmResetIcons, setConfirmResetIcons] = useTimedConfirm<boolean>();

  const iconTileRefs = useRef<Map<StatusBarIconId, HTMLDivElement>>(new Map());
  const latestIconOrderRef = useRef<StatusBarIconId[]>(settings.statusBarSettings.iconOrder);
  latestIconOrderRef.current = settings.statusBarSettings.iconOrder;
  const onUpdateSettingsRef = useRef(onUpdateSettings);
  onUpdateSettingsRef.current = onUpdateSettings;
  const suppressIconClickRef = useRef<boolean>(false);
  const suppressIconClickTimerRef = useRef<number | null>(null);
  const iconDragRef = useRef<{
    id: StatusBarIconId | null;
    group: "system" | "obd" | null;
    pointerId: number | null;
    startX: number;
    startY: number;
    didDrag: boolean;
    threshold: number;
  }>({
    id: null,
    group: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    didDrag: false,
    threshold: 8,
  });

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const st = iconDragRef.current;
      if (!st.id || !st.group || st.pointerId !== e.pointerId) return;

      const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
      if (!st.didDrag && dist > st.threshold) {
        st.didDrag = true;
        setDraggingIconId(st.id);
      }
      if (!st.didDrag) return;

      const currentOrder = latestIconOrderRef.current;
      const groupIds = currentOrder.filter(
        (item) => STATUS_ICON_CATALOG.find((c) => c.id === item)?.group === st.group,
      );

      let hoveredId: StatusBarIconId | null = null;
      for (const candId of groupIds) {
        if (candId === st.id) continue;
        const el = iconTileRefs.current.get(candId);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom
        ) {
          hoveredId = candId;
          break;
        }
      }

      if (hoveredId) {
        const fromIdx = currentOrder.indexOf(st.id);
        const toIdx = currentOrder.indexOf(hoveredId);
        if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
          const nextOrder = [...currentOrder];
          const [moved] = nextOrder.splice(fromIdx, 1);
          nextOrder.splice(toIdx, 0, moved);
          latestIconOrderRef.current = nextOrder;
          onUpdateSettingsRef.current((p) => ({
            ...p,
            statusBarSettings: { ...p.statusBarSettings, iconOrder: nextOrder },
          }));
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const st = iconDragRef.current;
      if (st.pointerId !== null && st.pointerId !== e.pointerId) return;
      if (st.didDrag) {
        suppressIconClickRef.current = true;
        if (suppressIconClickTimerRef.current !== null) {
          window.clearTimeout(suppressIconClickTimerRef.current);
        }
        suppressIconClickTimerRef.current = window.setTimeout(() => {
          suppressIconClickRef.current = false;
          suppressIconClickTimerRef.current = null;
        }, 160);
      }
      iconDragRef.current = {
        id: null,
        group: null,
        pointerId: null,
        startX: 0,
        startY: 0,
        didDrag: false,
        threshold: 8,
      };
      setDraggingIconId(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      if (suppressIconClickTimerRef.current !== null) {
        window.clearTimeout(suppressIconClickTimerRef.current);
        suppressIconClickTimerRef.current = null;
      }
    };
  }, []);

    const hiddenSet = new Set(settings.statusBarSettings.hiddenIcons);
    const iconOrder = settings.statusBarSettings.iconOrder;
    const systemIds = iconOrder.filter(
      (id) => STATUS_ICON_CATALOG.find((c) => c.id === id)?.group === 'system',
    );
    const obdIds = iconOrder.filter(
      (id) => STATUS_ICON_CATALOG.find((c) => c.id === id)?.group === 'obd',
    );

    const toggleIcon = (id: StatusBarIconId) => {
      onUpdateSettings((p) => {
        const exists = p.statusBarSettings.hiddenIcons.includes(id);
        return {
          ...p,
          statusBarSettings: {
            ...p.statusBarSettings,
            hiddenIcons: exists
              ? p.statusBarSettings.hiddenIcons.filter((x) => x !== id)
              : [...p.statusBarSettings.hiddenIcons, id],
          },
        };
      });
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              {t('Строка состояния')}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Отображение времени, даты и значков в верхней панели')}
            </p>
          </div>

          <SegmentedSwitch<'general' | 'icons'>
            value={barSubTab}
            options={[
              { value: 'general', label: t('Дата и время') },
              { value: 'icons', label: t('Настройка значков') },
            ]}
            onChange={(next) => {
              setBarSubTab(next);
              if (next !== 'icons') setIconEditMode(false);
              onScrollTop?.();
            }}
            size="sm"
            className="shrink-0"
            ariaLabel={t('Подкатегории строки состояния')}
          />
        </div>

        <ToggleCard
          label={t('Показывать строку состояния')}
          hint={
            settings.statusBarSettings.enabled === false
              ? t('Верхняя панель скрыта — на экране остаётся больше места для виджетов')
              : t('Отображать верхнюю панель с часами, погодой и системными значками')
          }
          checked={settings.statusBarSettings.enabled !== false}
          onChange={(enabled) =>
            onUpdateSettings((p) => ({
              ...p,
              statusBarSettings: { ...p.statusBarSettings, enabled },
            }))
          }
        />

        {(() => {
          const barEnabled = settings.statusBarSettings.enabled !== false;
          const showClock = settings.statusBarSettings.showClock;
          const weatherHidden = hiddenSet.has('weather');
          const hasClockOrDate = showClock || settings.statusBarSettings.dateDisplay !== 3;
          const clockOrDateActive = barEnabled && hasClockOrDate;
          const timeFormatActive = barEnabled && showClock;

          return (
            <>
              <div
                className={`flex flex-wrap items-center justify-between gap-3 car-transition ${
                  barEnabled ? '' : 'opacity-50 pointer-events-none select-none'
                }`}
                aria-disabled={!barEnabled}
              >
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {t('Стиль панели')}
                </div>
                <SegmentedSwitch<StatusBarStyle>
                  value={settings.statusBarSettings.style ?? 'pill'}
                  options={[
                    { value: 'pill', label: t('Островок'), disabled: !barEnabled },
                    { value: 'classic', label: t('Классика'), disabled: !barEnabled },
                  ]}
                  onChange={(style) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      statusBarSettings: { ...p.statusBarSettings, style },
                    }))
                  }
                  size="sm"
                  ariaLabel={t('Стиль панели')}
                />
              </div>

              {barSubTab === 'general' ? (
                <div className="space-y-4">
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 car-transition ${
                      timeFormatActive ? '' : 'opacity-50 pointer-events-none select-none'
                    }`}
                    aria-disabled={!timeFormatActive}
                  >
                    <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      {t('Формат времени')}
                    </div>
                    <SegmentedSwitch<TimeFormatMode>
                      value={settings.statusBarSettings.timeFormat}
                      options={[
                        { value: 'auto', label: t('Авто'), disabled: !timeFormatActive },
                        { value: '24', label: t('24ч'), disabled: !timeFormatActive },
                        { value: '12', label: t('12ч'), disabled: !timeFormatActive },
                      ]}
                      onChange={(timeFormat) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          statusBarSettings: { ...p.statusBarSettings, timeFormat },
                        }))
                      }
                      size="sm"
                      ariaLabel={t('Формат времени')}
                    />
                  </div>

                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 car-transition ${
                      barEnabled ? '' : 'opacity-50 pointer-events-none select-none'
                    }`}
                    aria-disabled={!barEnabled}
                  >
                    <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      {t('Отображение даты')}
                    </div>
                    <SegmentedSwitch<DateDisplayMode>
                      value={settings.statusBarSettings.dateDisplay}
                      options={[
                        { value: 0, label: t('Дата и день'), disabled: !barEnabled },
                        { value: 1, label: t('Только день'), disabled: !barEnabled },
                        { value: 2, label: t('Только дата'), disabled: !barEnabled },
                        { value: 3, label: t('Скрыть'), disabled: !barEnabled },
                      ]}
                      onChange={(dateDisplay) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          statusBarSettings: { ...p.statusBarSettings, dateDisplay },
                        }))
                      }
                      size="sm"
                      ariaLabel={t('Отображение даты')}
                    />
                  </div>

                  <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
                    <ToggleCard
                      grouped
                      label={t('Показывать часы')}
                      hint={
                        barEnabled
                          ? undefined
                          : t('Сначала включите «Показывать строку состояния»')
                      }
                      disabled={!barEnabled}
                      checked={barEnabled && showClock}
                      onChange={(v) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          statusBarSettings: { ...p.statusBarSettings, showClock: v },
                        }))
                      }
                    />
                    <ToggleCard
                      grouped
                      label={t('Секунды в часах')}
                      hint={
                        !barEnabled
                          ? t('Сначала включите «Показывать строку состояния»')
                          : showClock
                            ? undefined
                            : t('Включите «Показывать часы», чтобы секунды отображались в панели')
                      }
                      disabled={!barEnabled || !showClock}
                      checked={barEnabled && showClock && settings.statusBarSettings.showSeconds}
                      onChange={(v) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          statusBarSettings: { ...p.statusBarSettings, showSeconds: v },
                        }))
                      }
                    />
                    <ToggleCard
                      grouped
                      label={t('Название города рядом с погодой')}
                      hint={
                        !barEnabled
                          ? t('Сначала включите «Показывать строку состояния»')
                          : weatherHidden
                            ? t('Значок «Погода» сейчас скрыт во вкладке «Настройка значков»')
                            : t('Показывается рядом с температурой в верхней панели')
                      }
                      disabled={!barEnabled || weatherHidden}
                      checked={
                        barEnabled && !weatherHidden && settings.statusBarSettings.showCityInWeather
                      }
                      onChange={(v) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          statusBarSettings: { ...p.statusBarSettings, showCityInWeather: v },
                        }))
                      }
                    />
                    <ToggleCard
                      grouped
                      label={t('Открывать календарь при клике на часы')}
                      hint={
                        !barEnabled
                          ? t('Сначала включите «Показывать строку состояния»')
                          : hasClockOrDate
                            ? t('Нажатие на дату и время в верхней панели открывает календарь')
                            : t('Включите «Показывать часы» или выберите отображение даты')
                      }
                      disabled={!clockOrDateActive}
                      checked={
                        clockOrDateActive && settings.statusBarSettings.openCalendarOnClockClick
                      }
                      onChange={(v) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          statusBarSettings: { ...p.statusBarSettings, openCalendarOnClockClick: v },
                        }))
                      }
                    />
                  </div>
                </div>
              ) : (
                <div
                  className={`space-y-5 car-transition ${iconEditMode ? 'select-none' : ''} ${
                    barEnabled ? '' : 'opacity-50 pointer-events-none select-none'
                  }`}
                  aria-disabled={!barEnabled}
                >
                  <ToggleCard
                    label={t('Показывать только если подключено')}
                    hint={t('Скрывать неактивные значки (Wi-Fi, Bluetooth, сеть, GPS, точка доступа, данные и пустой колокольчик)')}
                    disabled={!barEnabled}
                    checked={barEnabled && settings.statusBarSettings.showOnlyActive === true}
                    onChange={(showOnlyActive) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        statusBarSettings: { ...p.statusBarSettings, showOnlyActive },
                      }))
                    }
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-zinc-600 dark:text-zinc-400">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {t('Текущий порядок в строке')}
                      </span>{' '}
                      · {t('{} активн.', iconOrder.filter((id) => !hiddenSet.has(id)).length)}
                      {iconEditMode && <> · {t('перетащите плитки в нужном порядке')}</>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!barEnabled}
                        onClick={() => setIconEditMode((v) => !v)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                          iconEditMode
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            : 'bg-zinc-50 dark:bg-[#333742] '
                        }`}
                      >
                        {iconEditMode ? t('Готово') : t('Порядок')}
                      </button>
                      {confirmResetIcons ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!barEnabled}
                            onClick={() => {
                              setConfirmResetIcons(null);
                              onUpdateSettings((p) => ({
                                ...p,
                                statusBarSettings: {
                                  ...p.statusBarSettings,
                                  iconOrder: [...DEFAULT_STATUS_BAR_ICON_ORDER],
                                  hiddenIcons: [...DEFAULT_STATUS_BAR_HIDDEN_ICONS],
                                },
                              }));
                            }}
                            className="min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: 'var(--accent-color)',
                              color: 'var(--accent-contrast)',
                            }}
                          >
                            {t('Подтвердить')}
                          </button>
                          <button
                            type="button"
                            disabled={!barEnabled}
                            onClick={() => setConfirmResetIcons(null)}
                            className="min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] text-xs font-medium cursor-pointer"
                          >
                            {t('Отмена')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!barEnabled}
                          onClick={() => setConfirmResetIcons(true)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {t('Сбросить')}
                        </button>
                      )}
                    </div>
                  </div>

                  {(
                    [
                      { group: 'system' as const, title: t('Системные'), ids: systemIds },
                      { group: 'obd' as const, title: t('OBD показатели'), ids: obdIds },
                    ]
                  ).map((grp) => (
                    <div key={grp.title} className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                        <span className="font-bold">{grp.title}</span>
                        <span className="font-mono-tabular">
                          {grp.ids.filter((id) => !hiddenSet.has(id)).length} / {grp.ids.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {grp.ids.map((id) => {
                          const meta = STATUS_ICON_CATALOG.find((c) => c.id === id);
                          if (!meta) return null;
                          const enabled = !hiddenSet.has(id);
                          const isDragging = draggingIconId === id;
                          return (
                            <div
                              key={id}
                              ref={(el) => {
                                if (el) iconTileRefs.current.set(id, el);
                                else iconTileRefs.current.delete(id);
                              }}
                              className={`min-h-[46px] rounded-xl flex items-stretch justify-between car-transition ${
                                iconEditMode ? 'touch-none ' : ''
                              }${
                                isDragging
                                  ? 'scale-[1.03] shadow-md brightness-110 z-10 cursor-grabbing '
                                  : ''
                              }${
                                enabled
                                  ? 'bg-zinc-50 dark:bg-[#333742] text-zinc-900 dark:text-zinc-100'
                                  : 'bg-zinc-50/40 dark:bg-[#333742]/30 text-zinc-400 dark:text-zinc-600'
                              }`}
                            >
                              <button
                                type="button"
                                disabled={!barEnabled}
                                onPointerDown={
                                  iconEditMode && barEnabled
                                    ? (e) => {
                                        if (suppressIconClickTimerRef.current !== null) {
                                          window.clearTimeout(suppressIconClickTimerRef.current);
                                          suppressIconClickTimerRef.current = null;
                                        }
                                        suppressIconClickRef.current = false;
                                        iconDragRef.current = {
                                          id,
                                          group: grp.group,
                                          pointerId: e.pointerId,
                                          startX: e.clientX,
                                          startY: e.clientY,
                                          didDrag: false,
                                          threshold: 6,
                                        };
                                      }
                                    : undefined
                                }
                                onClick={() => {
                                  if (!barEnabled) return;
                                  if (suppressIconClickRef.current) {
                                    suppressIconClickRef.current = false;
                                    if (suppressIconClickTimerRef.current !== null) {
                                      window.clearTimeout(suppressIconClickTimerRef.current);
                                      suppressIconClickTimerRef.current = null;
                                    }
                                    return;
                                  }
                                  if (iconEditMode) return;
                                  toggleIcon(id);
                                }}
                                className={`flex items-center justify-between gap-2 min-w-0 flex-1 px-2.5 py-2 rounded-xl text-left ${
                                  iconEditMode
                                    ? isDragging
                                      ? 'cursor-grabbing'
                                      : 'cursor-grab'
                                    : 'cursor-pointer'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0 flex-1">
                                  <span className={enabled ? 'text-[var(--accent-color)] shrink-0' : 'shrink-0'}>
                                    {STATUS_ICONS[id]}
                                  </span>
                                  <span className="text-xs font-medium truncate">{t(meta.label)}</span>
                                </span>
                                {iconEditMode && (
                                  <GripVertical className="w-3.5 h-3.5 shrink-0 text-zinc-400/80" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </div>
    );
});
