import React from 'react';
import { RotateCcw, Trash2, Volume2 } from 'lucide-react';
import { DEFAULT_OBD_THRESHOLDS } from '../../../../data/defaults';
import { OBD_THRESHOLD_META } from '../../../../data/settingsCatalog';
import type {
  FatigueIntervalMinutes,
  LauncherSettings,
  ObdAlertEvent,
  ObdThresholdKey,
  OsmSpeedToleranceKmh,
} from '../../../../types/launcher';
import type { HeadUnitPlatformSnapshot } from '../../../../types/nativeBridge';
import { getAppLocale, t } from '../../../../utils/i18n';
import { NumericInput } from '../../../NumericInput';
import { SegmentedSwitch } from '../../../SegmentedSwitch';
import { ToggleSwitch, ToggleTrack } from '../../../ToggleSwitch';
import { clearOsmTileCache, type OsmCacheStats } from '../../../../utils/osmRoadData';
import {
  playFatigueReminderBeep,
  playHazardAlertBeep,
  playSpeedLimitBeep,
} from '../../../../utils/soundAlert';
import { ToggleCard } from './ToggleCard';

export interface SafeTabProps {
  settings: LauncherSettings;
  safety: LauncherSettings['safetySettings'];
  obdEvents: ObdAlertEvent[];
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  editingThreshold: ObdThresholdKey | null;
  setEditingThreshold: React.Dispatch<React.SetStateAction<ObdThresholdKey | null>>;
  confirmAction: string | null;
  setConfirmAction: (key: string | null) => void;
  osmCacheStats: OsmCacheStats;
  onClearObdEvents: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onTestDrivingMode: () => void;
}

export const SafeTab: React.FC<SafeTabProps> = ({
  settings,
  safety,
  obdEvents,
  headUnitPlatform,
  editingThreshold,
  setEditingThreshold,
  confirmAction,
  setConfirmAction,
  osmCacheStats,
  onClearObdEvents,
  onUpdateSettings,
  onTestDrivingMode,
}) => {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Безопасность')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Режим вождения, оповещения о скорости и пороговые сигналы OBD')}
          </p>
        </div>

        <ToggleCard
          label={t('Автоматический режим вождения')}
          hint={t('Упрощает интерфейс и скрывает сложные разделы на скорости')}
          checked={safety.autoDrivingMode}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              safetySettings: { ...p.safetySettings, autoDrivingMode: v },
            }))
          }
        />

        <div
          className={`flex flex-wrap items-center justify-between gap-3 car-transition ${
            safety.autoDrivingMode ? '' : 'opacity-50 pointer-events-none select-none'
          }`}
          aria-disabled={!safety.autoDrivingMode}
        >
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Порог включения по скорости')}
          </div>
          <SegmentedSwitch<20 | 30 | 40>
            value={safety.drivingSpeedThreshold}
            options={([20, 30, 40] as const).map((kmh) => ({
              value: kmh,
              label: t('{} км/ч', kmh),
              disabled: !safety.autoDrivingMode,
            }))}
            onChange={(drivingSpeedThreshold) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, drivingSpeedThreshold },
              }))
            }
            size="sm"
            ariaLabel={t('Порог включения по скорости')}
          />
        </div>

        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('Проверка режима вождения')}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t('Откроет экран движения; для выхода удерживайте «Снять блок» 1.5 с')}
            </div>
          </div>
          <button
            type="button"
            onClick={onTestDrivingMode}
            className="min-h-[40px] px-5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer car-transition"
            style={{
              backgroundColor: 'var(--accent-color)',
              color: 'var(--accent-contrast)',
            }}
          >
            {t('Проверить')}
          </button>
        </div>

        <ToggleCard
          label={t('Оповещение о превышении скорости')}
          checked={safety.speedLimitAlert}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              safetySettings: { ...p.safetySettings, speedLimitAlert: v },
            }))
          }
        />

        <div
          className={`p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3 car-transition ${
            safety.speedLimitAlert ? '' : 'opacity-50 pointer-events-none select-none'
          }`}
          aria-disabled={!safety.speedLimitAlert}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">{t('Порог скорости для оповещения')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('При превышении этого значения в режиме вождения звучит сигнал')}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <NumericInput
                min={20}
                max={240}
                fallback={60}
                integer
                disabled={!safety.speedLimitAlert}
                value={safety.speedLimitKmh}
                onChange={(nextVal) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    safetySettings: {
                      ...p.safetySettings,
                      speedLimitKmh: nextVal,
                    },
                  }))
                }
                className="w-20 min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold text-center"
              />
              <span className="text-xs text-zinc-500">{t('км/ч')}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">{t('Быстрый выбор порога')}</span>
            <SegmentedSwitch<number>
              value={safety.speedLimitKmh}
              options={[50, 60, 65, 70].map((val) => ({
                value: val,
                label: t('{} км/ч', val),
                disabled: !safety.speedLimitAlert,
              }))}
              onChange={(speedLimitKmh) =>
                onUpdateSettings((p) => ({
                  ...p,
                  safetySettings: { ...p.safetySettings, speedLimitKmh },
                }))
              }
              size="sm"
              ariaLabel={t('Быстрый выбор порога скорости')}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('Проверить громкость и тон сигнала (beep)')}
            </span>
            <button
              type="button"
              disabled={!safety.speedLimitAlert}
              onClick={playSpeedLimitBeep}
              className="min-h-[36px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <Volume2 className="w-3.5 h-3.5" />
              {t('Проверить сигнал')}
            </button>
          </div>
        </div>

        {/* Дорожные знаки, улицы и камеры (OpenStreetMap Overpass) */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Дорожные знаки и камеры (OSM)')}
          </div>

          <ToggleCard
            label={t('Лимиты скорости, улицы и камеры по GPS')}
            hint={t('В фоне загружает компактные дорожные тайлы OpenStreetMap с локальным кэшем')}
            checked={safety.osmRoadAssistEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, osmRoadAssistEnabled: v },
              }))
            }
          />

          <div
            className={`space-y-3 car-transition ${
              (safety.osmRoadAssistEnabled ?? true)
                ? ''
                : 'opacity-50 pointer-events-none select-none'
            }`}
            aria-disabled={!(safety.osmRoadAssistEnabled ?? true)}
          >
            <ToggleCard
              label={t('Автопорог скорости по знаку дороги')}
              hint={t('При наличии maxspeed на дороге использует его вместо фиксированного порога')}
              checked={safety.osmUseRoadLimit ?? true}
              onChange={(v) =>
                onUpdateSettings((p) => ({
                  ...p,
                  safetySettings: { ...p.safetySettings, osmUseRoadLimit: v },
                }))
              }
            />

            {(() => {
              const roadAssistOn = safety.osmRoadAssistEnabled ?? true;
              const roadLimitActive = roadAssistOn && (safety.osmUseRoadLimit ?? true);
              return (
                <div
                  className={`p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3 car-transition ${
                    roadLimitActive ? '' : 'opacity-50 pointer-events-none select-none'
                  }`}
                  aria-disabled={!roadLimitActive}
                >
                  <div>
                    <div className="text-sm font-medium">{t('Допуск к ограничению')}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Предупреждать о превышении сверх дорожного знака')}
                    </div>
                  </div>
                  <SegmentedSwitch<OsmSpeedToleranceKmh>
                    value={safety.osmSpeedToleranceKmh ?? 10}
                    options={([0, 5, 10, 15, 20] as OsmSpeedToleranceKmh[]).map((val) => ({
                      value: val,
                      label: `+${val}`,
                      disabled: !roadLimitActive,
                    }))}
                    onChange={(osmSpeedToleranceKmh) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        safetySettings: { ...p.safetySettings, osmSpeedToleranceKmh },
                      }))
                    }
                    size="sm"
                    ariaLabel={t('Допуск к ограничению скорости')}
                  />
                </div>
              );
            })()}

            {(() => {
              const roadAssistOn = safety.osmRoadAssistEnabled ?? true;
              const hazardAlertsOn = roadAssistOn && (safety.osmHazardAlertsEnabled ?? true);
              const hazardSoundActive = hazardAlertsOn && (safety.osmHazardSoundEnabled ?? true);
              return (
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        {t('Камеры, переезды и тоннели')}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {t('Предупреждение с дистанцией и коротким звуковым сигналом')}
                      </div>
                    </div>
                    <ToggleSwitch
                      disabled={!roadAssistOn}
                      checked={hazardAlertsOn}
                      onChange={(v) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          safetySettings: { ...p.safetySettings, osmHazardAlertsEnabled: v },
                        }))
                      }
                      ariaLabel={t('Предупреждать о камерах, переездах и тоннелях')}
                    />
                  </div>

                  <div
                    className={`flex items-center justify-between gap-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70 car-transition ${
                      hazardAlertsOn ? '' : 'opacity-50'
                    }`}
                    aria-disabled={!hazardAlertsOn}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        {t('Звуковой сигнал приближения')}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {t('Короткий сигнал при приближении к камере, переезду или тоннелю')}
                      </div>
                    </div>
                    <ToggleSwitch
                      disabled={!hazardAlertsOn}
                      checked={hazardSoundActive}
                      onChange={(v) =>
                        onUpdateSettings((p) => ({
                          ...p,
                          safetySettings: { ...p.safetySettings, osmHazardSoundEnabled: v },
                        }))
                      }
                      ariaLabel={t('Звуковой сигнал при приближении к камере или переезду')}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t(
                        'Локальный кэш дорог: {} зон (~{} КБ)',
                        osmCacheStats.tileCount,
                        osmCacheStats.approxKb,
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!hazardSoundActive}
                        onClick={playHazardAlertBeep}
                        className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        {t('Тон радара')}
                      </button>
                  <button
                    type="button"
                    disabled={!(safety.osmRoadAssistEnabled ?? true) || osmCacheStats.tileCount === 0}
                    onClick={clearOsmTileCache}
                    className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('Очистить')}
                  </button>
                </div>
              </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Помощник дальней поездки */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Помощник дальней поездки')}
          </div>

          <ToggleCard
            label={t('Оценка плавности вождения (Eco-score)')}
            hint={t('Анализирует ускорения, торможения и обороты (OBD или только GPS)')}
            checked={safety.ecoScoreEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, ecoScoreEnabled: v },
              }))
            }
          />

          {(() => {
            const isEcoEnabled = safety.ecoScoreEnabled ?? true;
            const isBottomRowPreset = settings.launcherLayout.homePreset === 'bottom-row';
            const canShowHomeEco = isEcoEnabled && isBottomRowPreset;
            const ecoHint = !isEcoEnabled
              ? t('Сначала включите «Оценка плавности вождения (Eco-score)»')
              : !isBottomRowPreset
                ? t('Доступно только для «Макет 1 · Три виджета внизу»')
                : t('Прозрачный виджет в верхней зоне главного экрана без фона и рамки');
            return (
              <ToggleCard
                label={t('Показывать Эко-рейтинг на главном экране')}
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

          <ToggleCard
            label={t('Таймер усталости с напоминанием об отдыхе')}
            hint={t(
              'Считает непрерывное время за рулём, не сбрасывается на светофорах и обнуляется после 15 мин стоянки',
            )}
            checked={safety.fatigueAlertEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, fatigueAlertEnabled: v },
              }))
            }
          />

          <div
            className={`space-y-3 car-transition ${
              (safety.fatigueAlertEnabled ?? true)
                ? ''
                : 'opacity-50 pointer-events-none select-none'
            }`}
            aria-disabled={!(safety.fatigueAlertEnabled ?? true)}
          >
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">{t('Интервал до отдыха')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Через сколько непрерывного движения предложить остановку')}
                </div>
              </div>
              <SegmentedSwitch<FatigueIntervalMinutes>
                value={safety.fatigueIntervalMinutes ?? 120}
                options={[
                  { value: 90, label: t('1.5 ч') },
                  { value: 120, label: t('2 ч') },
                  { value: 180, label: t('3 ч') },
                ]}
                onChange={(fatigueIntervalMinutes) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    safetySettings: { ...p.safetySettings, fatigueIntervalMinutes },
                  }))
                }
                size="sm"
                ariaLabel={t('Интервал таймера усталости')}
              />
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{t('Сокращать интервал ночью')}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('С 23:00 до 05:00 или в тёмной теме напоминает об отдыхе раньше')}
                  </div>
                </div>
                <ToggleSwitch
                  checked={safety.fatigueNightShorten ?? true}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      safetySettings: { ...p.safetySettings, fatigueNightShorten: v },
                    }))
                  }
                  ariaLabel={t('Сокращать интервал отдыха ночью')}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Мягкий двухтоновый сигнал напоминания об отдыхе')}
                </span>
                <button
                  type="button"
                  onClick={playFatigueReminderBeep}
                  className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  {t('Тон отдыха')}
                </button>
              </div>
            </div>
          </div>

          <ToggleCard
            label={t('Подбирать ближайшие АЗС, СТО и отдых')}
            hint={t(
              'При низком топливе, ошибке ЭБУ/TPMS или усталости показывает ближайшие точки OpenStreetMap',
            )}
            checked={safety.nearbyPoiAssistEnabled ?? true}
            onChange={(v) =>
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, nearbyPoiAssistEnabled: v },
              }))
            }
          />
        </div>

        {/* Пороги показателей OBD */}
        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-700">
          <ToggleCard
            label={t('Оповещать о показателях')}
            hint={t('Уведомления, цветовое выделение и запись событий при выходе параметров OBD за пороги')}
            checked={safety.obdAlertsEnabled}
            onChange={(v) => {
              if (!v) setEditingThreshold(null);
              onUpdateSettings((p) => ({
                ...p,
                safetySettings: { ...p.safetySettings, obdAlertsEnabled: v },
              }));
            }}
          />

          <div
            className={`space-y-3 car-transition ${
              safety.obdAlertsEnabled ? '' : 'opacity-50 pointer-events-none select-none'
            }`}
            aria-disabled={!safety.obdAlertsEnabled}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t('Когда каждый показатель подаёт сигнал')}
              </span>
              {confirmAction === 'reset-thresholds' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!safety.obdAlertsEnabled}
                    onClick={() => {
                      setConfirmAction(null);
                      onUpdateSettings((p) => ({
                        ...p,
                        safetySettings: {
                          ...p.safetySettings,
                          obdThresholds: DEFAULT_OBD_THRESHOLDS,
                        },
                      }));
                    }}
                    className="min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    {t('Подтвердить')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                  >
                    {t('Отмена')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!safety.obdAlertsEnabled}
                  onClick={() => setConfirmAction('reset-thresholds')}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('Сбросить все')}
                </button>
              )}
            </div>

            <div className="space-y-2">
              {OBD_THRESHOLD_META.map((item) => {
                const cfg = safety.obdThresholds[item.key];
                const isActive = safety.obdAlertsEnabled && cfg.enabled;
                const isEditing = isActive && editingThreshold === item.key;
                const summaryText =
                  item.key === 'voltage'
                    ? `${cfg.lowCrit ?? 11.8} / ${cfg.lowWarn ?? 12.6} · ${cfg.warn} / ${cfg.crit} ${item.unit}`
                    : item.key === 'stft' || item.key === 'ltft'
                      ? `±${cfg.warn} / ±${cfg.crit} ${item.unit}`
                      : `${cfg.warn} / ${cfg.crit} ${item.unit}`;
                const updateThreshold = (patch: Partial<typeof cfg>) =>
                  onUpdateSettings((p) => ({
                    ...p,
                    safetySettings: {
                      ...p.safetySettings,
                      obdThresholds: {
                        ...p.safetySettings.obdThresholds,
                        [item.key]: {
                          ...p.safetySettings.obdThresholds[item.key],
                          ...patch,
                        },
                      },
                    },
                  }));

                return (
                  <div
                    key={item.key}
                    className={`p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2 car-transition ${
                      !safety.obdAlertsEnabled || cfg.enabled ? '' : 'opacity-60'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={!isActive}
                        onClick={() => setEditingThreshold(isEditing ? null : item.key)}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-2 text-left ${
                          isActive ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">{t(item.label)}</div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {t(item.hint)}
                          </div>
                        </div>
                        <span
                          className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                            isActive
                              ? 'text-[var(--accent-color)]'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {summaryText}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        disabled={!safety.obdAlertsEnabled}
                        aria-checked={cfg.enabled}
                        aria-label={t('Оповещение: {}', t(item.label))}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!safety.obdAlertsEnabled) return;
                          const nextEnabled = !cfg.enabled;
                          if (!nextEnabled && editingThreshold === item.key) {
                            setEditingThreshold(null);
                          }
                          updateThreshold({ enabled: nextEnabled });
                        }}
                        className={`shrink-0 ${
                          safety.obdAlertsEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      >
                        <ToggleTrack checked={cfg.enabled} />
                      </button>
                    </div>

                    {isEditing && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-700 text-xs">
                        {item.key === 'voltage' && (
                          <>
                            <label className="space-y-1">
                              <span className="text-zinc-500">{t('Низкое предупреждение ({})', item.unit)}</span>
                              <NumericInput
                                min={item.min}
                                max={item.max}
                                fallback={cfg.lowWarn ?? 12.6}
                                value={cfg.lowWarn ?? 12.6}
                                onChange={(nextVal) => updateThreshold({ lowWarn: nextVal })}
                                className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-zinc-500">{t('Критически низкое ({})', item.unit)}</span>
                              <NumericInput
                                min={item.min}
                                max={item.max}
                                fallback={cfg.lowCrit ?? 11.8}
                                value={cfg.lowCrit ?? 11.8}
                                onChange={(nextVal) => updateThreshold({ lowCrit: nextVal })}
                                className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                              />
                            </label>
                          </>
                        )}
                        <label className="space-y-1">
                          <span className="text-zinc-500">
                            {item.key === 'voltage'
                              ? t('Высокое предупреждение ({})', item.unit)
                              : item.key === 'fuel'
                                ? t('Предупреждение, ниже ({})', item.unit)
                                : item.key === 'stft' || item.key === 'ltft'
                                  ? t('Предупреждение (±{})', item.unit)
                                  : t('Предупреждение ({})', item.unit)}
                          </span>
                          <NumericInput
                            min={item.min}
                            max={item.max}
                            fallback={cfg.warn}
                            value={cfg.warn}
                            onChange={(nextVal) => updateThreshold({ warn: nextVal })}
                            className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-zinc-500">
                            {item.key === 'voltage'
                              ? t('Критически высокое ({})', item.unit)
                              : item.key === 'fuel'
                                ? t('Критично, ниже ({})', item.unit)
                                : item.key === 'stft' || item.key === 'ltft'
                                  ? t('Критично (±{})', item.unit)
                                  : t('Критично ({})', item.unit)}
                          </span>
                          <NumericInput
                            min={item.min}
                            max={item.max}
                            fallback={cfg.crit}
                            value={cfg.crit}
                            onChange={(nextVal) => updateThreshold({ crit: nextVal })}
                            className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Журнал событий */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">{t('Журнал событий ({})', obdEvents.length)}</span>
            {confirmAction === 'clear-obd-events' && obdEvents.length > 0 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmAction(null);
                    onClearObdEvents();
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Очистить')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                >
                  {t('Отмена')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('clear-obd-events')}
                disabled={obdEvents.length === 0}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                {t('Очистить')}
              </button>
            )}
          </div>
          {obdEvents.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {safety.obdAlertsEnabled
                ? t('Отклонений параметров OBD пока не зафиксировано.')
                : t('Запись событий приостановлена — включите «Оповещать о показателях».')}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto car-scroll">
              {obdEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-lg bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div
                      className={`font-semibold ${
                        ev.severity === 'crit'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {ev.title}
                    </div>
                    <div className="text-zinc-500 dark:text-zinc-400 truncate">{ev.detail}</div>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-zinc-400 shrink-0">
                    {new Date(ev.at).toLocaleTimeString(getAppLocale(), {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
};
