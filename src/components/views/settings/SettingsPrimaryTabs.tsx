import React, { useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  Bell,
  Bluetooth,
  ChevronDown,
  ChevronUp,
  CloudSun,
  Contrast,
  Cpu,
  Droplets,
  Flame,
  Fuel,
  Gauge,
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
import type { CitySearchResult } from '../../../hooks/useWeather';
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
  LauncherSettings,
  MapColorMode,
  MapProviderMode,
  OsmTileSource,
  StatusBarIconId,
  TempUnit,
  ThemeMode,
  TimeFormatMode,
} from '../../../types/launcher';
import { SegmentedSwitch } from '../../SegmentedSwitch';

export interface PrimaryTabsProps {
  activeTab: 'view' | 'bar' | 'wx' | 'media';
  settings: LauncherSettings;
  isDark: boolean;
  nightReason: string;
  savedCityName: string | null;
  gpsActive: boolean;
  onSearchCities: (query: string) => Promise<CitySearchResult[]>;
  onSelectCity: (city: CitySearchResult) => void;
  onUseAutoLocation: () => void;
  onRefreshWeather: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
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
  <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
    <div className="min-w-0">
      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</div>
      {hint && <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{hint}</div>}
    </div>
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold shrink-0 cursor-pointer car-transition ${
        checked
          ? 'text-white'
          : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
      }`}
      style={
        checked
          ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
          : undefined
      }
    >
      {checked ? 'Вкл' : 'Выкл'}
    </button>
  </div>
);

export const SettingsPrimaryTabs: React.FC<PrimaryTabsProps> = ({
  activeTab,
  settings,
  nightReason,
  savedCityName,
  gpsActive,
  onSearchCities,
  onSelectCity,
  onUseAutoLocation,
  onRefreshWeather,
  onUpdateSettings,
}) => {
  const [barSubTab, setBarSubTab] = useState<'general' | 'icons'>('general');
  const [iconEditMode, setIconEditMode] = useState<boolean>(false);
  const [fpsTesting, setFpsTesting] = useState<boolean>(false);
  const [advancedMapOpen, setAdvancedMapOpen] = useState<boolean>(false);
  const [cityQuery, setCityQuery] = useState<string>('');
  const [cityResults, setCityResults] = useState<CitySearchResult[]>([]);
  const [citySearching, setCitySearching] = useState<boolean>(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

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
    try {
      const res = await onSearchCities(cityQuery);
      setCityResults(res);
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

        {/* Яркость экрана */}
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between text-sm font-medium">
              <span>Яркость экрана</span>
              <span className="font-mono-tabular text-xs font-semibold">
                {settings.audioSettings.brightness}%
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
            hint="Снижает яркость в вечерние и ночные часы"
            checked={settings.themeSettings.autoBrightness}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                themeSettings: { ...p.themeSettings, autoBrightness: v },
              }))
            }
          />
        </div>

        {/* Имя водителя */}
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Имя водителя в приветствии
          </span>
          <input
            type="text"
            maxLength={32}
            placeholder="Например: Алексей"
            value={settings.driverName}
            onChange={(e) =>
              onUpdateSettings((p) => ({ ...p, driverName: e.target.value }))
            }
            className="w-full max-w-md min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
          />
        </label>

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
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Пример интерфейса MonoDrive
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Подписи меню, уведомления и подсказки маршрута
              </div>
            </div>
            <span className="font-mono-tabular text-sm font-bold text-[var(--accent-color)] shrink-0">
              64 км/ч
            </span>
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
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Производительность
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium">Эффекты</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                «Выкл» убирают размытие, свечение, анимации и тени текста
              </div>
            </div>
            <SegmentedSwitch<EffectsMode>
              value={settings.themeSettings.effectsMode}
              options={[
                { value: 'auto', label: 'Авто' },
                { value: 'on', label: 'Вкл' },
                { value: 'off', label: 'Выкл' },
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

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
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
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--accent-color)] text-white text-xs font-semibold cursor-pointer"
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

    const moveIcon = (id: StatusBarIconId, dir: -1 | 1, groupIds: StatusBarIconId[]) => {
      const idx = groupIds.indexOf(id);
      const target = groupIds[idx + dir];
      if (!target) return;
      onUpdateSettings((p) => {
        const nextOrder = [...p.statusBarSettings.iconOrder];
        const i1 = nextOrder.indexOf(id);
        const i2 = nextOrder.indexOf(target);
        if (i1 === -1 || i2 === -1) return p;
        [nextOrder[i1], nextOrder[i2]] = [nextOrder[i2], nextOrder[i1]];
        return {
          ...p,
          statusBarSettings: { ...p.statusBarSettings, iconOrder: nextOrder },
        };
      });
    };

    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Строка состояния
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Отображение времени, даты и значков в верхней панели
          </p>
        </div>

        {/* Подкатегории строки состояния */}
        <SegmentedSwitch<'general' | 'icons'>
          value={barSubTab}
          options={[
            { value: 'general', label: 'Дата и время' },
            { value: 'icons', label: 'Настройка значков' },
          ]}
          onChange={setBarSubTab}
          fullWidth
          className="max-w-md"
          ariaLabel="Подкатегории строки состояния"
        />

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
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Текущий порядок в строке
                </span>{' '}
                · {iconOrder.filter((id) => !hiddenSet.has(id)).length} активн.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIconEditMode((v) => !v)}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    iconEditMode
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {iconEditMode ? 'Готово' : 'Порядок'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings((p) => ({
                      ...p,
                      statusBarSettings: {
                        ...p.statusBarSettings,
                        iconOrder: STATUS_ICON_CATALOG.map((c) => c.id),
                        hiddenIcons: [
                          'rpm',
                          'speed',
                          'oilTemp',
                          'oilPress',
                          'cons',
                          'load',
                          'iat',
                          'outTemp',
                          'maint',
                          'gps',
                          'hotspot',
                          'wakelock',
                        ],
                      },
                    }))
                  }
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Сбросить
                </button>
              </div>
            </div>

            {(
              [
                { title: 'Системные', ids: systemIds },
                { title: 'OBD показатели', ids: obdIds },
              ] as const
            ).map((grp) => (
              <div key={grp.title} className="space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold uppercase tracking-wider">{grp.title}</span>
                  <span className="font-mono-tabular">
                    {grp.ids.filter((id) => !hiddenSet.has(id)).length} / {grp.ids.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {grp.ids.map((id, idx) => {
                    const meta = STATUS_ICON_CATALOG.find((c) => c.id === id);
                    if (!meta) return null;
                    const enabled = !hiddenSet.has(id);
                    return (
                      <div
                        key={id}
                        className={`min-h-[52px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                          enabled
                            ? 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                            : 'bg-zinc-50/40 dark:bg-zinc-900/40 border-zinc-100 dark:border-zinc-800/50 text-zinc-400 dark:text-zinc-600'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => !iconEditMode && toggleIcon(id)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {STATUS_ICONS[id]}
                          <span className="text-xs font-medium truncate">{meta.label}</span>
                        </button>
                        {iconEditMode && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveIcon(id, -1, grp.ids)}
                              className="w-7 h-7 rounded-lg grid place-items-center hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === grp.ids.length - 1}
                              onClick={() => moveIcon(id, 1, grp.ids)}
                              className="w-7 h-7 rounded-lg grid place-items-center hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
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
            Настройка навигации, офлайн-карт, единиц температуры и города прогноза
          </p>
        </div>

        {/* Карта на главном экране */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Карта на главном экране
          </div>
          <SegmentedSwitch<MapProviderMode>
            value={settings.mapWeatherSettings.mapProvider}
            options={[
              { value: 'vector', label: '3D Вектор' },
              { value: 'carto', label: '2D Карта' },
              { value: 'offline', label: 'Офлайн' },
            ]}
            onChange={(mapProvider) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, mapProvider },
              }))
            }
            size="sm"
            ariaLabel="Карта на главном экране"
          />
        </div>

        {/* Ночной режим карты */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Ночной режим карты
          </div>
          <SegmentedSwitch<MapColorMode>
            value={settings.mapWeatherSettings.mapColorMode}
            options={[
              { value: 'auto', label: 'Авто' },
              { value: 'dark', label: 'Ночь' },
              { value: 'light', label: 'День' },
            ]}
            onChange={(mapColorMode) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, mapColorMode },
              }))
            }
            size="sm"
            ariaLabel="Ночной режим карты"
          />
        </div>

        <ToggleCard
          label="3D-перспектива и объёмные здания"
          hint="Наклон камеры по курсу движения и 3D-дома (без API-ключей)"
          checked={settings.mapWeatherSettings.map3d}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              mapWeatherSettings: { ...p.mapWeatherSettings, map3d: v },
            }))
          }
        />

        {/* Офлайн-карта (без интернета) */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold">Офлайн-карта (без интернета)</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Скачать область вокруг авто (2D кэш) · файл .pmtiles
            </div>
          </div>
          <SegmentedSwitch<5 | 15 | 25>
            value={settings.mapWeatherSettings.offlineRadiusKm}
            options={([5, 15, 25] as const).map((km) => ({
              value: km,
              label: `${km} км`,
            }))}
            onChange={(offlineRadiusKm) =>
              onUpdateSettings((p) => ({
                ...p,
                mapWeatherSettings: { ...p.mapWeatherSettings, offlineRadiusKm },
              }))
            }
            size="sm"
            className="shrink-0"
            ariaLabel="Радиус офлайн-карты"
          />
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

        {/* Дополнительно: свои ключи API и URL тайлов */}
        <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setAdvancedMapOpen((v) => !v)}
            className="w-full p-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-medium">Дополнительно: свои ключи API и URL тайлов</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Необязательно — только если нужен Google Maps API, OpenRouteService или свой сервер карт
              </div>
            </div>
            {advancedMapOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          </button>

          {advancedMapOpen && (
            <div className="px-3.5 pb-3.5 space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Источник растровых тайлов (2D режим)
                </div>
                <SegmentedSwitch<OsmTileSource>
                  value={settings.mapWeatherSettings.tileSource}
                  options={[
                    { value: 'openfreemap', label: 'OpenFreeMap 3D' },
                    { value: 'carto', label: 'ArcGIS 2D' },
                    { value: 'custom', label: 'Свой URL' },
                  ]}
                  onChange={(tileSource) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      mapWeatherSettings: { ...p.mapWeatherSettings, tileSource },
                    }))
                  }
                  size="sm"
                  ariaLabel="Источник растровых тайлов"
                />
              </div>

              <label className="block space-y-1">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  OpenRouteService API-ключ (альтернатива OSRM)
                </span>
                <input
                  type="text"
                  value={settings.mapWeatherSettings.orsApiKey}
                  onChange={(e) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      mapWeatherSettings: { ...p.mapWeatherSettings, orsApiKey: e.target.value },
                    }))
                  }
                  placeholder="Токен OpenRouteService (необязательно)"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Google Maps API-ключ (платный API Google)
                </span>
                <input
                  type="text"
                  value={settings.mapWeatherSettings.gmapsApiKey}
                  onChange={(e) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      mapWeatherSettings: { ...p.mapWeatherSettings, gmapsApiKey: e.target.value },
                    }))
                  }
                  placeholder="AIza..."
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>

        <ToggleCard
          label="Автоследование за автомобилем"
          hint="Удерживает центр карты на текущей GPS-позиции"
          checked={settings.mapWeatherSettings.autoFollow}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              mapWeatherSettings: { ...p.mapWeatherSettings, autoFollow: v },
            }))
          }
        />

        <ToggleCard
          label="Показывать погоду на панели"
          checked={settings.mapWeatherSettings.showWeatherPanel}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              mapWeatherSettings: { ...p.mapWeatherSettings, showWeatherPanel: v },
            }))
          }
        />

        {/* Единицы температуры */}
        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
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
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[var(--accent-color)]" />
                Город для прогноза
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Сейчас:{' '}
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {savedCityName ?? (gpsActive ? 'В данный момент по GPS' : 'Автоопределение')}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefreshWeather}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Обновить
              </button>
              {savedCityName && (
                <button
                  type="button"
                  onClick={() => {
                    onUseAutoLocation();
                    setCityResults([]);
                    setCityQuery('');
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium cursor-pointer"
                >
                  {gpsActive ? 'Сбросить на GPS' : 'Автовыбор'}
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSearchCity} className="flex items-center gap-2 max-w-md">
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="Поиск города (например: Алматы, Москва)..."
              className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none"
            />
            <button
              type="submit"
              disabled={citySearching}
              className="min-h-[42px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {citySearching ? '...' : 'Найти'}
            </button>
          </form>

          {cityResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-2xl">
              {cityResults.map((c, idx) => (
                <button
                  key={`${c.name}-${c.latitude}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectCity(c);
                    setCityResults([]);
                    setCityQuery('');
                  }}
                  className="min-h-[46px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 text-left cursor-pointer"
                >
                  <div className="text-xs font-semibold truncate">{c.name}</div>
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
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Для перехвата музыки, радио и обложек в Android APK требуется системный доступ{' '}
            <strong className="text-zinc-700 dark:text-zinc-300">
              Особые разрешения → Доступ к уведомлениям
            </strong>
            . В браузерной версии работают локальные аудиофайлы и встроенное радио.
          </div>
          <button
            type="button"
            onClick={() => {
              const bridge = window.MonoDriveBridge as
                | { openMediaListenerSettings?: () => void }
                | undefined;
              if (bridge?.openMediaListenerSettings) {
                bridge.openMediaListenerSettings();
              } else {
                setMediaNotice(
                  'Откройте Настройки Android → Особые разрешения → Доступ к уведомлениям.',
                );
              }
            }}
            className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
          >
            Выдать доступ к уведомлениям
          </button>
          {mediaNotice && <div className="text-xs text-zinc-500 dark:text-zinc-400">{mediaNotice}</div>}
        </div>
      </div>

      {/* Приложение для кнопки «Музыка» */}
      <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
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
                  : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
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
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none"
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
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono-tabular text-xs focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>

      {/* Системная громкость и компенсация от скорости */}
      <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
        <div className="text-sm font-semibold">Громкость и аудио</div>
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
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
          checked={settings.audioSettings.speedVolumeComp}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, speedVolumeComp: v },
            }))
          }
        />
      </div>
    </div>
  );
};
