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
  Lock,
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
} from '../../../types/launcher';
import type { NativePermissionsSnapshot } from '../../../types/nativeBridge';
import { applyHomeLayoutPreset } from '../../../utils/gridLayout';
import { useTimedConfirm } from '../../../hooks/useTimedConfirm';
import { SegmentedSwitch } from '../../SegmentedSwitch';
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
  hasTpmsData?: boolean;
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
  wakelock: <Lock className="w-4 h-4 shrink-0" />,
  theme: <Contrast className="w-4 h-4 shrink-0" />,
};

const ToggleCard: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full min-h-[56px] flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70 text-left cursor-pointer car-transition"
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</div>
      {hint && <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{hint}</div>}
    </div>
    <ToggleTrack checked={checked} />
  </button>
);

export const SettingsPrimaryTabs: React.FC<PrimaryTabsProps> = ({
  activeTab,
  settings,
  nightReason,
  savedCityName,
  weatherData,
  weatherLoading,
  gpsActive,
  hasTpmsData = false,
  permissionsState,
  onRecheckPermissions,
  onSearchCities,
  onSelectCity,
  onUseAutoLocation,
  onRefreshWeather,
  onUpdateSettings,
  onScrollTop,
}) => {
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
          ? 'Нет доступа к сети при поиске города'
          : err instanceof Error && err.message.trim()
            ? err.message
            : 'Не удалось выполнить поиск города. Проверьте подключение к сети.',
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
            Внешний вид
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{nightReason}</p>
        </div>

        {/* Макет главного экрана */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Макет главного экрана
            </div>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Музыка · Погода с часами · Скорость
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'bottom-row' as HomeLayoutPreset,
                  title: 'Макет 1 · Три виджета внизу',
                  badge: 'По умолчанию',
                  desc: 'Компактный ряд внизу экрана, верхняя часть свободна',
                },
                {
                  id: 'three-columns' as HomeLayoutPreset,
                  title: 'Макет 2 · Три блока на экране',
                  desc: 'Три полноразмерные колонки на всю высоту экрана',
                },
              ] as Array<{
                id: HomeLayoutPreset;
                title: string;
                badge?: string;
                desc: string;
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
                  className={`p-3.5 rounded-xl border text-left cursor-pointer car-transition space-y-3 ${
                    selected
                      ? 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700'
                      : 'bg-zinc-50/60 dark:bg-[#333742]/50 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  {/* Mini grid wireframe */}
                  <div
                    className="h-16 rounded-lg border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-[#2A2D36] p-1.5 grid grid-cols-3 grid-rows-2 gap-1"
                    aria-hidden="true"
                  >
                    {preset.id === 'bottom-row' ? (
                      <>
                        <div className="rounded border border-dashed border-zinc-200 dark:border-zinc-700" />
                        <div className="rounded border border-dashed border-zinc-200 dark:border-zinc-700" />
                        <div className="rounded border border-dashed border-zinc-200 dark:border-zinc-700" />
                        <div
                          className={`rounded border ${
                            selected ? '' : 'bg-zinc-200 dark:bg-zinc-700 border-zinc-300 dark:border-zinc-600'
                          }`}
                          style={
                            selected
                              ? {
                                  backgroundColor: 'var(--accent-color)',
                                  borderColor: 'var(--accent-color)',
                                  opacity: 0.9,
                                }
                              : undefined
                          }
                        />
                        <div
                          className={`rounded border ${
                            selected ? '' : 'bg-zinc-200 dark:bg-zinc-700 border-zinc-300 dark:border-zinc-600'
                          }`}
                          style={
                            selected
                              ? {
                                  backgroundColor: 'var(--accent-color)',
                                  borderColor: 'var(--accent-color)',
                                  opacity: 0.9,
                                }
                              : undefined
                          }
                        />
                        <div
                          className={`rounded border ${
                            selected ? '' : 'bg-zinc-200 dark:bg-zinc-700 border-zinc-300 dark:border-zinc-600'
                          }`}
                          style={
                            selected
                              ? {
                                  backgroundColor: 'var(--accent-color)',
                                  borderColor: 'var(--accent-color)',
                                  opacity: 0.9,
                                }
                              : undefined
                          }
                        />
                      </>
                    ) : (
                      <>
                        <div
                          className={`row-span-2 rounded border ${
                            selected ? '' : 'bg-zinc-200 dark:bg-zinc-700 border-zinc-300 dark:border-zinc-600'
                          }`}
                          style={
                            selected
                              ? {
                                  backgroundColor: 'var(--accent-color)',
                                  borderColor: 'var(--accent-color)',
                                  opacity: 0.9,
                                }
                              : undefined
                          }
                        />
                        <div
                          className={`row-span-2 rounded border ${
                            selected ? '' : 'bg-zinc-200 dark:bg-zinc-700 border-zinc-300 dark:border-zinc-600'
                          }`}
                          style={
                            selected
                              ? {
                                  backgroundColor: 'var(--accent-color)',
                                  borderColor: 'var(--accent-color)',
                                  opacity: 0.9,
                                }
                              : undefined
                          }
                        />
                        <div
                          className={`row-span-2 rounded border ${
                            selected ? '' : 'bg-zinc-200 dark:bg-zinc-700 border-zinc-300 dark:border-zinc-600'
                          }`}
                          style={
                            selected
                              ? {
                                  backgroundColor: 'var(--accent-color)',
                                  borderColor: 'var(--accent-color)',
                                  opacity: 0.9,
                                }
                              : undefined
                          }
                        />
                      </>
                    )}
                  </div>

                  <div className="space-y-1">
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
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      {preset.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <ToggleCard
            label="Компас на главном экране"
            hint="Всегда показывает стороны света и курс в левом верхнем углу"
            checked={settings.launcherLayout.showHomeCompass}
            onChange={(showHomeCompass) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeCompass },
              }))
            }
          />
          <ToggleCard
            label="Давление в шинах (TPMS)"
            hint={
              hasTpmsData
                ? 'Данные TPMS поступают — виджет отображается на главном экране'
                : 'Отображается автоматически на главном экране, когда поступают данные из OBD-II или Bluetooth'
            }
            checked={settings.launcherLayout.showHomeTpms}
            onChange={(showHomeTpms) =>
              onUpdateSettings((p) => ({
                ...p,
                launcherLayout: { ...p.launcherLayout, showHomeTpms },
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
          const autoHint = !settings.themeSettings.autoBrightness
            ? `Снижает яркость в вечерние и ночные часы (${String(settings.themeSettings.nightStartHour).padStart(2, '0')}:00–${String(settings.themeSettings.dayStartHour).padStart(2, '0')}:00)`
            : autoReduced
              ? `Активно сейчас (${autoInfo.stage === 'evening' ? 'вечер' : 'ночь'}): яркость снижена до ${autoInfo.brightness}%`
              : `Активно · днём сохраняется базовая яркость (снижение с ${String(settings.themeSettings.nightStartHour).padStart(2, '0')}:00)`;
          return (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
                <div className="flex items-center justify-between text-sm font-medium">
                  <span>Яркость экрана</span>
                  <span className="font-mono-tabular text-xs font-semibold">
                    {autoReduced
                      ? `${settings.audioSettings.brightness}% → ${autoInfo.brightness}% (авто)`
                      : `${settings.audioSettings.brightness}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={settings.audioSettings.brightness}
                  onChange={(e) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, brightness: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[var(--accent-color)] cursor-pointer"
                />
              </div>

              <ToggleCard
                label="Автояркость по времени суток"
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
            Имя водителя в приветствии
          </label>
          <input
            id="driver-name-input"
            type="text"
            maxLength={32}
            placeholder="Например: Алексей"
            value={settings.driverName}
            onChange={(e) =>
              onUpdateSettings((p) => ({ ...p, driverName: e.target.value }))
            }
            className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-600 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[var(--accent-color)]"
          />
        </div>

        {/* Тема оформления */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Тема оформления</div>
          <SegmentedSwitch<ThemeMode>
            value={settings.themeSettings.mode}
            options={[
              { value: 'dark', label: 'Тёмная' },
              { value: 'light', label: 'Светлая' },
              { value: 'auto-time', label: 'Авто' },
            ]}
            onChange={(mode) =>
              onUpdateSettings((p) => ({
                ...p,
                themeSettings: { ...p.themeSettings, mode },
              }))
            }
            size="sm"
            ariaLabel="Тема оформления"
          />
        </div>

        {/* Акцентный цвет */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Акцентный цвет</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { id: 'nothing-red', label: 'Nothing Red', color: '#D71921' },
                { id: 'amber-signal', label: 'Янтарь', color: '#D97706' },
                { id: 'ice-blue', label: 'Холодный синий', color: '#2563EB' },
                { id: 'pure-mono', label: 'Монохром', color: '#27272A' },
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
              <span className="font-medium text-zinc-600 dark:text-zinc-400">Размер шрифта</span>
              <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                {activeFontScale.label} · {activeFontScale.pct}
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
              ariaLabel="Размер шрифта"
            />
          </div>
        </div>

        {/* Wake Lock */}
        <ToggleCard
          label="Не выключать экран в поездке (Wake Lock)"
          hint="Удерживает экран активным при открытом лаунчере"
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
            Производительность
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium">Эффекты</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                «Отключены» убирают размытие, свечение, анимации и тени текста
              </div>
            </div>
            <SegmentedSwitch<EffectsMode>
              value={settings.themeSettings.effectsMode}
              options={[
                { value: 'auto', label: 'Авто' },
                { value: 'on', label: 'Активны' },
                { value: 'off', label: 'Отключены' },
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
              ariaLabel="Эффекты"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">Проверка скорости</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {settings.themeSettings.lastFps !== null
                  ? `Последний замер: ${settings.themeSettings.lastFps} кадров/с (${
                      settings.themeSettings.lastFps >= 45 ? 'Отлично' : 'Низкий FPS'
                    })`
                  : '«Авто» замеряет частоту кадров и предложит отключить эффекты, если устройство тормозит.'}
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
                    Отключить эффекты
                  </button>
                )}
              <button
                type="button"
                onClick={runFpsCheck}
                disabled={fpsTesting}
                className="min-h-[38px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
              >
                {fpsTesting ? 'Замер…' : 'Проверить'}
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
              Строка состояния
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Отображение времени, даты и значков в верхней панели
            </p>
          </div>

          <SegmentedSwitch<'general' | 'icons'>
            value={barSubTab}
            options={[
              { value: 'general', label: 'Дата и время' },
              { value: 'icons', label: 'Настройка значков' },
            ]}
            onChange={(next) => {
              setBarSubTab(next);
              if (next !== 'icons') setIconEditMode(false);
              onScrollTop?.();
            }}
            size="sm"
            className="shrink-0"
            ariaLabel="Подкатегории строки состояния"
          />
        </div>

        {barSubTab === 'general' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Формат времени</div>
              <SegmentedSwitch<TimeFormatMode>
                value={settings.statusBarSettings.timeFormat}
                options={[
                  { value: 'auto', label: 'Авто' },
                  { value: '24', label: '24ч' },
                  { value: '12', label: '12ч' },
                ]}
                onChange={(timeFormat) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    statusBarSettings: { ...p.statusBarSettings, timeFormat },
                  }))
                }
                size="sm"
                ariaLabel="Формат времени"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Отображение даты
              </div>
              <SegmentedSwitch<DateDisplayMode>
                value={settings.statusBarSettings.dateDisplay}
                options={[
                  { value: 0, label: 'Дата и день' },
                  { value: 1, label: 'Только день' },
                  { value: 2, label: 'Только дата' },
                  { value: 3, label: 'Скрыть' },
                ]}
                onChange={(dateDisplay) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    statusBarSettings: { ...p.statusBarSettings, dateDisplay },
                  }))
                }
                size="sm"
                ariaLabel="Отображение даты"
              />
            </div>

            <ToggleCard
              label="Показывать часы"
              checked={settings.statusBarSettings.showClock}
              onChange={(v) =>
                onUpdateSettings((p) => ({
                  ...p,
                  statusBarSettings: { ...p.statusBarSettings, showClock: v },
                }))
              }
            />
            <ToggleCard
              label="Секунды в часах"
              hint={
                settings.statusBarSettings.showClock
                  ? undefined
                  : 'Включите «Показывать часы», чтобы секунды отображались в панели'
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
              label="Название города рядом с погодой"
              hint={
                hiddenSet.has('weather')
                  ? 'Значок «Погода» сейчас скрыт во вкладке «Настройка значков»'
                  : 'Показывается рядом с температурой в верхней панели'
              }
              checked={settings.statusBarSettings.showCityInWeather}
              onChange={(v) =>
                onUpdateSettings((p) => ({
                  ...p,
                  statusBarSettings: { ...p.statusBarSettings, showCityInWeather: v },
                }))
              }
            />
          </div>
        ) : (
          <div className={`space-y-5 ${iconEditMode ? 'select-none' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Текущий порядок в строке
                </span>{' '}
                · {iconOrder.filter((id) => !hiddenSet.has(id)).length} активн.
                {iconEditMode && ' · перетащите плитки в нужном порядке'}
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
                  {iconEditMode ? 'Готово' : 'Порядок'}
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
                      Подтвердить
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetIcons(null)}
                      className="min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetIcons(true)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Сбросить
                  </button>
                )}
              </div>
            </div>

            {(
              [
                { group: 'system' as const, title: 'Системные', ids: systemIds },
                { group: 'obd' as const, title: 'OBD показатели', ids: obdIds },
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
                            <span className="text-xs font-medium truncate">{meta.label}</span>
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
            Карта и погода
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Настройка навигации, единиц температуры и города прогноза
          </p>
        </div>

        {/* Внешний навигатор для кнопки Карты */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Внешний навигатор для кнопки «Карты»
          </div>
          <SegmentedSwitch
            value={settings.mapWeatherSettings.quickMapApp}
            options={QUICK_MAP_OPTIONS.map((opt) => ({
              value: opt.id,
              label: opt.label,
            }))}
            onChange={(quickMapApp) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, quickMapApp },
              }))
            }
            size="sm"
            ariaLabel="Внешний навигатор"
          />
        </div>

        {/* Единицы температуры */}
        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
          <div>
            <div className="text-sm font-medium">Единицы температуры</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Применяется везде в интерфейсе
            </div>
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
            ariaLabel="Единицы температуры"
          />
        </div>

        {/* Город для прогноза */}
        <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                <MapPin className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                <span>Город для прогноза</span>
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span>Сейчас:</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {savedCityName ??
                    weatherData?.locationLabel ??
                    (gpsActive ? 'Определение по GPS...' : 'Автоопределение...')}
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
                    ? 'выбран вручную'
                    : gpsActive
                      ? 'авто по GPS'
                      : 'авто по сети'}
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
                  {gpsActive ? 'Сбросить на GPS' : 'Автоопределение'}
                </button>
              )}
              <button
                type="button"
                onClick={onRefreshWeather}
                disabled={weatherLoading}
                className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 hover:border-zinc-400 dark:hover:border-zinc-500 car-transition cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
                Обновить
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
              placeholder="Поиск города (например: Алматы, Москва)..."
              className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-sm focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
            />
            <button
              type="submit"
              disabled={citySearching}
              className="min-h-[42px] px-5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {citySearching ? 'Поиск...' : 'Найти'}
            </button>
          </form>

          {citySearchError && (
            <div role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {citySearchError}
            </div>
          )}

          {citySearchEmpty && (
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Город не найден. Попробуйте ввести название иначе.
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
          Музыка
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Перехват внешнего аудио, выбор плеера и параметры громкости
        </p>
      </div>

      {/* Перехват любой музыки и радио */}
      <div className="space-y-3">
        <div className="text-sm font-semibold">Перехват любой музыки и радио</div>
        <ToggleCard
          label="Встроить внешний звук в плеер"
          hint="Автоматически отображает обложку, название, артиста и управление из Яндекс Музыки, Spotify, VK, YouTube Music, Poweramp, AIMP и радио"
          checked={settings.mediaSettings.interceptExternalMedia}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              mediaSettings: { ...p.mediaSettings, interceptExternalMedia: v },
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
                'Откройте Настройки Android → Особые разрешения → Доступ к уведомлениям.',
              );
            }
          };

          return (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Для перехвата музыки, радио и обложек в Android APK требуется системный доступ{' '}
                <strong className="text-zinc-700 dark:text-zinc-300">
                  Особые разрешения → Доступ к уведомлениям
                </strong>
                . В браузерной версии работают локальные аудиофайлы и встроенное радио.
              </div>
              {isGranted ? (
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Доступ к уведомлениям выдан
                  </span>
                  <button
                    type="button"
                    onClick={openNotifSettings}
                    className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-500 car-transition cursor-pointer"
                  >
                    Настройки доступа
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openNotifSettings}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                >
                  Выдать доступ к уведомлениям
                </button>
              )}
              {mediaNotice && <div className="text-xs text-zinc-500 dark:text-zinc-400">{mediaNotice}</div>}
            </div>
          );
        })()}
      </div>

      {/* Громкость и компенсация от скорости */}
      <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
        <div className="text-sm font-semibold">Громкость и аудио</div>
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">Мастер-громкость</span>
          <div className="flex items-center gap-3 w-56">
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
        <ToggleCard
          label="Компенсация громкости от скорости"
          hint="Автоматически прибавляет громкость при росте скорости (+0,12% за км/ч)"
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
          <div className="text-sm font-semibold">Приложение для кнопки «Музыка»</div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Выберите, какой плеер или музыкальный сервис открывать при нажатии на иконку ноты в нижней панели.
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
              {opt.label}
            </button>
          ))}
        </div>

        {settings.mediaSettings.quickMusicApp === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <label className="block space-y-1">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Выбор приложения Android (APK) — название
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
                placeholder="Название (например: Poweramp)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">Имя пакета</span>
              <input
                type="text"
                value={settings.mediaSettings.customAppPackage}
                onChange={(e) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    mediaSettings: { ...p.mediaSettings, customAppPackage: e.target.value },
                  }))
                }
                placeholder="Пакет (com.maxmpz.audioplayer)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
