import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  Bell,
  Bluetooth,
  CheckCircle2,
  CloudSun,
  Contrast,
  Cpu,
  Droplets,
  Flame,
  Fuel,
  Gauge,
  GripVertical,
  MapPin,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Signal,
  Thermometer,
  ThermometerSnowflake,
  Wifi,
  Wind,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_STATUS_BAR_HIDDEN_ICONS,
  DEFAULT_STATUS_BAR_ICON_ORDER,
} from '../../../data/defaults';
import { computeEffectiveBrightness } from '../../../hooks/useAutoNightMode';
import type { CitySearchResult, WeatherData } from '../../../hooks/useWeather';
import {
  FONT_SCALE_PRESETS,
  QUICK_MAP_OPTIONS,
  QUICK_MUSIC_OPTIONS,
  STATUS_ICON_CATALOG,
} from '../../../data/settingsCatalog';
import type {
  AccentColor,
  DateDisplayMode,
  EffectsMode,
  FontScaleIdx,
  HomeLayoutPreset,
  LauncherSettings,
  StatusBarIconId,
  TempUnit,
  ThemeMode,
  TimeFormatMode,
  UiStyle,
} from '../../../types/launcher';
import type { NativePermissionsSnapshot } from '../../../types/nativeBridge';
import { applyHomeLayoutPreset } from '../../../utils/gridLayout';
import { t, useLang } from '../../../utils/i18n';
import { useTimedConfirm } from '../../../hooks/useTimedConfirm';
import { SegmentedSwitch } from '../../SegmentedSwitch';
import { ToggleSlider } from '../../ToggleSlider';
import { ToggleTrack } from '../../ToggleSwitch';

export interface PrimaryTabsProps {
  activeTab: 'view' | 'bar' | 'wx' | 'media';
  settings: LauncherSettings;
  isDark: boolean;
  nightReason: string;
  savedCityName: string | null;
  weatherData: WeatherData | null;
  weatherLoading: boolean;
  gpsActive: boolean;
  permissionsState?: NativePermissionsSnapshot | null;
  onRecheckPermissions?: () => NativePermissionsSnapshot | null;
  onSearchCities: (query: string) => Promise<CitySearchResult[]>;
  onSelectCity: (city: CitySearchResult) => void;
  onUseAutoLocation: () => void;
  onRefreshWeather: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onScrollTop?: () => void;
}

const STATUS_ICONS: Record<StatusBarIconId, React.ReactNode> = {
  fuel: <Fuel className="w-4 h-4 shrink-0" />,
  coolant: <Thermometer className="w-4 h-4 shrink-0" />,
  voltage: <Activity className="w-4 h-4 shrink-0" />,
  rpm: <Gauge className="w-4 h-4 shrink-0" />,
  speed: <Gauge className="w-4 h-4 shrink-0" />,
  oilTemp: <Droplets className="w-4 h-4 shrink-0" />,
  oilPress: <Activity className="w-4 h-4 shrink-0" />,
  cons: <Flame className="w-4 h-4 shrink-0" />,
  load: <Cpu className="w-4 h-4 shrink-0" />,
  iat: <Wind className="w-4 h-4 shrink-0" />,
  outTemp: <ThermometerSnowflake className="w-4 h-4 shrink-0" />,
  weather: <CloudSun className="w-4 h-4 shrink-0" />,
  maint: <Wrench className="w-4 h-4 shrink-0" />,
  data: <ArrowUpDown className="w-4 h-4 shrink-0" />,
  gsm: <Signal className="w-4 h-4 shrink-0" />,
  wifi: <Wifi className="w-4 h-4 shrink-0" />,
  bt: <Bluetooth className="w-4 h-4 shrink-0" />,
  gps: <MapPin className="w-4 h-4 shrink-0" />,
  hotspot: <Radio className="w-4 h-4 shrink-0" />,
  alerts: <Bell className="w-4 h-4 shrink-0" />,
  theme: <Contrast className="w-4 h-4 shrink-0" />,
};

const ToggleCard: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  grouped?: boolean;
}> = ({ label, hint, checked, onChange, grouped = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={`w-full min-h-[56px] flex items-center justify-between gap-4 text-left cursor-pointer car-transition ${
      grouped
        ? 'py-3.5 px-1 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]'
        : 'p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70'
    }`}
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</div>
      {hint && <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{hint}</div>}
    </div>
    <ToggleTrack checked={checked} />
  </button>
);

export const SettingsPrimaryTabs = React.memo<PrimaryTabsProps>(({
  activeTab,
  settings,
  isDark,
  nightReason,
  savedCityName,
  weatherData,
  weatherLoading,
  gpsActive,
  permissionsState,
  onRecheckPermissions,
  onSearchCities,
  onSelectCity,
  onUseAutoLocation,
  onRefreshWeather,
  onUpdateSettings,
  onScrollTop,
}) => {
  useLang();
  const [barSubTab, setBarSubTab] = useState<'general' | 'icons'>('general');
  const [iconEditMode, setIconEditMode] = useState<boolean>(false);
  const [draggingIconId, setDraggingIconId] = useState<StatusBarIconId | null>(null);
  const [fpsTesting, setFpsTesting] = useState<boolean>(false);
  const [cityQuery, setCityQuery] = useState<string>('');
  const [cityResults, setCityResults] = useState<CitySearchResult[]>([]);
  const [citySearching, setCitySearching] = useState<boolean>(false);
  const [citySearchEmpty, setCitySearchEmpty] = useState<boolean>(false);
  const [citySearchError, setCitySearchError] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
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
    group: 'system' | 'obd' | null;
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

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      if (suppressIconClickTimerRef.current !== null) {
        window.clearTimeout(suppressIconClickTimerRef.current);
        suppressIconClickTimerRef.current = null;
      }
    };
  }, []);

  const runFpsCheck = () => {
    if (fpsTesting) return;
    setFpsTesting(true);
    let frames = 0;
    const start = performance.now();
    const step = (now: number) => {
      frames += 1;
      if (now - start >= 1000) {
        const fps = Math.max(1, Math.round((frames * 1000) / (now - start)));
        onUpdateSettings((p) => ({
          ...p,
          themeSettings: { ...p.themeSettings, lastFps: fps },
        }));
        setFpsTesting(false);
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  };

  const handleSearchCity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityQuery.trim()) return;
    setCitySearching(true);
    setCitySearchEmpty(false);
    setCitySearchError(null);
    try {
      const res = await onSearchCities(cityQuery);
      setCityResults(res);
      setCitySearchEmpty(res.length === 0);
    } catch (err) {
      setCityResults([]);
      setCitySearchEmpty(false);
      setCitySearchError(
        !navigator.onLine
          ? t('Нет доступа к сети при поиске города')
          : err instanceof Error && err.message.trim()
            ? err.message
            : t('Не удалось выполнить поиск города. Проверьте подключение к сети.'),
      );
    } finally {
      setCitySearching(false);
    }
  };

  if (activeTab === 'view') {
    const activeFontScale = FONT_SCALE_PRESETS[settings.themeSettings.fontScale] ?? FONT_SCALE_PRESETS[1];
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Внешний вид')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{nightReason}</p>
        </div>

        {/* Макет главного экрана */}
        <div className="space-y-2.5">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Макет главного экрана')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'bottom-row' as HomeLayoutPreset,
                  title: t('Макет 1 · Три виджета внизу'),
                  badge: t('По умолчанию'),
                  desc: t('Компактный ряд внизу экрана, верхняя часть свободна'),
                  footer: t('Музыка · Погода с часами · Скорость'),
                },
                {
                  id: 'three-columns' as HomeLayoutPreset,
                  title: t('Макет 2 · Три блока на экране'),
                  desc: t('Три полноразмерные колонки на всю высоту экрана'),
                  footer: t('Музыка · Погода с часами · Скорость'),
                },
              ] as Array<{
                id: HomeLayoutPreset;
                title: string;
                badge?: string;
                desc: string;
                footer: string;
              }>
            ).map((preset) => {
              const selected = settings.launcherLayout.homePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onUpdateSettings((p) => ({
                      ...p,
                      launcherLayout: applyHomeLayoutPreset(p.launcherLayout, preset.id),
                    }))
                  }
                  className={`p-3.5 rounded-xl border text-left cursor-pointer car-transition space-y-2.5 ${
                    selected
                      ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700'
                      : 'bg-zinc-50/60 dark:bg-[#333742]/50 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {preset.title}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {preset.badge && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-zinc-200/80 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300">
                          {preset.badge}
                        </span>
                      )}
                      {selected && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                    {preset.desc}
                  </p>
                  <div className="h-12 rounded-lg border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-[#2A2D36] p-1.5 grid grid-cols-3 grid-rows-2 gap-1">
                    {preset.id === 'bottom-row' ? (
                      <>
                        <div className="col-start-1 row-start-2 rounded bg-zinc-200 dark:bg-zinc-600" />
                        <div className="col-start-2 row-start-2 rounded bg-zinc-200 dark:bg-zinc-600" />
                        <div className="col-start-3 row-start-2 rounded bg-zinc-200 dark:bg-zinc-600" />
                      </>
                    ) : (
                      <>
                        <div className="col-start-1 row-span-2 rounded bg-zinc-200 dark:bg-zinc-600" />
                        <div className="col-start-2 row-span-2 rounded bg-zinc-200 dark:bg-zinc-600" />
                        <div className="col-start-3 row-span-2 rounded bg-zinc-200 dark:bg-zinc-600" />
                      </>
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate">
                    {preset.footer}
                  </div>
                </button>
              );
            })}
          </div>

          <ToggleCard
            label={t('Виджет «Эко-рейтинг» на главном экране')}
            hint={t('Компактная прозрачная панель в верхней части макета 1 с рейтингом, плавностью разгона/торможения и динамикой')}
            checked={settings.launcherLayout.showHomeEco}
            onChange={(showHomeEco) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeEco },
              }))
            }
          />
        </div>

        {/* Яркость экрана */}
        {(() => {
          const autoInfo = computeEffectiveBrightness(
            settings.audioSettings.brightness,
            settings.themeSettings,
            new Date(),
            null,
          );
          const autoReduced =
            settings.themeSettings.autoBrightness &&
            autoInfo.brightness < settings.audioSettings.brightness;
          const nightStartStr = String(settings.themeSettings.nightStartHour).padStart(2, '0');
          const dayStartStr = String(settings.themeSettings.dayStartHour).padStart(2, '0');
          const autoHint = !settings.themeSettings.autoBrightness
            ? t('Снижает яркость в вечерние и ночные часы ({}:00–{}:00)', nightStartStr, dayStartStr)
            : autoReduced
              ? autoInfo.stage === 'evening'
                ? t('Активно сейчас (вечер): яркость снижена до {}%', autoInfo.brightness)
                : t('Активно сейчас (ночь): яркость снижена до {}%', autoInfo.brightness)
              : t(
                  'Активно · днём сохраняется базовая яркость (снижение с {}:00)',
                  nightStartStr,
                );
          return (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
                <div className="flex items-center justify-between text-sm font-medium">
                  <span>{t('Яркость экрана')}</span>
                  <span className="font-mono-tabular text-xs font-semibold">
                    {autoReduced
                      ? t(
                          '{}% → {}% (авто)',
                          settings.audioSettings.brightness,
                          autoInfo.brightness,
                        )
                      : `${settings.audioSettings.brightness}%`}
                  </span>
                </div>
                <ToggleSlider
                  min={5}
                  max={100}
                  value={settings.audioSettings.brightness}
                  onChange={(next) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, brightness: next },
                    }))
                  }
                  ariaLabel={t('Яркость экрана')}
                  size="md"
                  className="w-full"
                />
              </div>

              <ToggleCard
                label={t('Автояркость по времени суток')}
                hint={autoHint}
                checked={settings.themeSettings.autoBrightness}
                onChange={(v) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    themeSettings: { ...p.themeSettings, autoBrightness: v },
                  }))
                }
              />
            </div>
          );
        })()}

        {/* Имя водителя */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-4">
          <label
            htmlFor="driver-name-input"
            className="text-sm font-medium text-zinc-900 dark:text-zinc-100 shrink-0"
          >
            {t('Имя водителя в приветствии')}
          </label>
          <input
            id="driver-name-input"
            type="text"
            maxLength={32}
            placeholder={t('Например: Алексей')}
            value={settings.driverName}
            onChange={(e) =>
              onUpdateSettings((p) => ({ ...p, driverName: e.target.value }))
            }
            className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-600 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[var(--accent-color)]"
          />
        </div>

        {/* Стиль интерфейса */}
        <div className="space-y-2.5">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Стиль интерфейса')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                {
                  id: 'moondrive' as UiStyle,
                  title: 'MoonDrive',
                  badge: t('Классика'),
                  desc: t('Матричный минимализм Nothing OS с чёткими рамками'),
                },
                {
                  id: 'apple-tesla' as UiStyle,
                  title: 'Apple × Tesla',
                  badge: t('Новое'),
                  desc: t('Полупрозрачное стекло CarPlay и чистый кокпит Tesla'),
                },
              ] as const
            ).map((styleItem) => {
              const currentStyle = settings.themeSettings.uiStyle ?? 'moondrive';
              const selected = currentStyle === styleItem.id;
              return (
                <button
                  key={styleItem.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onUpdateSettings((p) => {
                      let nextAccent = p.themeSettings.accentColor;
                      if (styleItem.id === 'apple-tesla' && nextAccent === 'nothing-red') {
                        nextAccent = 'apple-blue';
                      } else if (styleItem.id === 'moondrive' && nextAccent === 'apple-blue') {
                        nextAccent = 'nothing-red';
                      }
                      return {
                        ...p,
                        themeSettings: {
                          ...p.themeSettings,
                          uiStyle: styleItem.id,
                          accentColor: nextAccent,
                        },
                      };
                    })
                  }
                  className={`p-3 rounded-2xl border text-left flex flex-col gap-2.5 cursor-pointer car-transition ${
                    selected
                      ? 'border-[var(--accent-color)] bg-zinc-50 dark:bg-[#333742]/90 shadow-sm'
                      : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50/50 dark:bg-[#333742]/45 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  {/* Mini Visual Preview */}
                  {styleItem.id === 'moondrive' ? (
                    <div className="h-14 rounded-lg border border-zinc-200 dark:border-zinc-600 bg-[#F4F5F7] dark:bg-[#21232A] p-1.5 flex flex-col justify-between">
                      <div className="grid grid-cols-3 gap-1 flex-1">
                        <span className="rounded bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700" />
                        <span className="rounded bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#D71921]" />
                        </span>
                        <span className="rounded bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700" />
                      </div>
                      <div className="mt-1 h-2 rounded bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 flex items-center justify-end px-1 gap-0.5">
                        <span className="w-2 h-1 rounded-sm bg-zinc-900 dark:bg-white" />
                        <span className="w-2 h-1 rounded-sm bg-zinc-300 dark:bg-zinc-600" />
                      </div>
                    </div>
                  ) : (
                    <div
                      className="h-14 rounded-xl border border-white/60 dark:border-white/15 p-1.5 flex flex-col justify-between overflow-hidden relative"
                      style={{
                        background: isDark
                          ? 'radial-gradient(circle at 50% 0%, #1C263B 0%, #090B0F 85%)'
                          : 'linear-gradient(180deg, #F3F6FC 0%, #E1E8F5 100%)',
                      }}
                    >
                      <div className="grid grid-cols-3 gap-1.5 flex-1">
                        <span className="rounded-lg bg-white/80 dark:bg-white/10 border border-white/80 dark:border-white/15 shadow-xs" />
                        <span className="rounded-lg bg-white/80 dark:bg-white/10 border border-white/80 dark:border-white/15 shadow-xs flex items-center justify-center">
                          <span className="w-2 h-2 rounded-full bg-[#0A84FF]" />
                        </span>
                        <span className="rounded-lg bg-white/80 dark:bg-white/10 border border-white/80 dark:border-white/15 shadow-xs" />
                      </div>
                      <div className="mt-1 h-2.5 rounded-lg bg-white/70 dark:bg-white/10 border border-white/70 dark:border-white/10 flex items-center justify-end px-1 gap-1">
                        <span className="w-2.5 h-1.5 rounded bg-[#0A84FF]" />
                        <span className="w-2 h-1.5 rounded bg-zinc-400/50" />
                      </div>
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {styleItem.title}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-zinc-200/75 dark:bg-zinc-700/75 text-zinc-700 dark:text-zinc-300">
                          {styleItem.badge}
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {styleItem.desc}
                      </p>
                    </div>
                    {selected && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent-color)] shrink-0 mt-0.5" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Тема оформления */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Тема оформления')}
          </div>
          <SegmentedSwitch<ThemeMode>
            value={settings.themeSettings.mode}
            options={[
              { value: 'dark', label: t('Тёмная') },
              { value: 'light', label: t('Светлая') },
              { value: 'auto-time', label: t('Авто') },
            ]}
            onChange={(mode) =>
              onUpdateSettings((p) => ({
                ...p,
                themeSettings: { ...p.themeSettings, mode },
              }))
            }
            size="sm"
            ariaLabel={t('Тема оформления')}
          />
        </div>

        <ToggleCard
          label={t('Ночная тема при включении фар (ILL)')}
          hint={t('В режиме «Авто» включает тёмную тему по сигналу габаритов или фар на ГУ')}
          checked={settings.themeSettings.nightOnHeadlights !== false}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              themeSettings: { ...p.themeSettings, nightOnHeadlights: v },
            }))
          }
        />

        {/* Акцентный цвет */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Акцентный цвет')}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'nothing-red', label: 'Nothing Red', color: '#D71921' },
                { id: 'apple-blue', label: 'Apple Blue', color: '#0A84FF' },
                { id: 'apple-green', label: t('EV Зелёный'), color: '#30D158' },
                { id: 'amber-signal', label: t('Янтарь'), color: '#D97706' },
                { id: 'ice-blue', label: t('Холодный синий'), color: '#2563EB' },
                { id: 'pure-mono', label: t('Монохром'), color: '#27272A' },
              ] as { id: AccentColor; label: string; color: string }[]
            ).map((acc) => {
              const selected = settings.themeSettings.accentColor === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onUpdateSettings((p) => ({
                      ...p,
                      themeSettings: { ...p.themeSettings, accentColor: acc.id },
                    }))
                  }
                  className={`min-h-[44px] px-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-medium cursor-pointer car-transition ${
                    selected
                      ? 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]'
                      : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50/60 dark:bg-[#333742]/50 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: acc.color }}
                    />
                    <span className="truncate">{acc.label}</span>
                  </span>
                  {selected && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Размер шрифта */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">
                {t('Размер шрифта')}
              </span>
              <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                {t(activeFontScale.label)} · {activeFontScale.pct}
              </span>
            </div>
            <SegmentedSwitch<FontScaleIdx>
              value={settings.themeSettings.fontScale}
              options={FONT_SCALE_PRESETS.map((preset) => ({
                value: preset.idx,
                label: `${preset.short} (${preset.pct})`,
              }))}
              onChange={(fontScale) =>
                onUpdateSettings((p) => ({
                  ...p,
                  themeSettings: { ...p.themeSettings, fontScale },
                }))
              }
              size="sm"
              ariaLabel={t('Размер шрифта')}
            />
          </div>
        </div>

        {/* Wake Lock */}
        <ToggleCard
          label={t('Не выключать экран в поездке (Wake Lock)')}
          hint={t('Удерживает экран активным при открытом лаунчере')}
          checked={settings.themeSettings.wakeLock}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              themeSettings: { ...p.themeSettings, wakeLock: v },
            }))
          }
        />

        {/* Производительность */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Производительность')}
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium">{t('Эффекты')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('«Отключены» убирают размытие, свечение, анимации и тени текста')}
              </div>
            </div>
            <SegmentedSwitch<EffectsMode>
              value={settings.themeSettings.effectsMode}
              options={[
                { value: 'auto', label: t('Авто') },
                { value: 'on', label: t('Активны') },
                { value: 'off', label: t('Отключены') },
              ]}
              onChange={(effectsMode) =>
                onUpdateSettings((p) => ({
                  ...p,
                  themeSettings: {
                    ...p.themeSettings,
                    effectsMode,
                    reduceMotion: effectsMode === 'off',
                  },
                }))
              }
              size="sm"
              className="shrink-0"
              ariaLabel={t('Эффекты')}
            />
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{t('Проверка скорости')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {settings.themeSettings.lastFps !== null
                  ? settings.themeSettings.lastFps >= 45
                    ? t('Последний замер: {} кадров/с (Отлично)', settings.themeSettings.lastFps)
                    : t('Последний замер: {} кадров/с (Низкий FPS)', settings.themeSettings.lastFps)
                  : t('«Авто» замеряет частоту кадров и предложит отключить эффекты, если устройство тормозит.')}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {settings.themeSettings.lastFps !== null &&
                settings.themeSettings.lastFps < 45 &&
                !settings.themeSettings.reduceMotion && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        themeSettings: {
                          ...p.themeSettings,
                          effectsMode: 'off',
                          reduceMotion: true,
                        },
                      }))
                    }
                    className="min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    {t('Отключить эффекты')}
                  </button>
                )}
              <button
                type="button"
                onClick={runFpsCheck}
                disabled={fpsTesting}
                className="min-h-[38px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
              >
                {fpsTesting ? t('Замер…') : t('Проверить')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'bar') {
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

        {barSubTab === 'general' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t('Формат времени')}
              </div>
              <SegmentedSwitch<TimeFormatMode>
                value={settings.statusBarSettings.timeFormat}
                options={[
                  { value: 'auto', label: t('Авто') },
                  { value: '24', label: t('24ч') },
                  { value: '12', label: t('12ч') },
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

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t('Отображение даты')}
              </div>
              <SegmentedSwitch<DateDisplayMode>
                value={settings.statusBarSettings.dateDisplay}
                options={[
                  { value: 0, label: t('Дата и день') },
                  { value: 1, label: t('Только день') },
                  { value: 2, label: t('Только дата') },
                  { value: 3, label: t('Скрыть') },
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
                checked={settings.statusBarSettings.showClock}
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
                  settings.statusBarSettings.showClock
                    ? undefined
                    : t('Включите «Показывать часы», чтобы секунды отображались в панели')
                }
                checked={settings.statusBarSettings.showSeconds}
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
                  hiddenSet.has('weather')
                    ? t('Значок «Погода» сейчас скрыт во вкладке «Настройка значков»')
                    : t('Показывается рядом с температурой в верхней панели')
                }
                checked={settings.statusBarSettings.showCityInWeather}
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
                hint={t('Нажатие на дату и время в верхней панели открывает календарь')}
                checked={settings.statusBarSettings.openCalendarOnClockClick}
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
          <div className={`space-y-5 ${iconEditMode ? 'select-none' : ''}`}>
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
                  onClick={() => setIconEditMode((v) => !v)}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    iconEditMode
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  {iconEditMode ? t('Готово') : t('Порядок')}
                </button>
                {confirmResetIcons ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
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
                      onClick={() => setConfirmResetIcons(null)}
                      className="min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetIcons(true)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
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
                        className={`min-h-[46px] rounded-xl border flex items-stretch justify-between car-transition ${
                          iconEditMode ? 'touch-none ' : ''
                        }${
                          isDragging
                            ? 'scale-[1.03] shadow-md ring-2 ring-[var(--accent-color)]/60 z-10 cursor-grabbing '
                            : ''
                        }${
                          enabled
                            ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-300 dark:border-zinc-600 text-zinc-900 dark:text-zinc-100'
                            : 'bg-zinc-50/40 dark:bg-[#333742]/30 border-zinc-200/60 dark:border-zinc-700/50 text-zinc-400 dark:text-zinc-600'
                        }`}
                      >
                        <button
                          type="button"
                          onPointerDown={
                            iconEditMode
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
      </div>
    );
  }

  if (activeTab === 'wx') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Карта и погода')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Настройка навигации, единиц температуры и города прогноза')}
          </p>
        </div>

        {/* Внешний навигатор для кнопки Карты */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Внешний навигатор для кнопки «Карты»')}
          </div>
          <SegmentedSwitch
            value={settings.mapWeatherSettings.quickMapApp}
            options={QUICK_MAP_OPTIONS.map((opt) => ({
              value: opt.id,
              label: t(opt.label),
            }))}
            onChange={(quickMapApp) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, quickMapApp },
              }))
            }
            size="sm"
            ariaLabel={t('Внешний навигатор')}
          />
        </div>

        {/* Единицы температуры */}
        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
          <div>
            <div className="text-sm font-medium">{t('Единицы температуры')}</div>
          </div>
          <SegmentedSwitch<TempUnit>
            value={settings.mapWeatherSettings.tempUnit}
            options={[
              { value: 'c', label: '°C' },
              { value: 'f', label: '°F' },
            ]}
            onChange={(tempUnit) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, tempUnit },
              }))
            }
            size="sm"
            className="font-mono-tabular"
            ariaLabel={t('Единицы температуры')}
          />
        </div>

        {/* Город для прогноза */}
        <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                <MapPin className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                <span>{t('Город для прогноза')}</span>
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span>{t('Сейчас:')}</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {savedCityName ??
                    weatherData?.locationLabel ??
                    (gpsActive ? t('Определение по GPS...') : t('Автоопределение...'))}
                </span>
                {weatherData && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular font-medium text-zinc-700 dark:text-zinc-300">
                      {settings.mapWeatherSettings.tempUnit === 'f'
                        ? `${Math.round((weatherData.temperatureC * 9) / 5 + 32)}°F`
                        : `${weatherData.temperatureC > 0 ? '+' : ''}${weatherData.temperatureC}°C`}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {savedCityName
                    ? t('выбран вручную')
                    : gpsActive
                      ? t('авто по GPS')
                      : t('авто по сети')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {savedCityName && (
                <button
                  type="button"
                  onClick={() => {
                    onUseAutoLocation();
                    setCityResults([]);
                    setCitySearchEmpty(false);
                    setCitySearchError(null);
                    setCityQuery('');
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium hover:border-zinc-400 dark:hover:border-zinc-500 car-transition cursor-pointer whitespace-nowrap"
                >
                  {gpsActive ? t('Сбросить на GPS') : t('Автоопределение')}
                </button>
              )}
              <button
                type="button"
                onClick={onRefreshWeather}
                disabled={weatherLoading}
                className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 hover:border-zinc-400 dark:hover:border-zinc-500 car-transition cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
                {t('Обновить')}
              </button>
            </div>
          </div>

          <form onSubmit={handleSearchCity} className="flex items-center gap-2 w-full">
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => {
                setCityQuery(e.target.value);
                if (citySearchEmpty) setCitySearchEmpty(false);
                if (citySearchError) setCitySearchError(null);
              }}
              placeholder={t('Поиск города (например: Алматы, Москва)...')}
              className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-sm focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
            />
            <button
              type="submit"
              disabled={citySearching}
              className="min-h-[42px] px-5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {citySearching ? t('Поиск...') : t('Найти')}
            </button>
          </form>

          {citySearchError && (
            <div role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {citySearchError}
            </div>
          )}

          {citySearchEmpty && (
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Город не найден. Попробуйте ввести название иначе.')}
            </div>
          )}

          {cityResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 w-full">
              {cityResults.map((c, idx) => (
                <button
                  key={`${c.name}-${c.latitude}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectCity(c);
                    setCityResults([]);
                    setCitySearchEmpty(false);
                    setCitySearchError(null);
                    setCityQuery('');
                  }}
                  className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 hover:border-[var(--accent-color)] text-left car-transition cursor-pointer"
                >
                  <div className="text-xs font-semibold truncate text-zinc-900 dark:text-zinc-100">
                    {c.name}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {[c.admin1, c.country].filter(Boolean).join(', ')}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // activeTab === 'media'
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t('Музыка')}
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {t('Перехват внешнего аудио, выбор плеера и параметры громкости')}
        </p>
      </div>

      {/* Перехват любой музыки и радио */}
      <div className="space-y-3">
        <div className="text-sm font-semibold">{t('Перехват любой музыки и радио')}</div>
        <ToggleCard
          label={t('Встроить внешний звук в плеер')}
          hint={t('Автоматически отображает обложку, название, артиста и управление из Яндекс Музыки, Spotify, VK, YouTube Music, Poweramp, AIMP и радио')}
          checked={settings.mediaSettings.interceptExternalMedia}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              mediaSettings: { ...p.mediaSettings, interceptExternalMedia: v },
            }))
          }
        />
        <ToggleCard
          label={t('Автозагрузка обложек треков')}
          hint={t('Ищет обложку альбома по названию и исполнителю, если плеер Bluetooth не передал картинку')}
          checked={settings.mediaSettings.autoFetchCovers !== false}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              mediaSettings: { ...p.mediaSettings, autoFetchCovers: v },
            }))
          }
        />
        {(() => {
          const notifPerm = permissionsState?.permissions?.find(
            (item) => item.key === 'notification_listener',
          );
          const isGranted = Boolean(notifPerm?.granted);
          const openNotifSettings = () => {
            const bridge = window.MoonDriveBridge ?? window.MonoDriveBridge ?? window.AndroidBridge;
            if (bridge?.openMediaListenerSettings) {
              bridge.openMediaListenerSettings();
              onRecheckPermissions?.();
            } else {
              setMediaNotice(
                t('Откройте Настройки Android → Особые разрешения → Доступ к уведомлениям.'),
              );
            }
          };

          return (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {t('Для перехвата музыки, радио и обложек в Android APK требуется системный доступ «Особые разрешения → Доступ к уведомлениям». В браузерной версии работают локальные аудиофайлы и встроенное радио.')}
              </div>
              {isGranted ? (
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {t('Доступ к уведомлениям выдан')}
                  </span>
                  <button
                    type="button"
                    onClick={openNotifSettings}
                    className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-500 car-transition cursor-pointer"
                  >
                    {t('Настройки доступа')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openNotifSettings}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                >
                  {t('Выдать доступ к уведомлениям')}
                </button>
              )}
              {mediaNotice && <div className="text-xs text-zinc-500 dark:text-zinc-400">{mediaNotice}</div>}
            </div>
          );
        })()}
      </div>

      {/* Громкость и компенсация от скорости */}
      <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
        <div className="text-sm font-semibold">{t('Громкость и аудио')}</div>
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{t('Мастер-громкость')}</span>
          <div className="flex items-center gap-3 w-56">
            <ToggleSlider
              min={0}
              max={100}
              value={settings.audioSettings.volume}
              onChange={(next) =>
                onUpdateSettings((p) => ({
                  ...p,
                  audioSettings: { ...p.audioSettings, volume: next },
                }))
              }
              ariaLabel={t('Мастер-громкость')}
              size="md"
              className="flex-1"
            />
            <span className="font-mono-tabular text-xs font-semibold w-10 text-right">
              {settings.audioSettings.volume}%
            </span>
          </div>
        </div>
        <ToggleCard
          label={t('Компенсация громкости от скорости')}
          hint={t('Автоматически прибавляет громкость при росте скорости (+0,12% за км/ч)')}
          checked={settings.audioSettings.speedVolumeComp}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, speedVolumeComp: v },
            }))
          }
        />
      </div>

      {/* Приложение для кнопки «Музыка» */}
      <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
        <div>
          <div className="text-sm font-semibold">{t('Приложение для кнопки «Музыка»')}</div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Выберите, какой плеер или музыкальный сервис открывать при нажатии на иконку ноты в нижней панели.')}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {QUICK_MUSIC_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onUpdateSettings((p) => ({
                  ...p,
                  mediaSettings: { ...p.mediaSettings, quickMusicApp: opt.id },
                }))
              }
              className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                settings.mediaSettings.quickMusicApp === opt.id
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
              }`}
            >
              {t(opt.label)}
            </button>
          ))}
        </div>

        {settings.mediaSettings.quickMusicApp === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <label className="block space-y-1">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('Выбор приложения Android (APK) — название')}
              </span>
              <input
                type="text"
                value={settings.mediaSettings.customAppLabel}
                onChange={(e) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    mediaSettings: { ...p.mediaSettings, customAppLabel: e.target.value },
                  }))
                }
                placeholder={t('Название (например: Poweramp)')}
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">{t('Имя пакета')}</span>
              <input
                type="text"
                value={settings.mediaSettings.customAppPackage}
                onChange={(e) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    mediaSettings: { ...p.mediaSettings, customAppPackage: e.target.value },
                  }))
                }
                placeholder={t('Пакет (com.maxmpz.audioplayer)')}
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
});
