import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  Bell,
  Bluetooth,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CloudSun,
  Contrast,
  Cpu,
  Droplets,
  Flame,
  Fuel,
  Gauge,
  GripVertical,
  MapPin,
  Minus,
  Play,
  Plus,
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
import {
  DEFAULT_DOCK_MAX_APPS,
  MAX_DOCK_APPS,
  MIN_DOCK_APPS,
} from '../../../data/dockIcons';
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
  BackgroundStyle,
  DateDisplayMode,
  DockPosition,
  DockStyle,
  EffectsMode,
  FontScaleIdx,
  HomeLayoutPreset,
  HomeWidgetStyle,
  LauncherSettings,
  SpeedVolumeSourceMode,
  StatusBarIconId,
  StatusBarStyle,
  TempUnit,
  ThemeMode,
  TimeFormatMode,
} from '../../../types/launcher';
import type { NativePermissionsSnapshot } from '../../../types/nativeBridge';
import { applyHomeLayoutPreset } from '../../../utils/gridLayout';
import { t, useLang } from '../../../utils/i18n';
import type { SpeedVolumeStatus } from '../../../utils/speedVolume';
import { convertSpeedValue, speedUnitLabel } from '../../../utils/units';
import { LauncherBackground } from '../../LauncherBackground';
import { CAR_BRAND_LOGOS, CarBrandLogo, getCarBrandLabel } from '../../CarBrandLogo';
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
  speedVolumeStatus?: SpeedVolumeStatus;
  onPreviewGreeting?: () => void;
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
  disabled?: boolean;
}> = ({ label, hint, checked, onChange, grouped = false, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-disabled={disabled}
    disabled={disabled}
    onClick={() => {
      if (!disabled) onChange(!checked);
    }}
    className={`w-full min-h-[56px] flex items-center justify-between gap-4 text-left car-transition ${
      disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
    } ${
      grouped
        ? `py-3.5 px-1 ${disabled ? '' : 'hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]'}`
        : `p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 ${
            disabled ? '' : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70'
          }`
    }`}
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</div>
      {hint && <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{hint}</div>}
    </div>
    <ToggleTrack checked={checked} disabled={disabled} />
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
  speedVolumeStatus,
  onPreviewGreeting,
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
  const [brandPickerOpen, setBrandPickerOpen] = useState<boolean>(false);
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
            {t('Экран')}
          </h2>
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

          <div className="pt-1 space-y-2">
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              {t('Стилизация виджетов на главном экране')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  {
                    id: 'compact' as HomeWidgetStyle,
                    title: t('Компактный формат'),
                    desc: t('Плотная сетка и лаконичные карточки с главным значением'),
                    hint: t('По умолчанию · минимум отступов'),
                  },
                  {
                    id: 'expanded' as HomeWidgetStyle,
                    title: t('Расширенный формат'),
                    desc: t('Крупные скруглённые карточки, больше деталей и лёгкая глубина'),
                    hint: t('Увеличенный блок · доп. метрики'),
                  },
                ] as Array<{
                  id: HomeWidgetStyle;
                  title: string;
                  desc: string;
                  hint: string;
                }>
              ).map((styleOption) => {
                const currentStyle = settings.launcherLayout.homeWidgetStyle ?? 'compact';
                const selected = currentStyle === styleOption.id;
                return (
                  <button
                    key={styleOption.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      onUpdateSettings((p) => ({
                        ...p,
                        launcherLayout: { ...p.launcherLayout, homeWidgetStyle: styleOption.id },
                      }))
                    }
                    className={`p-3.5 rounded-xl border text-left cursor-pointer car-transition space-y-2.5 ${
                      selected
                        ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-900/40 dark:border-zinc-400/50'
                        : 'bg-zinc-50/60 dark:bg-[#333742]/50 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {styleOption.title}
                      </span>
                      {selected && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      {styleOption.desc}
                    </p>
                    <div className="h-12 rounded-lg border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-[#2A2D36] p-1.5 flex items-end gap-1.5">
                      {styleOption.id === 'compact' ? (
                        <>
                          <div className="flex-1 h-5 rounded-md bg-zinc-200 dark:bg-zinc-600" />
                          <div className="flex-1 h-5 rounded-md bg-zinc-200 dark:bg-zinc-600" />
                          <div className="flex-1 h-5 rounded-md bg-zinc-200 dark:bg-zinc-600" />
                        </>
                      ) : (
                        <>
                          <div className="flex-1 h-8 rounded-xl bg-zinc-200 dark:bg-zinc-600 border border-zinc-300/70 dark:border-zinc-500/60 shadow-xs" />
                          <div className="flex-1 h-8 rounded-xl bg-zinc-200 dark:bg-zinc-600 border border-zinc-300/70 dark:border-zinc-500/60 shadow-xs" />
                          <div className="flex-1 h-8 rounded-xl bg-zinc-200 dark:bg-zinc-600 border border-zinc-300/70 dark:border-zinc-500/60 shadow-xs" />
                        </>
                      )}
                    </div>
                    <div className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate">
                      {styleOption.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {(() => {
            const isBottomRowPreset = settings.launcherLayout.homePreset === 'bottom-row';
            const isEcoEnabled = settings.safetySettings.ecoScoreEnabled !== false;
            const canShowHomeEco = isBottomRowPreset && isEcoEnabled;
            const ecoHint = !isEcoEnabled
              ? t('Сначала включите «Оценка плавности вождения (Eco-score)» в разделе «Безопасность»')
              : !isBottomRowPreset
                ? t('Доступно только для «Макет 1 · Три виджета внизу»')
                : t('Компактная прозрачная панель в верхней части макета 1 с рейтингом, плавностью разгона/торможения и динамикой');
            return (
              <ToggleCard
                label={t('Виджет «Эко-рейтинг» на главном экране')}
                hint={ecoHint}
                disabled={!canShowHomeEco}
                checked={canShowHomeEco && settings.launcherLayout.showHomeEco}
                onChange={(showHomeEco) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    launcherLayout: { ...p.launcherLayout, showHomeEco },
                  }))
                }
              />
            );
          })()}
        </div>

        {/* Фон главного экрана */}
        <div className="space-y-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Фон главного экрана')}
          </div>

          {(() => {
            const bgOptions = [
              {
                id: 'matte-black' as BackgroundStyle,
                title: t('Без фона'),
                desc: t('Чёрный матовый'),
              },
              {
                id: 'orbit' as BackgroundStyle,
                title: t('Орбита'),
                desc: t('Сферические орбиты и спутники'),
              },
              {
                id: 'aero' as BackgroundStyle,
                title: t('Аэродинамика'),
                desc: t('Потоки, дуги и сетка'),
              },
              {
                id: 'wave' as BackgroundStyle,
                title: t('Волокно'),
                desc: t('Волновые нити и частицы'),
              },
              {
                id: 'circuit' as BackgroundStyle,
                title: t('Микросхема'),
                desc: t('Трассы платы и контакты'),
              },
              {
                id: 'topo' as BackgroundStyle,
                title: t('Топография'),
                desc: t('Контуры рельефа карты'),
              },
              {
                id: 'hex' as BackgroundStyle,
                title: t('Соты'),
                desc: t('Гексагональная решётка'),
              },
              {
                id: 'radar' as BackgroundStyle,
                title: t('Радар'),
                desc: t('Сканирующие кольца и пеленг'),
              },
              {
                id: 'horizon' as BackgroundStyle,
                title: t('Горизонт'),
                desc: t('Перспектива трассы и маячки'),
              },
            ] as const;

            const currentBg = settings.themeSettings.backgroundStyle ?? 'orbit';

            return (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {bgOptions.map((bgItem) => {
                  const selected = currentBg === bgItem.id;
                  return (
                    <button
                      key={bgItem.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          themeSettings: {
                            ...p.themeSettings,
                            backgroundStyle: bgItem.id,
                          },
                        }))
                      }
                      className={`p-2 rounded-xl border text-left flex flex-col gap-2 cursor-pointer car-transition ${
                        selected
                          ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700'
                          : 'bg-zinc-50/60 dark:bg-[#333742]/50 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                      }`}
                    >
                      <div
                        className={`h-22 sm:h-24 rounded-xl overflow-hidden relative ${
                          isDark ? 'bg-[#21232A] text-zinc-100' : 'bg-[#F4F5F7] text-zinc-900'
                        }`}
                      >
                        <div className="pointer-events-none absolute inset-0 overflow-hidden">
                          <LauncherBackground
                            style={bgItem.id}
                            variant="home"
                            idPrefix={`card-${bgItem.id}`}
                            preview
                          />
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-1.5 px-0.5">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {bgItem.title}
                          </div>
                          <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                            {bgItem.desc}
                          </p>
                        </div>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Стиль панели навигации */}
        <div className="space-y-2.5">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Стиль панели навигации')}
          </div>
          {(() => {
            const currentDockStyle: DockStyle = settings.themeSettings.dockStyle ?? 'm3-expressive';
            const dockSkins: Array<{
              id: DockStyle;
              title: string;
              desc: string;
            }> = [
              {
                id: 'm3-expressive',
                title: t('Material 3 Expressive'),
                desc: t('Парящая капсула и круглые кнопки'),
              },
              {
                id: 'classic',
                title: t('Классическая'),
                desc: t('Строгая полоса вдоль края экрана'),
              },
            ];

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {dockSkins.map((skin) => {
                  const selected = currentDockStyle === skin.id;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          themeSettings: {
                            ...p.themeSettings,
                            dockStyle: skin.id,
                          },
                        }))
                      }
                      className={`p-3.5 rounded-xl border text-left cursor-pointer car-transition space-y-2.5 ${
                        selected
                          ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700'
                          : 'bg-zinc-50/60 dark:bg-[#333742]/50 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {skin.title}
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug mt-0.5">
                            {skin.desc}
                          </p>
                        </div>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                      </div>

                      {/* Mini visual preview of the dock skin */}
                      <div
                        className={`h-14 rounded-xl overflow-hidden relative flex flex-col justify-end border border-zinc-200/80 dark:border-zinc-700/70 ${
                          isDark ? 'bg-[#21232A]' : 'bg-[#F4F5F7]'
                        }`}
                      >
                        {skin.id === 'classic' ? (
                          <div className="h-7 w-full bg-white/95 dark:bg-[#2A2D36]/95 border-t border-zinc-200 dark:border-zinc-700 px-2 flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span className="w-3.5 h-3.5 rounded-full border-2 border-zinc-800 dark:border-zinc-100" />
                              <span className="w-px h-3 bg-zinc-200 dark:bg-zinc-700" />
                              <span className="text-[9px] font-mono-tabular font-semibold text-zinc-500 dark:text-zinc-400">
                                40
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="w-4 h-4 rounded bg-zinc-200 dark:bg-zinc-700" />
                              <span className="w-4 h-4 rounded bg-zinc-900 dark:bg-white" />
                              <span className="w-4 h-4 rounded bg-zinc-200 dark:bg-zinc-700" />
                              <span className="w-4 h-4 rounded bg-zinc-200 dark:bg-zinc-700" />
                            </div>
                          </div>
                        ) : (
                          <div className="px-2 py-1.5">
                            <div className="w-full rounded-full bg-white/95 dark:bg-[#2A2D36]/95 shadow-sm p-[2px] flex items-center justify-between gap-2">
                              <div className="flex items-center gap-[4px] h-[16px]">
                                <span
                                  className="w-[16px] h-[16px] rounded-full flex items-center justify-center shrink-0"
                                  style={{
                                    backgroundColor: 'var(--accent-color)',
                                    color: 'var(--accent-contrast)',
                                  }}
                                >
                                  <span className="w-[10px] h-[10px] rounded-full border-[2px] border-current" />
                                </span>
                                <span className="w-px h-2.5 bg-zinc-200 dark:bg-zinc-700" />
                                <span className="px-1 inline-flex items-center justify-center text-[8px] font-mono-tabular font-bold leading-none text-zinc-700 dark:text-zinc-200">
                                  40
                                </span>
                              </div>
                              <div className="flex items-center gap-[4px] h-[16px]">
                                <span className="w-[16px] h-[16px] rounded-full bg-zinc-200/90 dark:bg-zinc-700" />
                                <span
                                  className="w-[16px] h-[16px] rounded-full"
                                  style={{ backgroundColor: 'var(--accent-color)' }}
                                />
                                <span className="w-[16px] h-[16px] rounded-full bg-zinc-200/90 dark:bg-zinc-700" />
                                <span className="w-[16px] h-[16px] rounded-full bg-zinc-200/90 dark:bg-zinc-700" />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Расположение панели */}
        <div className="space-y-2.5">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Расположение панели')}
          </div>
          {(() => {
            const currentDockPosition: DockPosition =
              settings.themeSettings.dockPosition ?? 'left';
            const isExpressivePreview =
              (settings.themeSettings.dockStyle ?? 'm3-expressive') === 'm3-expressive';
            const dockPositions: Array<{
              id: DockPosition;
              title: string;
              desc: string;
            }> = [
              {
                id: 'left',
                title: t('Слева'),
                desc: t('Боковая панель слева'),
              },
              {
                id: 'right',
                title: t('Справа'),
                desc: t('Боковая панель справа'),
              },
              {
                id: 'bottom',
                title: t('Снизу'),
                desc: t('Горизонтально у нижнего края'),
              },
            ];

            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {dockPositions.map((pos) => {
                  const selected = currentDockPosition === pos.id;
                  const isSidePos = pos.id === 'left' || pos.id === 'right';
                  return (
                    <button
                      key={pos.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onUpdateSettings((p) => ({
                          ...p,
                          themeSettings: {
                            ...p.themeSettings,
                            dockPosition: pos.id,
                          },
                        }))
                      }
                      className={`p-3.5 rounded-xl border text-left cursor-pointer car-transition space-y-2.5 ${
                        selected
                          ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700'
                          : 'bg-zinc-50/60 dark:bg-[#333742]/50 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {pos.title}
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug mt-0.5">
                            {pos.desc}
                          </p>
                        </div>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                      </div>

                      {/* Mini schematic showing panel orientation */}
                      <div
                        className={`h-14 rounded-xl overflow-hidden relative flex border border-zinc-200/80 dark:border-zinc-700/70 ${
                          isSidePos ? 'flex-row' : 'flex-col'
                        } ${isDark ? 'bg-[#21232A]' : 'bg-[#F4F5F7]'}`}
                      >
                        {pos.id === 'left' && (
                          <div
                            className={`shrink-0 ${
                              isExpressivePreview
                                ? 'p-1'
                                : 'w-4.5 h-full bg-white/95 dark:bg-[#2A2D36]/95 border-r border-zinc-200 dark:border-zinc-700 py-1 flex flex-col items-center justify-between'
                            }`}
                          >
                            <div
                              className={
                                isExpressivePreview
                                  ? 'h-full w-4 rounded-full bg-white/95 dark:bg-[#2A2D36]/95 shadow-sm py-1 flex flex-col items-center justify-between'
                                  : 'contents'
                              }
                            >
                              <div className="flex flex-col gap-0.5">
                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                              </div>
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: 'var(--accent-color)' }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex-1 p-1.5 grid grid-cols-2 gap-1">
                          <div className="rounded bg-white/80 dark:bg-[#2A2D36]/80" />
                          <div className="rounded bg-white/80 dark:bg-[#2A2D36]/80" />
                        </div>

                        {pos.id === 'right' && (
                          <div
                            className={`shrink-0 ${
                              isExpressivePreview
                                ? 'p-1'
                                : 'w-4.5 h-full bg-white/95 dark:bg-[#2A2D36]/95 border-l border-zinc-200 dark:border-zinc-700 py-1 flex flex-col items-center justify-between'
                            }`}
                          >
                            <div
                              className={
                                isExpressivePreview
                                  ? 'h-full w-4 rounded-full bg-white/95 dark:bg-[#2A2D36]/95 shadow-sm py-1 flex flex-col items-center justify-between'
                                  : 'contents'
                              }
                            >
                              <div className="flex flex-col gap-0.5">
                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                              </div>
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: 'var(--accent-color)' }}
                              />
                            </div>
                          </div>
                        )}

                        {pos.id === 'bottom' && (
                          <div
                            className={`shrink-0 ${
                              isExpressivePreview
                                ? 'px-1.5 pb-1'
                                : 'h-4 w-full bg-white/95 dark:bg-[#2A2D36]/95 border-t border-zinc-200 dark:border-zinc-700 px-1.5 flex items-center justify-between'
                            }`}
                          >
                            <div
                              className={
                                isExpressivePreview
                                  ? 'w-full h-3.5 rounded-full bg-white/95 dark:bg-[#2A2D36]/95 shadow-sm px-1.5 flex items-center justify-between'
                                  : 'contents'
                              }
                            >
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: 'var(--accent-color)' }}
                              />
                              <div className="flex gap-0.5">
                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Количество значков в панели */}
        {(() => {
          const currentDockMax = Math.max(
            MIN_DOCK_APPS,
            Math.min(
              MAX_DOCK_APPS,
              Math.round(settings.launcherLayout.dockMaxApps ?? DEFAULT_DOCK_MAX_APPS),
            ),
          );
          const pinnedCount = settings.launcherLayout.dockApps.filter((d) => d !== 'home').length;
          const updateDockMax = (nextMax: number) => {
            const clamped = Math.max(MIN_DOCK_APPS, Math.min(MAX_DOCK_APPS, Math.round(nextMax)));
            onUpdateSettings((p) => ({
              ...p,
              launcherLayout: {
                ...p.launcherLayout,
                dockMaxApps: clamped,
                dockApps: p.launcherLayout.dockApps.slice(0, clamped),
              },
            }));
          };
          return (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('Количество значков в панели')}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t('Закреплено: {} из {}', pinnedCount, currentDockMax)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={currentDockMax <= MIN_DOCK_APPS}
                    onClick={() => updateDockMax(currentDockMax - 1)}
                    aria-label={t('Уменьшить количество значков')}
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white active:scale-90 car-transition disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="font-mono-tabular text-sm font-semibold w-7 text-center text-zinc-900 dark:text-zinc-100">
                    {currentDockMax}
                  </span>
                  <button
                    type="button"
                    disabled={currentDockMax >= MAX_DOCK_APPS}
                    onClick={() => updateDockMax(currentDockMax + 1)}
                    aria-label={t('Увеличить количество значков')}
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white active:scale-90 car-transition disabled:opacity-35 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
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

        {/* Логотип автомобиля при запуске */}
        {(() => {
          const selectedBrand = settings.carBrandLogo ?? 'none';
          const selectedLabel = getCarBrandLabel(selectedBrand);
          return (
            <div className="rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 overflow-hidden">
              <button
                type="button"
                aria-expanded={brandPickerOpen}
                onClick={() => setBrandPickerOpen((prev) => !prev)}
                className="w-full min-h-[64px] p-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-600 flex items-center justify-center shrink-0 text-zinc-900 dark:text-zinc-50">
                    <CarBrandLogo brand={selectedBrand} className="w-7 h-7" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {t('Логотип автомобиля при запуске')}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      {t('Отображается в приветствии при запуске системы')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    {selectedLabel}
                  </span>
                  {brandPickerOpen ? (
                    <ChevronDown className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
                  )}
                </div>
              </button>

              {brandPickerOpen && (
                <div className="p-3.5 pt-3 border-t border-zinc-200/80 dark:border-zinc-700/80 bg-zinc-100/50 dark:bg-black/15 space-y-3">
                  <div
                    role="radiogroup"
                    aria-label={t('Логотип автомобиля при запуске')}
                    className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2"
                  >
                    {CAR_BRAND_LOGOS.map((item) => {
                      const active = selectedBrand === item.id;
                      const label = getCarBrandLabel(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            onUpdateSettings((p) => ({
                              ...p,
                              carBrandLogo: item.id,
                            }))
                          }
                          className={`min-h-[72px] px-2 py-2.5 rounded-xl border flex flex-col items-center justify-center gap-1.5 text-center car-transition cursor-pointer ${
                            active
                              ? 'border-[var(--accent-color)] bg-white dark:bg-[#22252D] text-zinc-950 dark:text-white shadow-sm ring-1 ring-[var(--accent-color)]/30'
                              : 'border-zinc-200 dark:border-zinc-700 bg-white/70 dark:bg-[#262932] text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-[#2D313B]'
                          }`}
                        >
                          <CarBrandLogo brand={item.id} className="w-8 h-8 shrink-0" />
                          <span className="text-[11px] font-medium leading-tight truncate w-full">
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {onPreviewGreeting && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={onPreviewGreeting}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-600 hover:border-[var(--accent-color)] text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 car-transition cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                        <span>{t('Предпросмотр приветствия')}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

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

        {(() => {
          const isLightOnly = settings.themeSettings.mode === 'light';
          return (
            <ToggleCard
              label={t('Чисто чёрный фон (AMOLED)')}
              hint={
                isLightOnly
                  ? t('Доступно для тем «Тёмная» и «Авто»')
                  : t('Глубокий чёрный фон (#000000) для OLED-экранов и комфортных ночных поездок')
              }
              disabled={isLightOnly}
              checked={!isLightOnly && Boolean(settings.themeSettings.amoledBlack)}
              onChange={(amoledBlack) =>
                onUpdateSettings((p) => ({
                  ...p,
                  themeSettings: { ...p.themeSettings, amoledBlack },
                }))
              }
            />
          );
        })()}

        {(() => {
          const isAutoTheme = settings.themeSettings.mode === 'auto-time';
          const isAutoBrightness = settings.themeSettings.autoBrightness;
          const canUseHeadlights = isAutoTheme || isAutoBrightness;
          const headlightsHint = isAutoTheme
            ? t('В режиме «Авто» включает тёмную тему по сигналу габаритов или фар на ГУ')
            : isAutoBrightness
              ? t('Сейчас снижает только яркость; для смены темы выберите режим «Авто»')
              : t('Включите режим темы «Авто» или автояркость по времени суток');
          return (
            <ToggleCard
              label={t('Ночная тема при включении фар (ILL)')}
              hint={headlightsHint}
              disabled={!canUseHeadlights}
              checked={canUseHeadlights && settings.themeSettings.nightOnHeadlights !== false}
              onChange={(v) =>
                onUpdateSettings((p) => ({
                  ...p,
                  themeSettings: { ...p.themeSettings, nightOnHeadlights: v },
                }))
              }
            />
          );
        })()}

        {/* Акцентный цвет */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Акцентный цвет')}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'nothing-red', label: 'Nothing Red', light: '#B4343A', dark: '#BF4248' },
                { id: 'periwinkle', label: t('Синий туман'), light: '#4E6FA8', dark: '#8FB2EB' },
                { id: 'ocean-slate', label: t('Спокойный синий'), light: '#2B5C87', dark: '#5D92C2' },
                { id: 'deep-teal', label: t('Морская волна'), light: '#186E67', dark: '#4AA89E' },
                { id: 'forest-sage', label: t('Шалфей'), light: '#2D6F4B', dark: '#5EAD7E' },
                { id: 'dusty-lavender', label: t('Лаванда'), light: '#69509B', dark: '#9D84CF' },
                { id: 'warm-sand', label: t('Тёплый песок'), light: '#946835', dark: '#C79862' },
                { id: 'dusty-rose', label: t('Пыльная роза'), light: '#8E4F62', dark: '#C27E92' },
                { id: 'slate-mist', label: t('Графитовый'), light: '#4A5260', dark: '#9AA3B2' },
              ] as { id: AccentColor; label: string; light: string; dark: string }[]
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
                      style={{ backgroundColor: isDark ? acc.dark : acc.light }}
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
                            className="min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                          >
                            {t('Отмена')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!barEnabled}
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
        <ToggleCard
          label={t('Пауза медиа при засыпании ГУ (MCU)')}
          hint={t('Автоматически ставит воспроизведение на паузу при отключении ACC или уходе магнитолы в сон')}
          checked={settings.mediaSettings.autoPauseOnSleep !== false}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              mediaSettings: { ...p.mediaSettings, autoPauseOnSleep: v },
            }))
          }
        />
        {(() => {
          const autoPauseEnabled = settings.mediaSettings.autoPauseOnSleep !== false;
          return (
            <ToggleCard
              label={t('Возобновлять при пробуждении')}
              hint={
                autoPauseEnabled
                  ? t('Продолжает воспроизведение после возврата питания ACC, если пауза была вызвана сном ГУ')
                  : t('Сначала включите «Пауза медиа при засыпании ГУ (MCU)»')
              }
              disabled={!autoPauseEnabled}
              checked={autoPauseEnabled && settings.mediaSettings.autoResumeOnWake === true}
              onChange={(v) =>
                onUpdateSettings((p) => ({
                  ...p,
                  mediaSettings: { ...p.mediaSettings, autoResumeOnWake: v },
                }))
              }
            />
          );
        })()}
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
          label={t('Жестовое управление свайпами')}
          hint={t('Свайп влево/вправо переключает трек, свайп вверх/вниз регулирует громкость')}
          checked={settings.audioSettings.swipeGesturesEnabled ?? true}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, swipeGesturesEnabled: v },
            }))
          }
        />
        <ToggleCard
          label={t('Компенсация громкости от скорости')}
          hint={t('Плавная автоподстройка громкости на скорости по данным CAN, OBD или GPS')}
          checked={settings.audioSettings.speedVolumeComp}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, speedVolumeComp: v },
            }))
          }
        />

        {settings.audioSettings.speedVolumeComp && (() => {
          const svSource: SpeedVolumeSourceMode =
            settings.audioSettings.speedVolumeSource ?? 'auto';
          const svMaxBoost = settings.audioSettings.speedVolumeMaxBoost ?? 15;
          const svMinSpeedKmh = settings.audioSettings.speedVolumeMinSpeedKmh ?? 25;
          const speedUnitText = speedUnitLabel(
            settings.vehicleSettings.speedUnit,
            settings.systemSettings.language,
          );
          const displayMinSpeed =
            convertSpeedValue(
              svMinSpeedKmh,
              settings.vehicleSettings.speedUnit,
              settings.systemSettings.language,
            ) ?? svMinSpeedKmh;
          const liveSpeedDisplay =
            speedVolumeStatus?.speedKmh !== null && speedVolumeStatus?.speedKmh !== undefined
              ? convertSpeedValue(
                  speedVolumeStatus.speedKmh,
                  settings.vehicleSettings.speedUnit,
                  settings.systemSettings.language,
                ) ?? Math.round(speedVolumeStatus.speedKmh)
              : null;
          const activeBoost = speedVolumeStatus?.boost ?? 0;
          const effectiveVol =
            speedVolumeStatus?.effectiveVolume ?? settings.audioSettings.volume;
          const boostPresets: Array<{ val: number; label: string }> = [
            { val: 8, label: t('Мягко (+8%)') },
            { val: 15, label: t('Стандарт (+15%)') },
            { val: 25, label: t('Трасса (+25%)') },
          ];

          return (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3.5">
              {/* Live status readout */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-200/80 dark:border-zinc-700">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    {t('Текущая компенсация')}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular mt-0.5">
                    {liveSpeedDisplay !== null && speedVolumeStatus?.activeSource
                      ? `${liveSpeedDisplay} ${speedUnitText} · ${speedVolumeStatus.activeSource}`
                      : t('Ожидание сигнала скорости')}
                  </div>
                </div>
                <div className="flex items-center gap-2 font-mono-tabular text-xs font-semibold">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {settings.audioSettings.volume}%
                  </span>
                  <span aria-hidden="true" className="text-zinc-400">→</span>
                  <span className="text-zinc-900 dark:text-zinc-100">{effectiveVol}%</span>
                  <span
                    className={
                      activeBoost > 0
                        ? 'text-[var(--accent-color)]'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }
                  >
                    (+{activeBoost}%)
                  </span>
                </div>
              </div>

              {/* Speed source selector */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {t('Источник скорости')}
                </span>
                <SegmentedSwitch<SpeedVolumeSourceMode>
                  value={svSource}
                  options={[
                    { value: 'auto', label: t('Авто (CAN/OBD → GPS)') },
                    { value: 'obd', label: t('OBD / CAN') },
                    { value: 'gps', label: 'GPS' },
                  ]}
                  onChange={(speedVolumeSource) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, speedVolumeSource },
                    }))
                  }
                  size="sm"
                  ariaLabel={t('Источник скорости')}
                />
              </div>

              {/* Max boost slider & presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {t('Макс. прибавка на трассе')}
                  </span>
                  <span className="font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    +{svMaxBoost}%
                  </span>
                </div>
                <ToggleSlider
                  min={5}
                  max={30}
                  step={1}
                  value={svMaxBoost}
                  onChange={(speedVolumeMaxBoost) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, speedVolumeMaxBoost },
                    }))
                  }
                  ariaLabel={t('Макс. прибавка на трассе')}
                  size="sm"
                />
                <div className="grid grid-cols-3 gap-2 pt-0.5">
                  {boostPresets.map((preset) => {
                    const active = svMaxBoost === preset.val;
                    return (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() =>
                          onUpdateSettings((p) => ({
                            ...p,
                            audioSettings: {
                              ...p.audioSettings,
                              speedVolumeMaxBoost: preset.val,
                            },
                          }))
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer car-transition ${
                          active
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                            : 'bg-white dark:bg-[#22252D] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Start speed threshold */}
              <div className="space-y-1.5 pt-1 border-t border-zinc-200/80 dark:border-zinc-700">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      {t('Порог начала работы')}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {t('Ниже порога громкость не меняется — без скачков в пробках')}
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 shrink-0">
                    {displayMinSpeed} {speedUnitText}
                  </span>
                </div>
                <ToggleSlider
                  min={10}
                  max={60}
                  step={5}
                  value={svMinSpeedKmh}
                  onChange={(speedVolumeMinSpeedKmh) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, speedVolumeMinSpeedKmh },
                    }))
                  }
                  ariaLabel={t('Порог начала работы')}
                  size="sm"
                />
              </div>
            </div>
          );
        })()}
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
