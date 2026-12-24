import React, { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Minus, Play, Plus, RefreshCw } from "lucide-react";
import {
  DEFAULT_DOCK_MAX_APPS,
  MAX_DOCK_APPS,
  MIN_DOCK_APPS,
} from "../../../../data/dockIcons";
import { FONT_SCALE_PRESETS } from "../../../../data/settingsCatalog";
import { computeEffectiveBrightness } from "../../../../hooks/useAutoNightMode";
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
  TempUnit,
  ThemeMode,
  TimeFormatMode,
} from "../../../../types/launcher";
import { applyHomeLayoutPreset } from "../../../../utils/gridLayout";
import { t, useLang } from "../../../../utils/i18n";
import { CAR_BRAND_LOGOS, CarBrandLogo, getCarBrandLabel } from "../../../CarBrandLogo";
import { LauncherBackground } from "../../../LauncherBackground";
import { SegmentedSwitch } from "../../../SegmentedSwitch";
import { ToggleSlider } from "../../../ToggleSlider";
import { ToggleCard } from "../secondary/ToggleCard";

export interface DisplayTabProps {
  settings: LauncherSettings;
  isDark: boolean;
  nightReason: string;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onPreviewGreeting?: () => void;
}

export const DisplayTab = React.memo<DisplayTabProps>(({
  settings,
  isDark,
  nightReason,
  onUpdateSettings,
  onPreviewGreeting,
}) => {
  useLang();
  const [fpsTesting, setFpsTesting] = useState<boolean>(false);
  const [brandPickerOpen, setBrandPickerOpen] = useState<boolean>(false);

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
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-2.5">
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
                  className={`p-3.5 rounded-xl text-left cursor-pointer car-transition space-y-2.5 ${
                    selected
                      ? 'bg-zinc-50 dark:bg-[#333742] '
                      : 'bg-zinc-50/60 dark:bg-[#333742]/50 '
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
                  <div className="h-12 rounded-lg bg-white dark:bg-[#2A2D36] p-1.5 grid grid-cols-3 grid-rows-2 gap-1">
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
                    className={`p-3.5 rounded-xl text-left cursor-pointer car-transition space-y-2.5 ${
                      selected
                        ? 'bg-zinc-50 dark:bg-[#333742] '
                        : 'bg-zinc-50/60 dark:bg-[#333742]/50 '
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
                    <div className="h-12 rounded-lg bg-white dark:bg-[#2A2D36] p-1.5 flex items-end gap-1.5">
                      {styleOption.id === 'compact' ? (
                        <>
                          <div className="flex-1 h-5 rounded-md bg-zinc-200 dark:bg-zinc-600" />
                          <div className="flex-1 h-5 rounded-md bg-zinc-200 dark:bg-zinc-600" />
                          <div className="flex-1 h-5 rounded-md bg-zinc-200 dark:bg-zinc-600" />
                        </>
                      ) : (
                        <>
                          <div className="flex-1 h-8 rounded-xl bg-zinc-200 dark:bg-zinc-600 shadow-xs" />
                          <div className="flex-1 h-8 rounded-xl bg-zinc-200 dark:bg-zinc-600 shadow-xs" />
                          <div className="flex-1 h-8 rounded-xl bg-zinc-200 dark:bg-zinc-600 shadow-xs" />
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
                      className={`p-2 rounded-xl text-left flex flex-col gap-2 cursor-pointer car-transition ${
                        selected
                          ? 'bg-zinc-50 dark:bg-[#333742] '
                          : 'bg-zinc-50/60 dark:bg-[#333742]/50 '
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
                      className={`p-3.5 rounded-xl text-left cursor-pointer car-transition space-y-2.5 ${
                        selected
                          ? 'bg-zinc-50 dark:bg-[#333742] '
                          : 'bg-zinc-50/60 dark:bg-[#333742]/50 '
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
                        className={`h-14 rounded-xl overflow-hidden relative flex flex-col justify-end ${
                          isDark ? 'bg-[#21232A]' : 'bg-[#F4F5F7]'
                        }`}
                      >
                        {skin.id === 'classic' ? (
                          <div className="h-7 w-full bg-white/95 dark:bg-[#2A2D36]/95 border-t border-zinc-200 dark:border-zinc-700 px-2 flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span className="w-3.5 h-3.5 rounded-full border-2 border-zinc-400 dark:border-zinc-500" />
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
                desc: t('Горизонтально'),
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
                      className={`p-3.5 rounded-xl text-left cursor-pointer car-transition space-y-2.5 ${
                        selected
                          ? 'bg-zinc-50 dark:bg-[#333742] '
                          : 'bg-zinc-50/60 dark:bg-[#333742]/50 '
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
                        className={`h-14 rounded-xl overflow-hidden relative flex ${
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
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] ">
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
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] flex items-center justify-between gap-4">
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
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-white dark:bg-[#22252D] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
        </div>

        {/* Логотип автомобиля при запуске */}
        {(() => {
          const selectedBrand = settings.carBrandLogo ?? 'none';
          const selectedLabel = getCarBrandLabel(selectedBrand);
          return (
            <div className="rounded-xl bg-zinc-50 dark:bg-[#333742] overflow-hidden">
              <button
                type="button"
                aria-expanded={brandPickerOpen}
                onClick={() => setBrandPickerOpen((prev) => !prev)}
                className="w-full min-h-[64px] p-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#22252D] flex items-center justify-center shrink-0 text-zinc-900 dark:text-zinc-50">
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
                          className={`min-h-[76px] px-2 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1.5 text-center car-transition cursor-pointer ${
                            active
                              ? 'bg-[var(--accent-color)]/14 text-zinc-950 dark:text-white font-semibold'
                              : 'bg-white/70 dark:bg-[#262932] text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-[#2D313B]'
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
                        className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-[#22252D] hover:bg-zinc-100 dark:hover:bg-[#2D313B] text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 car-transition cursor-pointer"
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
                  className={`min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-medium cursor-pointer car-transition ${
                    selected
                      ? ' bg-zinc-50 dark:bg-[#333742]'
                      : ' bg-zinc-50/60 dark:bg-[#333742]/50 '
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

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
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

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] flex flex-wrap items-center justify-between gap-3">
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
});
