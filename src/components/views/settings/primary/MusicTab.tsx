import {getNativeBridge} from '../../../../utils/nativeBridge'
import React, { useState } from "react";
import { Bell, CheckCircle2, Navigation, Phone } from "lucide-react";
import { QUICK_MUSIC_OPTIONS } from "../../../../data/settingsCatalog";
import type {
  LauncherSettings,
  ParkingAlertSound,
  SpeedVolumeSourceMode,
} from "../../../../types/launcher";
import type { NativePermissionsSnapshot } from "../../../../types/nativeBridge";
import type { DuckingReason, DuckingState } from "../../../../utils/audioDucking";
import { t, useLang } from "../../../../utils/i18n";
import {
  playHazardAlertBeep,
  playParkingTimerAlertSound,
} from "../../../../utils/soundAlert";
import type { SpeedVolumeStatus } from "../../../../utils/speedVolume";
import { convertSpeedValue, speedUnitLabel } from "../../../../utils/units";
import { SegmentedSwitch } from "../../../SegmentedSwitch";
import { ToggleSlider } from "../../../ToggleSlider";
import { MusicNoteSolid } from "../../../icons/SolidIcons";
import { ToggleCard } from "../secondary/ToggleCard";

export interface MusicTabProps {
  settings: LauncherSettings;
  permissionsState?: NativePermissionsSnapshot | null;
  onRecheckPermissions?: () => NativePermissionsSnapshot | null;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onScrollTop?: () => void;
  speedVolumeStatus?: SpeedVolumeStatus;
  duckingState?: DuckingState;
  onTestDucking?: (reason: Exclude<DuckingReason, null>) => void;
  onStopDuckingTest?: () => void;
  duckingTestReason?: DuckingReason;
}

export const MusicTab = React.memo<MusicTabProps>(({
  settings,
  permissionsState,
  onRecheckPermissions,
  onUpdateSettings,
  speedVolumeStatus,
  duckingState,
  onTestDucking,
  onStopDuckingTest,
  duckingTestReason,
}) => {
  useLang();
  const [actualCall,setActualCall]=useState(()=>getNativeBridge()?.callLevel?.(-1)??-1);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t('Звук и музыка')}
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {t('Перехват внешнего аудио, выбор плеера и параметры громкости')}
        </p>
      </div>

      {/* Перехват любой музыки и радио */}
      <div className="space-y-3">
        <div className="text-sm font-semibold">{t('Перехват любой музыки и радио')}</div>
        <ToggleCard
          help="media" label={t('Встроить внешний звук в плеер')}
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
          help="sleep" label={t('Пауза медиа при засыпании ГУ (MCU)')}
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
            <div className="px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-2.5">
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
                    className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#22252D] text-xs font-medium text-zinc-700 dark:text-zinc-300 car-transition cursor-pointer"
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

      {/* Раздельная громкость источников */}
      <div className="space-y-3 pt-5 border-t border-zinc-200/80 dark:border-zinc-700/80">
        <div>
          <div className="text-sm font-semibold">{t('Раздельная громкость источников')}</div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Доступные каналы зависят от магнитолы. Сигналы относятся к MoonDrive.')}
          </div>
        </div>

        <div className="px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-3.5">
          {[
            {
              key: 'volume' as const,
              label: t('Медиа'),
              hint: t('Музыка, радио и внешние плееры'),
              value: settings.audioSettings.volume,
              icon: <MusicNoteSolid className="w-4 h-4 shrink-0 text-[var(--accent-color)]" />,
            },
            {
              key: 'navVolume' as const,
              label: t('Подсказки навигации'),
              hint: t('Камеры и дорожные предупреждения MoonDrive'),
              value: settings.audioSettings.navVolume ?? 75, testAction:playHazardAlertBeep,
              icon: <Navigation className="w-4 h-4 shrink-0 text-sky-500 dark:text-sky-400" fill="currentColor" />,
            },
            {
              key: 'callVolume' as const,
              label: t('Звонки Android'),
              hint: t('Канал вызовов Android, если поддерживается'),
              value: actualCall,
              icon: <Phone className="w-4 h-4 shrink-0 text-emerald-500 dark:text-emerald-400" fill="currentColor" />,
            },
            {
              key: 'systemVolume' as const,
              label: t('Системные звуки'),
              hint: t('Звук нажатия кнопок'),
              value: settings.audioSettings.systemVolume ?? 50,
              icon: <Bell className="w-4 h-4 shrink-0 text-amber-500 dark:text-amber-400" fill="currentColor" />,

            },
          ].map((ch, idx) => (
            <div
              key={ch.key}
              className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 ${
                idx > 0 ? 'pt-3.5 border-t border-zinc-200/70 dark:border-zinc-700/70' : ''
              }`}
            >
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <span className="w-5 flex items-center justify-center shrink-0">
                  {ch.icon}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {ch.label}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {ch.hint}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-60 shrink-0">
                {ch.key==='callVolume'&&actualCall<0?<span className="text-xs">{t('Нет доступа к каналу Android')}</span>:<>
                <ToggleSlider
                  min={0}
                  max={100}
                  value={ch.value}
                  onChange={(next) => {
                    if(ch.key==='callVolume'){
                      next=getNativeBridge()?.callLevel?.(next)??-1
                      setActualCall(next)
                      if(next<0)return
                    }

                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, [ch.key]: next },
                    }))
                  }}
                  ariaLabel={ch.label}
                  size="md"
                  className="flex-1"
                />
                <span className="font-mono-tabular text-xs font-semibold w-10 text-right">
                  {ch.value}%
                </span>
                </>}
                {ch.testAction && (
                  <button
                    type="button"
                    onClick={ch.testAction}
                    className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#22252D] text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0"
                  >
                    {t('Тест')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Приглушение музыки (ducking) */}
      <div className="space-y-3 pt-5 border-t border-zinc-200/80 dark:border-zinc-700/80">
        <div>
          <div className="text-sm font-semibold">{t('Приглушение музыки (ducking)')}</div>
        </div>
        <ToggleCard
          help="duck" label={t('Приглушение музыки (ducking)')}
          hint={t('Плавно убавляет музыку во время голосовых подсказок навигации и при включении заднего хода')}
          checked={settings.audioSettings.duckingEnabled !== false}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, duckingEnabled: v },
            }))
          }
        />

        {settings.audioSettings.duckingEnabled !== false && (() => {
          const duckPct = settings.audioSettings.duckingLevelPct ?? 25;
          const duckOnNav = settings.audioSettings.duckingOnNav !== false;
          const duckOnReverse = settings.audioSettings.duckingOnReverse !== false;
          const duckActive = Boolean(duckingState?.active);
          const duckReasonLabel =
            duckingState?.reason === 'reverse'
              ? t('Активно: задний ход (R)')
              : duckingState?.reason === 'nav'
                ? t('Активно: подсказка навигации')
                : t('Ожидание события');
          return (
            <div className="px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      {t('Уровень музыки при приглушении')}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {duckPct === 0
                        ? t('Полная тишина на время подсказки или парковки')
                        : t('Останется {}% от текущей громкости музыки', duckPct)}
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 shrink-0">
                    {duckPct}%
                  </span>
                </div>
                <ToggleSlider
                  min={0}
                  max={70}
                  step={5}
                  value={duckPct}
                  onChange={(duckingLevelPct) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, duckingLevelPct },
                    }))
                  }
                  ariaLabel={t('Уровень музыки при приглушении')}
                  size="sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                <ToggleCard
                  label={t('При подсказках навигации')}
                  hint={t('Голосовые манёвры и сигналы камер')}
                  checked={duckOnNav}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, duckingOnNav: v },
                    }))
                  }
                />
                <ToggleCard
                  label={t('При заднем ходе (R)')}
                  hint={t('Автоприглушение по сигналу MCU / CAN')}
                  checked={duckOnReverse}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      audioSettings: { ...p.audioSettings, duckingOnReverse: v },
                    }))
                  }
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                <div className="min-w-0 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  <span className={duckActive ? 'text-[var(--accent-color)] font-semibold' : ''}>
                    {duckReasonLabel}
                  </span>
                  {duckActive && duckingState && (
                    <span className="font-mono-tabular ml-1.5 text-zinc-500 dark:text-zinc-400">
                      {duckingState.baseVolume}% → {duckingState.outputVolume}%
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {onTestDucking && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          duckingTestReason === 'nav'
                            ? onStopDuckingTest?.()
                            : onTestDucking('nav')
                        }
                        className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer car-transition ${
                          duckingTestReason === 'nav'
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            : 'bg-white dark:bg-[#22252D] text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {t('Тест: навигация')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          duckingTestReason === 'reverse'
                            ? onStopDuckingTest?.()
                            : onTestDucking('reverse')
                        }
                        className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer car-transition ${
                          duckingTestReason === 'reverse'
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            : 'bg-white dark:bg-[#22252D] text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {t('Тест: задний ход')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Оповещение парковки */}
      <div
        data-no-global-click-sound="true"
        className="space-y-3 pt-5 border-t border-zinc-200/80 dark:border-zinc-700/80"
      >
        <div>
          <div className="text-sm font-semibold">{t('Оповещение парковки')}</div>
        </div>
        <ToggleCard
          label={t('Сигнал окончания парковки')}
          hint={t('Звуковое оповещение, когда оплаченное время стоянки истечёт')}
          checked={settings.audioSettings.parkingAlertEnabled !== false}
          onChange={(v) => {
            onUpdateSettings((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, parkingAlertEnabled: v },
            }));
            if (v) {
              playParkingTimerAlertSound(
                settings.audioSettings.parkingAlertSound ?? 'chime',
                true,
              );
            }
          }}
        />

        {settings.audioSettings.parkingAlertEnabled !== false && (
          <div className="px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#333742] flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {t('Мелодия сигнала')}
            </div>
            <SegmentedSwitch<ParkingAlertSound>
              value={settings.audioSettings.parkingAlertSound ?? 'chime'}
              options={[
                { value: 'chime', label: t('Перезвон') },
                { value: 'bell', label: t('Колокольчик') },
                { value: 'radar', label: t('Радар') },
                { value: 'gentle', label: t('Мягкий') },
              ]}
              onChange={(parkingAlertSound) => {
                onUpdateSettings((p) => ({
                  ...p,
                  audioSettings: { ...p.audioSettings, parkingAlertSound },
                }));
                playParkingTimerAlertSound(parkingAlertSound, true);
              }}
              size="sm"
              ariaLabel={t('Мелодия сигнала')}
            />
          </div>
        )}
      </div>

      {/* Компенсация громкости от скорости */}
      <div className="space-y-3 pt-5 border-t border-zinc-200/80 dark:border-zinc-700/80">
        <div>
          <div className="text-sm font-semibold">{t('Компенсация громкости от скорости')}</div>
        </div>
        <div data-setting="speedvol"><ToggleCard
          help="volume" label={t('Компенсация громкости от скорости')}
          hint={t('Плавная автоподстройка громкости на скорости по данным CAN, OBD или GPS')}
          checked={settings.audioSettings.speedVolumeComp}
          onChange={(v) =>
            onUpdateSettings((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, speedVolumeComp: v },
            }))
          }
        /></div>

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
            <div className="px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-3.5">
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
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer car-transition ${
                          active
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            : 'bg-white dark:bg-[#22252D] text-zinc-700 dark:text-zinc-300 '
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
      <div className="space-y-3 pt-5 border-t border-zinc-200/80 dark:border-zinc-700/80">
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
              className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                settings.mediaSettings.quickMusicApp === opt.id
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                  : 'bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-300 '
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
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] text-xs focus:outline-none"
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
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] font-mono-tabular text-xs focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
});
